from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Sequence

from pixelframe.smoothing import NormalizedRect, RectSmoother

WRIST = 0
THUMB_MCP = 2
THUMB_TIP = 4
INDEX_MCP = 5
INDEX_TIP = 8
MIDDLE_MCP = 9
MIDDLE_TIP = 12
PINKY_MCP = 17

MIN_HAND_SPAN_X = 0.16
MIN_FRAME_WIDTH = 0.22
MIN_FRAME_HEIGHT = 0.24
MAX_FRAME_WIDTH = 0.94
MAX_FRAME_HEIGHT = 0.94
LOCK_FRAMES_REQUIRED = 3
TRACKING_LOSS_GRACE_MS = 650.0


@dataclass(frozen=True)
class Point2D:
    x: float
    y: float


@dataclass(frozen=True)
class GestureState:
    detected: bool
    is_locked: bool
    rect: NormalizedRect | None
    hand_count: int
    confidence: float


def _dist(a: Point2D, b: Point2D) -> float:
    return math.hypot(a.x - b.x, a.y - b.y)


def _clamp01(v: float) -> float:
    return max(0.0, min(1.0, v))


def compute_hand_center(landmarks: Sequence[Point2D]) -> Point2D:
    if not landmarks:
        return Point2D(0.5, 0.5)
    indices = [WRIST, THUMB_MCP, INDEX_MCP, MIDDLE_MCP] if len(landmarks) > MIDDLE_MCP else [0]
    sx = sum(landmarks[i].x for i in indices)
    sy = sum(landmarks[i].y for i in indices)
    n = float(len(indices))
    return Point2D(sx / n, sy / n)


def score_framing_posture(landmarks: Sequence[Point2D]) -> float:
    """Scores whether a 21-point hand is open/framing (vs closed fist)."""
    if len(landmarks) < 21:
        return 0.0

    wrist = landmarks[WRIST]
    thumb_mcp = landmarks[THUMB_MCP]
    thumb_tip = landmarks[THUMB_TIP]
    index_mcp = landmarks[INDEX_MCP]
    index_tip = landmarks[INDEX_TIP]
    middle_mcp = landmarks[MIDDLE_MCP]
    middle_tip = landmarks[MIDDLE_TIP]

    palm_scale = max(0.03, _dist(wrist, middle_mcp))
    index_reach = _dist(wrist, index_tip) / palm_scale
    thumb_spread = _dist(thumb_tip, index_mcp) / palm_scale
    thumb_index_span = _dist(thumb_tip, index_tip) / palm_scale
    thumb_ext = _dist(thumb_mcp, thumb_tip) / palm_scale
    middle_reach = _dist(wrist, middle_tip) / palm_scale

    index_score = _clamp01((index_reach - 1.15) / 0.75)
    spread_score = _clamp01((max(thumb_spread, thumb_index_span) - 0.55) / 0.85)
    thumb_score = _clamp01((thumb_ext - 0.35) / 0.55)
    open_bonus = 0.1 if middle_reach > 1.35 else 0.0

    return _clamp01(index_score * 0.5 + spread_score * 0.3 + thumb_score * 0.2 + open_bonus)


def compute_framing_rect(
    hand_a: Sequence[Point2D],
    hand_b: Sequence[Point2D],
) -> tuple[NormalizedRect, float] | None:
    """Computes the rectangular portal between two framing hands."""
    if len(hand_a) < 21 or len(hand_b) < 21:
        return None

    score_a = score_framing_posture(hand_a)
    score_b = score_framing_posture(hand_b)
    confidence = (score_a + score_b) * 0.5
    if score_a < 0.32 or score_b < 0.32 or confidence < 0.40:
        return None

    center_a = compute_hand_center(hand_a)
    center_b = compute_hand_center(hand_b)
    if center_a.x <= center_b.x:
        left_hand, right_hand, left_c, right_c = hand_a, hand_b, center_a, center_b
    else:
        left_hand, right_hand, left_c, right_c = hand_b, hand_a, center_b, center_a

    if right_c.x - left_c.x < MIN_HAND_SPAN_X:
        return None

    # Anchor left/right borders to the inner palm-to-finger boundaries so open palms
    # and L-frames produce a stable, generous window rather than collapsing between thumbs.
    left_inner_x = max(left_hand[INDEX_MCP].x, left_hand[WRIST].x)
    right_inner_x = min(right_hand[INDEX_MCP].x, right_hand[WRIST].x)
    if right_inner_x - left_inner_x < MIN_FRAME_WIDTH:
        left_inner_x = left_c.x
        right_inner_x = right_c.x

    y_anchors = [
        left_hand[INDEX_TIP].y,
        left_hand[THUMB_TIP].y,
        left_hand[WRIST].y,
        right_hand[INDEX_TIP].y,
        right_hand[THUMB_TIP].y,
        right_hand[WRIST].y,
    ]
    min_y = _clamp01(min(y_anchors))
    max_y = _clamp01(max(y_anchors))

    x = _clamp01(left_inner_x)
    width = min(MAX_FRAME_WIDTH, _clamp01(right_inner_x) - x)
    if width < MIN_FRAME_WIDTH:
        return None

    y = min_y
    height = max_y - y

    # Ensure well-proportioned height when hands are held side-by-side level
    min_prop_h = min(MAX_FRAME_HEIGHT, max(MIN_FRAME_HEIGHT, width * 0.78))
    if height < min_prop_h:
        cy = (min_y + max_y) * 0.5
        height = min_prop_h
        y = _clamp01(cy - height * 0.5)
        if y + height > 1.0:
            y = max(0.0, 1.0 - height)

    height = min(MAX_FRAME_HEIGHT, height)
    return NormalizedRect(x=x, y=y, width=width, height=height), confidence


class FramingGestureTracker:
    def __init__(self) -> None:
        self._smoother = RectSmoother()
        self._consecutive = 0
        self._locked = False
        self._last_valid_ms = 0.0
        self._last_rect: NormalizedRect | None = None
        self._last_conf = 0.0

    def reset(self) -> None:
        self._smoother.reset()
        self._consecutive = 0
        self._locked = False
        self._last_valid_ms = 0.0
        self._last_rect = None
        self._last_conf = 0.0

    def update(self, hands: Sequence[Sequence[Point2D]], timestamp_ms: float) -> GestureState:
        hand_count = len(hands)
        if hand_count >= 2:
            candidate = compute_framing_rect(hands[0], hands[1])
            if candidate is not None:
                raw_rect, conf = candidate
                self._consecutive += 1
                self._last_valid_ms = timestamp_ms
                self._last_conf = conf

                smoothed = self._smoother.smooth(raw_rect, timestamp_ms)
                self._last_rect = smoothed
                if not self._locked and self._consecutive >= LOCK_FRAMES_REQUIRED:
                    self._locked = True

                return GestureState(
                    detected=True,
                    is_locked=self._locked,
                    rect=smoothed,
                    hand_count=hand_count,
                    confidence=conf,
                )

        self._consecutive = 0
        if (
            self._locked
            and self._last_rect is not None
            and (timestamp_ms - self._last_valid_ms) <= TRACKING_LOSS_GRACE_MS
        ):
            return GestureState(
                detected=False,
                is_locked=True,
                rect=self._last_rect,
                hand_count=hand_count,
                confidence=max(0.2, self._last_conf * 0.7),
            )

        if self._locked:
            self._locked = False
            self._smoother.reset()

        return GestureState(
            detected=False,
            is_locked=False,
            rect=None,
            hand_count=hand_count,
            confidence=0.0,
        )

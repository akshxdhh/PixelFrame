from pixelframe.gesture import (
    LOCK_FRAMES_REQUIRED,
    TRACKING_LOSS_GRACE_MS,
    FramingGestureTracker,
    Point2D,
    compute_framing_rect,
    score_framing_posture,
)


def _open_hand(cx: float, cy: float, flip_x: float = 1.0) -> list[Point2D]:
    pts = [Point2D(cx, cy) for _ in range(21)]
    pts[0] = Point2D(cx, cy + 0.09)
    pts[2] = Point2D(cx + 0.02 * flip_x, cy + 0.04)
    pts[4] = Point2D(cx + 0.09 * flip_x, cy + 0.03)
    pts[5] = Point2D(cx + 0.01 * flip_x, cy)
    pts[8] = Point2D(cx + 0.01 * flip_x, cy - 0.11)
    pts[9] = Point2D(cx, cy + 0.01)
    pts[12] = Point2D(cx, cy - 0.04)
    return pts


def _closed_fist(cx: float, cy: float) -> list[Point2D]:
    pts = [Point2D(cx, cy) for _ in range(21)]
    pts[0] = Point2D(cx, cy + 0.06)
    pts[9] = Point2D(cx, cy)
    pts[2] = Point2D(cx + 0.01, cy + 0.02)
    pts[4] = Point2D(cx + 0.015, cy + 0.015)
    pts[5] = Point2D(cx, cy)
    pts[8] = Point2D(cx, cy + 0.01)
    pts[12] = Point2D(cx, cy + 0.015)
    return pts


def test_open_framing_posture_scores_higher_than_fist() -> None:
    assert score_framing_posture(_open_hand(0.25, 0.5, 1.0)) > 0.6
    assert score_framing_posture(_closed_fist(0.25, 0.5)) < 0.25


def test_compute_framing_rect_spans_left_to_right_hand() -> None:
    left = _open_hand(0.22, 0.48, 1.0)
    right = _open_hand(0.78, 0.52, -1.0)
    res = compute_framing_rect(left, right)
    assert res is not None
    rect, conf = res
    assert rect.width >= 0.45
    assert rect.height >= 0.24
    assert conf > 0.5


def test_tracker_lock_hysteresis_and_grace_window() -> None:
    tracker = FramingGestureTracker()
    left = _open_hand(0.2, 0.45, 1.0)
    right = _open_hand(0.8, 0.55, -1.0)

    state = tracker.update([left, right], 100.0)
    assert state.detected is True
    assert state.is_locked is False

    for i in range(1, LOCK_FRAMES_REQUIRED):
        state = tracker.update([left, right], 100.0 + i * 33.0)
    assert state.is_locked is True
    assert state.rect is not None

    # Brief loss remains locked
    grace = tracker.update([], 100.0 + LOCK_FRAMES_REQUIRED * 33.0 + 120.0)
    assert grace.is_locked is True
    assert grace.detected is False

    # Extended loss unlocks
    lost = tracker.update(
        [], 100.0 + LOCK_FRAMES_REQUIRED * 33.0 + TRACKING_LOSS_GRACE_MS + 100.0
    )
    assert lost.is_locked is False
    assert lost.rect is None

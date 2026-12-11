import { GESTURE_CONFIG } from '../config/constants';
import type {
  GestureFrameResult,
  HandDetectionSummary,
  NormalizedPoint,
  NormalizedRect,
} from '../types/pixelframe';
import { RectSmoother } from './smoothing';

const WRIST = 0;
const THUMB_MCP = 2;
const THUMB_TIP = 4;
const INDEX_MCP = 5;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;
const MIDDLE_TIP = 12;

function distance2D(a: NormalizedPoint, b: NormalizedPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function computeHandCenter(landmarks: NormalizedPoint[]): NormalizedPoint {
  if (landmarks.length === 0) {
    return { x: 0.5, y: 0.5 };
  }
  const indices = landmarks.length > MIDDLE_MCP ? [WRIST, THUMB_TIP, INDEX_MCP, INDEX_TIP, MIDDLE_MCP] : [0];
  let sumX = 0;
  let sumY = 0;
  for (const idx of indices) {
    sumX += landmarks[idx].x;
    sumY += landmarks[idx].y;
  }
  return {
    x: sumX / indices.length,
    y: sumY / indices.length,
  };
}

/**
 * Evaluates whether a detected 21-point hand exhibits a framing posture
 * (L-corner with thumb+index extended, or open framing bracket) rather than a closed fist.
 * Returns a confidence score in [0..1].
 */
export function scoreFramingHandPosture(landmarks: NormalizedPoint[]): number {
  if (landmarks.length < 21) {
    return 0;
  }

  const wrist = landmarks[WRIST];
  const thumbMcp = landmarks[THUMB_MCP];
  const thumbTip = landmarks[THUMB_TIP];
  const indexMcp = landmarks[INDEX_MCP];
  const indexTip = landmarks[INDEX_TIP];
  const middleMcp = landmarks[MIDDLE_MCP];
  const middleTip = landmarks[MIDDLE_TIP];

  const palmScale = Math.max(0.03, distance2D(wrist, middleMcp));
  const indexReach = distance2D(wrist, indexTip) / palmScale;
  const thumbSpread = distance2D(thumbTip, indexMcp) / palmScale;
  const thumbIndexSpan = distance2D(thumbTip, indexTip) / palmScale;
  const thumbExtension = distance2D(thumbMcp, thumbTip) / palmScale;
  const middleReach = distance2D(wrist, middleTip) / palmScale;

  // Index should be extended beyond knuckles, and thumb+index open enough to form a corner/bracket.
  const indexOpenScore = clamp01((indexReach - 1.15) / 0.75);
  const spreadScore = clamp01((Math.max(thumbSpread, thumbIndexSpan) - 0.55) / 0.85);
  const thumbScore = clamp01((thumbExtension - 0.35) / 0.55);

  // Classic L-frame has index open + thumb open; open-palm bracket also has middle open.
  const lShapeBonus = indexOpenScore * 0.5 + spreadScore * 0.3 + thumbScore * 0.2;
  const openBracketBonus = middleReach > 1.4 ? 0.1 : 0;

  return clamp01(lShapeBonus + openBracketBonus);
}

/**
 * Computes the rectangular framing region formed between two hands.
 * Supports both opposite L-corner framing and side-by-side bracket framing.
 */
export function computeFramingRect(
  handA: NormalizedPoint[],
  handB: NormalizedPoint[],
): { rect: NormalizedRect; leftCenter: NormalizedPoint; rightCenter: NormalizedPoint; confidence: number } | null {
  if (handA.length < 21 || handB.length < 21) {
    return null;
  }

  const scoreA = scoreFramingHandPosture(handA);
  const scoreB = scoreFramingHandPosture(handB);
  const combinedPosture = (scoreA + scoreB) * 0.5;

  if (scoreA < 0.32 || scoreB < 0.32 || combinedPosture < 0.4) {
    return null;
  }

  const centerA = computeHandCenter(handA);
  const centerB = computeHandCenter(handB);
  const [leftHand, rightHand, leftCenter, rightCenter] =
    centerA.x <= centerB.x
      ? [handA, handB, centerA, centerB]
      : [handB, handA, centerB, centerA];

  const spanX = rightCenter.x - leftCenter.x;
  if (spanX < GESTURE_CONFIG.minHandSpanX) {
    return null;
  }

  // Extract framing anchor points from both hands (thumb tip, index tip, index MCP, thumb MCP)
  const anchors = [
    leftHand[THUMB_TIP],
    leftHand[INDEX_TIP],
    leftHand[INDEX_MCP],
    leftHand[THUMB_MCP],
    rightHand[THUMB_TIP],
    rightHand[INDEX_TIP],
    rightHand[INDEX_MCP],
    rightHand[THUMB_MCP],
  ];

  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  for (const pt of anchors) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  // Slight inward trim horizontally so the glowing border hugs the inner side of the hands
  const rawWidth = maxX - minX;
  const insetX = rawWidth * 0.06;
  const x = clamp01(minX + insetX);
  const right = clamp01(maxX - insetX);
  let width = right - x;

  let y = clamp01(minY);
  let height = clamp01(maxY) - y;

  // If the user holds both hands horizontally level (side brackets), ensure a well-proportioned portrait/square window
  const minProportionalHeight = Math.min(GESTURE_CONFIG.maxFrameHeight, Math.max(GESTURE_CONFIG.minFrameHeight, width * 0.88));
  if (height < minProportionalHeight) {
    const centerY = (minY + maxY) * 0.5;
    height = minProportionalHeight;
    y = clamp01(centerY - height * 0.5);
    if (y + height > 1) {
      y = Math.max(0, 1 - height);
    }
  }

  width = Math.min(GESTURE_CONFIG.maxFrameWidth, width);
  height = Math.min(GESTURE_CONFIG.maxFrameHeight, height);

  if (width < GESTURE_CONFIG.minFrameWidth || height < GESTURE_CONFIG.minFrameHeight) {
    return null;
  }

  return {
    rect: { x, y, width, height },
    leftCenter,
    rightCenter,
    confidence: combinedPosture,
  };
}

/**
 * Stateful gesture tracker with multi-frame lock hysteresis, grace period on brief tracking loss,
 * and One-Euro coordinate smoothing.
 */
export class FramingGestureTracker {
  private readonly smoother = new RectSmoother();
  private consecutiveDetected = 0;
  private isLocked = false;
  private lastValidAtMs = 0;
  private lastRect: NormalizedRect | null = null;
  private lastLeftCenter: NormalizedPoint | null = null;
  private lastRightCenter: NormalizedPoint | null = null;
  private lastConfidence = 0;

  public reset(): void {
    this.smoother.reset();
    this.consecutiveDetected = 0;
    this.isLocked = false;
    this.lastValidAtMs = 0;
    this.lastRect = null;
    this.lastLeftCenter = null;
    this.lastRightCenter = null;
    this.lastConfidence = 0;
  }

  public update(hands: HandDetectionSummary, timestampMs: number): GestureFrameResult {
    const handCount = hands.landmarks.length;

    if (handCount >= 2) {
      const candidate = computeFramingRect(hands.landmarks[0], hands.landmarks[1]);
      if (candidate) {
        this.consecutiveDetected += 1;
        this.lastValidAtMs = timestampMs;
        this.lastConfidence = candidate.confidence;
        this.lastLeftCenter = candidate.leftCenter;
        this.lastRightCenter = candidate.rightCenter;

        const smoothed = this.smoother.smooth(candidate.rect, timestampMs);
        this.lastRect = smoothed;

        if (!this.isLocked && this.consecutiveDetected >= GESTURE_CONFIG.lockFramesRequired) {
          this.isLocked = true;
        }

        return {
          detected: true,
          confidence: candidate.confidence,
          rect: smoothed,
          handCount,
          isLocked: this.isLocked,
          leftHandCenter: candidate.leftCenter,
          rightHandCenter: candidate.rightCenter,
        };
      }
    }

    // Gesture not detected on this frame — apply grace window if previously locked
    this.consecutiveDetected = 0;

    if (this.isLocked && this.lastRect && timestampMs - this.lastValidAtMs <= GESTURE_CONFIG.trackingLossGraceMs) {
      return {
        detected: false,
        confidence: Math.max(0.2, this.lastConfidence * 0.7),
        rect: this.lastRect,
        handCount,
        isLocked: true,
        leftHandCenter: this.lastLeftCenter,
        rightHandCenter: this.lastRightCenter,
      };
    }

    if (this.isLocked) {
      this.isLocked = false;
      this.smoother.reset();
    }

    return {
      detected: false,
      confidence: 0,
      rect: null,
      handCount,
      isLocked: false,
      leftHandCenter: handCount >= 1 ? computeHandCenter(hands.landmarks[0]) : null,
      rightHandCenter: null,
    };
  }
}

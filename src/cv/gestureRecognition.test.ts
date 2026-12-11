import { describe, expect, it } from 'vitest';
import { GESTURE_CONFIG } from '../config/constants';
import type { NormalizedPoint } from '../types/pixelframe';
import {
  computeFramingRect,
  FramingGestureTracker,
  scoreFramingHandPosture,
} from './gestureRecognition';

function createOpenFramingHand(cx: number, cy: number, flipX = 1): NormalizedPoint[] {
  const pts: NormalizedPoint[] = Array.from({ length: 21 }, () => ({ x: cx, y: cy }));
  // Wrist (0)
  pts[0] = { x: cx, y: cy + 0.09 };
  // Thumb MCP (2) & Tip (4) extending horizontally inward
  pts[2] = { x: cx + 0.02 * flipX, y: cy + 0.04 };
  pts[4] = { x: cx + 0.09 * flipX, y: cy + 0.03 };
  // Index MCP (5) & Tip (8) extending vertically upward (forming an L-frame)
  pts[5] = { x: cx + 0.01 * flipX, y: cy };
  pts[8] = { x: cx + 0.01 * flipX, y: cy - 0.11 };
  // Middle MCP (9) & Tip (12)
  pts[9] = { x: cx, y: cy + 0.01 };
  pts[12] = { x: cx, y: cy - 0.04 };
  return pts;
}

function createClosedFist(cx: number, cy: number): NormalizedPoint[] {
  const pts: NormalizedPoint[] = Array.from({ length: 21 }, () => ({ x: cx, y: cy }));
  pts[0] = { x: cx, y: cy + 0.06 };
  pts[9] = { x: cx, y: cy };
  pts[2] = { x: cx + 0.01, y: cy + 0.02 };
  pts[4] = { x: cx + 0.015, y: cy + 0.015 };
  pts[5] = { x: cx, y: cy };
  pts[8] = { x: cx, y: cy + 0.01 };
  pts[12] = { x: cx, y: cy + 0.015 };
  return pts;
}

describe('gestureRecognition', () => {
  it('scores an L-framing hand posture significantly higher than a closed fist', () => {
    const openHand = createOpenFramingHand(0.25, 0.45, 1);
    const fist = createClosedFist(0.25, 0.45);

    expect(scoreFramingHandPosture(openHand)).toBeGreaterThan(0.6);
    expect(scoreFramingHandPosture(fist)).toBeLessThan(0.25);
  });

  it('computes a well-formed framing rectangle between left and right framing hands', () => {
    const leftHand = createOpenFramingHand(0.24, 0.42, 1);
    const rightHand = createOpenFramingHand(0.76, 0.56, -1);

    const result = computeFramingRect(leftHand, rightHand);
    expect(result).not.toBeNull();
    expect(result!.rect.x).toBeGreaterThan(0.18);
    expect(result!.rect.width).toBeGreaterThan(0.4);
    expect(result!.rect.height).toBeGreaterThan(0.25);
    expect(result!.confidence).toBeGreaterThan(0.5);
  });

  it('rejects hands that are too close together', () => {
    const leftHand = createOpenFramingHand(0.48, 0.5, 1);
    const rightHand = createOpenFramingHand(0.52, 0.5, -1);

    expect(computeFramingRect(leftHand, rightHand)).toBeNull();
  });

  it('requires consecutive frames to lock and tolerates brief tracking loss before unlocking', () => {
    const tracker = new FramingGestureTracker();
    const leftHand = createOpenFramingHand(0.22, 0.4, 1);
    const rightHand = createOpenFramingHand(0.78, 0.6, -1);

    let result = tracker.update({ landmarks: [leftHand, rightHand], handedness: ['Left', 'Right'] }, 100);
    expect(result.detected).toBe(true);
    expect(result.isLocked).toBe(false);

    for (let i = 1; i < GESTURE_CONFIG.lockFramesRequired; i++) {
      result = tracker.update(
        { landmarks: [leftHand, rightHand], handedness: ['Left', 'Right'] },
        100 + i * 33,
      );
    }
    expect(result.isLocked).toBe(true);
    expect(result.rect).not.toBeNull();

    // Brief 150ms occlusion keeps portal locked smoothly
    const graceResult = tracker.update(
      { landmarks: [], handedness: [] },
      100 + GESTURE_CONFIG.lockFramesRequired * 33 + 150,
    );
    expect(graceResult.isLocked).toBe(true);
    expect(graceResult.detected).toBe(false);

    // Extended tracking loss unlocks cleanly
    const lostResult = tracker.update(
      { landmarks: [], handedness: [] },
      100 + GESTURE_CONFIG.lockFramesRequired * 33 + GESTURE_CONFIG.trackingLossGraceMs + 200,
    );
    expect(lostResult.isLocked).toBe(false);
    expect(lostResult.rect).toBeNull();
  });
});

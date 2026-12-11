import { describe, expect, it } from 'vitest';
import {
  computeCoverCropMetrics,
  computeWorldFrameTransform,
  getWorldSpanAtZ0,
  mapVideoRectToViewport,
} from './arPositioning';

describe('arPositioning', () => {
  it('computes horizontal cover crop on portrait mobile viewports for landscape video', () => {
    const crop = computeCoverCropMetrics(1280, 720, 360, 720);
    expect(crop.offsetY).toBe(0);
    expect(crop.scaleY).toBe(1);
    expect(crop.scaleX).toBeCloseTo((360 / 720) / (1280 / 720), 4);
    expect(crop.offsetX).toBeCloseTo((1 - crop.scaleX) * 0.5, 4);
  });

  it('maps centered video rect to centered viewport rect across matching aspect ratios', () => {
    const crop = computeCoverCropMetrics(1280, 720, 1280, 720);
    const mapped = mapVideoRectToViewport({ x: 0.25, y: 0.2, width: 0.5, height: 0.6 }, crop);
    expect(mapped.x).toBeCloseTo(0.25, 4);
    expect(mapped.y).toBeCloseTo(0.2, 4);
    expect(mapped.width).toBeCloseTo(0.5, 4);
    expect(mapped.height).toBeCloseTo(0.6, 4);
  });

  it('converts centered normalized rect to world origin (0, 0) with proportional cubic voxel size', () => {
    const aspect = 16 / 9;
    const fov = 45;
    const camZ = 5;
    const span = getWorldSpanAtZ0(fov, aspect, camZ);

    const transform = computeWorldFrameTransform(
      { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
      30,
      40,
      fov,
      aspect,
      camZ,
      0.5,
      0.5,
    );

    expect(transform.centerX).toBeCloseTo(0, 5);
    expect(transform.centerY).toBeCloseTo(0, 5);
    expect(transform.worldWidth).toBeCloseTo(span.width * 0.5, 4);
    expect(transform.worldHeight).toBeCloseTo(span.height * 0.5, 4);
    expect(transform.voxelSize).toBeGreaterThan(0);
    expect(transform.yawRadians).toBeCloseTo(0, 5);
  });
});

import { describe, expect, it } from 'vitest';
import { QUALITY_PRESETS } from '../config/constants';
import type { SegmentationFrame } from '../types/pixelframe';
import { computeSilhouetteDepthMap, Voxelizer } from './voxelizer';

function createSyntheticPersonFrame(width = 64, height = 64): SegmentationFrame {
  const mask = new Float32Array(width * height);
  const rgba = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const inHead = Math.hypot((x - 32) / 9, (y - 16) / 9) <= 1;
      const inTorso = x >= 18 && x <= 46 && y >= 26 && y <= 58;
      if (inHead || inTorso) {
        mask[idx] = 0.92;
        rgba[idx * 4] = inHead ? 232 : 34;
        rgba[idx * 4 + 1] = inHead ? 185 : 139;
        rgba[idx * 4 + 2] = inHead ? 148 : 230;
        rgba[idx * 4 + 3] = 255;
      } else {
        mask[idx] = 0.05;
        rgba[idx * 4 + 3] = 255;
      }
    }
  }

  return { width, height, mask, rgba };
}

describe('Voxelizer', () => {
  it('computes deeper silhouette values in interior core than boundary pixels', () => {
    const occ = new Uint8Array(25);
    // 3x3 solid square inside 5x5 grid
    for (let r = 1; r <= 3; r++) {
      for (let c = 1; c <= 3; c++) {
        occ[r * 5 + c] = 1;
      }
    }
    const depth = computeSilhouetteDepthMap(occ, 5, 5);
    expect(depth[1 * 5 + 1]).toBe(1);
    expect(depth[2 * 5 + 2]).toBe(2);
    expect(depth[0]).toBe(0);
  });

  it('generates volumetric 3D voxels preserving person silhouette and colors', () => {
    const voxelizer = new Voxelizer();
    const frame = createSyntheticPersonFrame();
    const result = voxelizer.build(
      frame,
      { x: 0.1, y: 0.05, width: 0.8, height: 0.9 },
      QUALITY_PRESETS.medium,
    );

    expect(result.count).toBeGreaterThan(150);
    expect(result.personCenterX).toBeGreaterThan(0.35);
    expect(result.personCenterX).toBeLessThan(0.65);

    // Verify volumetric Z diversity (not flat 2D z=0 plane)
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < result.count; i++) {
      const z = result.positions[i * 3 + 2];
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    expect(maxZ - minZ).toBeGreaterThanOrEqual(2);
  });

  it('returns zero voxels cleanly when frame contains no person foreground', () => {
    const voxelizer = new Voxelizer();
    const emptyFrame: SegmentationFrame = {
      width: 32,
      height: 32,
      mask: new Float32Array(32 * 32),
      rgba: new Uint8ClampedArray(32 * 32 * 4),
    };

    const result = voxelizer.build(
      emptyFrame,
      { x: 0.2, y: 0.2, width: 0.6, height: 0.6 },
      QUALITY_PRESETS.low,
    );
    expect(result.count).toBe(0);
  });
});

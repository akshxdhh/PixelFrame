import { GESTURE_CONFIG, MAX_VOXEL_INSTANCES } from '../config/constants';
import type {
  NormalizedRect,
  QualityPreset,
  SegmentationFrame,
  VoxelBuildResult,
} from '../types/pixelframe';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function quantizeChannel(value255: number, levels = 12): number {
  const step = 255 / levels;
  return clamp(Math.round(value255 / step) * step, 0, 255);
}

/**
 * Converts a binary grid (1 = person, 0 = background) into integer distance-from-edge values
 * using a fast two-pass chamfer distance transform so core torso/head regions extrude deeper in Z.
 */
export function computeSilhouetteDepthMap(occupancy: Uint8Array, cols: number, rows: number): Uint8Array {
  const dist = new Uint8Array(cols * rows);
  const maxVal = 250;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (occupancy[idx] === 0) {
        dist[idx] = 0;
        continue;
      }
      if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) {
        dist[idx] = 1;
        continue;
      }
      const up = dist[(r - 1) * cols + c];
      const left = dist[r * cols + (c - 1)];
      dist[idx] = Math.min(maxVal, Math.min(up, left) + 1);
    }
  }

  for (let r = rows - 2; r >= 0; r--) {
    for (let c = cols - 2; c >= 0; c--) {
      const idx = r * cols + c;
      if (dist[idx] === 0) continue;
      const down = dist[(r + 1) * cols + c];
      const right = dist[r * cols + (c + 1)];
      dist[idx] = Math.min(dist[idx], Math.min(down, right) + 1);
    }
  }

  return dist;
}

/**
 * Reusable zero-allocation-per-frame voxel generator that converts a segmented person frame
 * inside a normalized framing rectangle into volumetric Minecraft-inspired 3D block instances.
 */
export class Voxelizer {
  private readonly positions = new Float32Array(MAX_VOXEL_INSTANCES * 3);
  private readonly scales = new Float32Array(MAX_VOXEL_INSTANCES * 3);
  private readonly colors = new Float32Array(MAX_VOXEL_INSTANCES * 3);

  private occupancy = new Uint8Array(0);
  private smoothedOccupancy = new Uint8Array(0);
  private gridColors = new Float32Array(0);

  public build(
    seg: SegmentationFrame,
    rect: NormalizedRect,
    preset: QualityPreset,
  ): VoxelBuildResult {
    const cols = preset.gridCols;
    const rows = preset.gridRows;
    const cellCount = cols * rows;

    if (this.occupancy.length !== cellCount) {
      this.occupancy = new Uint8Array(cellCount);
      this.smoothedOccupancy = new Uint8Array(cellCount);
      this.gridColors = new Float32Array(cellCount * 3);
    }

    const threshold = GESTURE_CONFIG.segmentationThreshold;

    // 1. Sample segmentation mask & RGB colors inside the hand-framed rectangle
    let rawForegroundCount = 0;
    for (let r = 0; r < rows; r++) {
      const normY = rect.y + ((r + 0.5) / rows) * rect.height;
      const py = clamp(Math.floor(normY * seg.height), 0, seg.height - 1);

      for (let c = 0; c < cols; c++) {
        const normX = rect.x + ((c + 0.5) / cols) * rect.width;
        const px = clamp(Math.floor(normX * seg.width), 0, seg.width - 1);

        const cellIdx = r * cols + c;
        const sampleIdx = py * seg.width + px;

        // Average a 2x2 neighborhood in the analysis image for richer clothing/skin color fidelity
        const pxRight = Math.min(seg.width - 1, px + 1);
        const pyDown = Math.min(seg.height - 1, py + 1);
        const idx0 = sampleIdx;
        const idx1 = py * seg.width + pxRight;
        const idx2 = pyDown * seg.width + px;
        const idx3 = pyDown * seg.width + pxRight;

        const conf =
          (seg.mask[idx0] + seg.mask[idx1] + seg.mask[idx2] + seg.mask[idx3]) * 0.25;

        const isFg = conf >= threshold ? 1 : 0;
        this.occupancy[cellIdx] = isFg;
        rawForegroundCount += isFg;

        if (isFg) {
          const rgba0 = idx0 * 4;
          const rgba1 = idx1 * 4;
          const rgba2 = idx2 * 4;
          const rgba3 = idx3 * 4;

          const avgR = (seg.rgba[rgba0] + seg.rgba[rgba1] + seg.rgba[rgba2] + seg.rgba[rgba3]) * 0.25;
          const avgG =
            (seg.rgba[rgba0 + 1] + seg.rgba[rgba1 + 1] + seg.rgba[rgba2 + 1] + seg.rgba[rgba3 + 1]) * 0.25;
          const avgB =
            (seg.rgba[rgba0 + 2] + seg.rgba[rgba1 + 2] + seg.rgba[rgba2 + 2] + seg.rgba[rgba3 + 2]) * 0.25;

          // Block-palette quantization + hash-based subtle variation (no diagonal striping)
          const hash = (((c * 73856093) ^ (r * 19349663)) >>> 0) % 7;
          const dither = (hash - 3) * 2.5;
          const qr = quantizeChannel(avgR + dither) / 255;
          const qg = quantizeChannel(avgG + dither) / 255;
          const qb = quantizeChannel(avgB + dither) / 255;

          const colorOffset = cellIdx * 3;
          this.gridColors[colorOffset] = qr;
          this.gridColors[colorOffset + 1] = qg;
          this.gridColors[colorOffset + 2] = qb;
        }
      }
    }

    if (rawForegroundCount < 6) {
      return {
        count: 0,
        positions: this.positions,
        scales: this.scales,
        colors: this.colors,
        personCenterX: 0.5,
        personCenterY: 0.5,
        headTopY: 0.2,
        foregroundRatio: 0,
      };
    }

    // 2. Denoise isolated single-cell speckles while preserving solid limbs & head edges
    let fgCount = 0;
    let sumCol = 0;
    let sumRow = 0;
    let minRow = rows;
    let maxRow = 0;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        let neighbors = 0;
        if (r > 0) neighbors += this.occupancy[(r - 1) * cols + c];
        if (r < rows - 1) neighbors += this.occupancy[(r + 1) * cols + c];
        if (c > 0) neighbors += this.occupancy[r * cols + (c - 1)];
        if (c < cols - 1) neighbors += this.occupancy[r * cols + (c + 1)];

        const keep = this.occupancy[idx] === 1 && neighbors >= 1 ? 1 : 0;
        this.smoothedOccupancy[idx] = keep;
        if (keep) {
          fgCount += 1;
          sumCol += c;
          sumRow += r;
          if (r < minRow) minRow = r;
          if (r > maxRow) maxRow = r;
        }
      }
    }

    if (fgCount === 0) {
      return {
        count: 0,
        positions: this.positions,
        scales: this.scales,
        colors: this.colors,
        personCenterX: 0.5,
        personCenterY: 0.5,
        headTopY: 0.2,
        foregroundRatio: 0,
      };
    }

    const personCenterX = (sumCol / fgCount + 0.5) / cols;
    const personCenterY = (sumRow / fgCount + 0.5) / rows;
    const bodySpanRows = Math.max(4, maxRow - minRow + 1);

    // Detect the natural neckline (narrowest silhouette row in upper 18%-42% of visible body)
    const neckSearchStart = minRow + Math.max(2, Math.round(bodySpanRows * 0.18));
    const neckSearchEnd = Math.min(maxRow, minRow + Math.max(4, Math.round(bodySpanRows * 0.42)));
    let headEndRow = Math.min(maxRow, minRow + Math.max(4, Math.round(bodySpanRows * 0.30)));
    let narrowestWidth = cols + 1;

    for (let r = neckSearchStart; r <= neckSearchEnd; r++) {
      let rowWidth = 0;
      for (let c = 0; c < cols; c++) {
        rowWidth += this.smoothedOccupancy[r * cols + c];
      }
      if (rowWidth > 0 && rowWidth <= narrowestWidth) {
        narrowestWidth = rowWidth;
        headEndRow = r;
      }
    }

    let headSumCol = 0;
    let headCells = 0;
    let headMinCol = cols;
    let headMaxCol = 0;

    for (let r = minRow; r <= headEndRow; r++) {
      for (let c = 0; c < cols; c++) {
        if (this.smoothedOccupancy[r * cols + c]) {
          headSumCol += c;
          headCells += 1;
          if (c < headMinCol) headMinCol = c;
          if (c > headMaxCol) headMaxCol = c;
        }
      }
    }

    const headCenterCol = headCells > 0 ? Math.round(headSumCol / headCells) : Math.round(sumCol / fgCount);
    const headWidth = Math.max(3, headMaxCol - headMinCol + 1);
    const headHeight = Math.max(3, headEndRow - minRow + 1);
    const eyeRow = minRow + Math.round(headHeight * 0.52);
    const eyeOffsetCols = Math.max(1, Math.round(headWidth * 0.2));
    const leftEyeCol = headCenterCol - eyeOffsetCols;
    const rightEyeCol = headCenterCol + eyeOffsetCols;
    const hairMaxRow = minRow + Math.max(1, Math.round(headHeight * 0.24));
    const mouthRow = minRow + Math.round(headHeight * 0.78);
    const hasFacialScale = headWidth >= 5 && headHeight >= 5;

    // 3. Distance transform for true 3D volumetric thickness (Z layers)
    const depthMap = computeSilhouetteDepthMap(this.smoothedOccupancy, cols, rows);

    // 4. Emit volumetric 3D voxels into pre-allocated buffers (normalized local grid [-0.5..0.5])
    let instanceCount = 0;
    const maxDepth = preset.maxDepthLayers;

    const pushVoxel = (
      gx: number,
      gy: number,
      gz: number,
      sx: number,
      sy: number,
      sz: number,
      r: number,
      g: number,
      b: number,
    ) => {
      if (instanceCount >= MAX_VOXEL_INSTANCES) {
        return;
      }
      const pIdx = instanceCount * 3;
      this.positions[pIdx] = gx;
      this.positions[pIdx + 1] = gy;
      this.positions[pIdx + 2] = gz;

      this.scales[pIdx] = sx;
      this.scales[pIdx + 1] = sy;
      this.scales[pIdx + 2] = sz;

      this.colors[pIdx] = r;
      this.colors[pIdx + 1] = g;
      this.colors[pIdx + 2] = b;

      instanceCount += 1;
    };

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (!this.smoothedOccupancy[idx]) {
          continue;
        }

        const colorOffset = idx * 3;
        const baseR = this.gridColors[colorOffset];
        const baseG = this.gridColors[colorOffset + 1];
        const baseB = this.gridColors[colorOffset + 2];

        const distVal = depthMap[idx];
        const isHeadRegion = r >= minRow && r <= headEndRow && Math.abs(c - headCenterCol) <= Math.ceil(headWidth * 0.6);
        const rawLayers = isHeadRegion ? Math.max(2, Math.min(maxDepth, distVal + 1)) : Math.min(maxDepth, distVal);
        const halfDepth = Math.max(1, rawLayers);

        // Normalized voxel grid coordinates centered at (0, 0, 0)
        const gx = c + 0.5 - cols * 0.5;
        const gy = rows * 0.5 - (r + 0.5);

        const isBoundary =
          r === 0 ||
          c === 0 ||
          r === rows - 1 ||
          c === cols - 1 ||
          !this.smoothedOccupancy[(r - 1) * cols + c] ||
          !this.smoothedOccupancy[(r + 1) * cols + c] ||
          !this.smoothedOccupancy[r * cols + (c - 1)] ||
          !this.smoothedOccupancy[r * cols + (c + 1)];

        const minZ = -Math.floor(halfDepth * 0.5);
        const maxZ = Math.ceil(halfDepth * 0.5);

        for (let z = minZ; z <= maxZ; z++) {
          const isFrontFace = z === maxZ;
          const isBackFace = z === minZ;

          // Skip interior hidden cubes for performance while preserving full 3D shell
          if (!isBoundary && !isFrontFace && !isBackFace) {
            continue;
          }

          let vr = baseR;
          let vg = baseG;
          let vb = baseB;
          let zOffset = z;
          let cubeScale = 0.96;

          if (isFrontFace && hasFacialScale && isHeadRegion) {
            // Minecraft-style protruding hair cap
            if (r <= hairMaxRow) {
              zOffset += 0.28;
              vr = clamp(baseR * 0.95, 0, 1);
              vg = clamp(baseG * 0.95, 0, 1);
              vb = clamp(baseB * 0.95, 0, 1);
            } else if (r === eyeRow && (c === leftEyeCol || c === rightEyeCol)) {
              // Crisp Minecraft block eyes
              const isPupil =
                (c === leftEyeCol && leftEyeCol < headCenterCol) ||
                (c === rightEyeCol && rightEyeCol > headCenterCol);
              if (isPupil) {
                vr = 0.1;
                vg = 0.14;
                vb = 0.22;
                zOffset += 0.12;
              } else {
                vr = 0.96;
                vg = 0.97;
                vb = 1.0;
              }
            } else if (
              headWidth >= 7 &&
              r === eyeRow &&
              (c === leftEyeCol - 1 || c === rightEyeCol + 1)
            ) {
              // White eye sclera flanking pupils on wider faces
              vr = 0.95;
              vg = 0.96;
              vb = 0.98;
            } else if (r === mouthRow && Math.abs(c - headCenterCol) <= 1) {
              // Subtle voxel mouth shadow
              vr = clamp(baseR * 0.72, 0, 1);
              vg = clamp(baseG * 0.64, 0, 1);
              vb = clamp(baseB * 0.62, 0, 1);
            }
          } else if (!isFrontFace) {
            // Natural depth shading on side & rear voxel layers
            const depthShade = isBackFace ? 0.72 : 0.86;
            vr = baseR * depthShade;
            vg = baseG * depthShade;
            vb = baseB * depthShade;
            cubeScale = 0.95;
          }

          pushVoxel(gx, gy, zOffset, cubeScale, cubeScale, cubeScale, vr, vg, vb);
        }
      }
    }

    return {
      count: instanceCount,
      positions: this.positions,
      scales: this.scales,
      colors: this.colors,
      personCenterX,
      personCenterY,
      headTopY: (minRow + 0.5) / rows,
      foregroundRatio: fgCount / cellCount,
    };
  }
}

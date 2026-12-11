import type { NormalizedPoint, NormalizedRect } from '../types/pixelframe';

export interface WorldFrameTransform {
  centerX: number;
  centerY: number;
  worldWidth: number;
  worldHeight: number;
  voxelSize: number;
  yawRadians: number;
  pitchRadians: number;
}

export interface CoverCropMetrics {
  /** Visible normalized X offset in source video [0..0.5) */
  offsetX: number;
  /** Visible normalized Y offset in source video [0..0.5) */
  offsetY: number;
  /** Visible normalized width fraction in source video (0..1] */
  scaleX: number;
  /** Visible normalized height fraction in source video (0..1] */
  scaleY: number;
}

/**
 * Computes how an `object-fit: cover` video maps onto a viewport of different aspect ratio.
 */
export function computeCoverCropMetrics(videoWidth: number, videoHeight: number, viewWidth: number, viewHeight: number): CoverCropMetrics {
  if (videoWidth <= 0 || videoHeight <= 0 || viewWidth <= 0 || viewHeight <= 0) {
    return { offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 };
  }

  const videoAspect = videoWidth / videoHeight;
  const viewAspect = viewWidth / viewHeight;

  if (videoAspect > viewAspect) {
    // Video is wider than viewport: sides are cropped
    const visibleFraction = viewAspect / videoAspect;
    return {
      offsetX: (1 - visibleFraction) * 0.5,
      offsetY: 0,
      scaleX: visibleFraction,
      scaleY: 1,
    };
  }

  // Video is taller than viewport: top/bottom are cropped
  const visibleFraction = videoAspect / viewAspect;
  return {
    offsetX: 0,
    offsetY: (1 - visibleFraction) * 0.5,
    scaleX: 1,
    scaleY: visibleFraction,
  };
}

export function mapVideoPointToViewport(point: NormalizedPoint, crop: CoverCropMetrics): NormalizedPoint {
  return {
    x: (point.x - crop.offsetX) / crop.scaleX,
    y: (point.y - crop.offsetY) / crop.scaleY,
    z: point.z,
  };
}

export function mapVideoRectToViewport(rect: NormalizedRect, crop: CoverCropMetrics): NormalizedRect {
  const x1 = (rect.x - crop.offsetX) / crop.scaleX;
  const y1 = (rect.y - crop.offsetY) / crop.scaleY;
  const x2 = (rect.x + rect.width - crop.offsetX) / crop.scaleX;
  const y2 = (rect.y + rect.height - crop.offsetY) / crop.scaleY;

  const clampedX1 = Math.max(0, Math.min(0.95, x1));
  const clampedY1 = Math.max(0, Math.min(0.95, y1));
  const clampedX2 = Math.max(clampedX1 + 0.05, Math.min(1, x2));
  const clampedY2 = Math.max(clampedY1 + 0.05, Math.min(1, y2));

  return {
    x: clampedX1,
    y: clampedY1,
    width: clampedX2 - clampedX1,
    height: clampedY2 - clampedY1,
  };
}

/**
 * Computes Three.js world-space dimensions at Z = 0 for a perspective camera at (0, 0, cameraZ).
 */
export function getWorldSpanAtZ0(fovDegrees: number, aspect: number, cameraZ: number): { width: number; height: number } {
  const fovRad = (fovDegrees * Math.PI) / 180;
  const height = 2 * Math.tan(fovRad * 0.5) * cameraZ;
  const width = height * Math.max(0.1, aspect);
  return { width, height };
}

/**
 * Converts a viewport-normalized rectangle [0..1] into world coordinates for positioning
 * the 3D voxel portal and avatar inside the hand-formed rectangle.
 */
export function computeWorldFrameTransform(
  viewportRect: NormalizedRect,
  gridCols: number,
  gridRows: number,
  fovDegrees: number,
  aspect: number,
  cameraZ: number,
  personCenterX = 0.5,
  personCenterY = 0.5,
): WorldFrameTransform {
  const span = getWorldSpanAtZ0(fovDegrees, aspect, cameraZ);

  const worldWidth = viewportRect.width * span.width;
  const worldHeight = viewportRect.height * span.height;
  const centerX = (viewportRect.x + viewportRect.width * 0.5 - 0.5) * span.width;
  const centerY = (0.5 - (viewportRect.y + viewportRect.height * 0.5)) * span.height;

  // Consistent cubic voxel size scaled to fit cleanly inside the framed rectangle
  const voxelSize = Math.min(worldWidth / Math.max(1, gridCols), worldHeight / Math.max(1, gridRows));

  // Gentle interactive 3D parallax driven by the person's position inside the frame
  const yawRadians = (personCenterX - 0.5) * 0.42;
  const pitchRadians = (0.5 - personCenterY) * 0.16;

  return {
    centerX,
    centerY,
    worldWidth,
    worldHeight,
    voxelSize,
    yawRadians,
    pitchRadians,
  };
}

import type { QualityPreset, QualityTier } from '../types/pixelframe';

export const MEDIAPIPE_WASM_SUBPATH = 'mediapipe/wasm';

export const MEDIAPIPE_MODELS = {
  handLandmarker:
    'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
  selfieSegmenter:
    'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
} as const;

export const QUALITY_PRESETS: Record<QualityTier, QualityPreset> = {
  low: {
    tier: 'low',
    label: 'Eco',
    gridCols: 22,
    gridRows: 30,
    analysisWidth: 160,
    analysisHeight: 120,
    maxDepthLayers: 3,
    cvIntervalMs: 50,
    dprCap: 1.25,
  },
  medium: {
    tier: 'medium',
    label: 'Balanced',
    gridCols: 30,
    gridRows: 40,
    analysisWidth: 224,
    analysisHeight: 168,
    maxDepthLayers: 4,
    cvIntervalMs: 33,
    dprCap: 1.75,
  },
  high: {
    tier: 'high',
    label: 'Ultra',
    gridCols: 38,
    gridRows: 50,
    analysisWidth: 288,
    analysisHeight: 216,
    maxDepthLayers: 5,
    cvIntervalMs: 24,
    dprCap: 2,
  },
};

export const GESTURE_CONFIG = {
  /** Minimum horizontal separation between both hands (normalized [0..1]) */
  minHandSpanX: 0.14,
  /** Minimum rectangle dimension to accept as a valid framing window */
  minFrameWidth: 0.16,
  minFrameHeight: 0.16,
  /** Maximum rectangle dimension */
  maxFrameWidth: 0.92,
  maxFrameHeight: 0.92,
  /** Consecutive frames required to lock gesture initially */
  lockFramesRequired: 4,
  /** Grace period (ms) before switching from active -> tracking_lost */
  trackingLossGraceMs: 650,
  /** Confidence threshold for person segmentation mask */
  segmentationThreshold: 0.45,
  /** Temporal EMA blend factor for segmentation mask stability */
  segmentationTemporalAlpha: 0.58,
} as const;

export const MAX_VOXEL_INSTANCES = 8192;

export function resolveWasmBasePath(baseUrl = import.meta.env.BASE_URL): string {
  const normalized = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalized}${MEDIAPIPE_WASM_SUBPATH}`;
}

export function detectDefaultQualityTier(): QualityTier {
  if (typeof navigator === 'undefined') {
    return 'medium';
  }
  const cores = navigator.hardwareConcurrency ?? 4;
  const isTouchMobile =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(pointer: coarse)').matches &&
    window.innerWidth < 768;

  if (isTouchMobile && cores <= 4) {
    return 'low';
  }
  if (cores >= 8 && !isTouchMobile) {
    return 'high';
  }
  return 'medium';
}

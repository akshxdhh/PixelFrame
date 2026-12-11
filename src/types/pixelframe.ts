export type AppPhase =
  | 'landing'
  | 'requesting_permission'
  | 'initializing'
  | 'awaiting_gesture'
  | 'active'
  | 'tracking_lost'
  | 'camera_error';

export type QualityTier = 'low' | 'medium' | 'high';

export type CameraFacing = 'user' | 'environment';

export type CameraErrorCode =
  | 'permission_denied'
  | 'not_found'
  | 'in_use'
  | 'insecure_context'
  | 'unsupported'
  | 'unknown';

export interface CameraErrorInfo {
  code: CameraErrorCode;
  title: string;
  message: string;
  canRetry: boolean;
}

export interface CameraDeviceSummary {
  deviceId: string;
  label: string;
}

export interface NormalizedPoint {
  x: number;
  y: number;
  z?: number;
}

export interface NormalizedRect {
  x: number; // left edge [0..1]
  y: number; // top edge [0..1]
  width: number; // [0..1]
  height: number; // [0..1]
}

export interface HandDetectionSummary {
  landmarks: NormalizedPoint[][];
  handedness: Array<'Left' | 'Right' | 'Unknown'>;
}

export interface GestureFrameResult {
  detected: boolean;
  confidence: number;
  rect: NormalizedRect | null;
  handCount: number;
  isLocked: boolean;
  /** Normalized corner anchor points for HUD bracket feedback */
  leftHandCenter: NormalizedPoint | null;
  rightHandCenter: NormalizedPoint | null;
}

export interface SegmentationFrame {
  width: number;
  height: number;
  /** Confidence values [0..1] where 1 = person foreground */
  mask: Float32Array;
  /** RGBA pixel data from the mirrored analysis canvas */
  rgba: Uint8ClampedArray;
}

export interface QualityPreset {
  tier: QualityTier;
  label: string;
  gridCols: number;
  gridRows: number;
  analysisWidth: number;
  analysisHeight: number;
  maxDepthLayers: number;
  cvIntervalMs: number;
  dprCap: number;
}

export interface VoxelInstanceData {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  r: number;
  g: number;
  b: number;
}

export interface VoxelBuildResult {
  count: number;
  /** Packed XYZ positions (stride 3) */
  positions: Float32Array;
  /** Packed scale XYZ (stride 3) */
  scales: Float32Array;
  /** Packed linear RGB colors (stride 3, [0..1]) */
  colors: Float32Array;
  /** Normalized center of detected person inside grid [0..1] */
  personCenterX: number;
  personCenterY: number;
  /** Approximate head top Y in normalized coords */
  headTopY: number;
  /** Approximate silhouette aspect ratio */
  foregroundRatio: number;
}

export interface PerformanceMetrics {
  fps: number;
  voxelCount: number;
  cvLatencyMs: number;
}

export type ExportArtifactKind = 'screenshot' | 'video';

export interface ExportArtifact {
  kind: ExportArtifactKind;
  url: string;
  mimeType: string;
  filename: string;
  createdAt: number;
  durationMs?: number;
  byteSize: number;
}

export interface RecordingState {
  isRecording: boolean;
  startedAt: number | null;
  elapsedMs: number;
  includeAudio: boolean;
  supported: boolean;
  error: string | null;
}

export interface AppState {
  phase: AppPhase;
  initProgress: number;
  initLabel: string;
  quality: QualityTier;
  facing: CameraFacing;
  mirrored: boolean;
  availableCameras: CameraDeviceSummary[];
  activeDeviceId: string | null;
  gesture: GestureFrameResult;
  metrics: PerformanceMetrics;
  cameraError: CameraErrorInfo | null;
  recording: RecordingState;
  exportArtifact: ExportArtifact | null;
  showGuideHints: boolean;
}

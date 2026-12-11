import type {
  AppState,
  CameraDeviceSummary,
  CameraErrorInfo,
  CameraFacing,
  ExportArtifact,
  GestureFrameResult,
  PerformanceMetrics,
  QualityTier,
} from '../types/pixelframe';
import { detectDefaultQualityTier } from '../config/constants';

export const EMPTY_GESTURE: GestureFrameResult = {
  detected: false,
  confidence: 0,
  rect: null,
  handCount: 0,
  isLocked: false,
  leftHandCenter: null,
  rightHandCenter: null,
};

export function createInitialAppState(recordingSupported = true): AppState {
  return {
    phase: 'landing',
    initProgress: 0,
    initLabel: 'Preparing PixelFrame…',
    quality: detectDefaultQualityTier(),
    facing: 'user',
    mirrored: true,
    availableCameras: [],
    activeDeviceId: null,
    gesture: EMPTY_GESTURE,
    metrics: {
      fps: 0,
      voxelCount: 0,
      cvLatencyMs: 0,
    },
    cameraError: null,
    recording: {
      isRecording: false,
      startedAt: null,
      elapsedMs: 0,
      includeAudio: true,
      supported: recordingSupported,
      error: null,
    },
    exportArtifact: null,
    showGuideHints: true,
  };
}

export type AppAction =
  | { type: 'START_REQUEST' }
  | { type: 'CAMERA_GRANTED'; cameras: CameraDeviceSummary[]; activeDeviceId: string | null }
  | { type: 'INIT_PROGRESS'; progress: number; label: string }
  | { type: 'INIT_READY' }
  | { type: 'CAMERA_ERROR'; error: CameraErrorInfo }
  | { type: 'GESTURE_UPDATE'; gesture: GestureFrameResult }
  | { type: 'TRACKING_LOST' }
  | { type: 'METRICS_UPDATE'; metrics: PerformanceMetrics }
  | { type: 'SET_QUALITY'; quality: QualityTier }
  | { type: 'SET_FACING'; facing: CameraFacing }
  | { type: 'SET_MIRRORED'; mirrored: boolean }
  | { type: 'TOGGLE_AUDIO' }
  | { type: 'RECORDING_STARTED'; startedAt: number }
  | { type: 'RECORDING_TICK'; elapsedMs: number }
  | { type: 'RECORDING_STOPPED' }
  | { type: 'RECORDING_ERROR'; message: string }
  | { type: 'SET_EXPORT_ARTIFACT'; artifact: ExportArtifact | null }
  | { type: 'DISMISS_GUIDE_HINTS' }
  | { type: 'RESET' };

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'START_REQUEST':
      return {
        ...state,
        phase: 'requesting_permission',
        cameraError: null,
        initProgress: 0.08,
        initLabel: 'Requesting camera permission…',
      };

    case 'CAMERA_GRANTED':
      return {
        ...state,
        phase: 'initializing',
        availableCameras: action.cameras,
        activeDeviceId: action.activeDeviceId,
        initProgress: 0.3,
        initLabel: 'Loading computer vision models…',
      };

    case 'INIT_PROGRESS':
      return {
        ...state,
        phase: 'initializing',
        initProgress: Math.max(0, Math.min(1, action.progress)),
        initLabel: action.label,
      };

    case 'INIT_READY':
      return {
        ...state,
        phase: 'awaiting_gesture',
        initProgress: 1,
        initLabel: 'Ready',
        gesture: EMPTY_GESTURE,
      };

    case 'CAMERA_ERROR':
      return {
        ...state,
        phase: 'camera_error',
        cameraError: action.error,
        recording: {
          ...state.recording,
          isRecording: false,
          startedAt: null,
          elapsedMs: 0,
        },
      };

    case 'GESTURE_UPDATE': {
      const nextPhase = action.gesture.isLocked
        ? 'active'
        : state.phase === 'active'
          ? 'tracking_lost'
          : state.phase;

      return {
        ...state,
        phase: nextPhase,
        gesture: action.gesture,
        showGuideHints: action.gesture.isLocked ? false : state.showGuideHints,
      };
    }

    case 'TRACKING_LOST':
      return {
        ...state,
        phase: state.phase === 'active' ? 'tracking_lost' : state.phase,
        gesture: {
          ...state.gesture,
          detected: false,
          isLocked: false,
        },
      };

    case 'METRICS_UPDATE':
      return {
        ...state,
        metrics: action.metrics,
      };

    case 'SET_QUALITY':
      return {
        ...state,
        quality: action.quality,
      };

    case 'SET_FACING':
      return {
        ...state,
        facing: action.facing,
        mirrored: action.facing === 'user',
      };

    case 'SET_MIRRORED':
      return {
        ...state,
        mirrored: action.mirrored,
      };

    case 'TOGGLE_AUDIO':
      return {
        ...state,
        recording: {
          ...state.recording,
          includeAudio: !state.recording.includeAudio,
        },
      };

    case 'RECORDING_STARTED':
      return {
        ...state,
        recording: {
          ...state.recording,
          isRecording: true,
          startedAt: action.startedAt,
          elapsedMs: 0,
          error: null,
        },
      };

    case 'RECORDING_TICK':
      return {
        ...state,
        recording: {
          ...state.recording,
          elapsedMs: action.elapsedMs,
        },
      };

    case 'RECORDING_STOPPED':
      return {
        ...state,
        recording: {
          ...state.recording,
          isRecording: false,
          startedAt: null,
        },
      };

    case 'RECORDING_ERROR':
      return {
        ...state,
        recording: {
          ...state.recording,
          isRecording: false,
          startedAt: null,
          error: action.message,
        },
      };

    case 'SET_EXPORT_ARTIFACT':
      return {
        ...state,
        exportArtifact: action.artifact,
      };

    case 'DISMISS_GUIDE_HINTS':
      return {
        ...state,
        showGuideHints: false,
      };

    case 'RESET':
      return {
        ...createInitialAppState(state.recording.supported),
        quality: state.quality,
      };

    default:
      return state;
  }
}

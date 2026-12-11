import { useCallback, useEffect, useReducer, useRef } from 'react';
import { CameraManager, mapCameraError } from '../camera/cameraManager';
import { QUALITY_PRESETS } from '../config/constants';
import { computeCoverCropMetrics, mapVideoPointToViewport, mapVideoRectToViewport } from '../engine/arPositioning';
import type { PixelFrameRenderer } from '../engine/pixelFrameRenderer';
import type { VisionEngine } from '../cv/visionEngine';
import { captureCanvasAsPngArtifact, revokeArtifactUrl } from '../export/screenshotCapture';
import { CompositeVideoRecorder, isVideoRecordingSupported } from '../export/videoRecorder';
import { appReducer, createInitialAppState, EMPTY_GESTURE } from '../state/appReducer';
import type {
  CameraFacing,
  GestureFrameResult,
  QualityTier,
  VoxelBuildResult,
} from '../types/pixelframe';
import type { Voxelizer } from '../voxel/voxelizer';

export interface PixelFrameSessionControls {
  state: ReturnType<typeof createInitialAppState>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  webglCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  hudCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  startExperience: () => Promise<void>;
  switchCamera: (deviceId?: string) => Promise<void>;
  setQuality: (quality: QualityTier) => void;
  toggleMirror: () => void;
  toggleAudio: () => void;
  captureScreenshot: () => Promise<void>;
  toggleRecording: () => Promise<void>;
  dismissArtifact: () => void;
  dismissGuideHints: () => void;
  resetExperience: () => void;
}

function drawHudOverlay(
  hudCanvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  gesture: GestureFrameResult,
): void {
  const ctx = hudCanvas.getContext('2d');
  if (!ctx) return;

  const w = hudCanvas.width;
  const h = hudCanvas.height;
  ctx.clearRect(0, 0, w, h);

  if (!video.videoWidth || !video.videoHeight) return;

  const crop = computeCoverCropMetrics(video.videoWidth, video.videoHeight, w, h);

  // Subtle hand center beacons when hands are seen before lock
  if (!gesture.isLocked && (gesture.leftHandCenter || gesture.rightHandCenter)) {
    const beacons = [gesture.leftHandCenter, gesture.rightHandCenter].filter(
      (p): p is NonNullable<typeof p> => p !== null,
    );
    ctx.save();
    for (const pt of beacons) {
      const vp = mapVideoPointToViewport(pt, crop);
      const cx = vp.x * w;
      const cy = vp.y * h;
      ctx.beginPath();
      ctx.arc(cx, cy, 10, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.stroke();
    }
    ctx.restore();
  }

  if (!gesture.isLocked || !gesture.rect) return;

  const rect = mapVideoRectToViewport(gesture.rect, crop);
  const rx = rect.x * w;
  const ry = rect.y * h;
  const rw = rect.width * w;
  const rh = rect.height * h;
  const corner = Math.max(16, Math.min(rw, rh) * 0.14);

  ctx.save();
  ctx.strokeStyle = gesture.detected ? '#38bdf8' : '#f59e0b';
  ctx.lineWidth = 3;
  ctx.lineCap = 'square';
  ctx.shadowColor = gesture.detected ? 'rgba(56, 189, 248, 0.55)' : 'rgba(245, 158, 11, 0.45)';
  ctx.shadowBlur = 12;

  ctx.beginPath();
  // Top-left
  ctx.moveTo(rx, ry + corner);
  ctx.lineTo(rx, ry);
  ctx.lineTo(rx + corner, ry);
  // Top-right
  ctx.moveTo(rx + rw - corner, ry);
  ctx.lineTo(rx + rw, ry);
  ctx.lineTo(rx + rw, ry + corner);
  // Bottom-left
  ctx.moveTo(rx, ry + rh - corner);
  ctx.lineTo(rx, ry + rh);
  ctx.lineTo(rx + corner, ry + rh);
  // Bottom-right
  ctx.moveTo(rx + rw - corner, ry + rh);
  ctx.lineTo(rx + rw, ry + rh);
  ctx.lineTo(rx + rw, ry + rh - corner);
  ctx.stroke();
  ctx.restore();
}

export function usePixelFrameSession(): PixelFrameSessionControls {
  const [state, dispatch] = useReducer(appReducer, undefined, () =>
    createInitialAppState(isVideoRecordingSupported()),
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const cameraRef = useRef<CameraManager | null>(null);
  const visionRef = useRef<VisionEngine | null>(null);
  const voxelizerRef = useRef<Voxelizer | null>(null);
  const rendererRef = useRef<PixelFrameRenderer | null>(null);
  const recorderRef = useRef<CompositeVideoRecorder | null>(null);
  const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const rafIdRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);
  const lastCvTimeRef = useRef<number>(0);
  const lastMetricsPushRef = useRef<number>(0);
  const fpsCounterRef = useRef<{ frames: number; since: number }>({ frames: 0, since: 0 });
  const latestGestureRef = useRef<GestureFrameResult>(EMPTY_GESTURE);
  const latestVoxelRef = useRef<VoxelBuildResult | null>(null);
  const lastCvLatencyRef = useRef<number>(0);
  const sessionActiveRef = useRef<boolean>(false);

  // Mirror reactive flags into refs for the 60fps animation loop
  const qualityRef = useRef<QualityTier>(state.quality);
  const mirroredRef = useRef<boolean>(state.mirrored);
  const facingRef = useRef<CameraFacing>(state.facing);
  const isRecordingRef = useRef<boolean>(state.recording.isRecording);
  const recordingStartRef = useRef<number | null>(state.recording.startedAt);
  const includeAudioRef = useRef<boolean>(state.recording.includeAudio);
  const phaseRef = useRef(state.phase);
  const exportArtifactRef = useRef(state.exportArtifact);

  useEffect(() => {
    qualityRef.current = state.quality;
    mirroredRef.current = state.mirrored;
    facingRef.current = state.facing;
    isRecordingRef.current = state.recording.isRecording;
    recordingStartRef.current = state.recording.startedAt;
    includeAudioRef.current = state.recording.includeAudio;
    phaseRef.current = state.phase;
    exportArtifactRef.current = state.exportArtifact;
  }, [
    state.quality,
    state.mirrored,
    state.facing,
    state.recording.isRecording,
    state.recording.startedAt,
    state.recording.includeAudio,
    state.phase,
    state.exportArtifact,
  ]);

  const ensureCompositeCanvas = useCallback((): HTMLCanvasElement => {
    if (!compositeCanvasRef.current) {
      compositeCanvasRef.current = document.createElement('canvas');
    }
    const video = videoRef.current;
    const canvas = compositeCanvasRef.current;
    const targetW = video?.videoWidth || 1280;
    const targetH = video?.videoHeight || 720;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    return canvas;
  }, []);

  const stopLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const teardownAll = useCallback(() => {
    sessionActiveRef.current = false;
    stopLoop();
    recorderRef.current?.dispose();
    recorderRef.current = null;
    cameraRef.current?.stop();
    visionRef.current?.dispose();
    visionRef.current = null;
    rendererRef.current?.dispose();
    rendererRef.current = null;
    voxelizerRef.current = null;
    latestGestureRef.current = EMPTY_GESTURE;
    latestVoxelRef.current = null;
  }, [stopLoop]);

  const startRenderLoop = useCallback(() => {
    stopLoop();
    lastFrameTimeRef.current = performance.now();
    fpsCounterRef.current = { frames: 0, since: performance.now() };

    const tick = (now: number) => {
      if (!sessionActiveRef.current) return;

      const dtSeconds = Math.min(0.1, Math.max(0.001, (now - lastFrameTimeRef.current) / 1000));
      lastFrameTimeRef.current = now;

      const video = videoRef.current;
      const vision = visionRef.current;
      const voxelizer = voxelizerRef.current;
      const renderer = rendererRef.current;
      const hudCanvas = hudCanvasRef.current;

      if (video && vision && voxelizer && renderer && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const preset = QUALITY_PRESETS[qualityRef.current];

        if (now - lastCvTimeRef.current >= preset.cvIntervalMs) {
          lastCvTimeRef.current = now;
          const output = vision.processFrame(video, mirroredRef.current, now);
          if (output) {
            lastCvLatencyRef.current = output.latencyMs;

            const prevGesture = latestGestureRef.current;
            latestGestureRef.current = output.gesture;

            if (output.gesture.isLocked && output.gesture.rect) {
              latestVoxelRef.current = voxelizer.build(output.segmentation, output.gesture.rect, preset);
            } else if (!output.gesture.isLocked) {
              latestVoxelRef.current = null;
            }

            // Only dispatch React state changes when lock/hand state meaningfully shifts
            if (
              prevGesture.isLocked !== output.gesture.isLocked ||
              prevGesture.detected !== output.gesture.detected ||
              prevGesture.handCount !== output.gesture.handCount
            ) {
              dispatch({ type: 'GESTURE_UPDATE', gesture: output.gesture });
            }
          }
        }

        renderer.renderFrame(
          video.videoWidth || 1280,
          video.videoHeight || 720,
          latestGestureRef.current,
          latestVoxelRef.current,
          dtSeconds,
        );

        if (hudCanvas) {
          drawHudOverlay(hudCanvas, video, latestGestureRef.current);
        }

        if (isRecordingRef.current && compositeCanvasRef.current) {
          renderer.forceRenderLastFrame();
          renderer.drawCompositeFrame(
            compositeCanvasRef.current,
            video,
            mirroredRef.current,
            latestGestureRef.current,
          );
        }
      }

      fpsCounterRef.current.frames += 1;
      if (now - lastMetricsPushRef.current >= 500) {
        const elapsedSec = Math.max(0.1, (now - fpsCounterRef.current.since) / 1000);
        const fps = Math.round(fpsCounterRef.current.frames / elapsedSec);
        fpsCounterRef.current = { frames: 0, since: now };
        lastMetricsPushRef.current = now;

        dispatch({
          type: 'METRICS_UPDATE',
          metrics: {
            fps,
            voxelCount: latestVoxelRef.current?.count ?? 0,
            cvLatencyMs: Math.round(lastCvLatencyRef.current),
          },
        });

        if (isRecordingRef.current && recordingStartRef.current !== null) {
          dispatch({
            type: 'RECORDING_TICK',
            elapsedMs: Date.now() - recordingStartRef.current,
          });
        }
      }

      rafIdRef.current = requestAnimationFrame(tick);
    };

    rafIdRef.current = requestAnimationFrame(tick);
  }, [stopLoop]);

  const startExperience = useCallback(async () => {
    const video = videoRef.current;
    const webglCanvas = webglCanvasRef.current;
    if (!video || !webglCanvas) return;

    if (phaseRef.current === 'requesting_permission' || phaseRef.current === 'initializing') {
      return;
    }

    dispatch({ type: 'START_REQUEST' });

    try {
      if (!cameraRef.current) {
        cameraRef.current = new CameraManager();
      }

      const { cameras, activeDeviceId } = await cameraRef.current.start(video, {
        facing: facingRef.current,
      });

      dispatch({ type: 'CAMERA_GRANTED', cameras, activeDeviceId });

      if (!rendererRef.current) {
        const { PixelFrameRenderer } = await import('../engine/pixelFrameRenderer');
        rendererRef.current = new PixelFrameRenderer(webglCanvas, qualityRef.current);
      } else {
        rendererRef.current.setQuality(qualityRef.current);
      }

      if (!voxelizerRef.current) {
        const { Voxelizer } = await import('../voxel/voxelizer');
        voxelizerRef.current = new Voxelizer();
      }

      if (!visionRef.current) {
        const { VisionEngine } = await import('../cv/visionEngine');
        visionRef.current = new VisionEngine(qualityRef.current);
      } else {
        visionRef.current.setQuality(qualityRef.current);
      }

      try {
        await visionRef.current.initialize((progress, label) => {
          dispatch({ type: 'INIT_PROGRESS', progress, label });
        });
      } catch (visionErr) {
        teardownAll();
        dispatch({
          type: 'CAMERA_ERROR',
          error: {
            code: 'unknown',
            title: 'Vision Engine Failed to Load',
            message:
              visionErr instanceof Error && visionErr.message
                ? `Could not initialize hand tracking and segmentation models: ${visionErr.message}`
                : 'Could not load the MediaPipe computer vision runtime. Check your network connection and retry.',
            canRetry: true,
          },
        });
        return;
      }

      sessionActiveRef.current = true;
      dispatch({ type: 'INIT_READY' });
      startRenderLoop();
    } catch (err) {
      teardownAll();
      const mapped =
        err && typeof err === 'object' && 'code' in err && 'title' in err
          ? (err as ReturnType<typeof mapCameraError>)
          : mapCameraError(err);
      dispatch({ type: 'CAMERA_ERROR', error: mapped });
    }
  }, [startRenderLoop, teardownAll]);

  const switchCamera = useCallback(async (deviceId?: string) => {
    const video = videoRef.current;
    const camera = cameraRef.current;
    if (!video || !camera) return;

    const nextFacing: CameraFacing =
      !deviceId && facingRef.current === 'user' ? 'environment' : 'user';

    try {
      const targetDeviceId =
        deviceId ??
        (state.availableCameras.length > 1
          ? state.availableCameras.find((c) => c.deviceId !== state.activeDeviceId)?.deviceId
          : undefined);

      const { cameras, activeDeviceId } = await camera.start(video, {
        facing: nextFacing,
        deviceId: targetDeviceId,
      });

      if (!deviceId) {
        dispatch({ type: 'SET_FACING', facing: nextFacing });
      }
      dispatch({ type: 'CAMERA_GRANTED', cameras, activeDeviceId });
      visionRef.current?.resetTracking();
      dispatch({ type: 'INIT_READY' });
    } catch (err) {
      dispatch({ type: 'CAMERA_ERROR', error: mapCameraError(err) });
    }
  }, [state.activeDeviceId, state.availableCameras]);

  const setQuality = useCallback((quality: QualityTier) => {
    dispatch({ type: 'SET_QUALITY', quality });
    visionRef.current?.setQuality(quality);
    rendererRef.current?.setQuality(quality);
  }, []);

  const toggleMirror = useCallback(() => {
    dispatch({ type: 'SET_MIRRORED', mirrored: !mirroredRef.current });
  }, []);

  const toggleAudio = useCallback(() => {
    dispatch({ type: 'TOGGLE_AUDIO' });
  }, []);

  const captureScreenshot = useCallback(async () => {
    const video = videoRef.current;
    const renderer = rendererRef.current;
    if (!video || !renderer) return;

    const composite = ensureCompositeCanvas();
    renderer.forceRenderLastFrame();
    renderer.drawCompositeFrame(composite, video, mirroredRef.current, latestGestureRef.current);

    const artifact = await captureCanvasAsPngArtifact(composite);
    revokeArtifactUrl(exportArtifactRef.current);
    dispatch({ type: 'SET_EXPORT_ARTIFACT', artifact });
  }, [ensureCompositeCanvas]);

  const toggleRecording = useCallback(async () => {
    if (!state.recording.supported) return;

    if (isRecordingRef.current) {
      try {
        const artifact = await recorderRef.current?.stop();
        dispatch({ type: 'RECORDING_STOPPED' });
        if (artifact) {
          revokeArtifactUrl(exportArtifactRef.current);
          dispatch({ type: 'SET_EXPORT_ARTIFACT', artifact });
        }
      } catch (err) {
        dispatch({
          type: 'RECORDING_ERROR',
          message: err instanceof Error ? err.message : 'Failed to stop recording.',
        });
      }
      return;
    }

    const video = videoRef.current;
    const renderer = rendererRef.current;
    if (!video || !renderer) return;

    try {
      const composite = ensureCompositeCanvas();
      renderer.forceRenderLastFrame();
      renderer.drawCompositeFrame(composite, video, mirroredRef.current, latestGestureRef.current);

      if (!recorderRef.current) {
        recorderRef.current = new CompositeVideoRecorder();
      }
      await recorderRef.current.start(composite, includeAudioRef.current);
      dispatch({ type: 'RECORDING_STARTED', startedAt: Date.now() });
    } catch (err) {
      dispatch({
        type: 'RECORDING_ERROR',
        message: err instanceof Error ? err.message : 'Unable to start video recording.',
      });
    }
  }, [ensureCompositeCanvas, state.recording.supported]);

  const dismissArtifact = useCallback(() => {
    revokeArtifactUrl(exportArtifactRef.current);
    dispatch({ type: 'SET_EXPORT_ARTIFACT', artifact: null });
  }, []);

  const dismissGuideHints = useCallback(() => {
    dispatch({ type: 'DISMISS_GUIDE_HINTS' });
  }, []);

  const resetExperience = useCallback(() => {
    revokeArtifactUrl(exportArtifactRef.current);
    teardownAll();
    dispatch({ type: 'RESET' });
  }, [teardownAll]);

  // Keep WebGL and HUD canvas sized to viewport container
  useEffect(() => {
    const syncSizes = () => {
      const webgl = webglCanvasRef.current;
      const hud = hudCanvasRef.current;
      const parent = webgl?.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        rendererRef.current?.resize(rect.width, rect.height);
        if (hud && (hud.width !== Math.round(rect.width) || hud.height !== Math.round(rect.height))) {
          hud.width = Math.round(rect.width);
          hud.height = Math.round(rect.height);
        }
      }
    };

    syncSizes();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSizes) : null;
    const parent = webglCanvasRef.current?.parentElement;
    if (observer && parent) {
      observer.observe(parent);
    }
    window.addEventListener('resize', syncSizes);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncSizes);
    };
  }, [state.phase]);

  // Clean shutdown on page hide/unmount
  useEffect(() => {
    return () => {
      revokeArtifactUrl(exportArtifactRef.current);
      teardownAll();
    };
  }, [teardownAll]);

  return {
    state,
    videoRef,
    webglCanvasRef,
    hudCanvasRef,
    startExperience,
    switchCamera,
    setQuality,
    toggleMirror,
    toggleAudio,
    captureScreenshot,
    toggleRecording,
    dismissArtifact,
    dismissGuideHints,
    resetExperience,
  };
}

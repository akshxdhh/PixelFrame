import { FilesetResolver } from '@mediapipe/tasks-vision';
import { QUALITY_PRESETS, resolveWasmBasePath } from '../config/constants';
import type { GestureFrameResult, QualityTier, SegmentationFrame } from '../types/pixelframe';
import { FramingGestureTracker } from './gestureRecognition';
import { HandTracker } from './handTracker';
import { PersonSegmenter } from './personSegmenter';

export interface VisionProcessOutput {
  gesture: GestureFrameResult;
  segmentation: SegmentationFrame;
  latencyMs: number;
}

export class VisionEngine {
  private readonly handTracker = new HandTracker();
  private readonly segmenter = new PersonSegmenter();
  private readonly gestureTracker = new FramingGestureTracker();
  private readonly analysisCanvas: HTMLCanvasElement;
  private readonly analysisCtx: CanvasRenderingContext2D;
  private quality: QualityTier;
  private initialized = false;

  constructor(initialQuality: QualityTier = 'medium') {
    this.quality = initialQuality;
    const preset = QUALITY_PRESETS[initialQuality];
    this.analysisCanvas = document.createElement('canvas');
    this.analysisCanvas.width = preset.analysisWidth;
    this.analysisCanvas.height = preset.analysisHeight;
    const ctx = this.analysisCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Unable to create 2D analysis canvas context.');
    }
    this.analysisCtx = ctx;
  }

  public isReady(): boolean {
    return this.initialized;
  }

  public getQuality(): QualityTier {
    return this.quality;
  }

  public setQuality(quality: QualityTier): void {
    this.quality = quality;
    const preset = QUALITY_PRESETS[quality];
    if (
      this.analysisCanvas.width !== preset.analysisWidth ||
      this.analysisCanvas.height !== preset.analysisHeight
    ) {
      this.analysisCanvas.width = preset.analysisWidth;
      this.analysisCanvas.height = preset.analysisHeight;
      this.segmenter.resetTemporalBuffer();
    }
  }

  public resetTracking(): void {
    this.gestureTracker.reset();
    this.segmenter.resetTemporalBuffer();
  }

  public async initialize(onProgress?: (progress: number, label: string) => void): Promise<void> {
    this.initialized = false;
    onProgress?.(0.35, 'Initializing MediaPipe WebAssembly runtime…');
    const fileset = await FilesetResolver.forVisionTasks(resolveWasmBasePath());

    onProgress?.(0.6, 'Loading Hand Landmarker model…');
    await this.handTracker.initialize(fileset);

    onProgress?.(0.85, 'Loading Person Segmentation model…');
    await this.segmenter.initialize(fileset);

    this.initialized = true;
    onProgress?.(1, 'Computer vision ready');
  }

  public processFrame(
    video: HTMLVideoElement,
    mirrored: boolean,
    timestampMs: number,
  ): VisionProcessOutput | null {
    if (!this.initialized || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.videoWidth === 0) {
      return null;
    }

    const start = performance.now();
    const { width, height } = this.analysisCanvas;

    this.analysisCtx.save();
    if (mirrored) {
      this.analysisCtx.translate(width, 0);
      this.analysisCtx.scale(-1, 1);
    }
    this.analysisCtx.drawImage(video, 0, 0, width, height);
    this.analysisCtx.restore();

    const hands = this.handTracker.detect(this.analysisCanvas, timestampMs);
    const gesture = this.gestureTracker.update(hands, timestampMs);
    const mask = this.segmenter.segment(this.analysisCanvas, timestampMs) ?? new Float32Array(width * height);
    const imageData = this.analysisCtx.getImageData(0, 0, width, height);

    const latencyMs = performance.now() - start;

    return {
      gesture,
      segmentation: {
        width,
        height,
        mask,
        rgba: imageData.data,
      },
      latencyMs,
    };
  }

  public dispose(): void {
    this.initialized = false;
    this.handTracker.dispose();
    this.segmenter.dispose();
    this.gestureTracker.reset();
  }
}

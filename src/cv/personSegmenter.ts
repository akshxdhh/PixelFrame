import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';
import { GESTURE_CONFIG, MEDIAPIPE_MODELS, resolveWasmBasePath } from '../config/constants';

type VisionFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;

export class PersonSegmenter {
  private segmenter: ImageSegmenter | null = null;
  private foregroundMaskIndex = 0;
  private invertSingleMask = false;
  private smoothedMask: Float32Array | null = null;
  private lastTimestampMs = -1;

  public async initialize(fileset?: VisionFileset): Promise<void> {
    this.dispose();
    const resolvedFileset = fileset ?? (await FilesetResolver.forVisionTasks(resolveWasmBasePath()));

    try {
      this.segmenter = await ImageSegmenter.createFromOptions(resolvedFileset, {
        baseOptions: {
          modelAssetPath: MEDIAPIPE_MODELS.selfieSegmenter,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    } catch {
      this.segmenter = await ImageSegmenter.createFromOptions(resolvedFileset, {
        baseOptions: {
          modelAssetPath: MEDIAPIPE_MODELS.selfieSegmenter,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    }

    const labels = this.segmenter.getLabels().map((l) => l.toLowerCase());
    const personIdx = labels.findIndex((l) => l.includes('person') || l.includes('selfie'));
    if (personIdx >= 0) {
      this.foregroundMaskIndex = personIdx;
      this.invertSingleMask = false;
    } else if (labels.length === 1 && labels[0].includes('background')) {
      this.foregroundMaskIndex = 0;
      this.invertSingleMask = true;
    } else {
      this.foregroundMaskIndex = 0;
      this.invertSingleMask = false;
    }
  }

  /**
   * Segments the current frame into a temporally smoothed Float32Array [0..1]
   * matching the source canvas dimensions. Returns null if segmenter isn't initialized.
   */
  public segment(source: HTMLCanvasElement, timestampMs: number): Float32Array | null {
    if (!this.segmenter) {
      return null;
    }

    const expectedLen = source.width * source.height;
    if (!this.smoothedMask || this.smoothedMask.length !== expectedLen) {
      this.smoothedMask = new Float32Array(expectedLen);
    }

    const safeTimestamp = Math.max(this.lastTimestampMs + 1, Math.round(timestampMs));
    this.lastTimestampMs = safeTimestamp;

    const targetBuffer = this.smoothedMask;
    const alpha = GESTURE_CONFIG.segmentationTemporalAlpha;

    this.segmenter.segmentForVideo(source, safeTimestamp, (result) => {
      const masks = result.confidenceMasks;
      if (!masks || masks.length === 0) {
        return;
      }

      const maskIndex = Math.min(this.foregroundMaskIndex, masks.length - 1);
      const raw = masks[maskIndex].getAsFloat32Array();
      const len = Math.min(raw.length, targetBuffer.length);

      for (let i = 0; i < len; i++) {
        const value = this.invertSingleMask ? 1 - raw[i] : raw[i];
        // Temporal EMA reduces edge shimmer across lighting fluctuations
        const blended = alpha * value + (1 - alpha) * targetBuffer[i];
        targetBuffer[i] = blended;
      }
    });

    return targetBuffer;
  }

  public resetTemporalBuffer(): void {
    if (this.smoothedMask) {
      this.smoothedMask.fill(0);
    }
  }

  public dispose(): void {
    if (this.segmenter) {
      this.segmenter.close();
      this.segmenter = null;
    }
    this.smoothedMask = null;
    this.lastTimestampMs = -1;
  }
}

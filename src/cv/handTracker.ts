import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { MEDIAPIPE_MODELS, resolveWasmBasePath } from '../config/constants';
import type { HandDetectionSummary } from '../types/pixelframe';

type VisionFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;

export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private lastTimestampMs = -1;

  public async initialize(fileset?: VisionFileset): Promise<void> {
    this.dispose();
    const resolvedFileset = fileset ?? (await FilesetResolver.forVisionTasks(resolveWasmBasePath()));

    try {
      this.landmarker = await HandLandmarker.createFromOptions(resolvedFileset, {
        baseOptions: {
          modelAssetPath: MEDIAPIPE_MODELS.handLandmarker,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.48,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    } catch {
      this.landmarker = await HandLandmarker.createFromOptions(resolvedFileset, {
        baseOptions: {
          modelAssetPath: MEDIAPIPE_MODELS.handLandmarker,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.48,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    }
  }

  public detect(source: HTMLCanvasElement | HTMLVideoElement, timestampMs: number): HandDetectionSummary {
    if (!this.landmarker) {
      return { landmarks: [], handedness: [] };
    }

    const safeTimestamp = Math.max(this.lastTimestampMs + 1, Math.round(timestampMs));
    this.lastTimestampMs = safeTimestamp;

    const result = this.landmarker.detectForVideo(source, safeTimestamp);
    const landmarks = (result.landmarks ?? []).map((hand) =>
      hand.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z })),
    );
    const handedness = (result.handedness ?? []).map((cats) => {
      const label = cats[0]?.categoryName;
      if (label === 'Left' || label === 'Right') {
        return label;
      }
      return 'Unknown';
    });

    return { landmarks, handedness };
  }

  public dispose(): void {
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    this.lastTimestampMs = -1;
  }
}

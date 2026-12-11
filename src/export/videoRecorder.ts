import type { ExportArtifact } from '../types/pixelframe';
import { formatTimestampForFilename } from './screenshotCapture';

const VIDEO_CODEC_CANDIDATES_AUDIO = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=h264,opus',
  'video/webm',
  'video/mp4',
] as const;

const VIDEO_CODEC_CANDIDATES_SILENT = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4',
] as const;

export function isVideoRecordingSupported(): boolean {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return false;
  }
  const testCanvas = document.createElement('canvas');
  return typeof testCanvas.captureStream === 'function';
}

export function selectSupportedVideoMimeType(withAudio: boolean): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = withAudio ? VIDEO_CODEC_CANDIDATES_AUDIO : VIDEO_CODEC_CANDIDATES_SILENT;
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export class CompositeVideoRecorder {
  private recorder: MediaRecorder | null = null;
  private canvasStream: MediaStream | null = null;
  private micStream: MediaStream | null = null;
  private chunks: BlobPart[] = [];
  private startedAt = 0;
  private mimeType = 'video/webm';

  public async start(canvas: HTMLCanvasElement, includeAudio: boolean): Promise<{ audioIncluded: boolean }> {
    if (!isVideoRecordingSupported()) {
      throw new Error('Video recording is not supported in this browser.');
    }

    this.cleanupStreams();
    this.chunks = [];

    const canvasStream = canvas.captureStream(30);
    this.canvasStream = canvasStream;

    const combinedStream = new MediaStream();
    for (const track of canvasStream.getVideoTracks()) {
      combinedStream.addTrack(track);
    }

    let audioIncluded = false;
    if (includeAudio && navigator.mediaDevices?.getUserMedia) {
      try {
        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
          },
          video: false,
        });
        this.micStream = micStream;
        for (const audioTrack of micStream.getAudioTracks()) {
          combinedStream.addTrack(audioTrack);
          audioIncluded = true;
        }
      } catch {
        // Microphone denied or unavailable: record video cleanly without failing
        audioIncluded = false;
      }
    }

    const chosenMime = selectSupportedVideoMimeType(audioIncluded);
    this.mimeType = chosenMime || 'video/webm';

    const options: MediaRecorderOptions = chosenMime
      ? { mimeType: chosenMime, videoBitsPerSecond: 4_000_000 }
      : { videoBitsPerSecond: 4_000_000 };

    const recorder = new MediaRecorder(combinedStream, options);
    this.recorder = recorder;
    this.startedAt = Date.now();

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    recorder.start(250);
    return { audioIncluded };
  }

  public async stop(): Promise<ExportArtifact> {
    const recorder = this.recorder;
    if (!recorder) {
      throw new Error('No active recording session.');
    }

    const elapsedMs = Math.max(0, Date.now() - this.startedAt);

    const artifact = await new Promise<ExportArtifact>((resolve, reject) => {
      recorder.onerror = () => {
        this.cleanupStreams();
        reject(new Error('MediaRecorder encountered an encoding error.'));
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || this.mimeType || 'video/webm';
        const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(this.chunks, { type: finalMime });
        const url = URL.createObjectURL(blob);
        const createdAt = Date.now();

        this.cleanupStreams();
        this.chunks = [];
        this.recorder = null;

        resolve({
          kind: 'video',
          url,
          mimeType: finalMime,
          filename: `pixelframe-${formatTimestampForFilename(new Date(createdAt))}.${ext}`,
          createdAt,
          durationMs: elapsedMs,
          byteSize: blob.size,
        });
      };

      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        recorder.onstop?.(new Event('stop'));
      }
    });

    return artifact;
  }

  public dispose(): void {
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        // Ignore stop errors during teardown
      }
    }
    this.recorder = null;
    this.chunks = [];
    this.cleanupStreams();
  }

  private cleanupStreams(): void {
    if (this.canvasStream) {
      for (const track of this.canvasStream.getTracks()) {
        track.stop();
      }
      this.canvasStream = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
  }
}

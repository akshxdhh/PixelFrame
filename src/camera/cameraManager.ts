import type { CameraDeviceSummary, CameraErrorInfo, CameraFacing } from '../types/pixelframe';

export function mapCameraError(err: unknown): CameraErrorInfo {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return {
      code: 'insecure_context',
      title: 'HTTPS Required for Camera',
      message:
        'Browsers require a secure HTTPS connection (or localhost) to access your camera. Open PixelFrame over HTTPS to continue.',
      canRetry: false,
    };
  }

  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      code: 'unsupported',
      title: 'Camera API Unavailable',
      message:
        'Your current browser does not support live camera capture. Please try a modern version of Chrome, Edge, Safari, or Firefox.',
      canRetry: false,
    };
  }

  const domName = err instanceof DOMException ? err.name : (err as { name?: string })?.name ?? '';

  switch (domName) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return {
        code: 'permission_denied',
        title: 'Camera Access Denied',
        message:
          'PixelFrame needs camera permission to track your hands and generate your voxel avatar. Allow camera access in your browser address bar and retry.',
        canRetry: true,
      };

    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return {
        code: 'not_found',
        title: 'No Camera Detected',
        message:
          'We could not find a connected camera device. Connect a webcam or switch to a device with a camera and retry.',
        canRetry: true,
      };

    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return {
        code: 'in_use',
        title: 'Camera Busy or Unavailable',
        message:
          'Another application or browser tab may be using your camera right now. Close other camera apps and try again.',
        canRetry: true,
      };

    default:
      return {
        code: 'unknown',
        title: 'Unable to Start Camera',
        message:
          err instanceof Error && err.message
            ? err.message
            : 'An unexpected error occurred while initializing the camera stream.',
        canRetry: true,
      };
  }
}

export interface CameraStartOptions {
  facing: CameraFacing;
  deviceId?: string | null;
}

export class CameraManager {
  private stream: MediaStream | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private initPromise: Promise<MediaStream> | null = null;

  public getStream(): MediaStream | null {
    return this.stream;
  }

  public getVideoElement(): HTMLVideoElement | null {
    return this.videoElement;
  }

  public async listCameras(): Promise<CameraDeviceSummary[]> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((device) => device.kind === 'videoinput')
      .map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || `Camera ${index + 1}`,
      }));
  }

  public async start(
    videoElement: HTMLVideoElement,
    options: CameraStartOptions,
  ): Promise<{ stream: MediaStream; cameras: CameraDeviceSummary[]; activeDeviceId: string | null }> {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      throw mapCameraError(new Error('Insecure context'));
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw mapCameraError(new Error('Unsupported'));
    }

    if (this.initPromise) {
      await this.initPromise.catch(() => undefined);
    }

    this.stop();
    this.videoElement = videoElement;

    const constraints = this.buildConstraints(options);

    const acquire = async (): Promise<MediaStream> => {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'OverconstrainedError') {
          return await navigator.mediaDevices.getUserMedia({
            video: { facingMode: options.facing },
            audio: false,
          });
        }
        throw err;
      }
    };

    try {
      this.initPromise = acquire();
      const stream = await this.initPromise;
      this.stream = stream;

      videoElement.srcObject = stream;
      videoElement.playsInline = true;
      videoElement.muted = true;

      await this.waitForVideoReady(videoElement);

      const cameras = await this.listCameras();
      const activeTrack = stream.getVideoTracks()[0];
      const activeDeviceId = activeTrack?.getSettings()?.deviceId ?? options.deviceId ?? null;

      return { stream, cameras, activeDeviceId };
    } catch (err) {
      this.stop();
      throw mapCameraError(err);
    } finally {
      this.initPromise = null;
    }
  }

  public stop(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.videoElement) {
      this.videoElement.pause();
      this.videoElement.srcObject = null;
      this.videoElement = null;
    }
  }

  private buildConstraints(options: CameraStartOptions): MediaStreamConstraints {
    const isMobile =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(pointer: coarse)').matches &&
      window.innerWidth < 768;

    const video: MediaTrackConstraints = {
      width: { ideal: isMobile ? 960 : 1280 },
      height: { ideal: isMobile ? 720 : 720 },
      frameRate: { ideal: 30, max: 60 },
    };

    if (options.deviceId) {
      video.deviceId = { exact: options.deviceId };
    } else {
      video.facingMode = { ideal: options.facing };
    }

    return { video, audio: false };
  }

  private async waitForVideoReady(video: HTMLVideoElement): Promise<void> {
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
      await video.play().catch(() => undefined);
      return;
    }

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const timeoutId = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          cleanup();
          reject(new DOMException('Camera video stream timed out before producing frames.', 'AbortError'));
        }
      }, 10_000);

      const onLoaded = () => {
        if (settled) return;
        settled = true;
        cleanup();
        void video
          .play()
          .then(() => resolve())
          .catch(() => resolve());
      };

      const onError = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new DOMException('Video element failed to play stream.', 'NotReadableError'));
      };

      const cleanup = () => {
        window.clearTimeout(timeoutId);
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('canplay', onLoaded);
        video.removeEventListener('error', onError);
      };

      video.addEventListener('loadeddata', onLoaded);
      video.addEventListener('canplay', onLoaded);
      video.addEventListener('error', onError);
    });
  }
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mapCameraError } from './cameraManager';

describe('mapCameraError', () => {
  beforeEach(() => {
    vi.stubGlobal('isSecureContext', true);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn(),
        enumerateDevices: vi.fn(),
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps NotAllowedError to permission_denied with retry allowed', () => {
    const mapped = mapCameraError(new DOMException('Denied', 'NotAllowedError'));
    expect(mapped.code).toBe('permission_denied');
    expect(mapped.canRetry).toBe(true);
  });

  it('maps NotFoundError to not_found', () => {
    const mapped = mapCameraError(new DOMException('Missing', 'NotFoundError'));
    expect(mapped.code).toBe('not_found');
    expect(mapped.canRetry).toBe(true);
  });

  it('maps NotReadableError to in_use', () => {
    const mapped = mapCameraError(new DOMException('Busy', 'NotReadableError'));
    expect(mapped.code).toBe('in_use');
    expect(mapped.canRetry).toBe(true);
  });

  it('maps insecure context when isSecureContext is false', () => {
    vi.stubGlobal('isSecureContext', false);
    const mapped = mapCameraError(new Error('Insecure'));
    expect(mapped.code).toBe('insecure_context');
    expect(mapped.canRetry).toBe(false);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { formatTimestampForFilename } from './screenshotCapture';
import { formatDuration, selectSupportedVideoMimeType } from './videoRecorder';

describe('export utilities', () => {
  it('formats durations as MM:SS', () => {
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(9500)).toBe('00:09');
    expect(formatDuration(75_000)).toBe('01:15');
  });

  it('formats filenames deterministically', () => {
    const date = new Date(2026, 11, 11, 9, 4, 7);
    expect(formatTimestampForFilename(date)).toBe('20261211-090407');
  });

  it('selects the first supported video codec from MediaRecorder', () => {
    const isTypeSupported = vi.fn((mime: string) => mime === 'video/webm;codecs=vp8,opus');
    vi.stubGlobal('MediaRecorder', { isTypeSupported });

    expect(selectSupportedVideoMimeType(true)).toBe('video/webm;codecs=vp8,opus');
    vi.unstubAllGlobals();
  });
});

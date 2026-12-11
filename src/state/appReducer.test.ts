import { describe, expect, it } from 'vitest';
import { appReducer, createInitialAppState } from './appReducer';

describe('appReducer', () => {
  it('transitions cleanly through permission -> initializing -> awaiting_gesture -> active -> tracking_lost -> reset', () => {
    let state = createInitialAppState(true);
    expect(state.phase).toBe('landing');

    state = appReducer(state, { type: 'START_REQUEST' });
    expect(state.phase).toBe('requesting_permission');

    state = appReducer(state, {
      type: 'CAMERA_GRANTED',
      cameras: [{ deviceId: 'cam-1', label: 'Front Camera' }],
      activeDeviceId: 'cam-1',
    });
    expect(state.phase).toBe('initializing');

    state = appReducer(state, { type: 'INIT_READY' });
    expect(state.phase).toBe('awaiting_gesture');

    state = appReducer(state, {
      type: 'GESTURE_UPDATE',
      gesture: {
        detected: true,
        confidence: 0.9,
        rect: { x: 0.2, y: 0.2, width: 0.5, height: 0.6 },
        handCount: 2,
        isLocked: true,
        leftHandCenter: { x: 0.2, y: 0.5 },
        rightHandCenter: { x: 0.7, y: 0.5 },
      },
    });
    expect(state.phase).toBe('active');
    expect(state.showGuideHints).toBe(false);

    state = appReducer(state, {
      type: 'GESTURE_UPDATE',
      gesture: {
        detected: false,
        confidence: 0,
        rect: null,
        handCount: 0,
        isLocked: false,
        leftHandCenter: null,
        rightHandCenter: null,
      },
    });
    expect(state.phase).toBe('tracking_lost');

    state = appReducer(state, { type: 'SET_QUALITY', quality: 'high' });
    state = appReducer(state, { type: 'RESET' });
    expect(state.phase).toBe('landing');
    expect(state.quality).toBe('high');
  });

  it('captures camera errors and stops active recording cleanly', () => {
    let state = createInitialAppState(true);
    state = appReducer(state, { type: 'RECORDING_STARTED', startedAt: 1000 });
    expect(state.recording.isRecording).toBe(true);

    state = appReducer(state, {
      type: 'CAMERA_ERROR',
      error: {
        code: 'permission_denied',
        title: 'Denied',
        message: 'Denied by user',
        canRetry: true,
      },
    });
    expect(state.phase).toBe('camera_error');
    expect(state.recording.isRecording).toBe(false);
  });
});

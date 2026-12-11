import {
  Camera,
  FlipHorizontal2,
  Mic,
  MicOff,
  RotateCcw,
  Square,
  SwitchCamera,
  Video,
} from 'lucide-react';
import { QUALITY_PRESETS } from '../config/constants';
import type { QualityTier, RecordingState } from '../types/pixelframe';
import styles from './ControlDock.module.css';

interface ControlDockProps {
  quality: QualityTier;
  mirrored: boolean;
  canSwitchCamera: boolean;
  recording: RecordingState;
  onSwitchCamera: () => void;
  onToggleMirror: () => void;
  onChangeQuality: (q: QualityTier) => void;
  onToggleAudio: () => void;
  onCaptureScreenshot: () => void;
  onToggleRecording: () => void;
  onReset: () => void;
}

export function ControlDock({
  quality,
  mirrored,
  canSwitchCamera,
  recording,
  onSwitchCamera,
  onToggleMirror,
  onChangeQuality,
  onToggleAudio,
  onCaptureScreenshot,
  onToggleRecording,
  onReset,
}: ControlDockProps) {
  return (
    <div className={styles.dockWrap}>
      <nav className={styles.dock} aria-label="AR experience controls">
        {canSwitchCamera && (
          <button
            type="button"
            className={styles.iconBtn}
            onClick={onSwitchCamera}
            title="Switch camera"
            aria-label="Switch camera"
            data-testid="switch-camera-btn"
          >
            <SwitchCamera size={17} aria-hidden="true" />
            <span className={styles.btnLabel}>Camera</span>
          </button>
        )}

        <button
          type="button"
          className={`${styles.iconBtn} ${mirrored ? styles.activeBtn : ''}`}
          onClick={onToggleMirror}
          title="Toggle mirror view"
          aria-label="Toggle mirror view"
          aria-pressed={mirrored}
          data-testid="mirror-toggle-btn"
        >
          <FlipHorizontal2 size={17} aria-hidden="true" />
          <span className={styles.btnLabel}>Mirror</span>
        </button>

        <select
          className={styles.qualitySelect}
          value={quality}
          onChange={(e) => onChangeQuality(e.target.value as QualityTier)}
          aria-label="Voxel transformation quality"
          data-testid="quality-select"
        >
          {(Object.keys(QUALITY_PRESETS) as QualityTier[]).map((tier) => (
            <option key={tier} value={tier}>
              Quality: {QUALITY_PRESETS[tier].label}
            </option>
          ))}
        </select>

        <div className={styles.divider} aria-hidden="true" />

        <button
          type="button"
          className={`${styles.iconBtn} ${recording.includeAudio ? styles.activeBtn : ''}`}
          onClick={onToggleAudio}
          disabled={!recording.supported || recording.isRecording}
          title={recording.includeAudio ? 'Microphone audio enabled' : 'Microphone audio muted'}
          aria-label="Toggle microphone audio for recording"
          aria-pressed={recording.includeAudio}
          data-testid="audio-toggle-btn"
        >
          {recording.includeAudio ? <Mic size={17} aria-hidden="true" /> : <MicOff size={17} aria-hidden="true" />}
        </button>

        <button
          type="button"
          className={`${styles.iconBtn} ${styles.captureBtn}`}
          onClick={onCaptureScreenshot}
          title="Capture PNG screenshot"
          aria-label="Capture PNG screenshot"
          data-testid="screenshot-btn"
        >
          <Camera size={17} aria-hidden="true" />
          <span className={styles.btnLabel}>Snap</span>
        </button>

        <button
          type="button"
          className={`${styles.iconBtn} ${recording.isRecording ? styles.recordBtnActive : ''}`}
          onClick={onToggleRecording}
          disabled={!recording.supported}
          title={
            recording.supported
              ? recording.isRecording
                ? 'Stop recording'
                : 'Record video clip'
              : 'Video recording unavailable in this browser'
          }
          aria-label={recording.isRecording ? 'Stop video recording' : 'Start video recording'}
          data-testid="record-btn"
        >
          {recording.isRecording ? <Square size={16} aria-hidden="true" /> : <Video size={17} aria-hidden="true" />}
          <span className={styles.btnLabel}>{recording.isRecording ? 'Stop' : 'Record'}</span>
        </button>

        <div className={styles.divider} aria-hidden="true" />

        <button
          type="button"
          className={styles.iconBtn}
          onClick={onReset}
          title="Reset experience"
          aria-label="Reset experience"
          data-testid="reset-btn"
        >
          <RotateCcw size={17} aria-hidden="true" />
          <span className={styles.btnLabel}>Reset</span>
        </button>
      </nav>

      {recording.error && (
        <div className={styles.recordingError} role="alert">
          {recording.error}
        </div>
      )}
    </div>
  );
}

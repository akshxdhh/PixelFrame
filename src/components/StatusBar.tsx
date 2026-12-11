import { formatDuration } from '../export/videoRecorder';
import type { AppPhase, GestureFrameResult, PerformanceMetrics, RecordingState } from '../types/pixelframe';
import styles from './StatusBar.module.css';

interface StatusBarProps {
  phase: AppPhase;
  gesture: GestureFrameResult;
  metrics: PerformanceMetrics;
  recording: RecordingState;
}

export function StatusBar({ phase, gesture, metrics, recording }: StatusBarProps) {
  const gestureStatusLabel =
    phase === 'active'
      ? 'Portal Locked'
      : phase === 'tracking_lost'
        ? 'Tracking Lost'
        : gesture.handCount > 0
          ? `Hands Detected (${gesture.handCount}/2)`
          : 'Searching Hands';

  const dotClass =
    phase === 'active'
      ? styles.dotLocked
      : phase === 'tracking_lost'
        ? styles.dotLost
        : styles.dotSearching;

  return (
    <header className={styles.statusBar}>
      <div className={styles.group}>
        <div className={styles.pill}>
          <span className={styles.brandText}>PixelFrame</span>
        </div>
        <div className={styles.pill} data-testid="gesture-status-pill">
          <span className={`${styles.dot} ${dotClass}`} aria-hidden="true" />
          <span>{gestureStatusLabel}</span>
        </div>
      </div>

      <div className={styles.group}>
        {recording.isRecording && (
          <div className={`${styles.pill} ${styles.recPill}`} role="status" data-testid="recording-indicator">
            <span className={styles.recDot} aria-hidden="true" />
            <span>REC {formatDuration(recording.elapsedMs)}</span>
          </div>
        )}

        <div className={`${styles.pill} ${styles.metricsPill}`} data-testid="metrics-pill">
          <span>{metrics.fps} FPS</span>
          <span aria-hidden="true">•</span>
          <span>{metrics.voxelCount} voxels</span>
        </div>
      </div>
    </header>
  );
}

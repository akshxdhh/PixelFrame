import { AlertTriangle, ArrowLeft, RotateCcw } from 'lucide-react';
import type { CameraErrorInfo } from '../types/pixelframe';
import styles from './Overlays.module.css';

interface CameraErrorScreenProps {
  error: CameraErrorInfo;
  onRetry: () => void;
  onBack: () => void;
}

export function CameraErrorScreen({ error, onRetry, onBack }: CameraErrorScreenProps) {
  return (
    <div className={styles.centerOverlay} role="alert" data-testid="camera-error-screen">
      <div className={styles.glassCard}>
        <div className={`${styles.iconRing} ${styles.errorRing}`} aria-hidden="true">
          <AlertTriangle size={26} />
        </div>
        <h2 className={styles.cardTitle}>{error.title}</h2>
        <p className={styles.cardBody}>{error.message}</p>
        <div className={styles.actionRow}>
          {error.canRetry && (
            <button type="button" className={styles.primaryBtn} onClick={onRetry} data-testid="retry-camera-btn">
              <RotateCcw size={16} aria-hidden="true" />
              <span>Try Again</span>
            </button>
          )}
          <button type="button" className={styles.secondaryBtn} onClick={onBack} data-testid="error-back-btn">
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
      </div>
    </div>
  );
}

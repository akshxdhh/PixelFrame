import { Cpu } from 'lucide-react';
import styles from './Overlays.module.css';

interface InitializationOverlayProps {
  progress: number;
  label: string;
}

export function InitializationOverlay({ progress, label }: InitializationOverlayProps) {
  const percent = Math.round(Math.max(0, Math.min(1, progress)) * 100);

  return (
    <div className={styles.centerOverlay} role="status" aria-live="polite" data-testid="init-overlay">
      <div className={styles.glassCard}>
        <div className={styles.iconRing} aria-hidden="true">
          <Cpu size={26} />
        </div>
        <h2 className={styles.cardTitle}>Initializing AR Engine</h2>
        <p className={styles.cardBody}>{label}</p>
        <div className={styles.progressTrack} aria-hidden="true">
          <div className={styles.progressFill} style={{ width: `${percent}%` }} />
        </div>
        <span className={styles.progressPercent}>{percent}%</span>
      </div>
    </div>
  );
}

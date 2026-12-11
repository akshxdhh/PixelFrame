import { Camera } from 'lucide-react';
import styles from './Overlays.module.css';

interface PermissionModalProps {
  onCancel: () => void;
}

export function PermissionModal({ onCancel }: PermissionModalProps) {
  return (
    <div className={styles.centerOverlay} role="dialog" aria-modal="true" data-testid="permission-screen">
      <div className={styles.glassCard}>
        <div className={styles.iconRing} aria-hidden="true">
          <Camera size={26} />
        </div>
        <h2 className={styles.cardTitle}>Allow Camera Access</h2>
        <p className={styles.cardBody}>
          Approve the browser camera prompt to track your hands and generate your 3D voxel avatar
          locally on this device.
        </p>
        <div className={styles.actionRow}>
          <button type="button" className={styles.secondaryBtn} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

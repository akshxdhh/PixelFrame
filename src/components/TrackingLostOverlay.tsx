import { ScanSearch } from 'lucide-react';
import styles from './Overlays.module.css';

export function TrackingLostOverlay() {
  return (
    <div className={styles.trackingLostPill} role="status" aria-live="polite" data-testid="tracking-lost">
      <ScanSearch size={16} aria-hidden="true" />
      <span>Framing lost — raise both hands to re-open your voxel portal</span>
    </div>
  );
}

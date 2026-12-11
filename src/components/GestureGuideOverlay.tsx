import { X } from 'lucide-react';
import styles from './Overlays.module.css';

interface GestureGuideOverlayProps {
  handCount: number;
  onDismiss: () => void;
}

export function GestureGuideOverlay({ handCount, onDismiss }: GestureGuideOverlayProps) {
  const statusHint =
    handCount === 0
      ? 'Raise both hands to frame your head and shoulders.'
      : handCount === 1
        ? '1 hand detected — bring your second hand up to complete the rectangle.'
        : 'Hold both hands steady in a framing rectangle…';

  return (
    <aside className={styles.floatingHint} aria-live="polite" data-testid="gesture-guide">
      <div className={styles.gestureDiagram} aria-hidden="true">
        <svg width="38" height="28" viewBox="0 0 38 28" fill="none">
          <path d="M2 10V2H10" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="square" />
          <path d="M28 2H36V10" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="square" />
          <path d="M2 18V26H10" stroke="#34D399" strokeWidth="2.5" strokeLinecap="square" />
          <path d="M28 26H36V18" stroke="#34D399" strokeWidth="2.5" strokeLinecap="square" />
          <rect x="14" y="8" width="10" height="12" rx="1" fill="rgba(56,189,248,0.45)" />
        </svg>
      </div>
      <div className={styles.hintTextWrap}>
        <h2 className={styles.hintTitle}>Form a Frame With Your Hands</h2>
        <p className={styles.hintDesc}>{statusHint}</p>
      </div>
      <button
        type="button"
        className={styles.dismissBtn}
        onClick={onDismiss}
        aria-label="Hide gesture guide"
      >
        <X size={16} />
      </button>
    </aside>
  );
}

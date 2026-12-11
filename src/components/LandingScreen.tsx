import { Camera, ShieldCheck, Sparkles } from 'lucide-react';
import styles from './LandingScreen.module.css';

interface LandingScreenProps {
  onStart: () => void;
}

export function LandingScreen({ onStart }: LandingScreenProps) {
  return (
    <main className={styles.screen} data-testid="landing-screen">
      <section className={styles.card} aria-labelledby="pixelframe-title">
        <div className={styles.badge}>
          <Sparkles size={14} aria-hidden="true" />
          <span>Live Browser AR Voxel Portal</span>
        </div>

        <div className={styles.voxelMark} aria-hidden="true">
          <svg width="38" height="38" viewBox="0 0 64 64" fill="none">
            <path d="M10 22V10H22M42 10H54V22M10 42V54H22M42 54H54V42" stroke="#38BDF8" strokeWidth="5" />
            <rect x="20" y="18" width="24" height="18" fill="#E8B994" />
            <rect x="20" y="18" width="24" height="6" fill="#3B271C" />
            <rect x="24" y="26" width="5" height="4" fill="#FFFFFF" />
            <rect x="26" y="26" width="3" height="4" fill="#0F172A" />
            <rect x="35" y="26" width="5" height="4" fill="#FFFFFF" />
            <rect x="35" y="26" width="3" height="4" fill="#0F172A" />
            <rect x="22" y="36" width="20" height="10" fill="#0EA5E9" />
          </svg>
        </div>

        <h1 id="pixelframe-title" className={styles.title}>
          PixelFrame
        </h1>
        <p className={styles.subtitle}>
          Frame yourself with both hands to open a live 3D voxel portal and transform into a
          Minecraft-inspired character in real time.
        </p>

        <div className={styles.stepsGrid}>
          <div className={styles.stepItem}>
            <span className={styles.stepIndex}>01 / CAMERA</span>
            <span className={styles.stepText}>Enable your webcam or front mobile camera.</span>
          </div>
          <div className={styles.stepItem}>
            <span className={styles.stepIndex}>02 / FRAME</span>
            <span className={styles.stepText}>Raise both hands to form a rectangular window.</span>
          </div>
          <div className={styles.stepItem}>
            <span className={styles.stepIndex}>03 / CAPTURE</span>
            <span className={styles.stepText}>Export PNG snapshots or live video clips.</span>
          </div>
        </div>

        <button
          type="button"
          className={styles.ctaButton}
          onClick={onStart}
          data-testid="start-experience-btn"
        >
          <Camera size={19} aria-hidden="true" />
          <span>Start Experience</span>
        </button>

        <p className={styles.privacyNote}>
          <ShieldCheck size={13} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} aria-hidden="true" />
          100% local in-browser processing — video never leaves your device.
        </p>
      </section>
    </main>
  );
}

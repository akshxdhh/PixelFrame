import styles from './ARViewport.module.css';

interface ARViewportProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  webglCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  hudCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  mirrored: boolean;
}

export function ARViewport({ videoRef, webglCanvasRef, hudCanvasRef, mirrored }: ARViewportProps) {
  return (
    <div className={styles.viewport} data-testid="ar-viewport">
      <video
        ref={videoRef}
        className={`${styles.videoFeed} ${mirrored ? styles.mirrored : ''}`}
        playsInline
        muted
        autoPlay
      />
      <canvas ref={webglCanvasRef} className={styles.webglLayer} data-testid="webgl-canvas" />
      <canvas ref={hudCanvasRef} className={styles.hudLayer} data-testid="hud-canvas" />
      <div className={styles.vignette} aria-hidden="true" />
    </div>
  );
}

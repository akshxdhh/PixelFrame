import { Download, X } from 'lucide-react';
import { formatDuration } from '../export/videoRecorder';
import type { ExportArtifact } from '../types/pixelframe';
import styles from './Overlays.module.css';

interface ExportPreviewModalProps {
  artifact: ExportArtifact;
  onDownload: (artifact: ExportArtifact) => void;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function ExportPreviewModal({ artifact, onDownload, onClose }: ExportPreviewModalProps) {
  return (
    <div className={styles.centerOverlay} role="dialog" aria-modal="true" data-testid="export-preview-modal">
      <div className={styles.modalCard}>
        <div className={styles.modalHeader}>
          <h2 className={styles.modalTitle}>
            {artifact.kind === 'screenshot' ? 'Captured Snapshot' : 'Recorded Clip'}
          </h2>
          <button type="button" className={styles.dismissBtn} onClick={onClose} aria-label="Close preview">
            <X size={18} />
          </button>
        </div>

        {artifact.kind === 'screenshot' ? (
          <img src={artifact.url} alt="PixelFrame AR snapshot" className={styles.previewMedia} />
        ) : (
          <video src={artifact.url} controls autoPlay loop playsInline className={styles.previewMedia} />
        )}

        <div className={styles.metaRow}>
          <span>{artifact.filename}</span>
          <span>
            {artifact.durationMs !== undefined ? `${formatDuration(artifact.durationMs)} • ` : ''}
            {formatBytes(artifact.byteSize)}
          </span>
        </div>

        <div className={styles.actionRow}>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => onDownload(artifact)}
            data-testid="download-artifact-btn"
          >
            <Download size={16} aria-hidden="true" />
            <span>Download {artifact.kind === 'screenshot' ? 'PNG' : 'Video'}</span>
          </button>
          <button type="button" className={styles.secondaryBtn} onClick={onClose} data-testid="close-export-btn">
            Continue AR
          </button>
        </div>
      </div>
    </div>
  );
}

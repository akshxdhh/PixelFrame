import type { ExportArtifact } from '../types/pixelframe';

export function formatTimestampForFilename(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

export async function captureCanvasAsPngArtifact(canvas: HTMLCanvasElement): Promise<ExportArtifact> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) {
        resolve(result);
      } else {
        reject(new Error('Failed to encode screenshot PNG from canvas.'));
      }
    }, 'image/png');
  });

  const url = URL.createObjectURL(blob);
  const createdAt = Date.now();
  return {
    kind: 'screenshot',
    url,
    mimeType: 'image/png',
    filename: `pixelframe-${formatTimestampForFilename(new Date(createdAt))}.png`,
    createdAt,
    byteSize: blob.size,
  };
}

export function triggerArtifactDownload(artifact: ExportArtifact): void {
  const anchor = document.createElement('a');
  anchor.href = artifact.url;
  anchor.download = artifact.filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export function revokeArtifactUrl(artifact: ExportArtifact | null): void {
  if (artifact?.url && artifact.url.startsWith('blob:')) {
    URL.revokeObjectURL(artifact.url);
  }
}

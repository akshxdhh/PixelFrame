import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const sourceDir = resolve(rootDir, 'node_modules/@mediapipe/tasks-vision/wasm');
const targetDir = resolve(rootDir, 'public/mediapipe/wasm');

if (existsSync(sourceDir)) {
  mkdirSync(targetDir, { recursive: true });
  cpSync(sourceDir, targetDir, { recursive: true, force: true });
  console.log('[sync-mediapipe] Synced MediaPipe WASM files to public/mediapipe/wasm');
} else {
  console.warn('[sync-mediapipe] MediaPipe WASM source directory not found; skipping.');
}

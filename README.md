# PixelFrame

**PixelFrame** is a real-time browser-based augmented reality (AR) experience that transforms your live camera appearance into a Minecraft-inspired 3D voxel avatar inside a rectangular portal framed by your hands.

All computer vision, person segmentation, 3D voxelization, rendering, and media recording run 100% locally in your browser with no backend required.

---

## Features

- **Live Camera Management**: Front-facing default camera, mobile/desktop adaptive constraints, camera switching, horizontal mirror toggle, graceful permission/device error handling, and full track cleanup on reset/exit.
- **Dual-Hand Framing Gesture Recognition**: Powered by MediaPipe `HandLandmarker` (21 landmarks per hand), detecting two-hand rectangular framing gestures with multi-frame lock hysteresis, grace-period resilience against brief occlusions, and One-Euro adaptive coordinate smoothing.
- **Real-Time Person Segmentation**: Powered by MediaPipe `ImageSegmenter` (`selfie_segmenter`) with temporal EMA smoothing on downsampled analysis frames to reduce edge flickering across varying lighting conditions.
- **Volumetric 3D Voxel Transformation Engine**: Converts the segmented silhouette and live clothing/skin colors into a multi-layer 3D Minecraft-inspired block character using a 2D silhouette distance transform, neckline detection, voxelized facial/hair features, three-point lighting, and a single pre-allocated `THREE.InstancedMesh` draw call.
- **AR Portal Framing**: Aligns the 3D voxel portal with the viewport-cropped (`object-fit: cover`) video feed via Three.js perspective projection and WebGL scissor clipping.
- **Quality Presets**: Instant switching between **Eco** (`22×30`), **Balanced** (`30×40`), and **Ultra** (`38×50`) voxel grids and CV intervals.
- **Media Export**:
  - **PNG Screenshot**: Composites the live camera feed, 3D WebGL voxel portal, and viewfinder brackets into a downloadable PNG.
  - **Video Recording**: Records the combined AR scene using `MediaRecorder` (`captureStream(30)`) with optional microphone audio mixing, live duration counter, codec auto-selection, preview playback, and download.

---

## Technology Stack

- **UI & State**: React 19, TypeScript, CSS Modules
- **Build Tooling**: Vite 8
- **3D Rendering**: Three.js (`WebGLRenderer`, `InstancedMesh`, procedural block textures)
- **Computer Vision**: `@mediapipe/tasks-vision` (`HandLandmarker`, `ImageSegmenter`)
- **Testing**: Vitest, Testing Library, jsdom, Playwright
- **CI/CD**: GitHub Actions + GitHub Pages

---

## Local Installation & Commands

### Prerequisites

- Node.js 20+ (tested on Node 24)
- npm 10+

### Setup

```bash
npm install
```

`postinstall` automatically runs `node scripts/sync-mediapipe.mjs` to copy the MediaPipe WebAssembly runtime into `public/mediapipe/wasm/`.

### Development

```bash
npm run dev
```

### Verification & Testing

```bash
# TypeScript validation
npm run typecheck

# ESLint
npm run lint

# Unit & component tests (Vitest)
npm run test

# Full verification (typecheck + lint + test + production build)
npm run verify

# End-to-end browser tests (Playwright)
npm run test:e2e
```

### Production Build

```bash
npm run build
npm run preview
```

For GitHub Pages builds, `vite.config.ts` automatically sets `base` to `/<repo-name>/` when `GITHUB_REPOSITORY` is present, or you can override it with `VITE_BASE_PATH=/your-subpath/ npm run build`.

---

## Deployment (GitHub Pages)

The workflow at `.github/workflows/deploy.yml` runs on every push to `main` or `master`:

1. Runs `npm run typecheck`, `npm run lint`, and `npm run test`.
2. Builds `dist/` with the repository's `GITHUB_REPOSITORY` base path.
3. Uploads the Pages artifact and deploys using `actions/deploy-pages@v4`.

In your GitHub repository settings, ensure **Settings → Pages → Source** is set to **GitHub Actions**.

---

## Browser & Camera Requirements

- Modern Chromium (Chrome / Edge), Safari, or Firefox with WebGL and `getUserMedia` support.
- Camera access requires **HTTPS** (provided automatically by GitHub Pages) or `localhost` / `127.0.0.1`.
- Video recording requires `MediaRecorder` and `HTMLCanvasElement.captureStream()` support (Chrome, Edge, Firefox; Safari support varies by version/codec).
- Initial startup downloads MediaPipe model weights (`hand_landmarker.task` ~7.8 MB and `selfie_segmenter.tflite` ~250 KB) from Google's MediaPipe CDN over HTTPS.

---

## Known Limitations

- **Single-person framing**: Designed primarily for one person centered inside the two-hand rectangular frame.
- **Lighting & extreme poses**: Very low light, heavy backlighting, or fast motion blur can degrade MediaPipe hand landmark confidence and silhouette edges.
- **Safari / iOS MediaRecorder quirks**: Some iOS Safari versions do not support `video/webm` in `MediaRecorder` and may fall back to MP4 or disable recording when unsupported.
- **Physical hardware testing**: Automated CI and browser verification use synthetic streams and mocked camera inputs; live webcam tracking quality depends on real lighting and camera hardware.

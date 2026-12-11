# PixelFrame

**PixelFrame** is a local CLI augmented reality desktop application. Run it from your terminal to open a clean camera window—raise both hands to form a rectangular frame, and see yourself transformed in real time into a 3D Minecraft-inspired voxel avatar inside that frame.

No web server, no browser, no cluttered UI buttons.

---

## Requirements

- **Python**: `3.10`, `3.11`, or `3.12` (MediaPipe wheels require Python `< 3.13`)
- **Webcam**: Built-in or USB camera
- **OS**: Windows, macOS, or Linux (OpenGL 3.3 GPU recommended; falls back to CPU automatically)

---

## Download & Install

### 1. Clone the repository

```bash
git clone https://github.com/akshxdhh/PixelFrame.git
cd PixelFrame
```

### 2. Create a virtual environment & install

**Option A — Using `uv` (recommended, handles Python 3.12 automatically):**

```bash
uv venv --python 3.12
# Windows:
.venv\Scripts\activate
# macOS / Linux:
source .venv/bin/activate

uv pip install -e .
```

**Option B — Using standard `pip` (with Python 3.10–3.12):**

```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS / Linux:
source .venv/bin/activate

pip install -e .
```

---

## How to Use

Start PixelFrame from your terminal:

```bash
pixelframe
```

*(Or run directly as a module: `python -m pixelframe`)*

1. On first run, PixelFrame downloads the three MediaPipe models (`hand_landmarker.task`, `selfie_segmenter.tflite`, `blaze_face_short_range.tflite`) into `~/.cache/pixelframe/models`.
2. A clean camera window opens immediately.
3. **Raise both hands** to frame your face and upper body—your framed region transforms into a 3D voxel avatar in real time.

### Keyboard Controls

- **`q`** or **`ESC`** (or close the window): Quit
- **`s`**: Save a PNG snapshot into `./captures/`

### Optional CLI Flags

```bash
pixelframe --camera 0        # Choose camera index (default: 0)
pixelframe --voxel-size 14   # Block size in pixels (default: 14)
pixelframe --width 1280 --height 720
pixelframe --no-mirror       # Disable horizontal mirroring
```

---

## Tech Stack

- **Language / CLI**: Python 3.12 (`argparse`, `setuptools`)
- **Camera & Window**: OpenCV (`opencv-python`)
- **Hand, Face & Segmentation**: MediaPipe Tasks (`HandLandmarker`, `ImageSegmenter`, `FaceDetector`)
- **3D Voxel Rendering**: ModernGL GPU instanced 3D cubes (`moderngl`) + NumPy (`numpy`), with automatic OpenCV CPU fallback

---

## Development & Tests

```bash
pip install -e ".[dev]"
ruff check src tests
pytest -v
```

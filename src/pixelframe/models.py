from __future__ import annotations

import os
import urllib.request
from dataclasses import dataclass
from pathlib import Path

MODEL_URLS: dict[str, str] = {
    "hand_landmarker.task": (
        "https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
        "hand_landmarker/float16/1/hand_landmarker.task"
    ),
    "selfie_segmenter.tflite": (
        "https://storage.googleapis.com/mediapipe-models/image_segmenter/"
        "selfie_segmenter/float16/latest/selfie_segmenter.tflite"
    ),
    "blaze_face_short_range.tflite": (
        "https://storage.googleapis.com/mediapipe-models/face_detector/"
        "blaze_face_short_range/float16/1/blaze_face_short_range.tflite"
    ),
}


@dataclass(frozen=True)
class ModelPaths:
    hand_landmarker: Path
    selfie_segmenter: Path
    face_detector: Path


def default_cache_dir() -> Path:
    env_dir = os.environ.get("PIXELFRAME_MODEL_DIR")
    if env_dir:
        return Path(env_dir)
    return Path.home() / ".cache" / "pixelframe" / "models"


def ensure_models(cache_dir: Path | None = None) -> ModelPaths:
    """Download MediaPipe models once into the local cache directory if missing."""
    target_dir = cache_dir or default_cache_dir()
    target_dir.mkdir(parents=True, exist_ok=True)

    for filename, url in MODEL_URLS.items():
        dest = target_dir / filename
        if dest.exists() and dest.stat().st_size > 0:
            continue

        print(f"Downloading {filename}...", flush=True)
        tmp_path = dest.with_suffix(dest.suffix + ".part")
        try:
            urllib.request.urlretrieve(url, tmp_path)
            tmp_path.replace(dest)
        except Exception:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
            raise

    return ModelPaths(
        hand_landmarker=target_dir / "hand_landmarker.task",
        selfie_segmenter=target_dir / "selfie_segmenter.tflite",
        face_detector=target_dir / "blaze_face_short_range.tflite",
    )

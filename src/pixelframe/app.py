from __future__ import annotations

import os
import time
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np

from pixelframe.models import ensure_models
from pixelframe.renderer import VoxelRenderer
from pixelframe.vision import VisionPipeline
from pixelframe.voxelizer import build_voxel_frame

WINDOW_TITLE = "PixelFrame"


def _open_camera(camera_index: int, width: int, height: int) -> cv2.VideoCapture:
    if os.name == "nt":
        cap = cv2.VideoCapture(camera_index, cv2.CAP_DSHOW)
        if cap.isOpened():
            cap.set(cv2.CAP_PROP_FRAME_WIDTH, float(width))
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, float(height))
            return cap
        cap.release()

    cap = cv2.VideoCapture(camera_index)
    if cap.isOpened():
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, float(width))
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, float(height))
    return cap


def run_app(
    camera_index: int = 0,
    width: int = 1280,
    height: int = 720,
    voxel_size: int = 14,
    mirror: bool = True,
) -> int:
    print("Preparing PixelFrame models...", flush=True)
    model_paths = ensure_models()

    print(f"Opening camera {camera_index}...", flush=True)
    cap = _open_camera(camera_index, width, height)
    if not cap.isOpened():
        print(f"Error: Could not open camera {camera_index}.", flush=True)
        return 1

    ok, first_frame = cap.read()
    if not ok or first_frame is None:
        cap.release()
        print("Error: Camera opened but returned no frames.", flush=True)
        return 1

    frame_h, frame_w = first_frame.shape[:2]
    pipeline = VisionPipeline(model_paths)
    renderer = VoxelRenderer(frame_w, frame_h)

    cv2.namedWindow(WINDOW_TITLE, cv2.WINDOW_NORMAL)
    cv2.resizeWindow(WINDOW_TITLE, frame_w, frame_h)

    backend_label = "GPU (ModernGL)" if renderer.using_gpu else "CPU"
    print(
        f"PixelFrame running [{frame_w}x{frame_h}, {backend_label}]. "
        "Raise both hands to frame yourself. Keys: [s] snapshot, [q/ESC] quit.",
        flush=True,
    )

    t0 = time.perf_counter()
    try:
        while True:
            ok, frame = cap.read()
            if not ok or frame is None:
                break

            if mirror:
                frame = cv2.flip(frame, 1)

            ts_ms = (time.perf_counter() - t0) * 1000.0
            vision_res = pipeline.process_bgr(frame, ts_ms)

            output: np.ndarray = frame
            if vision_res.gesture.is_locked and vision_res.gesture.rect is not None:
                voxel_grid = build_voxel_frame(
                    frame_bgr=frame,
                    person_mask=vision_res.person_mask,
                    rect=vision_res.gesture.rect,
                    face=vision_res.face,
                    target_voxel_px=voxel_size,
                )
                if voxel_grid is not None:
                    output = renderer.composite(
                        frame,
                        voxel_grid,
                        active=vision_res.gesture.detected,
                    )

            cv2.imshow(WINDOW_TITLE, output)
            key = cv2.waitKey(1) & 0xFF
            if key in (27, ord("q"), ord("Q")):
                break
            if key in (ord("s"), ord("S")):
                captures_dir = Path("captures")
                captures_dir.mkdir(exist_ok=True)
                stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
                out_path = captures_dir / f"pixelframe-{stamp}.png"
                cv2.imwrite(str(out_path), output)
                print(f"Saved snapshot: {out_path}", flush=True)

            if cv2.getWindowProperty(WINDOW_TITLE, cv2.WND_PROP_VISIBLE) < 1:
                break
    finally:
        cap.release()
        pipeline.close()
        renderer.close()
        cv2.destroyAllWindows()

    return 0

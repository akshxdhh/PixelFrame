import numpy as np

from pixelframe.gesture import Point2D
from pixelframe.smoothing import NormalizedRect
from pixelframe.vision import FaceKeypoints
from pixelframe.voxelizer import build_voxel_frame, compute_silhouette_depth


def test_silhouette_depth_increases_in_core() -> None:
    occ = np.zeros((5, 5), dtype=np.uint8)
    occ[1:4, 1:4] = 1
    depth = compute_silhouette_depth(occ)
    assert depth[1, 1] == 1
    assert depth[2, 2] == 2
    assert depth[0, 0] == 0


def test_build_voxel_frame_preserves_square_aspect_and_depth() -> None:
    frame = np.full((360, 640, 3), (40, 40, 40), dtype=np.uint8)
    mask = np.zeros((180, 320), dtype=np.float32)

    # Paint a person silhouette inside the middle of the frame
    frame[60:160, 260:380] = (148, 185, 232)  # BGR skin tone
    frame[160:340, 210:430] = (220, 140, 30)  # BGR blue shirt
    mask[30:170, 105:215] = 0.95

    rect = NormalizedRect(x=0.25, y=0.1, width=0.5, height=0.8)
    face = FaceKeypoints(
        left_eye=Point2D(0.46, 0.28),
        right_eye=Point2D(0.54, 0.28),
        mouth=Point2D(0.50, 0.36),
    )

    out = build_voxel_frame(frame, mask, rect, face=face, target_voxel_px=12)
    assert out is not None
    assert out.instances.shape[0] > 100
    assert out.instances.shape[1] == 7
    assert out.backdrop_bgr.shape[:2] == (out.rect_px[3], out.rect_px[2])
    # Multiple Z depth layers emitted
    z_vals = out.instances[:, 2]
    assert float(z_vals.max() - z_vals.min()) > float(out.voxel_px)

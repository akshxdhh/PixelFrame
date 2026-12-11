import numpy as np

from pixelframe.renderer import VoxelRenderer
from pixelframe.smoothing import NormalizedRect
from pixelframe.voxelizer import build_voxel_frame


def test_renderer_composites_frame_without_errors() -> None:
    w, h = 640, 360
    frame = np.full((h, w, 3), (20, 30, 40), dtype=np.uint8)
    mask = np.zeros((h // 2, w // 2), dtype=np.float32)
    mask[30:150, 110:210] = 0.95
    frame[60:300, 220:420] = (150, 180, 220)

    voxel_grid = build_voxel_frame(
        frame, mask, NormalizedRect(0.25, 0.1, 0.5, 0.8), target_voxel_px=14
    )
    assert voxel_grid is not None

    renderer = VoxelRenderer(w, h)
    try:
        out = renderer.composite(frame, voxel_grid, active=True)
        assert out.shape == frame.shape
        assert out.dtype == np.uint8
        # Framed region was transformed
        rx, ry, rw, rh = voxel_grid.rect_px
        cropped_out = out[ry : ry + rh, rx : rx + rw]
        cropped_in = frame[ry : ry + rh, rx : rx + rw]
        assert not np.array_equal(cropped_out, cropped_in)
    finally:
        renderer.close()

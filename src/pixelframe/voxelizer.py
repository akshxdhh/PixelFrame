from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from pixelframe.smoothing import NormalizedRect
from pixelframe.vision import FaceKeypoints


@dataclass
class VoxelGridOutput:
    """1:1 pixel-aligned 3D voxel instances and blocky background for the framed portal."""

    rect_px: tuple[int, int, int, int]  # (rx, ry, rw, rh)
    voxel_px: int
    cols: int
    rows: int
    backdrop_bgr: np.ndarray  # (rh, rw, 3) uint8 pixelated background
    instances: np.ndarray  # float32 (N, 7): [world_x, world_y, world_z, size, r, g, b]


def compute_silhouette_depth(occupancy: np.ndarray) -> np.ndarray:
    """Fast 2-pass chamfer distance transform returning integer depth layers per cell."""
    rows, cols = occupancy.shape
    dist = np.zeros((rows, cols), dtype=np.int32)
    max_val = 250

    for r in range(rows):
        for c in range(cols):
            if occupancy[r, c] == 0:
                continue
            if r == 0 or c == 0 or r == rows - 1 or c == cols - 1:
                dist[r, c] = 1
            else:
                dist[r, c] = min(max_val, min(int(dist[r - 1, c]), int(dist[r, c - 1])) + 1)

    for r in range(rows - 2, -1, -1):
        for c in range(cols - 2, -1, -1):
            if dist[r, c] == 0:
                continue
            dist[r, c] = min(int(dist[r, c]), min(int(dist[r + 1, c]), int(dist[r, c + 1])) + 1)

    return dist


def build_voxel_frame(
    frame_bgr: np.ndarray,
    person_mask: np.ndarray,
    rect: NormalizedRect,
    face: FaceKeypoints | None = None,
    target_voxel_px: int = 14,
    mask_threshold: float = 0.45,
    max_depth_layers: int = 4,
) -> VoxelGridOutput | None:
    """Builds 1:1 spatially aligned 3D voxel cubes for the person inside `rect`."""
    frame_h, frame_w = frame_bgr.shape[:2]
    rx = max(0, min(frame_w - 16, int(round(rect.x * frame_w))))
    ry = max(0, min(frame_h - 16, int(round(rect.y * frame_h))))
    rw = max(16, min(frame_w - rx, int(round(rect.width * frame_w))))
    rh = max(16, min(frame_h - ry, int(round(rect.height * frame_h))))

    voxel_px = max(8, min(target_voxel_px, min(rw, rh) // 8))
    cols = max(4, rw // voxel_px)
    rows = max(4, rh // voxel_px)
    snapped_w = cols * voxel_px
    snapped_h = rows * voxel_px

    crop_bgr = frame_bgr[ry : ry + snapped_h, rx : rx + snapped_w]
    if crop_bgr.size == 0:
        return None

    # Downsample camera crop into exact (rows, cols) cell colors
    grid_bgr = cv2.resize(crop_bgr, (cols, rows), interpolation=cv2.INTER_AREA)

    # Pixelated Minecraft-world background inside the hand frame (dimmed for contrast)
    bg_small = (grid_bgr.astype(np.float32) * 0.58).clip(0, 255).astype(np.uint8)
    backdrop_bgr = cv2.resize(bg_small, (snapped_w, snapped_h), interpolation=cv2.INTER_NEAREST)

    # Sample segmentation mask over the exact same normalized crop
    mask_h, mask_w = person_mask.shape[:2]
    mx1 = max(0, min(mask_w - 1, int(round((rx / frame_w) * mask_w))))
    my1 = max(0, min(mask_h - 1, int(round((ry / frame_h) * mask_h))))
    mx2 = max(mx1 + 1, min(mask_w, int(round(((rx + snapped_w) / frame_w) * mask_w))))
    my2 = max(my1 + 1, min(mask_h, int(round(((ry + snapped_h) / frame_h) * mask_h))))

    mask_crop = person_mask[my1:my2, mx1:mx2]
    grid_mask = cv2.resize(mask_crop, (cols, rows), interpolation=cv2.INTER_AREA)
    raw_occ = (grid_mask >= mask_threshold).astype(np.uint8)

    # Remove isolated single-cell speckles
    padded = np.pad(raw_occ, 1, mode="constant", constant_values=0)
    neighbors = (
        padded[:-2, 1:-1] + padded[2:, 1:-1] + padded[1:-1, :-2] + padded[1:-1, 2:]
    )
    occ = ((raw_occ == 1) & (neighbors >= 1)).astype(np.uint8)

    # Subtle 1-voxel drop shadow on the pixelated background behind the person for 3D pop
    shadow_occ = np.zeros_like(occ)
    if rows > 1 and cols > 1:
        shadow_occ[1:, 1:] = occ[:-1, :-1]
    shadow_mask = cv2.resize(
        ((shadow_occ == 1) & (occ == 0)).astype(np.uint8),
        (snapped_w, snapped_h),
        interpolation=cv2.INTER_NEAREST,
    )
    shadow_pixels = backdrop_bgr[shadow_mask == 1].astype(np.float32) * 0.45
    backdrop_bgr[shadow_mask == 1] = shadow_pixels.astype(np.uint8)

    if int(occ.sum()) < 4:
        return VoxelGridOutput(
            rect_px=(rx, ry, snapped_w, snapped_h),
            voxel_px=voxel_px,
            cols=cols,
            rows=rows,
            backdrop_bgr=backdrop_bgr,
            instances=np.zeros((0, 7), dtype=np.float32),
        )

    depth_map = compute_silhouette_depth(occ)

    # Map detected face keypoints (eyes & mouth) directly onto voxel grid cells
    eye_cells: list[tuple[int, int, bool]] = []  # (row, col, is_pupil)
    mouth_cells: set[tuple[int, int]] = set()
    if face is not None:
        for eye_pt, is_left in ((face.left_eye, True), (face.right_eye, False)):
            ex_px = eye_pt.x * frame_w - rx
            ey_px = eye_pt.y * frame_h - ry
            ec = int(ex_px // voxel_px)
            er = int(ey_px // voxel_px)
            if 0 <= er < rows and 0 <= ec < cols and occ[er, ec]:
                eye_cells.append((er, ec, True))
                sclera_c = ec - 1 if is_left else ec + 1
                if 0 <= sclera_c < cols and occ[er, sclera_c]:
                    eye_cells.append((er, sclera_c, False))

        mx_px = face.mouth.x * frame_w - rx
        my_px = face.mouth.y * frame_h - ry
        mc = int(mx_px // voxel_px)
        mr = int(my_px // voxel_px)
        for dc in (-1, 0, 1):
            cc = mc + dc
            if 0 <= mr < rows and 0 <= cc < cols and occ[mr, cc]:
                mouth_cells.add((mr, cc))

    eye_lookup = {(r, c): is_pupil for (r, c, is_pupil) in eye_cells}

    # Quantize BGR -> RGB [0..1] with spatial hash variation (avoids diagonal banding)
    grid_rgb = cv2.cvtColor(grid_bgr, cv2.COLOR_BGR2RGB).astype(np.float32)
    rr, cc = np.indices((rows, cols))
    spatial_hash = (((cc * 73856093) ^ (rr * 19349663)) & 7) - 3
    grid_rgb = np.clip(grid_rgb + spatial_hash[..., None] * 2.5, 0.0, 255.0)
    grid_rgb = np.round(grid_rgb / 14.0) * 14.0 / 255.0
    grid_rgb = np.clip(grid_rgb, 0.0, 1.0)

    # Convert grid coords to world pixel space centered at frame center:
    # X right (+), Y up (+), Z toward camera (+). At Z=0, screen pixel (px, py) maps 1:1.
    instances: list[list[float]] = []
    half_fw = frame_w * 0.5
    half_fh = frame_h * 0.5
    vs = float(voxel_px)

    for r in range(rows):
        wy = half_fh - (ry + (r + 0.5) * vs)
        for c in range(cols):
            if occ[r, c] == 0:
                continue

            wx = (rx + (c + 0.5) * vs) - half_fw
            layers = min(max_depth_layers, max(1, int(depth_map[r, c])))

            is_boundary = (
                r == 0
                or c == 0
                or r == rows - 1
                or c == cols - 1
                or occ[r - 1, c] == 0
                or occ[r + 1, c] == 0
                or occ[r, c - 1] == 0
                or occ[r, c + 1] == 0
            )

            base_r = float(grid_rgb[r, c, 0])
            base_g = float(grid_rgb[r, c, 1])
            base_b = float(grid_rgb[r, c, 2])

            for z_idx in range(layers):
                is_front = z_idx == layers - 1
                if not is_boundary and not is_front and z_idx > 0:
                    continue

                wz = (z_idx + 0.5) * vs * 1.15
                vr, vg, vb = base_r, base_g, base_b

                if is_front:
                    if (r, c) in eye_lookup:
                        if eye_lookup[(r, c)]:
                            vr, vg, vb = 0.08, 0.11, 0.18
                            wz += vs * 0.12
                        else:
                            vr, vg, vb = 0.96, 0.97, 1.0
                    elif (r, c) in mouth_cells:
                        vr *= 0.72
                        vg *= 0.65
                        vb *= 0.62
                else:
                    shade = 0.78 if z_idx == 0 else 0.88
                    vr *= shade
                    vg *= shade
                    vb *= shade

                instances.append([wx, wy, wz, vs * 0.96, vr, vg, vb])

    arr = (
        np.asarray(instances, dtype=np.float32)
        if instances
        else np.zeros((0, 7), dtype=np.float32)
    )
    return VoxelGridOutput(
        rect_px=(rx, ry, snapped_w, snapped_h),
        voxel_px=voxel_px,
        cols=cols,
        rows=rows,
        backdrop_bgr=backdrop_bgr,
        instances=arr,
    )

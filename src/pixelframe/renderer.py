from __future__ import annotations

import math

import cv2
import numpy as np

from pixelframe.voxelizer import VoxelGridOutput

try:
    import moderngl
except Exception:  # pragma: no cover - optional runtime import fallback
    moderngl = None  # type: ignore[assignment]

# Unit cube (36 vertices): position (x,y,z), normal (nx,ny,nz), face uv (u,v)
_CUBE_VERTICES = np.array(
    [
        # Front (+Z)
        -0.5, -0.5,  0.5,  0.0,  0.0,  1.0, 0.0, 0.0,
         0.5, -0.5,  0.5,  0.0,  0.0,  1.0, 1.0, 0.0,
         0.5,  0.5,  0.5,  0.0,  0.0,  1.0, 1.0, 1.0,
        -0.5, -0.5,  0.5,  0.0,  0.0,  1.0, 0.0, 0.0,
         0.5,  0.5,  0.5,  0.0,  0.0,  1.0, 1.0, 1.0,
        -0.5,  0.5,  0.5,  0.0,  0.0,  1.0, 0.0, 1.0,
        # Back (-Z)
         0.5, -0.5, -0.5,  0.0,  0.0, -1.0, 0.0, 0.0,
        -0.5, -0.5, -0.5,  0.0,  0.0, -1.0, 1.0, 0.0,
        -0.5,  0.5, -0.5,  0.0,  0.0, -1.0, 1.0, 1.0,
         0.5, -0.5, -0.5,  0.0,  0.0, -1.0, 0.0, 0.0,
        -0.5,  0.5, -0.5,  0.0,  0.0, -1.0, 1.0, 1.0,
         0.5,  0.5, -0.5,  0.0,  0.0, -1.0, 0.0, 1.0,
        # Left (-X)
        -0.5, -0.5, -0.5, -1.0,  0.0,  0.0, 0.0, 0.0,
        -0.5, -0.5,  0.5, -1.0,  0.0,  0.0, 1.0, 0.0,
        -0.5,  0.5,  0.5, -1.0,  0.0,  0.0, 1.0, 1.0,
        -0.5, -0.5, -0.5, -1.0,  0.0,  0.0, 0.0, 0.0,
        -0.5,  0.5,  0.5, -1.0,  0.0,  0.0, 1.0, 1.0,
        -0.5,  0.5, -0.5, -1.0,  0.0,  0.0, 0.0, 1.0,
        # Right (+X)
         0.5, -0.5,  0.5,  1.0,  0.0,  0.0, 0.0, 0.0,
         0.5, -0.5, -0.5,  1.0,  0.0,  0.0, 1.0, 0.0,
         0.5,  0.5, -0.5,  1.0,  0.0,  0.0, 1.0, 1.0,
         0.5, -0.5,  0.5,  1.0,  0.0,  0.0, 0.0, 0.0,
         0.5,  0.5, -0.5,  1.0,  0.0,  0.0, 1.0, 1.0,
         0.5,  0.5,  0.5,  1.0,  0.0,  0.0, 0.0, 1.0,
        # Top (+Y)
        -0.5,  0.5,  0.5,  0.0,  1.0,  0.0, 0.0, 0.0,
         0.5,  0.5,  0.5,  0.0,  1.0,  0.0, 1.0, 0.0,
         0.5,  0.5, -0.5,  0.0,  1.0,  0.0, 1.0, 1.0,
        -0.5,  0.5,  0.5,  0.0,  1.0,  0.0, 0.0, 0.0,
         0.5,  0.5, -0.5,  0.0,  1.0,  0.0, 1.0, 1.0,
        -0.5,  0.5, -0.5,  0.0,  1.0,  0.0, 0.0, 1.0,
        # Bottom (-Y)
        -0.5, -0.5, -0.5,  0.0, -1.0,  0.0, 0.0, 0.0,
         0.5, -0.5, -0.5,  0.0, -1.0,  0.0, 1.0, 0.0,
         0.5, -0.5,  0.5,  0.0, -1.0,  0.0, 1.0, 1.0,
        -0.5, -0.5, -0.5,  0.0, -1.0,  0.0, 0.0, 0.0,
         0.5, -0.5,  0.5,  0.0, -1.0,  0.0, 1.0, 1.0,
        -0.5, -0.5,  0.5,  0.0, -1.0,  0.0, 0.0, 1.0,
    ],
    dtype=np.float32,
)

_VERT_SHADER = """
#version 330
uniform mat4 u_mvp;
in vec3 in_pos;
in vec3 in_norm;
in vec2 in_uv;

in vec3 in_inst_pos;
in float in_inst_size;
in vec3 in_inst_color;

out vec3 v_norm;
out vec2 v_uv;
out vec3 v_color;

void main() {
    vec3 world = in_pos * in_inst_size + in_inst_pos;
    gl_Position = u_mvp * vec4(world, 1.0);
    v_norm = in_norm;
    v_uv = in_uv;
    v_color = in_inst_color;
}
"""

_FRAG_SHADER = """
#version 330
in vec3 v_norm;
in vec2 v_uv;
in vec3 v_color;
out vec4 fragColor;

void main() {
    vec3 n = normalize(v_norm);
    vec3 key_dir = normalize(vec3(0.45, 0.65, 1.0));
    vec3 rim_dir = normalize(vec3(-0.75, 0.25, -0.35));

    float key = max(dot(n, key_dir), 0.0);
    float rim = max(dot(n, rim_dir), 0.0);
    float ambient = 0.44 + 0.10 * n.y;

    // Subtle procedural Minecraft-like block bevel edge
    float edge = min(min(v_uv.x, 1.0 - v_uv.x), min(v_uv.y, 1.0 - v_uv.y));
    float bevel = smoothstep(0.0, 0.08, edge);
    float border_shade = mix(0.76, 1.0, bevel);

    vec3 rim_glow = vec3(0.10, 0.28, 0.42) * rim * 0.35;
    vec3 lit = v_color * (ambient + key * 0.62) * border_shade + rim_glow;
    fragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
}
"""


def _perspective_mvp(width: int, height: int, fov_deg: float = 28.0) -> np.ndarray:
    """Builds a perspective MVP where Z=0 maps 1:1 to screen pixel coords centered at (0,0)."""
    aspect = max(0.1, width / max(1, height))
    fov_rad = math.radians(fov_deg)
    f = 1.0 / math.tan(fov_rad * 0.5)
    cam_z = (height * 0.5) * f

    near = max(10.0, cam_z * 0.1)
    far = cam_z * 3.0

    proj = np.zeros((4, 4), dtype=np.float32)
    proj[0, 0] = f / aspect
    proj[1, 1] = f
    proj[2, 2] = (far + near) / (near - far)
    proj[2, 3] = (2.0 * far * near) / (near - far)
    proj[3, 2] = -1.0

    view = np.eye(4, dtype=np.float32)
    view[2, 3] = -cam_z

    mvp = proj @ view
    return np.ascontiguousarray(mvp.T, dtype=np.float32)


class VoxelRenderer:
    """Renders 3D voxel instances via ModernGL GPU instancing, with CPU fallback."""

    def __init__(self, width: int, height: int, max_instances: int = 16384) -> None:
        self.width = width
        self.height = height
        self.max_instances = max_instances
        self._ctx = None
        self._fbo = None
        self._program = None
        self._vbo_cube = None
        self._vbo_inst = None
        self._vao = None
        self._mvp_bytes = _perspective_mvp(width, height).tobytes()

        if moderngl is not None:
            try:
                self._init_gl(width, height)
            except Exception:
                self._release_gl()

    @property
    def using_gpu(self) -> bool:
        return self._ctx is not None

    def _init_gl(self, width: int, height: int) -> None:
        assert moderngl is not None
        ctx = moderngl.create_standalone_context()
        ctx.enable(moderngl.DEPTH_TEST)
        ctx.enable(moderngl.CULL_FACE)

        color_tex = ctx.texture((width, height), 4)
        depth_rb = ctx.depth_renderbuffer((width, height))
        fbo = ctx.framebuffer(color_attachments=[color_tex], depth_attachment=depth_rb)

        program = ctx.program(vertex_shader=_VERT_SHADER, fragment_shader=_FRAG_SHADER)
        vbo_cube = ctx.buffer(_CUBE_VERTICES.tobytes())
        vbo_inst = ctx.buffer(reserve=self.max_instances * 7 * 4, dynamic=True)

        vao = ctx.vertex_array(
            program,
            [
                (vbo_cube, "3f 3f 2f", "in_pos", "in_norm", "in_uv"),
                (vbo_inst, "3f 1f 3f /i", "in_inst_pos", "in_inst_size", "in_inst_color"),
            ],
        )

        self._ctx = ctx
        self._fbo = fbo
        self._program = program
        self._vbo_cube = vbo_cube
        self._vbo_inst = vbo_inst
        self._vao = vao

    def resize(self, width: int, height: int) -> None:
        if width == self.width and height == self.height:
            return
        self.width = width
        self.height = height
        self._mvp_bytes = _perspective_mvp(width, height).tobytes()
        if self._ctx is not None:
            self._release_gl()
            try:
                self._init_gl(width, height)
            except Exception:
                self._release_gl()

    def composite(
        self,
        frame_bgr: np.ndarray,
        voxel_grid: VoxelGridOutput,
        active: bool = True,
    ) -> np.ndarray:
        """Composites pixelated portal backdrop + 3D voxels + minimal corner brackets."""
        h, w = frame_bgr.shape[:2]
        if w != self.width or h != self.height:
            self.resize(w, h)

        out = frame_bgr.copy()
        rx, ry, rw, rh = voxel_grid.rect_px

        # 1. Lay down pixelated room backdrop inside the hand-formed portal
        out[ry : ry + rh, rx : rx + rw] = voxel_grid.backdrop_bgr

        # 2. Render 3D voxel person on top
        if len(voxel_grid.instances) > 0:
            if self._ctx is not None and self._fbo is not None:
                self._render_gpu_into(out, voxel_grid)
            else:
                self._render_cpu_fallback(out, voxel_grid)

        # 3. Draw ultra-clean 2px corner brackets around the active framing window
        self._draw_corner_brackets(out, rx, ry, rw, rh, active=active)
        return out

    def _render_gpu_into(self, out_bgr: np.ndarray, voxel_grid: VoxelGridOutput) -> None:
        assert self._ctx is not None
        assert self._fbo is not None
        assert self._program is not None
        assert self._vbo_inst is not None
        assert self._vao is not None

        instances = voxel_grid.instances
        if len(instances) > self.max_instances:
            instances = instances[: self.max_instances]

        self._fbo.use()
        self._ctx.clear(0.0, 0.0, 0.0, 0.0)
        self._program["u_mvp"].write(self._mvp_bytes)
        self._vbo_inst.write(np.ascontiguousarray(instances, dtype=np.float32).tobytes())
        self._vao.render(instances=len(instances))

        raw = self._fbo.read(components=4, alignment=1)
        rgba = np.frombuffer(raw, dtype=np.uint8).reshape((self.height, self.width, 4))
        # OpenGL origin is bottom-left; flip vertically for OpenCV top-left coords
        rgba = np.flipud(rgba)

        rx, ry, rw, rh = voxel_grid.rect_px
        crop_rgba = rgba[ry : ry + rh, rx : rx + rw]
        alpha = crop_rgba[:, :, 3:4] > 0
        crop_bgr = crop_rgba[:, :, 2::-1]
        dst = out_bgr[ry : ry + rh, rx : rx + rw]
        np.copyto(dst, crop_bgr, where=alpha)

    def _render_cpu_fallback(self, out_bgr: np.ndarray, voxel_grid: VoxelGridOutput) -> None:
        """Pure-OpenCV painter's algorithm 3D shaded block fallback if no OpenGL context."""
        rx, ry, rw, rh = voxel_grid.rect_px
        half_w = self.width * 0.5
        half_h = self.height * 0.5

        # Sort back-to-front by Z
        order = np.argsort(voxel_grid.instances[:, 2])
        for idx in order:
            wx, wy, wz, size, r, g, b = voxel_grid.instances[idx]
            cx = int(round(wx + half_w))
            cy = int(round(half_h - wy - wz * 0.12))
            half_s = max(2, int(round(size * 0.5)))
            x1 = max(rx, cx - half_s)
            y1 = max(ry, cy - half_s)
            x2 = min(rx + rw, cx + half_s)
            y2 = min(ry + rh, cy + half_s)
            if x2 <= x1 or y2 <= y1:
                continue

            bgr = (int(b * 255), int(g * 255), int(r * 255))
            border = (int(b * 180), int(g * 180), int(r * 180))
            cv2.rectangle(out_bgr, (x1, y1), (x2, y2), bgr, thickness=-1)
            cv2.rectangle(out_bgr, (x1, y1), (x2, y2), border, thickness=1)

    @staticmethod
    def _draw_corner_brackets(
        img: np.ndarray, rx: int, ry: int, rw: int, rh: int, active: bool
    ) -> None:
        color = (248, 189, 56) if active else (11, 158, 245)  # BGR cyan or amber
        corner = max(14, min(rw, rh) // 7)
        t = 2

        # Top-left
        cv2.line(img, (rx, ry), (rx + corner, ry), color, t, cv2.LINE_AA)
        cv2.line(img, (rx, ry), (rx, ry + corner), color, t, cv2.LINE_AA)
        # Top-right
        cv2.line(img, (rx + rw, ry), (rx + rw - corner, ry), color, t, cv2.LINE_AA)
        cv2.line(img, (rx + rw, ry), (rx + rw, ry + corner), color, t, cv2.LINE_AA)
        # Bottom-left
        cv2.line(img, (rx, ry + rh), (rx + corner, ry + rh), color, t, cv2.LINE_AA)
        cv2.line(img, (rx, ry + rh), (rx, ry + rh - corner), color, t, cv2.LINE_AA)
        # Bottom-right
        cv2.line(img, (rx + rw, ry + rh), (rx + rw - corner, ry + rh), color, t, cv2.LINE_AA)
        cv2.line(img, (rx + rw, ry + rh), (rx + rw, ry + rh - corner), color, t, cv2.LINE_AA)

    def _release_gl(self) -> None:
        for obj in (self._vao, self._vbo_cube, self._vbo_inst, self._program, self._fbo, self._ctx):
            if obj is not None:
                try:
                    obj.release()
                except Exception:
                    pass
        self._vao = None
        self._vbo_cube = None
        self._vbo_inst = None
        self._program = None
        self._fbo = None
        self._ctx = None

    def close(self) -> None:
        self._release_gl()

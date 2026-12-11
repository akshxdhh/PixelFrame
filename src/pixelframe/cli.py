from __future__ import annotations

import argparse
import sys

from pixelframe import __version__
from pixelframe.app import run_app


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="pixelframe",
        description="PixelFrame: local real-time 3D voxel AR camera window.",
    )
    parser.add_argument(
        "-c",
        "--camera",
        type=int,
        default=0,
        help="Camera device index (default: 0).",
    )
    parser.add_argument(
        "--width",
        type=int,
        default=1280,
        help="Requested camera width (default: 1280).",
    )
    parser.add_argument(
        "--height",
        type=int,
        default=720,
        help="Requested camera height (default: 720).",
    )
    parser.add_argument(
        "--voxel-size",
        type=int,
        default=14,
        help="Target voxel block size in pixels (default: 14).",
    )
    parser.add_argument(
        "--no-mirror",
        action="store_true",
        help="Disable horizontal mirroring of the camera feed.",
    )
    parser.add_argument(
        "-V",
        "--version",
        action="version",
        version=f"%(prog)s {__version__}",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return run_app(
        camera_index=args.camera,
        width=args.width,
        height=args.height,
        voxel_size=max(6, args.voxel_size),
        mirror=not args.no_mirror,
    )


if __name__ == "__main__":
    sys.exit(main())

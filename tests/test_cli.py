from pixelframe.cli import build_parser


def test_cli_defaults() -> None:
    parser = build_parser()
    args = parser.parse_args([])
    assert args.camera == 0
    assert args.width == 1280
    assert args.height == 720
    assert args.voxel_size == 14
    assert args.no_mirror is False


def test_cli_overrides() -> None:
    parser = build_parser()
    args = parser.parse_args(["--camera", "1", "--voxel-size", "18", "--no-mirror"])
    assert args.camera == 1
    assert args.voxel_size == 18
    assert args.no_mirror is True

"""Command-line interface and file-level helpers for pix-map-utils."""

from __future__ import annotations

import argparse
from pathlib import Path
import sys
import time
from typing import Any

from PIL import Image

from .detect import GridDetection, detect_grid_from_array
from .grid import GridSpec, parse_cell_size, parse_offset, parse_target_size, resolve_grid
from .sampler import METHODS, load_normalized_array, pixelize_array, render_grid_overlay


def _format_grid_summary(grid: GridSpec) -> str:
    rem_part = ""
    if grid.remainder_x > 0.0 or grid.remainder_y > 0.0:
        rem_part = f", remainder=({grid.remainder_x:.2f}, {grid.remainder_y:.2f}) px discarded"
    return (
        f"{grid.src_width}x{grid.src_height} -> {grid.target_width}x{grid.target_height} "
        f"(cell={grid.cell_width:.2f}x{grid.cell_height:.2f} px, "
        f"offset=({grid.offset_x:.2f}, {grid.offset_y:.2f}){rem_part})"
    )


def pixelize_image_file(
    input_path: str | Path,
    output_path: str | Path | None = None,
    *,
    target_size: tuple[int, int] | None = None,
    cell_size: tuple[float, float] | None = None,
    auto: bool = False,
    offset: tuple[float, float] | None = None,
    method: str = "median",
    margin: float = 0.25,
    grid_overlay_path: str | Path | None = None,
) -> tuple[Path, dict[str, Any]]:
    """Read an image file, convert pseudo-pixel blocks into 1:1 pixel art PNG, and return (path, stats)."""
    in_path = Path(input_path)
    if not in_path.is_file():
        raise FileNotFoundError(f"Input image not found: {in_path}")

    if auto and (target_size is not None or cell_size is not None):
        raise ValueError("auto=True cannot be combined with target_size or cell_size.")
    if not auto and (target_size is None) == (cell_size is None):
        raise ValueError("Specify auto=True or exactly one of target_size / cell_size.")

    out_path = in_path.with_name(f"{in_path.stem}_pixel.png") if output_path is None else Path(output_path)

    t0 = time.perf_counter()
    with Image.open(in_path) as src:
        arr, norm_img, mode = load_normalized_array(src)
        detection: GridDetection | None = None
        if auto:
            detection = detect_grid_from_array(arr, offset=offset)
            grid = detection.grid
        else:
            grid = resolve_grid(
                arr.shape[1],
                arr.shape[0],
                target_size=target_size,
                cell_size=cell_size,
                offset=(0.0, 0.0) if offset is None else offset,
            )

        out_arr = pixelize_array(arr, grid, method=method, margin=margin)
        out_img = Image.fromarray(out_arr, mode=mode)

        overlay_out_path: Path | None = None
        overlay_img: Image.Image | None = None
        if grid_overlay_path is not None:
            overlay_str = str(grid_overlay_path)
            overlay_out_path = (
                out_path.with_name(f"{out_path.stem}_grid.png")
                if overlay_str == ""
                else Path(grid_overlay_path)
            )
            overlay_img = render_grid_overlay(norm_img, grid, method=method, margin=margin)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_img.save(out_path, format="PNG")

    if overlay_img is not None and overlay_out_path is not None:
        overlay_out_path.parent.mkdir(parents=True, exist_ok=True)
        overlay_img.save(overlay_out_path, format="PNG")

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    stats: dict[str, Any] = {
        "src_width": grid.src_width,
        "src_height": grid.src_height,
        "width": grid.target_width,
        "height": grid.target_height,
        "cell_width": grid.cell_width,
        "cell_height": grid.cell_height,
        "offset_x": grid.offset_x,
        "offset_y": grid.offset_y,
        "remainder_x": grid.remainder_x,
        "remainder_y": grid.remainder_y,
        "mode": mode,
        "method": method,
        "margin": margin,
        "auto": auto,
        "grid": grid,
        "detection": detection,
        "grid_overlay_path": overlay_out_path,
        "elapsed_ms": elapsed_ms,
    }
    return out_path, stats


def detect_image_file(
    input_path: str | Path,
    *,
    offset: tuple[float, float] | None = None,
    grid_overlay_path: str | Path | None = None,
    method: str = "median",
    margin: float = 0.25,
) -> dict[str, Any]:
    """Detect candidate pixel grids for an image file without writing pixelized output."""
    in_path = Path(input_path)
    if not in_path.is_file():
        raise FileNotFoundError(f"Input image not found: {in_path}")

    t0 = time.perf_counter()
    with Image.open(in_path) as src:
        arr, norm_img, mode = load_normalized_array(src)
        detection = detect_grid_from_array(arr, offset=offset)

        overlay_out_path: Path | None = None
        overlay_img: Image.Image | None = None
        if grid_overlay_path is not None:
            overlay_str = str(grid_overlay_path)
            overlay_out_path = (
                in_path.with_name(f"{in_path.stem}_grid.png")
                if overlay_str == ""
                else Path(grid_overlay_path)
            )
            overlay_img = render_grid_overlay(norm_img, detection.grid, method=method, margin=margin)

    if overlay_img is not None and overlay_out_path is not None:
        overlay_out_path.parent.mkdir(parents=True, exist_ok=True)
        overlay_img.save(overlay_out_path, format="PNG")

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return {
        "input": in_path,
        "mode": mode,
        "grid": detection.grid,
        "detection": detection,
        "grid_overlay_path": overlay_out_path,
        "elapsed_ms": elapsed_ms,
    }


def _print_detection_report(report: dict[str, Any]) -> None:
    detection: GridDetection = report["detection"]
    grid = detection.grid
    in_path: Path = report["input"]
    print(f"Detected {_format_grid_summary(grid)} [{report['mode']}] in {report['elapsed_ms']:.1f} ms")
    print(
        "  X candidates: "
        + ", ".join(
            f"{c.cell_size:.2f}px ({c.target_count} cols, off={c.offset:.2f}, score={c.score:.2f})"
            for c in detection.candidates_x
        )
    )
    print(
        "  Y candidates: "
        + ", ".join(
            f"{c.cell_size:.2f}px ({c.target_count} rows, off={c.offset:.2f}, score={c.score:.2f})"
            for c in detection.candidates_y
        )
    )

    off_flag = ""
    if grid.offset_x > 0.0 or grid.offset_y > 0.0:
        off_flag = f" --offset {grid.offset_x:.2f},{grid.offset_y:.2f}"
    cell_arg = (
        f"{grid.cell_width:.4f}"
        if abs(grid.cell_width - grid.cell_height) < 1e-3
        else f"{grid.cell_width:.4f}x{grid.cell_height:.4f}"
    )
    target_arg = (
        f"{grid.target_width}"
        if grid.target_width == grid.target_height
        else f"{grid.target_width}x{grid.target_height}"
    )
    print(f"  Suggested: pix-map \"{in_path}\" --target {target_arg}{off_flag}")
    print(f"         or: pix-map \"{in_path}\" --cell {cell_arg}{off_flag}")
    if report["grid_overlay_path"] is not None:
        print(f"  Grid overlay -> {report['grid_overlay_path']}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Convert AI-generated pseudo-pixel-art images into crisp 1:1 pixel art."
    )
    parser.add_argument("input", type=Path, help="Path to the input image file.")
    parser.add_argument(
        "output",
        nargs="?",
        type=Path,
        default=None,
        help="Optional output PNG path (default: <input_stem>_pixel.png alongside input).",
    )

    mode_group = parser.add_mutually_exclusive_group(required=True)
    mode_group.add_argument(
        "--target",
        type=str,
        default=None,
        help="Target 1:1 pixel dimensions, e.g. '96' or '96x64'.",
    )
    mode_group.add_argument(
        "--cell",
        type=str,
        default=None,
        help="Source pixels per target pixel, e.g. '21.33' or '21.33x22.5'.",
    )
    mode_group.add_argument(
        "--auto",
        action="store_true",
        help="Automatically detect grid cell size & offset and output 1:1 PNG.",
    )
    mode_group.add_argument(
        "--detect",
        action="store_true",
        help="Auto-detect grid candidates and print suggested parameters without pixelizing.",
    )

    parser.add_argument(
        "--offset",
        type=str,
        default=None,
        help="Optional grid start offset 'X,Y' or 'X' in source pixels (default: 0,0).",
    )
    parser.add_argument(
        "--method",
        choices=METHODS,
        default="median",
        help="Per-cell color aggregation method (default: median).",
    )
    parser.add_argument(
        "--margin",
        type=float,
        default=0.25,
        help="Fraction ignored on each side of a cell for median/mean/mode in [0.0, 0.5) (default: 0.25).",
    )
    parser.add_argument(
        "--grid-overlay",
        nargs="?",
        const="",
        default=None,
        metavar="PATH",
        help="Save a grid alignment preview PNG (default: <output_stem>_grid.png).",
    )

    args = parser.parse_args(argv)

    try:
        parsed_offset = parse_offset(args.offset) if args.offset is not None else None
        if args.detect:
            if args.output is not None:
                raise ValueError("Positional output path cannot be used with --detect.")
            report = detect_image_file(
                args.input,
                offset=parsed_offset,
                grid_overlay_path=args.grid_overlay,
                method=args.method,
                margin=args.margin,
            )
            _print_detection_report(report)
            return 0

        target_size = parse_target_size(args.target) if args.target is not None else None
        cell_size = parse_cell_size(args.cell) if args.cell is not None else None

        out_path, stats = pixelize_image_file(
            args.input,
            args.output,
            target_size=target_size,
            cell_size=cell_size,
            auto=args.auto,
            offset=parsed_offset,
            method=args.method,
            margin=args.margin,
            grid_overlay_path=args.grid_overlay,
        )
    except (FileNotFoundError, OSError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    grid: GridSpec = stats["grid"]
    prefix = "Auto-pixelized" if stats["auto"] else "Pixelized"
    print(
        f"{prefix} {_format_grid_summary(grid)} "
        f"[{stats['mode']}, method={stats['method']}, margin={stats['margin']:.2f}] "
        f"-> {out_path} in {stats['elapsed_ms']:.1f} ms"
    )
    if stats["grid_overlay_path"] is not None:
        print(f"Grid overlay -> {stats['grid_overlay_path']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

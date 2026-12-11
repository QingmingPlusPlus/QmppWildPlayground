"""Grid parsing, geometry resolution, and per-cell sampling coordinate helpers."""

from __future__ import annotations

from dataclasses import dataclass
import math
import re

import numpy as np

_PAIR_SPLIT_RE = re.compile(r"\s*[xX,]\s*")
_EPS = 1e-9
_REM_SNAP = 1e-6


@dataclass(frozen=True)
class GridSpec:
    """Resolved mapping between source image coordinates and target 1:1 pixel grid."""

    src_width: int
    src_height: int
    target_width: int
    target_height: int
    cell_width: float
    cell_height: float
    offset_x: float
    offset_y: float
    remainder_x: float
    remainder_y: float


def _split_pair(spec: str, label: str) -> list[str]:
    cleaned = spec.strip()
    if not cleaned:
        raise ValueError(f"{label} cannot be empty.")
    parts = _PAIR_SPLIT_RE.split(cleaned)
    if len(parts) not in (1, 2) or any(part == "" for part in parts):
        raise ValueError(f"Invalid {label} '{spec}': expected '<v>' or '<x>x<y>' or '<x>,<y>'.")
    return parts


def parse_target_size(spec: str) -> tuple[int, int]:
    """Parse a target dimension string like '96', '96x64', or '96,64'."""
    parts = _split_pair(spec, "target size")
    try:
        values = [int(p) for p in parts]
    except ValueError as exc:
        raise ValueError(f"Invalid target size '{spec}': dimensions must be integers.") from exc

    w = values[0]
    h = values[1] if len(values) == 2 else w
    if w < 1 or h < 1:
        raise ValueError(f"Target size must be >= 1, got {w}x{h}.")
    return w, h


def parse_cell_size(spec: str) -> tuple[float, float]:
    """Parse a cell size string like '21.33', '21.33x22.5', or '21.33,22.5'."""
    parts = _split_pair(spec, "cell size")
    try:
        values = [float(p) for p in parts]
    except ValueError as exc:
        raise ValueError(f"Invalid cell size '{spec}': values must be numbers.") from exc

    w = values[0]
    h = values[1] if len(values) == 2 else w
    if not (math.isfinite(w) and math.isfinite(h)) or w < 1.0 or h < 1.0:
        raise ValueError(f"Cell size must be finite and >= 1.0, got {w}x{h}.")
    return w, h


def parse_offset(spec: str) -> tuple[float, float]:
    """Parse an offset string like '2', '2,1', or '2x1'."""
    parts = _split_pair(spec, "offset")
    try:
        values = [float(p) for p in parts]
    except ValueError as exc:
        raise ValueError(f"Invalid offset '{spec}': values must be numbers.") from exc

    ox = values[0]
    oy = values[1] if len(values) == 2 else ox
    if not (math.isfinite(ox) and math.isfinite(oy)) or ox < 0.0 or oy < 0.0:
        raise ValueError(f"Offset must be finite and >= 0.0, got ({ox}, {oy}).")
    return ox, oy


def resolve_grid(
    src_width: int,
    src_height: int,
    *,
    target_size: tuple[int, int] | None = None,
    cell_size: tuple[float, float] | None = None,
    offset: tuple[float, float] = (0.0, 0.0),
) -> GridSpec:
    """Resolve source/target grid geometry from either target_size or cell_size."""
    if src_width < 1 or src_height < 1:
        raise ValueError(f"Source image dimensions must be >= 1, got {src_width}x{src_height}.")
    if (target_size is None) == (cell_size is None):
        raise ValueError("Specify exactly one of target_size or cell_size.")

    ox, oy = float(offset[0]), float(offset[1])
    if not (math.isfinite(ox) and math.isfinite(oy)):
        raise ValueError(f"Offset must be finite, got ({ox}, {oy}).")
    if not (0.0 <= ox < src_width) or not (0.0 <= oy < src_height):
        raise ValueError(
            f"Offset ({ox}, {oy}) must satisfy 0 <= x < {src_width} and 0 <= y < {src_height}."
        )

    avail_w = src_width - ox
    avail_h = src_height - oy

    if target_size is not None:
        tw, th = int(target_size[0]), int(target_size[1])
        if tw < 1 or th < 1:
            raise ValueError(f"Target size must be >= 1, got {tw}x{th}.")
        cw = avail_w / tw
        ch = avail_h / th
        if cw < 1.0 or ch < 1.0:
            raise ValueError(
                f"Target size {tw}x{th} exceeds available source area {avail_w:.2f}x{avail_h:.2f} "
                f"(cell size {cw:.3f}x{ch:.3f} < 1.0)."
            )
        rem_x = 0.0
        rem_y = 0.0
    else:
        assert cell_size is not None
        cw, ch = float(cell_size[0]), float(cell_size[1])
        if not (math.isfinite(cw) and math.isfinite(ch)) or cw < 1.0 or ch < 1.0:
            raise ValueError(f"Cell size must be finite and >= 1.0, got {cw}x{ch}.")
        tw = int(math.floor((avail_w + _EPS) / cw))
        th = int(math.floor((avail_h + _EPS) / ch))
        if tw < 1 or th < 1:
            raise ValueError(
                f"Cell size {cw:.3f}x{ch:.3f} is larger than available source area "
                f"{avail_w:.2f}x{avail_h:.2f}."
            )
        rem_x = max(0.0, avail_w - tw * cw)
        rem_y = max(0.0, avail_h - th * ch)
        if rem_x < _REM_SNAP:
            rem_x = 0.0
        if rem_y < _REM_SNAP:
            rem_y = 0.0

    return GridSpec(
        src_width=src_width,
        src_height=src_height,
        target_width=tw,
        target_height=th,
        cell_width=cw,
        cell_height=ch,
        offset_x=ox,
        offset_y=oy,
        remainder_x=rem_x,
        remainder_y=rem_y,
    )


def _axis_bounds(src_len: int, target_len: int, cell_len: float, offset: float, margin: float) -> tuple[np.ndarray, np.ndarray]:
    starts = np.empty(target_len, dtype=np.int64)
    ends = np.empty(target_len, dtype=np.int64)

    for idx in range(target_len):
        sx0 = offset + (idx + margin) * cell_len
        sx1 = offset + (idx + 1.0 - margin) * cell_len
        ix0 = int(math.ceil(sx0 - 0.5 - _EPS))
        ix1 = int(math.floor(sx1 - 0.5 + _EPS)) + 1

        if ix1 <= ix0:
            center = int(math.floor(offset + (idx + 0.5) * cell_len))
            center = max(0, min(center, src_len - 1))
            ix0, ix1 = center, center + 1
        else:
            ix0 = max(0, min(ix0, src_len - 1))
            ix1 = max(ix0 + 1, min(ix1, src_len))

        starts[idx] = ix0
        ends[idx] = ix1

    return starts, ends


def compute_cell_bounds(
    grid: GridSpec,
    margin: float = 0.25,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Compute inclusive-start / exclusive-end source pixel intervals (x0, x1, y0, y1)."""
    if not math.isfinite(margin) or not (0.0 <= margin < 0.5):
        raise ValueError(f"margin must be in [0.0, 0.5), got {margin}.")

    x0, x1 = _axis_bounds(grid.src_width, grid.target_width, grid.cell_width, grid.offset_x, margin)
    y0, y1 = _axis_bounds(grid.src_height, grid.target_height, grid.cell_height, grid.offset_y, margin)
    return x0, x1, y0, y1


def compute_cell_centers(grid: GridSpec) -> tuple[np.ndarray, np.ndarray]:
    """Compute integer center pixel indices (cx, cy) for each grid cell."""
    cx = np.floor(grid.offset_x + (np.arange(grid.target_width, dtype=np.float64) + 0.5) * grid.cell_width)
    cy = np.floor(grid.offset_y + (np.arange(grid.target_height, dtype=np.float64) + 0.5) * grid.cell_height)
    cx_i = np.clip(cx.astype(np.int64), 0, grid.src_width - 1)
    cy_i = np.clip(cy.astype(np.int64), 0, grid.src_height - 1)
    return cx_i, cy_i

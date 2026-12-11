"""Automatic periodic pixel-grid detection via edge-gradient FFT and comb scoring."""

from __future__ import annotations

from dataclasses import dataclass
import math

import numpy as np
from PIL import Image, ImageOps

from .grid import GridSpec, resolve_grid

_EPS = 1e-9


@dataclass(frozen=True)
class AxisCandidate:
    """One candidate grid period and phase offset along a single axis."""

    cell_size: float
    offset: float
    target_count: int
    score: float


@dataclass(frozen=True)
class GridDetection:
    """Auto-detected grid specification plus top ranked X/Y candidates."""

    grid: GridSpec
    score_x: float
    score_y: float
    candidates_x: tuple[AxisCandidate, ...]
    candidates_y: tuple[AxisCandidate, ...]


def _comb_score(g: np.ndarray, length: int, cell: float, off: float) -> float:
    """Score how strongly gradient energy concentrates on grid boundaries."""
    n_diff = len(g)
    if n_diff < 2 or cell < 1.0:
        return 0.0
    total_g = float(g.sum())
    if total_g <= _EPS:
        return 0.0

    start = off if off >= 0.5 else off + cell
    if start >= length - 0.5:
        return 0.0

    b_pos = np.arange(start, length - 0.5, cell, dtype=np.float64) - 1.0
    if len(b_pos) < 2:
        return 0.0

    bi = np.unique(np.clip(np.round(b_pos).astype(np.int64), 0, n_diff - 1))
    nb = len(bi)
    if nb < 2 or nb >= n_diff:
        return 0.0

    hit = float(g[bi].sum())
    mu_b = hit / nb
    mu_non = (total_g - hit) / (n_diff - nb)
    precision = max(0.0, mu_b - mu_non)
    recall_excess = max(0.0, hit / total_g - nb / n_diff)
    return precision * recall_excess


def _sweep_phase(g: np.ndarray, length: int, cell: float, steps: int = 32) -> tuple[float, float]:
    best_sc = -1.0
    best_off = 0.0
    for off in np.linspace(0.0, cell, steps, endpoint=False):
        sc = _comb_score(g, length, cell, float(off))
        if sc > best_sc:
            best_sc = sc
            best_off = float(off)
    return best_sc, best_off


def detect_axis(
    g: np.ndarray,
    length: int,
    *,
    min_cell: float = 2.0,
    max_cell: float | None = None,
    fixed_offset: float | None = None,
    top_k: int = 5,
) -> list[AxisCandidate]:
    """Detect top candidate grid cell sizes and phase offsets from a 1D gradient profile."""
    if length < 4:
        raise ValueError(f"Axis length must be >= 4 for detection, got {length}.")
    if min_cell < 1.5:
        raise ValueError(f"min_cell must be >= 1.5, got {min_cell}.")
    if top_k < 1:
        raise ValueError(f"top_k must be >= 1, got {top_k}.")

    resolved_max = max(min_cell, length / 4.0) if max_cell is None else float(max_cell)
    if resolved_max < min_cell:
        raise ValueError(f"max_cell ({resolved_max}) must be >= min_cell ({min_cell}).")

    if float(g.sum()) <= _EPS:
        return []

    g0 = g.astype(np.float64) - float(g.mean())
    n_fft = 1 << int(math.ceil(math.log2(max(len(g0) * 8, 4096))))
    spec = np.abs(np.fft.rfft(g0, n=n_fft))
    freqs = np.fft.rfftfreq(n_fft, d=1.0)

    mask = (freqs >= 1.0 / resolved_max) & (freqs <= 1.0 / min_cell)
    idxs = np.where(mask)[0]
    if len(idxs) == 0:
        return []

    sub_spec = spec[idxs]
    peaks: list[tuple[float, int]] = []
    if len(sub_spec) >= 3:
        for i in range(1, len(sub_spec) - 1):
            if sub_spec[i] >= sub_spec[i - 1] and sub_spec[i] >= sub_spec[i + 1]:
                peaks.append((float(sub_spec[i]), int(idxs[i])))
    if not peaks:
        best_pos = int(np.argmax(sub_spec))
        peaks.append((float(sub_spec[best_pos]), int(idxs[best_pos])))
    peaks.sort(reverse=True)

    coarse: list[tuple[float, float, float]] = []
    seen_cells: list[float] = []
    for _, idx in peaks[:30]:
        cell = 1.0 / float(freqs[idx])
        if any(abs(cell - prev) / prev < 0.02 for prev in seen_cells):
            continue
        seen_cells.append(cell)

        if fixed_offset is not None:
            off = float(fixed_offset) % cell
            sc = _comb_score(g, length, cell, off)
        else:
            sc, off = _sweep_phase(g, length, cell, steps=32)

        if sc > 0.0:
            coarse.append((sc, cell, off))

    if not coarse:
        return []
    coarse.sort(reverse=True)

    refined: list[AxisCandidate] = []
    for base_sc, base_cell, base_off in coarse[: min(top_k, len(coarse))]:
        delta = min(0.25, 0.02 * base_cell)
        c_lo = max(min_cell, base_cell - delta)
        c_hi = min(resolved_max, base_cell + delta)
        cell_grid = np.linspace(c_lo, c_hi, 21)

        best_sc = base_sc
        best_cell = base_cell
        best_off = base_off

        if fixed_offset is not None:
            for c_val in cell_grid:
                c_f = float(c_val)
                o_f = float(fixed_offset) % c_f
                sc = _comb_score(g, length, c_f, o_f)
                if sc > best_sc:
                    best_sc, best_cell, best_off = sc, c_f, o_f
        else:
            for c_val in cell_grid:
                c_f = float(c_val)
                for o_delta in np.linspace(-0.6, 0.6, 13):
                    o_f = (base_off + float(o_delta)) % c_f
                    sc = _comb_score(g, length, c_f, o_f)
                    if sc > best_sc:
                        best_sc, best_cell, best_off = sc, c_f, o_f

            # Clean snapping to exact 0 offset when within half a pixel of origin.
            if best_off < 0.5 or (best_cell - best_off) < 0.5:
                sc_zero = _comb_score(g, length, best_cell, 0.0)
                if sc_zero >= 0.98 * best_sc:
                    best_off = 0.0
                    best_sc = max(best_sc, sc_zero)

        # Clean snapping to exact target divider and integer cell size.
        avail = length - best_off
        n_near = max(1, round(avail / best_cell))
        exact_cell = avail / n_near
        if min_cell <= exact_cell <= resolved_max:
            sc_exact = _comb_score(g, length, exact_cell, best_off)
            if sc_exact >= 0.98 * best_sc:
                best_cell = exact_cell
                best_sc = max(best_sc, sc_exact)

        int_cell = float(round(best_cell))
        if abs(int_cell - best_cell) <= 0.15 and min_cell <= int_cell <= resolved_max:
            sc_int = _comb_score(g, length, int_cell, best_off)
            if sc_int >= 0.99 * best_sc:
                best_cell = int_cell
                best_sc = max(best_sc, sc_int)

        target_count = int(math.floor((length - best_off + _EPS) / best_cell))
        if target_count >= 1:
            refined.append(
                AxisCandidate(
                    cell_size=float(best_cell),
                    offset=float(best_off),
                    target_count=target_count,
                    score=float(best_sc),
                )
            )

    refined.sort(key=lambda item: item.score, reverse=True)
    return refined[:top_k]


def _axis_gradients(arr: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    f = arr.astype(np.float32)
    gx = np.abs(np.diff(f, axis=1)).mean(axis=(0, 2))
    gy = np.abs(np.diff(f, axis=0)).mean(axis=(1, 2))
    return gx, gy


def detect_grid_from_array(
    arr: np.ndarray,
    *,
    offset: tuple[float, float] | None = None,
    min_cell: float = 2.0,
    max_cell: float | None = None,
    top_k: int = 5,
) -> GridDetection:
    """Detect the underlying pixel-art grid from an RGB/RGBA uint8 image array."""
    if not isinstance(arr, np.ndarray) or arr.ndim != 3 or arr.shape[2] not in (3, 4) or arr.dtype != np.uint8:
        raise ValueError("arr must be an (H, W, 3) or (H, W, 4) uint8 numpy.ndarray.")

    src_h, src_w = int(arr.shape[0]), int(arr.shape[1])
    if src_w < 4 or src_h < 4:
        raise ValueError(f"Image must be at least 4x4 for auto-detection, got {src_w}x{src_h}.")

    if offset is not None:
        ox, oy = float(offset[0]), float(offset[1])
        if not (math.isfinite(ox) and math.isfinite(oy)):
            raise ValueError(f"Offset must be finite, got ({ox}, {oy}).")
        if not (0.0 <= ox < src_w) or not (0.0 <= oy < src_h):
            raise ValueError(
                f"Offset ({ox}, {oy}) must satisfy 0 <= x < {src_w} and 0 <= y < {src_h}."
            )
        ix, iy = int(round(ox)), int(round(oy))
        sub = arr[iy:, ix:]
        if sub.shape[1] < 4 or sub.shape[0] < 4:
            raise ValueError("Remaining image area after offset is too small for auto-detection.")
        gx, gy = _axis_gradients(sub)
        cand_x = detect_axis(
            gx,
            int(sub.shape[1]),
            min_cell=min_cell,
            max_cell=max_cell,
            fixed_offset=0.0,
            top_k=top_k,
        )
        cand_y = detect_axis(
            gy,
            int(sub.shape[0]),
            min_cell=min_cell,
            max_cell=max_cell,
            fixed_offset=0.0,
            top_k=top_k,
        )
        final_ox, final_oy = ox, oy
    else:
        gx, gy = _axis_gradients(arr)
        cand_x = detect_axis(gx, src_w, min_cell=min_cell, max_cell=max_cell, top_k=top_k)
        cand_y = detect_axis(gy, src_h, min_cell=min_cell, max_cell=max_cell, top_k=top_k)
        final_ox = cand_x[0].offset if cand_x else 0.0
        final_oy = cand_y[0].offset if cand_y else 0.0

    if not cand_x or not cand_y or cand_x[0].score <= 0.0 or cand_y[0].score <= 0.0:
        raise ValueError(
            "Could not detect a periodic pixel grid in the image; please specify --target or --cell manually."
        )

    best_x = cand_x[0]
    best_y = cand_y[0]
    grid = resolve_grid(
        src_w,
        src_h,
        cell_size=(best_x.cell_size, best_y.cell_size),
        offset=(final_ox, final_oy),
    )
    return GridDetection(
        grid=grid,
        score_x=best_x.score,
        score_y=best_y.score,
        candidates_x=tuple(cand_x),
        candidates_y=tuple(cand_y),
    )


def detect_grid_from_image(
    image: Image.Image,
    *,
    offset: tuple[float, float] | None = None,
    min_cell: float = 2.0,
    max_cell: float | None = None,
    top_k: int = 5,
) -> GridDetection:
    """Detect the underlying pixel-art grid from a PIL Image (with EXIF orientation applied)."""
    transposed = ImageOps.exif_transpose(image)
    has_alpha = image.mode in ("RGBA", "LA", "PA", "RGBa", "La") or ("transparency" in image.info)
    has_alpha = has_alpha or transposed.mode in ("RGBA", "LA", "PA", "RGBa", "La") or ("transparency" in transposed.info)
    norm = transposed if transposed.mode == ("RGBA" if has_alpha else "RGB") else transposed.convert("RGBA" if has_alpha else "RGB")
    arr = np.asarray(norm, dtype=np.uint8)
    return detect_grid_from_array(
        arr,
        offset=offset,
        min_cell=min_cell,
        max_cell=max_cell,
        top_k=top_k,
    )

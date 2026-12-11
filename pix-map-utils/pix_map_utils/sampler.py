"""Per-cell pixel sampling strategies, RGBA preservation, and grid overlay rendering."""

from __future__ import annotations

import math

import numpy as np
from PIL import Image, ImageDraw, ImageOps

from .grid import GridSpec, compute_cell_bounds, compute_cell_centers, resolve_grid

METHODS: tuple[str, ...] = ("median", "mean", "center", "mode")


def _has_transparency(image: Image.Image) -> bool:
    return image.mode in ("RGBA", "LA", "PA", "RGBa", "La") or ("transparency" in image.info)


def load_normalized_array(image: Image.Image) -> tuple[np.ndarray, Image.Image, str]:
    """Apply EXIF orientation and normalize a PIL image to RGB or RGBA uint8 array."""
    has_alpha = _has_transparency(image)
    transposed = ImageOps.exif_transpose(image)
    has_alpha = has_alpha or _has_transparency(transposed)

    mode = "RGBA" if has_alpha else "RGB"
    normalized = transposed if transposed.mode == mode else transposed.convert(mode)
    arr = np.asarray(normalized, dtype=np.uint8)
    return arr, normalized, mode


def _box_sum_2d(
    plane: np.ndarray,
    x0: np.ndarray,
    x1: np.ndarray,
    y0: np.ndarray,
    y1: np.ndarray,
) -> np.ndarray:
    """Compute exact 2D box sums over [y0[r]:y1[r], x0[c]:x1[c]] via int64 prefix sum."""
    h, w = plane.shape[:2]
    rest = plane.shape[2:]
    prefix = np.zeros((h + 1, w + 1, *rest), dtype=np.int64)
    np.cumsum(plane.astype(np.int64), axis=0, out=prefix[1:, 1:])
    np.cumsum(prefix[1:, 1:], axis=1, out=prefix[1:, 1:])

    return (
        prefix[y1[:, None], x1[None, :]]
        - prefix[y0[:, None], x1[None, :]]
        - prefix[y1[:, None], x0[None, :]]
        + prefix[y0[:, None], x0[None, :]]
    )


def _sample_mean(arr: np.ndarray, grid: GridSpec, margin: float) -> np.ndarray:
    x0, x1, y0, y1 = compute_cell_bounds(grid, margin)
    areas = (y1 - y0)[:, None] * (x1 - x0)[None, :]
    channels = arr.shape[2]

    if channels == 3:
        sums = _box_sum_2d(arr, x0, x1, y0, y1)
        return np.rint(sums / areas[..., None]).clip(0, 255).astype(np.uint8)

    alpha = arr[..., 3]
    alpha_sums = _box_sum_2d(alpha, x0, x1, y0, y1)
    alpha_out = np.rint(alpha_sums / areas).clip(0, 255).astype(np.uint8)

    if np.all(alpha > 0):
        rgb_sums = _box_sum_2d(arr[..., :3], x0, x1, y0, y1)
        rgb_out = np.rint(rgb_sums / areas[..., None]).clip(0, 255).astype(np.uint8)
        out = np.empty((grid.target_height, grid.target_width, 4), dtype=np.uint8)
        out[..., :3] = rgb_out
        out[..., 3] = alpha_out
        return out

    out = np.zeros((grid.target_height, grid.target_width, 4), dtype=np.uint8)
    for r in range(grid.target_height):
        ys, ye = int(y0[r]), int(y1[r])
        for c in range(grid.target_width):
            a_val = int(alpha_out[r, c])
            if a_val == 0:
                continue
            patch = arr[ys:ye, int(x0[c]) : int(x1[c])].reshape(-1, 4)
            valid = patch[patch[:, 3] > 0, :3]
            if len(valid) == 0:
                continue
            out[r, c, :3] = np.rint(valid.mean(axis=0)).clip(0, 255).astype(np.uint8)
            out[r, c, 3] = a_val
    return out


def _sample_median(arr: np.ndarray, grid: GridSpec, margin: float) -> np.ndarray:
    x0, x1, y0, y1 = compute_cell_bounds(grid, margin)
    channels = arr.shape[2]
    out = np.zeros((grid.target_height, grid.target_width, channels), dtype=np.uint8)

    if channels == 3:
        for r in range(grid.target_height):
            ys, ye = int(y0[r]), int(y1[r])
            for c in range(grid.target_width):
                patch = arr[ys:ye, int(x0[c]) : int(x1[c])].reshape(-1, 3)
                out[r, c] = np.rint(np.median(patch, axis=0)).clip(0, 255).astype(np.uint8)
        return out

    for r in range(grid.target_height):
        ys, ye = int(y0[r]), int(y1[r])
        for c in range(grid.target_width):
            patch = arr[ys:ye, int(x0[c]) : int(x1[c])].reshape(-1, 4)
            a_val = int(np.rint(np.median(patch[:, 3])))
            if a_val == 0:
                continue
            valid = patch[patch[:, 3] > 0, :3]
            if len(valid) == 0:
                continue
            out[r, c, :3] = np.rint(np.median(valid, axis=0)).clip(0, 255).astype(np.uint8)
            out[r, c, 3] = min(255, max(0, a_val))
    return out


def _dominant_rgb_cluster(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Find the most frequent 5-bit quantized RGB bucket and return (cluster_rgb, mask)."""
    q = rgb >> 3
    keys = (
        (q[:, 0].astype(np.uint32) << 10)
        | (q[:, 1].astype(np.uint32) << 5)
        | q[:, 2].astype(np.uint32)
    )
    _, inv, counts = np.unique(keys, return_inverse=True, return_counts=True)
    best_idx = int(np.argmax(counts))
    mask = inv == best_idx
    cluster = rgb[mask]
    if len(cluster) == 0:
        return rgb, np.ones(len(rgb), dtype=bool)
    return cluster, mask


def _sample_mode(arr: np.ndarray, grid: GridSpec, margin: float) -> np.ndarray:
    x0, x1, y0, y1 = compute_cell_bounds(grid, margin)
    channels = arr.shape[2]
    out = np.zeros((grid.target_height, grid.target_width, channels), dtype=np.uint8)

    if channels == 3:
        for r in range(grid.target_height):
            ys, ye = int(y0[r]), int(y1[r])
            for c in range(grid.target_width):
                patch = arr[ys:ye, int(x0[c]) : int(x1[c])].reshape(-1, 3)
                cluster, _ = _dominant_rgb_cluster(patch)
                out[r, c] = np.rint(np.median(cluster, axis=0)).clip(0, 255).astype(np.uint8)
        return out

    for r in range(grid.target_height):
        ys, ye = int(y0[r]), int(y1[r])
        for c in range(grid.target_width):
            patch = arr[ys:ye, int(x0[c]) : int(x1[c])].reshape(-1, 4)
            a_med = int(np.rint(np.median(patch[:, 3])))
            if a_med == 0:
                continue
            valid = patch[patch[:, 3] > 0]
            if len(valid) == 0:
                continue
            cluster_rgb, mask = _dominant_rgb_cluster(valid[:, :3])
            cluster_a = valid[mask, 3]
            out[r, c, :3] = np.rint(np.median(cluster_rgb, axis=0)).clip(0, 255).astype(np.uint8)
            out[r, c, 3] = int(np.rint(np.median(cluster_a)))
    return out


def pixelize_array(
    arr: np.ndarray,
    grid: GridSpec,
    *,
    method: str = "median",
    margin: float = 0.25,
) -> np.ndarray:
    """Downsample an (H, W, 3|4) uint8 array to a 1:1 pixel array according to GridSpec."""
    if not isinstance(arr, np.ndarray) or arr.ndim != 3 or arr.shape[2] not in (3, 4) or arr.dtype != np.uint8:
        raise ValueError("arr must be an (H, W, 3) or (H, W, 4) uint8 numpy.ndarray.")
    if arr.shape[0] != grid.src_height or arr.shape[1] != grid.src_width:
        raise ValueError(
            f"Array shape {arr.shape[1]}x{arr.shape[0]} does not match grid source "
            f"{grid.src_width}x{grid.src_height}."
        )
    if method not in METHODS:
        raise ValueError(f"Unsupported method '{method}'; choose from {', '.join(METHODS)}.")
    if not math.isfinite(margin) or not (0.0 <= margin < 0.5):
        raise ValueError(f"margin must be in [0.0, 0.5), got {margin}.")

    if method == "center":
        cx, cy = compute_cell_centers(grid)
        return arr[cy[:, None], cx[None, :]].copy()
    if method == "mean":
        return _sample_mean(arr, grid, margin)
    if method == "median":
        return _sample_median(arr, grid, margin)
    return _sample_mode(arr, grid, margin)


def pixelize_image(
    image: Image.Image,
    *,
    target_size: tuple[int, int] | None = None,
    cell_size: tuple[float, float] | None = None,
    offset: tuple[float, float] = (0.0, 0.0),
    method: str = "median",
    margin: float = 0.25,
) -> tuple[Image.Image, GridSpec]:
    """Pixelize a PIL Image to 1:1 pixel art and return (result_image, GridSpec)."""
    arr, _, mode = load_normalized_array(image)
    grid = resolve_grid(
        arr.shape[1],
        arr.shape[0],
        target_size=target_size,
        cell_size=cell_size,
        offset=offset,
    )
    out_arr = pixelize_array(arr, grid, method=method, margin=margin)
    return Image.fromarray(out_arr, mode=mode), grid


def render_grid_overlay(
    image: Image.Image,
    grid: GridSpec,
    *,
    method: str = "median",
    margin: float = 0.25,
) -> Image.Image:
    """Render grid lines, discarded margin shading, and inner sampling indicators onto a copy of image."""
    if method not in METHODS:
        raise ValueError(f"Unsupported method '{method}'; choose from {', '.join(METHODS)}.")
    if not math.isfinite(margin) or not (0.0 <= margin < 0.5):
        raise ValueError(f"margin must be in [0.0, 0.5), got {margin}.")

    transposed = ImageOps.exif_transpose(image)
    base = transposed if transposed.mode == "RGBA" else transposed.convert("RGBA")
    w, h = base.size

    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    ox0 = int(round(grid.offset_x))
    oy0 = int(round(grid.offset_y))
    ox1 = min(w, int(round(grid.offset_x + grid.target_width * grid.cell_width)))
    oy1 = min(h, int(round(grid.offset_y + grid.target_height * grid.cell_height)))

    shade = (0, 0, 0, 110)
    if oy0 > 0:
        draw.rectangle([0, 0, w - 1, oy0 - 1], fill=shade)
    if oy1 < h:
        draw.rectangle([0, oy1, w - 1, h - 1], fill=shade)
    if ox0 > 0 and oy1 > oy0:
        draw.rectangle([0, oy0, ox0 - 1, oy1 - 1], fill=shade)
    if ox1 < w and oy1 > oy0:
        draw.rectangle([ox1, oy0, w - 1, oy1 - 1], fill=shade)

    line_color = (255, 0, 180, 180)
    y_top = max(0, oy0)
    y_bot = min(h - 1, max(y_top, oy1 - 1))
    x_left = max(0, ox0)
    x_right = min(w - 1, max(x_left, ox1 - 1))

    for c in range(grid.target_width + 1):
        lx = min(w - 1, max(0, int(round(grid.offset_x + c * grid.cell_width))))
        draw.line([(lx, y_top), (lx, y_bot)], fill=line_color, width=1)

    for r in range(grid.target_height + 1):
        ly = min(h - 1, max(0, int(round(grid.offset_y + r * grid.cell_height))))
        draw.line([(x_left, ly), (x_right, ly)], fill=line_color, width=1)

    if method == "center":
        cx, cy = compute_cell_centers(grid)
        dot_color = (0, 240, 255, 220)
        use_cross = min(grid.cell_width, grid.cell_height) >= 8.0
        for r in range(grid.target_height):
            py = int(cy[r])
            for c in range(grid.target_width):
                px = int(cx[c])
                if use_cross:
                    draw.line([(max(0, px - 1), py), (min(w - 1, px + 1), py)], fill=dot_color)
                    draw.line([(px, max(0, py - 1)), (px, min(h - 1, py + 1))], fill=dot_color)
                else:
                    draw.point((px, py), fill=dot_color)
    elif margin > 0.0 and min(grid.cell_width, grid.cell_height) >= 6.0:
        x0, x1, y0, y1 = compute_cell_bounds(grid, margin)
        box_color = (0, 240, 255, 130)
        for r in range(grid.target_height):
            by0, by1 = int(y0[r]), int(y1[r]) - 1
            for c in range(grid.target_width):
                bx0, bx1 = int(x0[c]), int(x1[c]) - 1
                if bx1 >= bx0 and by1 >= by0:
                    draw.rectangle([bx0, by0, bx1, by1], outline=box_color, width=1)

    return Image.alpha_composite(base, overlay)

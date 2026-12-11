"""High-speed exact OKLab Euclidean nearest-color mapper for AAP-Splendor128."""

from __future__ import annotations

import argparse
from pathlib import Path
import sys
import time
from typing import Any

import numpy as np
from PIL import Image, ImageOps

from .oklab import srgb_u8_array_to_oklab
from .palette_data import PALETTE_NAME, PALETTE_OKLAB, PALETTE_RGB

_DEFAULT_CHUNK_SIZE = 65536

_PALETTE_RGB_U8 = np.asarray(PALETTE_RGB, dtype=np.uint8)
_PALETTE_OKLAB_F32 = np.asarray(PALETTE_OKLAB, dtype=np.float32)
_PALETTE_OKLAB_T_F32 = np.ascontiguousarray(_PALETTE_OKLAB_F32.T)
_PALETTE_HALF_NORM_SQ_F32 = np.ascontiguousarray(
    0.5 * np.sum(_PALETTE_OKLAB_F32 * _PALETTE_OKLAB_F32, axis=1),
    dtype=np.float32,
)


def _map_flat_rgb(
    flat_rgb: np.ndarray,
    *,
    chunk_size: int = _DEFAULT_CHUNK_SIZE,
) -> tuple[np.ndarray, int]:
    """Map an (N, 3) uint8 array to nearest palette RGB via dedup + chunked BLAS matmul."""
    if chunk_size <= 0:
        raise ValueError(f"chunk_size must be positive, got {chunk_size}")
    if flat_rgb.ndim != 2 or flat_rgb.shape[1] != 3 or flat_rgb.dtype != np.uint8:
        raise ValueError("flat_rgb must be an (N, 3) uint8 numpy.ndarray")

    if flat_rgb.shape[0] == 0:
        return np.empty((0, 3), dtype=np.uint8), 0

    packed = (
        (flat_rgb[:, 0].astype(np.uint32) << 16)
        | (flat_rgb[:, 1].astype(np.uint32) << 8)
        | flat_rgb[:, 2].astype(np.uint32)
    )
    unique_packed, inverse = np.unique(packed, return_inverse=True)
    unique_count = int(unique_packed.shape[0])
    unique_indices = np.empty(unique_count, dtype=np.uint8)

    for start in range(0, unique_count, chunk_size):
        end = min(start + chunk_size, unique_count)
        chunk_packed = unique_packed[start:end]

        chunk_rgb = np.empty((end - start, 3), dtype=np.uint8)
        chunk_rgb[:, 0] = (chunk_packed >> 16) & 0xFF
        chunk_rgb[:, 1] = (chunk_packed >> 8) & 0xFF
        chunk_rgb[:, 2] = chunk_packed & 0xFF

        chunk_oklab = srgb_u8_array_to_oklab(chunk_rgb, dtype=np.float32)
        # argmin_j ||x - p_j||^2 == argmax_j (x . p_j - 0.5 ||p_j||^2)
        scores = chunk_oklab @ _PALETTE_OKLAB_T_F32 - _PALETTE_HALF_NORM_SQ_F32
        unique_indices[start:end] = np.argmax(scores, axis=1).astype(np.uint8)

    mapped = _PALETTE_RGB_U8[unique_indices][inverse.ravel()]
    return mapped, unique_count


def map_rgb_array(rgb: np.ndarray, *, chunk_size: int = _DEFAULT_CHUNK_SIZE) -> np.ndarray:
    """Map an (H, W, 3) uint8 RGB image array to the nearest AAP-Splendor128 colors."""
    if not isinstance(rgb, np.ndarray) or rgb.ndim != 3 or rgb.shape[2] != 3 or rgb.dtype != np.uint8:
        raise ValueError("rgb must be an (H, W, 3) uint8 numpy.ndarray")

    mapped_flat, _ = _map_flat_rgb(rgb.reshape(-1, 3), chunk_size=chunk_size)
    return mapped_flat.reshape(rgb.shape)


def map_rgba_array(rgba: np.ndarray, *, chunk_size: int = _DEFAULT_CHUNK_SIZE) -> np.ndarray:
    """Map an (H, W, 4) uint8 RGBA image array while preserving alpha and skipping A==0 pixels."""
    if not isinstance(rgba, np.ndarray) or rgba.ndim != 3 or rgba.shape[2] != 4 or rgba.dtype != np.uint8:
        raise ValueError("rgba must be an (H, W, 4) uint8 numpy.ndarray")

    out = rgba.copy()
    mask = rgba[..., 3] > 0
    if not np.any(mask):
        return out

    if np.all(mask):
        mapped_flat, _ = _map_flat_rgb(rgba[..., :3].reshape(-1, 3), chunk_size=chunk_size)
        out[..., :3] = mapped_flat.reshape(rgba.shape[0], rgba.shape[1], 3)
        return out

    mapped_flat, _ = _map_flat_rgb(rgba[mask, :3], chunk_size=chunk_size)
    out[mask, :3] = mapped_flat
    return out


def _has_transparency(image: Image.Image) -> bool:
    return image.mode in ("RGBA", "LA", "PA", "RGBa", "La") or ("transparency" in image.info)


def _map_image_with_stats(
    image: Image.Image,
    *,
    chunk_size: int = _DEFAULT_CHUNK_SIZE,
) -> tuple[Image.Image, dict[str, Any]]:
    has_alpha = _has_transparency(image)
    transposed = ImageOps.exif_transpose(image)
    has_alpha = has_alpha or _has_transparency(transposed)

    if has_alpha:
        rgba_img = transposed if transposed.mode == "RGBA" else transposed.convert("RGBA")
        arr = np.asarray(rgba_img, dtype=np.uint8)
        out = arr.copy()
        mask = arr[..., 3] > 0

        if not np.any(mask):
            unique_colors = 0
        elif np.all(mask):
            mapped_flat, unique_colors = _map_flat_rgb(arr[..., :3].reshape(-1, 3), chunk_size=chunk_size)
            out[..., :3] = mapped_flat.reshape(arr.shape[0], arr.shape[1], 3)
        else:
            mapped_flat, unique_colors = _map_flat_rgb(arr[mask, :3], chunk_size=chunk_size)
            out[mask, :3] = mapped_flat

        result = Image.fromarray(out, mode="RGBA")
    else:
        rgb_img = transposed if transposed.mode == "RGB" else transposed.convert("RGB")
        arr = np.asarray(rgb_img, dtype=np.uint8)
        mapped_flat, unique_colors = _map_flat_rgb(arr.reshape(-1, 3), chunk_size=chunk_size)
        result = Image.fromarray(mapped_flat.reshape(arr.shape), mode="RGB")

    stats = {
        "width": result.width,
        "height": result.height,
        "mode": result.mode,
        "unique_colors": unique_colors,
    }
    return result, stats


def map_image(image: Image.Image, *, chunk_size: int = _DEFAULT_CHUNK_SIZE) -> Image.Image:
    """Map a PIL Image to the nearest AAP-Splendor128 colors in OKLab space."""
    mapped, _ = _map_image_with_stats(image, chunk_size=chunk_size)
    return mapped


def map_image_file(
    input_path: str | Path,
    output_path: str | Path | None = None,
    *,
    chunk_size: int = _DEFAULT_CHUNK_SIZE,
) -> tuple[Path, dict[str, Any]]:
    """Read an image file, map pixels to AAP-Splendor128, save output, and return (path, stats)."""
    in_path = Path(input_path)
    if not in_path.is_file():
        raise FileNotFoundError(f"Input image not found: {in_path}")

    out_path = in_path.with_name(f"{in_path.stem}_mapped.png") if output_path is None else Path(output_path)

    t0 = time.perf_counter()
    with Image.open(in_path) as src:
        mapped, stats = _map_image_with_stats(src, chunk_size=chunk_size)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    mapped.save(out_path)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    stats["elapsed_ms"] = elapsed_ms
    return out_path, stats


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=f"Map an image to the {PALETTE_NAME} (128-color) palette using exact OKLab Euclidean distance."
    )
    parser.add_argument("input", type=Path, help="Path to the input image file.")
    parser.add_argument(
        "output",
        nargs="?",
        type=Path,
        default=None,
        help="Optional output image path (default: <input_stem>_mapped.png alongside input).",
    )
    args = parser.parse_args(argv)

    try:
        out_path, stats = map_image_file(args.input, args.output)
    except (FileNotFoundError, OSError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    print(
        f"Mapped {stats['width']}x{stats['height']} ({stats['mode']}, "
        f"{stats['unique_colors']} unique colors) -> {out_path} in {stats['elapsed_ms']:.1f} ms"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

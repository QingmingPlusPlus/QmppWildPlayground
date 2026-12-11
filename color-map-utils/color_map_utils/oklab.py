"""Shared sRGB-to-OKLab conversion and paint.net palette parsing utilities."""

from __future__ import annotations

import math
from pathlib import Path
import numpy as np

_M1: tuple[tuple[float, float, float], ...] = (
    (0.4122214708, 0.5363325363, 0.0514459929),
    (0.2119034982, 0.6806995451, 0.1073969566),
    (0.0883024619, 0.2817188376, 0.6299787005),
)

_M2: tuple[tuple[float, float, float], ...] = (
    (0.2104542553, 0.7936177850, -0.0040720468),
    (1.9779984951, -2.4285922050, 0.4505937099),
    (0.0259040371, 0.7827717662, -0.8086757660),
)


def _srgb_channel_to_linear(value_u8: int) -> float:
    """Convert an 8-bit sRGB channel (0..255) to linear sRGB in float64."""
    c = value_u8 / 255.0
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


_SRGB_TO_LINEAR_F64 = np.array(
    [_srgb_channel_to_linear(v) for v in range(256)],
    dtype=np.float64,
)
_SRGB_TO_LINEAR_F32 = _SRGB_TO_LINEAR_F64.astype(np.float32)

_M1_T_F64 = np.ascontiguousarray(np.array(_M1, dtype=np.float64).T)
_M2_T_F64 = np.ascontiguousarray(np.array(_M2, dtype=np.float64).T)
_M1_T_F32 = np.ascontiguousarray(_M1_T_F64.astype(np.float32))
_M2_T_F32 = np.ascontiguousarray(_M2_T_F64.astype(np.float32))


def srgb_u8_to_oklab(r: int, g: int, b: int) -> tuple[float, float, float]:
    """Convert 8-bit sRGB channels to Björn Ottosson OKLab (L, a, b) in float64."""
    for name, channel in (("r", r), ("g", g), ("b", b)):
        if not isinstance(channel, int) or isinstance(channel, bool) or not (0 <= channel <= 255):
            raise ValueError(f"Channel {name} must be an integer in [0, 255], got {channel!r}")

    lr = float(_SRGB_TO_LINEAR_F64[r])
    lg = float(_SRGB_TO_LINEAR_F64[g])
    lb = float(_SRGB_TO_LINEAR_F64[b])

    l_lms = _M1[0][0] * lr + _M1[0][1] * lg + _M1[0][2] * lb
    m_lms = _M1[1][0] * lr + _M1[1][1] * lg + _M1[1][2] * lb
    s_lms = _M1[2][0] * lr + _M1[2][1] * lg + _M1[2][2] * lb

    l_cbrt = math.cbrt(l_lms)
    m_cbrt = math.cbrt(m_lms)
    s_cbrt = math.cbrt(s_lms)

    l_ok = _M2[0][0] * l_cbrt + _M2[0][1] * m_cbrt + _M2[0][2] * s_cbrt
    a_ok = _M2[1][0] * l_cbrt + _M2[1][1] * m_cbrt + _M2[1][2] * s_cbrt
    b_ok = _M2[2][0] * l_cbrt + _M2[2][1] * m_cbrt + _M2[2][2] * s_cbrt
    return (l_ok, a_ok, b_ok)


def srgb_u8_array_to_oklab(rgb: np.ndarray, *, dtype: np.dtype | type = np.float32) -> np.ndarray:
    """Vectorized conversion from uint8 sRGB array (..., 3) to OKLab (..., 3)."""
    if not isinstance(rgb, np.ndarray) or rgb.ndim < 1 or rgb.shape[-1] != 3 or rgb.dtype != np.uint8:
        raise ValueError("rgb must be a uint8 numpy.ndarray with last dimension equal to 3")

    target_dtype = np.dtype(dtype)
    if target_dtype == np.float32:
        lut = _SRGB_TO_LINEAR_F32
        m1_t = _M1_T_F32
        m2_t = _M2_T_F32
    elif target_dtype == np.float64:
        lut = _SRGB_TO_LINEAR_F64
        m1_t = _M1_T_F64
        m2_t = _M2_T_F64
    else:
        raise ValueError(f"Unsupported dtype {dtype!r}; expected np.float32 or np.float64")

    linear = lut[rgb]
    lms = linear @ m1_t
    np.cbrt(lms, out=lms)
    return lms @ m2_t


def parse_paintnet_palette(
    path: str | Path,
) -> tuple[str, list[tuple[str, tuple[int, int, int, int]]]]:
    """Parse a paint.net .txt palette file into (palette_name, [(hex_str, (a, r, g, b)), ...])."""
    palette_path = Path(path)
    text = palette_path.read_text(encoding="utf-8")

    palette_name = palette_path.stem
    entries: list[tuple[str, tuple[int, int, int, int]]] = []

    for line_no, raw_line in enumerate(text.splitlines(), start=1):
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith(";"):
            header = line[1:].strip()
            if header.lower().startswith("palette name:"):
                parsed_name = header.split(":", 1)[1].strip()
                if parsed_name:
                    palette_name = parsed_name
            continue

        if len(line) != 8:
            raise ValueError(f"Line {line_no} in {palette_path} is not 8-digit AARRGGBB hex: {line!r}")

        try:
            a = int(line[0:2], 16)
            r = int(line[2:4], 16)
            g = int(line[4:6], 16)
            b = int(line[6:8], 16)
        except ValueError as exc:
            raise ValueError(f"Invalid hex color on line {line_no} in {palette_path}: {line!r}") from exc

        entries.append((line.upper(), (a, r, g, b)))

    if not entries:
        raise ValueError(f"No palette colors found in {palette_path}")

    return palette_name, entries

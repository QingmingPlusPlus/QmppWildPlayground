"""OKLab color conversion and high-speed AAP-Splendor128 image color mapping."""

from .mapper import map_image, map_image_file, map_rgb_array, map_rgba_array
from .oklab import parse_paintnet_palette, srgb_u8_array_to_oklab, srgb_u8_to_oklab
from .palette_data import PALETTE_ARGB, PALETTE_NAME, PALETTE_OKLAB, PALETTE_RGB

__all__ = [
    "PALETTE_ARGB",
    "PALETTE_NAME",
    "PALETTE_OKLAB",
    "PALETTE_RGB",
    "map_image",
    "map_image_file",
    "map_rgb_array",
    "map_rgba_array",
    "parse_paintnet_palette",
    "srgb_u8_array_to_oklab",
    "srgb_u8_to_oklab",
]

"""Convert AI-generated pseudo-pixel-art images into crisp 1:1 pixel art."""

from .cli import detect_image_file, pixelize_image_file
from .detect import AxisCandidate, GridDetection, detect_grid_from_array, detect_grid_from_image
from .grid import GridSpec, parse_cell_size, parse_offset, parse_target_size, resolve_grid
from .sampler import METHODS, pixelize_array, pixelize_image, render_grid_overlay

__all__ = [
    "AxisCandidate",
    "GridDetection",
    "GridSpec",
    "METHODS",
    "detect_grid_from_array",
    "detect_grid_from_image",
    "detect_image_file",
    "parse_cell_size",
    "parse_offset",
    "parse_target_size",
    "pixelize_array",
    "pixelize_image",
    "pixelize_image_file",
    "render_grid_overlay",
    "resolve_grid",
]

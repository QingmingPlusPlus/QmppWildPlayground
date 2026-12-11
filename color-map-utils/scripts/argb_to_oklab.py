"""Convert paint.net ARGB palette colors to OKLab and emit color_map_utils/palette_data.py."""

from __future__ import annotations

from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import sys

_PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(_PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(_PROJECT_ROOT))


def _load_oklab_module():
    # Load oklab.py directly so generating palette_data.py works even when palette_data.py does not exist yet.
    oklab_path = _PROJECT_ROOT / "color_map_utils" / "oklab.py"
    spec = spec_from_file_location("color_map_utils.oklab", oklab_path)
    if spec is None or spec.loader is None:
        raise ImportError(f"Unable to load oklab module from {oklab_path}")
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


_oklab = _load_oklab_module()
parse_paintnet_palette = _oklab.parse_paintnet_palette
srgb_u8_to_oklab = _oklab.srgb_u8_to_oklab

DEFAULT_INPUT_PATH = _PROJECT_ROOT / "palettes" / "aap-splendor128.txt"
DEFAULT_OUTPUT_PATH = _PROJECT_ROOT / "color_map_utils" / "palette_data.py"


def _format_module(
    palette_name: str,
    entries: list[tuple[str, tuple[int, int, int, int]]],
    oklab_values: list[tuple[float, float, float]],
    source_rel: str,
) -> str:
    lines = [
        f'"""Auto-generated OKLab palette constants from {source_rel}.',
        "",
        "Do not edit manually; regenerate with: python scripts/argb_to_oklab.py",
        '"""',
        "",
        f"PALETTE_NAME: str = {palette_name!r}",
        "",
        "PALETTE_ARGB: tuple[str, ...] = (",
    ]
    for hex_str, _ in entries:
        lines.append(f"    {hex_str!r},")
    lines.extend([")", "", "PALETTE_RGB: tuple[tuple[int, int, int], ...] = ("])

    for _, (_, r, g, b) in entries:
        lines.append(f"    ({r}, {g}, {b}),")
    lines.extend([")", "", "PALETTE_OKLAB: tuple[tuple[float, float, float], ...] = ("])

    for l_val, a_val, b_val in oklab_values:
        lines.append(f"    ({l_val!r}, {a_val!r}, {b_val!r}),")
    lines.append(")")
    lines.append("")
    return "\n".join(lines)


def generate_palette_module(
    input_path: Path = DEFAULT_INPUT_PATH,
    output_path: Path = DEFAULT_OUTPUT_PATH,
) -> Path:
    """Parse ARGB palette, convert each color to OKLab, and write palette_data.py."""
    palette_name, entries = parse_paintnet_palette(input_path)
    if input_path.name == DEFAULT_INPUT_PATH.name and len(entries) != 128:
        raise ValueError(f"Expected 128 colors in {input_path}, got {len(entries)}")

    oklab_values = [srgb_u8_to_oklab(r, g, b) for _, (_, r, g, b) in entries]
    try:
        source_rel = input_path.relative_to(_PROJECT_ROOT).as_posix()
    except ValueError:
        source_rel = input_path.name
    module_source = _format_module(palette_name, entries, oklab_values, source_rel)
    output_path.write_text(module_source, encoding="utf-8")
    return output_path


def main() -> int:
    output_path = generate_palette_module()
    palette_name, entries = parse_paintnet_palette(DEFAULT_INPUT_PATH)
    oklab_values = [srgb_u8_to_oklab(r, g, b) for _, (_, r, g, b) in entries]

    print(f"Palette: {palette_name} ({len(entries)} colors) -> {output_path}")
    sample_indices = [*range(min(3, len(entries))), *range(max(3, len(entries) - 3), len(entries))]
    for idx in sample_indices:
        hex_str, (_, r, g, b) = entries[idx]
        l_val, a_val, b_val = oklab_values[idx]
        print(f"  [{idx:3d}] #{hex_str} RGB({r:3d},{g:3d},{b:3d}) -> OKLab({l_val:.6f}, {a_val:+.6f}, {b_val:+.6f})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Unit tests for color_map_utils and scripts/argb_to_oklab.py."""

from __future__ import annotations

from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import numpy as np
from PIL import Image

from color_map_utils import (
    PALETTE_ARGB,
    PALETTE_NAME,
    PALETTE_OKLAB,
    PALETTE_RGB,
    map_image,
    map_rgb_array,
    map_rgba_array,
    parse_paintnet_palette,
    srgb_u8_array_to_oklab,
    srgb_u8_to_oklab,
)

_PROJECT_ROOT = Path(__file__).resolve().parent.parent


class TestOklabAndPalette(unittest.TestCase):
    def test_reference_srgb_to_oklab_values(self) -> None:
        cases = [
            ((0, 0, 0), (0.0, 0.0, 0.0), 1e-12),
            ((255, 255, 255), (1.0, 0.0, 0.0), 1e-6),
            ((255, 0, 0), (0.627955, 0.224863, 0.125846), 1e-5),
            ((0, 255, 0), (0.866440, -0.233887, 0.179498), 1e-5),
            ((0, 0, 255), (0.452014, -0.032457, -0.311528), 1e-5),
        ]
        for (r, g, b), expected, tol in cases:
            actual = srgb_u8_to_oklab(r, g, b)
            for a_val, e_val in zip(actual, expected):
                self.assertAlmostEqual(a_val, e_val, delta=tol)

    def test_scalar_and_vectorized_consistency(self) -> None:
        rng = np.random.default_rng(42)
        samples = rng.integers(0, 256, size=(200, 3), dtype=np.uint8)
        vec_f64 = srgb_u8_array_to_oklab(samples, dtype=np.float64)
        vec_f32 = srgb_u8_array_to_oklab(samples, dtype=np.float32)

        for idx, (r, g, b) in enumerate(samples.tolist()):
            scalar = srgb_u8_to_oklab(r, g, b)
            np.testing.assert_allclose(vec_f64[idx], scalar, atol=1e-12)
            np.testing.assert_allclose(vec_f32[idx], scalar, atol=1e-6)

    def test_palette_data_integrity(self) -> None:
        palette_name, entries = parse_paintnet_palette(_PROJECT_ROOT / "palettes" / "aap-splendor128.txt")
        self.assertEqual(PALETTE_NAME, palette_name)
        self.assertEqual(len(entries), 128)
        self.assertEqual(len(PALETTE_ARGB), 128)
        self.assertEqual(len(PALETTE_RGB), 128)
        self.assertEqual(len(PALETTE_OKLAB), 128)

        for idx, (hex_str, (_, r, g, b)) in enumerate(entries):
            self.assertEqual(PALETTE_ARGB[idx], hex_str)
            self.assertEqual(PALETTE_RGB[idx], (r, g, b))
            self.assertEqual(PALETTE_OKLAB[idx], srgb_u8_to_oklab(r, g, b))

    def test_generator_script_into_temp_output(self) -> None:
        script_path = _PROJECT_ROOT / "scripts" / "argb_to_oklab.py"
        spec = spec_from_file_location("argb_to_oklab_script", script_path)
        self.assertIsNotNone(spec)
        self.assertIsNotNone(spec.loader)
        module = module_from_spec(spec)
        spec.loader.exec_module(module)

        with tempfile.TemporaryDirectory() as tmpdir:
            out_file = Path(tmpdir) / "generated_palette.py"
            written = module.generate_palette_module(
                input_path=_PROJECT_ROOT / "palettes" / "aap-splendor128.txt",
                output_path=out_file,
            )
            self.assertEqual(written, out_file)
            self.assertTrue(out_file.is_file())

            gen_spec = spec_from_file_location("generated_palette", out_file)
            self.assertIsNotNone(gen_spec)
            self.assertIsNotNone(gen_spec.loader)
            gen_mod = module_from_spec(gen_spec)
            gen_spec.loader.exec_module(gen_mod)
            self.assertEqual(gen_mod.PALETTE_NAME, PALETTE_NAME)
            self.assertEqual(gen_mod.PALETTE_RGB, PALETTE_RGB)
            self.assertEqual(gen_mod.PALETTE_OKLAB, PALETTE_OKLAB)


class TestColorMapper(unittest.TestCase):
    def test_identity_mapping_for_palette_colors(self) -> None:
        palette_img = np.asarray(PALETTE_RGB, dtype=np.uint8).reshape(8, 16, 3)
        mapped = map_rgb_array(palette_img)
        np.testing.assert_array_equal(mapped, palette_img)

    def test_exact_vs_bruteforce_float64_and_chunk_consistency(self) -> None:
        rng = np.random.default_rng(12345)
        pixels = rng.integers(0, 256, size=(50, 100, 3), dtype=np.uint8)

        mapped_default = map_rgb_array(pixels)
        mapped_small_chunk = map_rgb_array(pixels, chunk_size=17)
        np.testing.assert_array_equal(mapped_default, mapped_small_chunk)

        palette_oklab_f64 = np.asarray(PALETTE_OKLAB, dtype=np.float64)
        palette_rgb_u8 = np.asarray(PALETTE_RGB, dtype=np.uint8)

        flat_pixels = pixels.reshape(-1, 3)
        flat_oklab_f64 = srgb_u8_array_to_oklab(flat_pixels, dtype=np.float64)
        diff = flat_oklab_f64[:, None, :] - palette_oklab_f64[None, :, :]
        dists = np.linalg.norm(diff, axis=-1)
        min_dists = np.min(dists, axis=1)

        mapped_oklab_f64 = srgb_u8_array_to_oklab(mapped_default.reshape(-1, 3), dtype=np.float64)
        actual_dists = np.linalg.norm(flat_oklab_f64 - mapped_oklab_f64, axis=-1)
        np.testing.assert_allclose(actual_dists, min_dists, atol=1e-6)

        palette_set = set(PALETTE_RGB)
        for rgb in mapped_default.reshape(-1, 3).tolist():
            self.assertIn(tuple(rgb), palette_set)
        self.assertEqual(palette_rgb_u8.shape, (128, 3))

    def test_rgba_preserves_alpha_and_skips_fully_transparent(self) -> None:
        rgba = np.array(
            [
                [[255, 0, 0, 0], [12, 34, 56, 0]],
                [[250, 120, 40, 128], [0, 255, 180, 255]],
            ],
            dtype=np.uint8,
        )
        mapped = map_rgba_array(rgba)
        np.testing.assert_array_equal(mapped[..., 3], rgba[..., 3])
        np.testing.assert_array_equal(mapped[0, 0], rgba[0, 0])
        np.testing.assert_array_equal(mapped[0, 1], rgba[0, 1])

        palette_set = set(PALETTE_RGB)
        self.assertIn(tuple(mapped[1, 0, :3].tolist()), palette_set)
        self.assertIn(tuple(mapped[1, 1, :3].tolist()), palette_set)

    def test_all_transparent_rgba(self) -> None:
        rgba = np.zeros((4, 5, 4), dtype=np.uint8)
        rgba[..., 0] = 77
        rgba[..., 1] = 88
        rgba[..., 2] = 99
        mapped = map_rgba_array(rgba)
        np.testing.assert_array_equal(mapped, rgba)

    def test_pil_image_modes_and_palette_transparency(self) -> None:
        gray = Image.fromarray(np.array([[0, 128, 255]], dtype=np.uint8), mode="L")
        gray_mapped = map_image(gray)
        self.assertEqual(gray_mapped.mode, "RGB")

        with tempfile.TemporaryDirectory() as tmpdir:
            p_path = Path(tmpdir) / "paletted_trans.png"
            base_rgba = Image.fromarray(
                np.array(
                    [
                        [[10, 20, 30, 0], [200, 100, 50, 255]],
                    ],
                    dtype=np.uint8,
                ),
                mode="RGBA",
            )
            p_img = base_rgba.convert("P")
            p_img.save(p_path)

            with Image.open(p_path) as loaded:
                mapped = map_image(loaded)
                self.assertEqual(mapped.mode, "RGBA")
                arr = np.asarray(mapped)
                self.assertEqual(arr[0, 0, 3], 0)
                self.assertEqual(arr[0, 1, 3], 255)
                self.assertIn(tuple(arr[0, 1, :3].tolist()), set(PALETTE_RGB))

    def test_cli_end_to_end(self) -> None:
        palette_set = set(PALETTE_RGB)
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            input_path = tmp / "sample.png"
            explicit_out = tmp / "nested" / "out.png"

            src = Image.fromarray(
                np.array(
                    [
                        [[255, 10, 10, 0], [250, 100, 30, 200]],
                        [[40, 200, 120, 255], [15, 25, 180, 255]],
                    ],
                    dtype=np.uint8,
                ),
                mode="RGBA",
            )
            src.save(input_path)

            res_explicit = subprocess.run(
                [sys.executable, "-m", "color_map_utils", str(input_path), str(explicit_out)],
                cwd=str(_PROJECT_ROOT),
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res_explicit.returncode, 0, msg=res_explicit.stderr)
            self.assertTrue(explicit_out.is_file())
            with Image.open(explicit_out) as out_img:
                self.assertEqual(out_img.size, (2, 2))
                self.assertEqual(out_img.mode, "RGBA")
                out_arr = np.asarray(out_img)
                self.assertEqual(out_arr[0, 0, 3], 0)
                for y, x in ((0, 1), (1, 0), (1, 1)):
                    self.assertIn(tuple(out_arr[y, x, :3].tolist()), palette_set)

            res_default = subprocess.run(
                [sys.executable, "-m", "color_map_utils", str(input_path)],
                cwd=str(_PROJECT_ROOT),
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res_default.returncode, 0, msg=res_default.stderr)
            default_out = tmp / "sample_mapped.png"
            self.assertTrue(default_out.is_file())


if __name__ == "__main__":
    unittest.main()

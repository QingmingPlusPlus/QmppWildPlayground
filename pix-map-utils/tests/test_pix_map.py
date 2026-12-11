from __future__ import annotations

import io
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
import tempfile
import unittest

import numpy as np
from PIL import Image

from pix_map_utils import (
    METHODS,
    detect_grid_from_array,
    parse_cell_size,
    parse_offset,
    parse_target_size,
    pixelize_array,
    pixelize_image,
    render_grid_overlay,
    resolve_grid,
)
from pix_map_utils.cli import main
from pix_map_utils.grid import compute_cell_bounds, compute_cell_centers


def _upscale_nearest_fractional(gt: np.ndarray, out_w: int, out_h: int) -> np.ndarray:
    """Render a ground-truth grid into arbitrary fractional-cell dimensions via pixel-center nearest-neighbor."""
    gh, gw = gt.shape[:2]
    ys = np.clip(np.floor((np.arange(out_h) + 0.5) * (gh / out_h)).astype(np.int64), 0, gh - 1)
    xs = np.clip(np.floor((np.arange(out_w) + 0.5) * (gw / out_w)).astype(np.int64), 0, gw - 1)
    return gt[ys[:, None], xs[None, :]].copy()


class TestParsersAndGrid(unittest.TestCase):
    def test_parse_target_size_valid_and_invalid(self) -> None:
        self.assertEqual(parse_target_size("96"), (96, 96))
        self.assertEqual(parse_target_size("96x64"), (96, 64))
        self.assertEqual(parse_target_size(" 128 X 80 "), (128, 80))
        self.assertEqual(parse_target_size("32,48"), (32, 48))

        for bad in ("", "0", "-4", "96x0", "12.5", "10x20x30", "abc"):
            with self.assertRaises(ValueError):
                parse_target_size(bad)

    def test_parse_cell_size_valid_and_invalid(self) -> None:
        self.assertEqual(parse_cell_size("21.33"), (21.33, 21.33))
        self.assertEqual(parse_cell_size("21.33x22.5"), (21.33, 22.5))
        self.assertEqual(parse_cell_size("10, 12.5"), (10.0, 12.5))

        for bad in ("", "0.9", "-2", "10x0.5", "nan", "inf", "1x2x3"):
            with self.assertRaises(ValueError):
                parse_cell_size(bad)

    def test_parse_offset_valid_and_invalid(self) -> None:
        self.assertEqual(parse_offset("0"), (0.0, 0.0))
        self.assertEqual(parse_offset("2,1"), (2.0, 1.0))
        self.assertEqual(parse_offset("1.5x3.25"), (1.5, 3.25))

        for bad in ("", "-1,0", "0,-0.1", "nan", "1,2,3"):
            with self.assertRaises(ValueError):
                parse_offset(bad)

    def test_resolve_grid_fractional_epsilon_and_remainder(self) -> None:
        grid = resolve_grid(1024, 1024, cell_size=(1024.0 / 96.0, 1024.0 / 96.0))
        self.assertEqual((grid.target_width, grid.target_height), (96, 96))
        self.assertEqual((grid.remainder_x, grid.remainder_y), (0.0, 0.0))

        grid_rem = resolve_grid(100, 95, cell_size=(10.0, 10.0), offset=(3.0, 2.0))
        self.assertEqual((grid_rem.target_width, grid_rem.target_height), (9, 9))
        self.assertAlmostEqual(grid_rem.remainder_x, 7.0)
        self.assertAlmostEqual(grid_rem.remainder_y, 3.0)

        with self.assertRaises(ValueError):
            resolve_grid(100, 100, target_size=(16, 16), cell_size=(6.0, 6.0))
        with self.assertRaises(ValueError):
            resolve_grid(100, 100, target_size=(101, 10))
        with self.assertRaises(ValueError):
            resolve_grid(100, 100, target_size=(10, 10), offset=(100.0, 0.0))

    def test_tiny_cell_high_margin_bounds_fallback(self) -> None:
        grid = resolve_grid(12, 12, cell_size=(2.0, 2.0))
        x0, x1, y0, y1 = compute_cell_bounds(grid, margin=0.49)
        self.assertEqual(len(x0), 6)
        self.assertTrue(np.all(x1 > x0))
        self.assertTrue(np.all(y1 > y0))
        self.assertTrue(np.all(x0 >= 0) and np.all(x1 <= 12))
        self.assertTrue(np.all(y0 >= 0) and np.all(y1 <= 12))

        cx, cy = compute_cell_centers(grid)
        self.assertEqual(len(cx), 6)
        self.assertEqual(len(cy), 6)


class TestSamplersAndOverlay(unittest.TestCase):
    def test_clean_integer_grid_all_methods_exact(self) -> None:
        rng = np.random.default_rng(7)
        gt = rng.integers(0, 256, size=(12, 16, 3), dtype=np.uint8)
        src = np.repeat(np.repeat(gt, 8, axis=0), 8, axis=1)
        grid = resolve_grid(src.shape[1], src.shape[0], target_size=(16, 12))

        for method in METHODS:
            out = pixelize_array(src, grid, method=method, margin=0.25)
            np.testing.assert_array_equal(out, gt, err_msg=f"Mismatch for method={method}")

    def test_fractional_noisy_edge_blurred_grid(self) -> None:
        rng = np.random.default_rng(123)
        gt = rng.integers(20, 236, size=(32, 32, 3), dtype=np.uint8)
        src = _upscale_nearest_fractional(gt, 341, 341).astype(np.float32)

        # Simulate anti-aliased borders and mild JPEG noise inside cells.
        blurred = src.copy()
        blurred[1:-1, 1:-1] = (
            0.7 * src[1:-1, 1:-1]
            + 0.075 * src[:-2, 1:-1]
            + 0.075 * src[2:, 1:-1]
            + 0.075 * src[1:-1, :-2]
            + 0.075 * src[1:-1, 2:]
        )
        noisy = np.clip(np.rint(blurred + rng.integers(-2, 3, size=src.shape)), 0, 255).astype(np.uint8)
        grid = resolve_grid(341, 341, target_size=(32, 32))

        out_med = pixelize_array(noisy, grid, method="median", margin=0.25)
        out_mode = pixelize_array(noisy, grid, method="mode", margin=0.25)
        out_full_mean = pixelize_array(noisy, grid, method="mean", margin=0.0)

        err_med = np.abs(out_med.astype(np.int32) - gt.astype(np.int32)).mean()
        err_mode = np.abs(out_mode.astype(np.int32) - gt.astype(np.int32)).mean()
        err_full = np.abs(out_full_mean.astype(np.int32) - gt.astype(np.int32)).mean()

        self.assertLess(err_med, err_full)
        self.assertLess(err_mode, err_full)
        self.assertLess(err_med, 2.5)
        self.assertLess(err_mode, 2.5)

    def test_offset_recovery(self) -> None:
        rng = np.random.default_rng(99)
        gt = rng.integers(0, 256, size=(8, 10, 3), dtype=np.uint8)
        core = np.repeat(np.repeat(gt, 6, axis=0), 6, axis=1)
        padded = np.pad(core, ((5, 2), (4, 3), (0, 0)), mode="constant", constant_values=0)

        grid = resolve_grid(padded.shape[1], padded.shape[0], cell_size=(6.0, 6.0), offset=(4.0, 5.0))
        self.assertEqual((grid.target_width, grid.target_height), (10, 8))
        out = pixelize_array(padded, grid, method="median", margin=0.25)
        np.testing.assert_array_equal(out, gt)

    def test_rgba_preserves_alpha_without_black_halo(self) -> None:
        # 2x2 target cells, each 8x8 pixels: left transparent (0,0,0,0), right solid red (220,40,30,255)
        # Put 1px transparent border inside the right cell's outer edge to test margin/alpha filtering.
        src = np.zeros((16, 16, 4), dtype=np.uint8)
        src[:, 8:] = [220, 40, 30, 255]
        # Even with margin=0.0, if 2 rows at top of cell (0,1) are transparent black (0,0,0,0),
        # RGB must NOT darken toward 0 when cell alpha > 0.
        src[:2, 8:] = [0, 0, 0, 0]

        grid = resolve_grid(16, 16, target_size=(2, 2))
        for method in ("median", "mean", "mode"):
            out = pixelize_array(src, grid, method=method, margin=0.0)
            np.testing.assert_array_equal(out[0, 0], [0, 0, 0, 0])
            np.testing.assert_array_equal(out[0, 1, :3], [220, 40, 30])
            self.assertGreater(out[0, 1, 3], 0)

    def test_render_grid_overlay(self) -> None:
        img = Image.new("RGB", (64, 48), (120, 180, 90))
        grid = resolve_grid(64, 48, cell_size=(10.0, 10.0), offset=(2.0, 3.0))
        for method in ("median", "center"):
            ov = render_grid_overlay(img, grid, method=method, margin=0.25)
            self.assertEqual(ov.size, (64, 48))
            self.assertEqual(ov.mode, "RGBA")


class TestAutoDetectAndCLI(unittest.TestCase):
    def test_detect_rectangular_shifted_grid(self) -> None:
        rng = np.random.default_rng(42)
        gt = rng.integers(0, 256, size=(16, 32, 3), dtype=np.uint8)
        core = np.repeat(np.repeat(gt, 20, axis=0), 12, axis=1)
        shifted = np.pad(core, ((7, 0), (4, 0), (0, 0)), mode="edge")

        det = detect_grid_from_array(shifted)
        self.assertAlmostEqual(det.grid.cell_width, 12.0, delta=0.1)
        self.assertAlmostEqual(det.grid.cell_height, 20.0, delta=0.1)
        self.assertAlmostEqual(det.grid.offset_x, 4.0, delta=0.5)
        self.assertAlmostEqual(det.grid.offset_y, 7.0, delta=0.5)

        det_pinned = detect_grid_from_array(shifted, offset=(4.0, 7.0))
        self.assertEqual((det_pinned.grid.target_width, det_pinned.grid.target_height), (32, 16))

    def test_detect_fractional_blurred_grid(self) -> None:
        rng = np.random.default_rng(2026)
        gt = rng.integers(0, 256, size=(48, 48, 3), dtype=np.uint8)
        src = _upscale_nearest_fractional(gt, 512, 512).astype(np.float32)
        src[1:-1, 1:-1] = 0.8 * src[1:-1, 1:-1] + 0.05 * (
            src[:-2, 1:-1] + src[2:, 1:-1] + src[1:-1, :-2] + src[1:-1, 2:]
        )
        det = detect_grid_from_array(np.clip(np.rint(src), 0, 255).astype(np.uint8))
        self.assertEqual((det.grid.target_width, det.grid.target_height), (48, 48))
        self.assertEqual((det.grid.offset_x, det.grid.offset_y), (0.0, 0.0))

    def test_detect_flat_image_raises(self) -> None:
        flat = np.full((64, 64, 3), 128, dtype=np.uint8)
        with self.assertRaises(ValueError):
            detect_grid_from_array(flat)

    def test_cli_end_to_end(self) -> None:
        rng = np.random.default_rng(11)
        gt = rng.integers(0, 256, size=(12, 12, 3), dtype=np.uint8)
        src = np.repeat(np.repeat(gt, 10, axis=0), 10, axis=1)

        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            in_path = tmp_dir / "sample.png"
            Image.fromarray(src, mode="RGB").save(in_path)

            # 1) --target with default output & default --grid-overlay
            stdout = io.StringIO()
            with redirect_stdout(stdout):
                rc = main([str(in_path), "--target", "12", "--grid-overlay"])
            self.assertEqual(rc, 0)
            self.assertTrue((tmp_dir / "sample_pixel.png").is_file())
            self.assertTrue((tmp_dir / "sample_pixel_grid.png").is_file())
            with Image.open(tmp_dir / "sample_pixel.png") as out_img:
                self.assertEqual(out_img.size, (12, 12))
                np.testing.assert_array_equal(np.asarray(out_img), gt)

            # 2) --cell with custom output & custom --grid-overlay path
            custom_out = tmp_dir / "out_cell.png"
            custom_grid = tmp_dir / "custom_grid.png"
            with redirect_stdout(io.StringIO()):
                rc = main([str(in_path), str(custom_out), "--cell", "10", "--grid-overlay", str(custom_grid)])
            self.assertEqual(rc, 0)
            self.assertTrue(custom_out.is_file())
            self.assertTrue(custom_grid.is_file())

            # 3) --detect
            det_out = io.StringIO()
            with redirect_stdout(det_out):
                rc = main([str(in_path), "--detect"])
            self.assertEqual(rc, 0)
            self.assertIn("12x12", det_out.getvalue())

            # 4) --auto
            auto_out = tmp_dir / "out_auto.png"
            with redirect_stdout(io.StringIO()):
                rc = main([str(in_path), str(auto_out), "--auto"])
            self.assertEqual(rc, 0)
            with Image.open(auto_out) as img_auto:
                np.testing.assert_array_equal(np.asarray(img_auto), gt)

            # 5) Error cases: missing file & invalid margin
            stderr = io.StringIO()
            with redirect_stderr(stderr):
                rc_missing = main([str(tmp_dir / "missing.png"), "--target", "12"])
            self.assertEqual(rc_missing, 1)

            with redirect_stderr(io.StringIO()):
                rc_margin = main([str(in_path), "--target", "12", "--margin", "0.6"])
            self.assertEqual(rc_margin, 1)

            # 6) Mutual exclusion conflict raises SystemExit(2) from argparse
            with redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit) as ctx:
                    main([str(in_path), "--target", "12", "--cell", "10"])
            self.assertEqual(ctx.exception.code, 2)


if __name__ == "__main__":
    unittest.main()

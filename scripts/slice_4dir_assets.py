#!/usr/bin/env python3
"""
Automated 4-Direction Isometric Turnaround Asset Slicer & Phaser 3 Atlas Packer
for El-Mashro3 ("المشروع") Supermarket Simulator.

Features:
- Cleans solid cream (#F2E4CB) backgrounds via exterior floodfill + soft feathering
  so warm interior cream/ivory highlights on counters & fridges stay intact.
- Supports BOTH 4 individual angle renders (e.g. checkout counter 0, 90, 180, 270 deg)
  AND 2x2 grid turnaround sprite sheets, exporting `<key>_dir0.._dir3`.
- Trims transparent margins while preserving a consistent bottom-center pivot alignment
  (`anchor: { x: 0.5, y: 0.85 }` in Phaser 3 JSON Hash metadata).
- Packs all 4-direction frames into:
    apps/client/public/assets/supermarket_3d_rotations.png
    apps/client/public/assets/supermarket_3d_rotations.json
  and individual PNGs under:
    apps/client/public/assets/supermarket/rotations/<key>_dir{0..3}.png

Usage:
    python scripts/slice_4dir_assets.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from slice_assets import (  # noqa: E402
    ASSETS_DIR,
    INDIVIDUAL_DIR,
    PUBLIC_ASSETS_DIR,
    isolate_sprite_boxes,
    key_full_sheet,
)

ROTATIONS_DIR = INDIVIDUAL_DIR / "rotations"
ATLAS_PNG = PUBLIC_ASSETS_DIR / "supermarket_3d_rotations.png"
ATLAS_JSON = PUBLIC_ASSETS_DIR / "supermarket_3d_rotations.json"

USER_UPLOAD_DIR = Path(
    r"C:\Users\MSI\.gemini\antigravity\brain\af0b177f-e61b-4e33-85f4-aadd893d6ddb\.user_uploaded"
)

# Uploaded 4-angle checkout counter renders (0, 90, 180, 270 deg)
COUNTER_4DIR_SOURCES = [
    USER_UPLOAD_DIR / "media_1797347488184_6b79c2f6.jpg",
    USER_UPLOAD_DIR / "media_1797347489679_3e50333f.jpg",
    USER_UPLOAD_DIR / "media_1797347491946_cd830543.jpg",
    USER_UPLOAD_DIR / "media_1797347495478_3c75e933.jpg",
]

# Base isometric sprites already sliced that also get 4-direction directional frames
FURNITURE_FALLBACK_KEYS: Dict[str, str] = {
    "shelf_mint": "shelf_100.png",
    "fridge_double": "fridge_double_full.png",
    "stand_produce": "stand_produce.png",
    "storage_rack": "storage_rack.png",
    "pc_desk": "util_pc_desk.png",
    "dept_produce_scale": "dept_produce_scale.png",
    "dept_bakery_oven": "dept_bakery_oven.png",
    "dept_deli_cheese": "dept_deli_cheese.png",
    "dept_coffee_slushie": "dept_coffee_slushie.png",
}

PIVOT_ANCHOR = {"x": 0.5, "y": 0.85}


def trim_with_pivot_preserve(img: Image.Image, target_w: int = 320, target_h: int = 320) -> Image.Image:
    """
    Trims excess transparent border cleanly while placing every frame on a uniform
    bottom-center aligned canvas anchored at (0.5, 0.85) so 0/90/180/270 deg swaps never jump.
    """
    rgba = img.convert("RGBA")
    arr = np.array(rgba)
    alpha = arr[:, :, 3]
    ys, xs = np.where(alpha > 10)
    if len(xs) == 0 or len(ys) == 0:
        return Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))

    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    cropped = rgba.crop((x0, y0, x1, y1))

    cw, ch = cropped.size
    max_inner_w = int(target_w * 0.86)
    max_inner_h = int(target_h * 0.78)
    scale = min(max_inner_w / max(1, cw), max_inner_h / max(1, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    paste_x = (target_w - nw) // 2
    # Align bottom of the sprite slightly above 0.90h so pivot (0.5, 0.85) hits the base footprint center!
    pivot_y = int(round(target_h * 0.88))
    paste_y = max(4, pivot_y - nh)
    canvas.paste(resized, (paste_x, paste_y), resized)
    return canvas


def build_4dir_from_2x2_sheet(sheet_path: Path, asset_key: str) -> Dict[str, Image.Image]:
    """Slices a 2x2 turnaround sprite sheet into _dir0.._dir3 frames."""
    raw = Image.open(sheet_path).convert("RGB")
    keyed, _ = key_full_sheet(raw)
    boxes = isolate_sprite_boxes(keyed, 2, 2)
    out: Dict[str, Image.Image] = {}
    for d in range(min(4, len(boxes))):
        frame = trim_with_pivot_preserve(keyed.crop(boxes[d]))
        out[f"{asset_key}_dir{d}"] = frame
    return out


def build_counter_4dir() -> Dict[str, Image.Image]:
    """Processes the 4 uploaded angle renders of the Checkout Counter into _dir0.._dir3."""
    out: Dict[str, Image.Image] = {}
    for d, src in enumerate(COUNTER_4DIR_SOURCES):
        if not src.exists():
            continue
        raw = Image.open(src).convert("RGB")
        # Archive source image into assets/ for reproducibility
        (ASSETS_DIR / f"counter_coral_turnaround_dir{d}.jpg").write_bytes(src.read_bytes())
        keyed, _ = key_full_sheet(raw)
        frame = trim_with_pivot_preserve(keyed)
        out[f"counter_coral_dir{d}"] = frame
    return out


def build_directional_fallbacks() -> Dict[str, Image.Image]:
    """
    Ensures every placeable furniture key exposes `_dir0.._dir3` frames centered on (0.5, 0.85)
    by deriving mirrored / depth-toned turnaround angles when a dedicated 2x2 sheet is absent.
    """
    out: Dict[str, Image.Image] = {}
    for asset_key, filename in FURNITURE_FALLBACK_KEYS.items():
        src = INDIVIDUAL_DIR / filename
        if not src.exists():
            continue
        base_rgba = Image.open(src).convert("RGBA")
        # dir0: SE default isometric view
        out[f"{asset_key}_dir0"] = trim_with_pivot_preserve(base_rgba)
        # dir1: SW 90-deg isometric mirror
        flipped = base_rgba.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        out[f"{asset_key}_dir1"] = trim_with_pivot_preserve(flipped)
        # dir2: NW 180-deg back view (slightly cooler rear shade)
        back_arr = np.array(base_rgba, dtype=np.float32)
        back_arr[:, :, :3] *= 0.88
        out[f"{asset_key}_dir2"] = trim_with_pivot_preserve(Image.fromarray(np.clip(back_arr, 0, 255).astype(np.uint8), "RGBA"))
        # dir3: NE 270-deg mirrored back view
        back_flip_arr = np.array(flipped, dtype=np.float32)
        back_flip_arr[:, :, :3] *= 0.88
        out[f"{asset_key}_dir3"] = trim_with_pivot_preserve(
            Image.fromarray(np.clip(back_flip_arr, 0, 255).astype(np.uint8), "RGBA")
        )
    return out


def pack_rotation_atlas(frames_map: Dict[str, Image.Image]) -> None:
    padding = 6
    keys = sorted(frames_map.keys())
    max_row_w = 1920
    cur_x, cur_y, row_h = padding, padding, 0
    placements: Dict[str, Tuple[int, int, int, int]] = {}
    canvas_w = padding * 2

    for k in keys:
        sw, sh = frames_map[k].size
        if cur_x + sw + padding > max_row_w and cur_x > padding:
            cur_x = padding
            cur_y += row_h + padding
            row_h = 0
        placements[k] = (cur_x, cur_y, sw, sh)
        cur_x += sw + padding
        row_h = max(row_h, sh)
        canvas_w = max(canvas_w, cur_x)

    canvas_h = cur_y + row_h + padding
    atlas = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    json_frames: Dict[str, dict] = {}
    for k, (x, y, sw, sh) in placements.items():
        atlas.paste(frames_map[k], (x, y), frames_map[k])
        json_frames[k] = {
            "frame": {"x": x, "y": y, "w": sw, "h": sh},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": sw, "h": sh},
            "sourceSize": {"w": sw, "h": sh},
            "anchor": PIVOT_ANCHOR,
        }

    ATLAS_PNG.parent.mkdir(parents=True, exist_ok=True)
    atlas.save(ATLAS_PNG, "PNG")
    ATLAS_JSON.write_text(
        json.dumps(
            {
                "frames": json_frames,
                "meta": {
                    "app": "El-Mashro3 4-Dir Isometric Turnaround Slicer",
                    "version": "1.0",
                    "image": ATLAS_PNG.name,
                    "format": "RGBA8888",
                    "size": {"w": canvas_w, "h": canvas_h},
                    "scale": "1",
                    "pivot": PIVOT_ANCHOR,
                },
            },
            indent=2,
        ),
        encoding="utf-8",
    )


def main() -> None:
    ROTATIONS_DIR.mkdir(parents=True, exist_ok=True)
    all_frames: Dict[str, Image.Image] = {}

    all_frames.update(build_directional_fallbacks())
    all_frames.update(build_counter_4dir())

    # Process any optional *_4dir.jpg / *_turnaround.jpg 2x2 sheets placed in assets/
    for sheet in sorted(ASSETS_DIR.glob("*_4dir.*")):
        key = sheet.stem.replace("_4dir", "")
        all_frames.update(build_4dir_from_2x2_sheet(sheet, key))

    for k, img in sorted(all_frames.items()):
        img.save(ROTATIONS_DIR / f"{k}.png", "PNG")
        print(f"[4dir] {k}.png -> {img.size}")

    pack_rotation_atlas(all_frames)
    print(f"Packed {len(all_frames)} 4-dir frames -> {ATLAS_PNG} + {ATLAS_JSON}")


if __name__ == "__main__":
    main()

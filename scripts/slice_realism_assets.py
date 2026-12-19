#!/usr/bin/env python3
"""
Automated Asset Slicer & Phaser 3 JSON Hash Atlas Packer for the 25 Realism Props
from assets/items/ (5 sheets x 5 props each) for El-Mashro3 Supermarket Simulator.

Features:
- Strips solid cream (#F2E4CB) backgrounds via exterior floodfill + soft alpha feathering
  so interior cream/white product highlights stay solid and crisp.
- Slices 5 rows of props (`1x5` horizontal strips -> 25 total semantic sprites).
- Exports individual RGBA PNGs -> apps/client/public/assets/supermarket/<key>.png
- Packs all 25 props into:
    apps/client/public/assets/supermarket_realism_atlas.png
    apps/client/public/assets/supermarket_realism_atlas.json

Usage:
    python scripts/slice_realism_assets.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Dict, List, Tuple

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from slice_assets import (  # noqa: E402
    INDIVIDUAL_DIR,
    PUBLIC_ASSETS_DIR,
    isolate_sprite_boxes,
    key_full_sheet,
    trim_and_normalize,
)

ITEMS_SRC_DIR = ROOT / "assets" / "items"
ATLAS_PNG = PUBLIC_ASSETS_DIR / "supermarket_realism_atlas.png"
ATLAS_JSON = PUBLIC_ASSETS_DIR / "supermarket_realism_atlas.json"

SHEET_SPECS: List[Tuple[str, List[str]]] = [
    (
        "76eaf3d5",
        [
            "checkout_bagging_rack",
            "checkout_divider",
            "checkout_candy_rack",
            "checkout_receipt_printer",
            "checkout_floor_mat",
        ],
    ),
    (
        "b93f3a8a",
        [
            "hand_trolley",
            "step_ladder",
            "mop_bucket",
            "fire_extinguisher",
            "stock_stool_scanner",
        ],
    ),
    (
        "a86aeca0",
        [
            "chalkboard_easel",
            "fawry_kiosk",
            "outdoor_table_set",
            "sanitizer_stand",
            "chip_magazine_rack",
        ],
    ),
    (
        "383764f7",
        [
            "convex_mirror",
            "pvc_curtain",
            "water_pallet",
            "wall_clock",
            "mini_counter_fridge",
        ],
    ),
    (
        "7e8bdd92",
        [
            "street_lamppost",
            "utility_box",
            "street_cats",
            "delivery_tricycle",
            "street_bollards",
        ],
    ),
]


def find_sheet(token: str) -> Path:
    matches = sorted(ITEMS_SRC_DIR.glob(f"*{token}*"))
    if not matches:
        raise FileNotFoundError(f"Could not find item sprite sheet matching '{token}' in {ITEMS_SRC_DIR}")
    return matches[0]


def pack_atlas(sprites: Dict[str, Image.Image]) -> None:
    padding = 6
    keys = sorted(sprites.keys())
    max_row_w = 1920
    cur_x, cur_y, row_h = padding, padding, 0
    placements: Dict[str, Tuple[int, int, int, int]] = {}
    canvas_w = padding * 2

    for k in keys:
        sw, sh = sprites[k].size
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
    frames: Dict[str, dict] = {}
    for k, (x, y, sw, sh) in placements.items():
        atlas.paste(sprites[k], (x, y), sprites[k])
        frames[k] = {
            "frame": {"x": x, "y": y, "w": sw, "h": sh},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": sw, "h": sh},
            "sourceSize": {"w": sw, "h": sh},
            "anchor": {"x": 0.5, "y": 0.85},
        }

    atlas.save(ATLAS_PNG, "PNG")
    ATLAS_JSON.write_text(
        json.dumps(
            {
                "frames": frames,
                "meta": {
                    "app": "El-Mashro3 Realism Props Slicer",
                    "version": "1.0",
                    "image": ATLAS_PNG.name,
                    "format": "RGBA8888",
                    "size": {"w": canvas_w, "h": canvas_h},
                    "scale": "1",
                    "pivot": {"x": 0.5, "y": 0.85},
                },
            },
            indent=2,
        ),
        encoding="utf-8",
    )


def main() -> None:
    INDIVIDUAL_DIR.mkdir(parents=True, exist_ok=True)
    exported: Dict[str, Image.Image] = {}

    for token, keys in SHEET_SPECS:
        sheet_path = find_sheet(token)
        raw = Image.open(sheet_path).convert("RGB")
        keyed, _ = key_full_sheet(raw)
        boxes = isolate_sprite_boxes(keyed, len(keys), 1)
        if len(boxes) != len(keys):
            # Fallback to uniform 5 horizontal slices if connected components merge closely
            w, h = keyed.size
            col_w = w // len(keys)
            boxes = [(i * col_w, 0, (i + 1) * col_w if i < len(keys) - 1 else w, h) for i in range(len(keys))]

        for idx, k in enumerate(keys):
            cropped = keyed.crop(boxes[idx])
            trimmed, _ = trim_and_normalize(cropped, max_dim=280)
            trimmed.save(INDIVIDUAL_DIR / f"{k}.png", "PNG")
            exported[k] = trimmed
            print(f"[realism] {k}.png -> {trimmed.size}")

    pack_atlas(exported)
    print(f"Packed {len(exported)} realism props -> {ATLAS_PNG} + {ATLAS_JSON}")


if __name__ == "__main__":
    main()

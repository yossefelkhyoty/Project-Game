#!/usr/bin/env python3
"""
Automated Asset Slicer & Phaser 3 JSON Hash Atlas Packer for Supermarket Extras:
- 4 Specialty Department Counters (`dept_deli_cheese`, `dept_bakery_oven`, `dept_coffee_slushie`, `dept_produce_scale`)
- 6 Store Utilities (`util_pc_desk`, `util_security_cam`, `util_anti_theft_gates`, `util_trash_dumpster`, `util_caution_cone`, `util_ac_unit`)
- 8 Floating Emote Bubbles (`emote_heart`, `emote_angry`, `emote_coin`, `emote_alert`, `emote_check`, `emote_empty_box`, `emote_crown`, `emote_sleep`)

Usage:
    python scripts/slice_supermarket_extras.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from slice_assets import (  # noqa: E402
    ASSETS_DIR,
    INDIVIDUAL_DIR,
    PUBLIC_ASSETS_DIR,
    find_sheet_file,
    isolate_sprite_boxes,
    key_full_sheet,
    trim_and_normalize,
)

EXTRAS_ATLAS_PNG = PUBLIC_ASSETS_DIR / "supermarket_extras.png"
EXTRAS_ATLAS_JSON = PUBLIC_ASSETS_DIR / "supermarket_extras.json"

USER_UPLOAD_DIR = Path(
    r"C:\Users\MSI\.gemini\antigravity\brain\af0b177f-e61b-4e33-85f4-aadd893d6ddb\.user_uploaded"
)
DEPTS_SRC = USER_UPLOAD_DIR / "media_1797183682812_c7194619.jpg"
EMOTES_SRC = USER_UPLOAD_DIR / "media_1797183685942_e2d2a7e5.jpg"

DEPT_KEYS = [
    "dept_deli_cheese",
    "dept_bakery_oven",
    "dept_coffee_slushie",
    "dept_produce_scale",
]

EMOTE_KEYS = [
    "emote_heart",
    "emote_angry",
    "emote_coin",
    "emote_alert",
    "emote_check",
    "emote_empty_box",
    "emote_crown",
    "emote_sleep",
]

UTIL_KEYS = [
    "util_pc_desk",
    "util_security_cam",
    "util_anti_theft_gates",
    "util_trash_dumpster",
    "util_caution_cone",
    "util_ac_unit",
]


def prepare_clean_cream_card(src_path: Path, crop_fracs: Tuple[float, float, float, float], mask_bottom_right_pill: bool = False) -> Image.Image:
    """Crops outer studio UI chrome around an uploaded cream sprite sheet and fills any corner badge with local cream tone."""
    raw = Image.open(src_path).convert("RGB")
    w, h = raw.size
    x0 = int(round(w * crop_fracs[0]))
    y0 = int(round(h * crop_fracs[1]))
    x1 = int(round(w * crop_fracs[2]))
    y1 = int(round(h * crop_fracs[3]))
    card = raw.crop((x0, y0, x1, y1))

    arr = np.array(card)
    # Sample cream tone near upper center gap
    sample_patch = arr[10:28, arr.shape[1] // 2 - 20 : arr.shape[1] // 2 + 20]
    cream_rgb = tuple(int(v) for v in np.median(sample_patch.reshape(-1, 3), axis=0))

    if mask_bottom_right_pill:
        draw = ImageDraw.Draw(card)
        cw, ch = card.size
        # Paint only over the small dark "Finding segments" overlay pill in the very bottom-right margin
        draw.rectangle([int(cw * 0.76), int(ch * 0.938), cw, ch], fill=cream_rgb)

    return card


def pack_extras_atlas(sprites: Dict[str, Image.Image]) -> None:
    padding = 6
    keys = sorted(sprites.keys())
    max_row_w = 1536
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
        }

    atlas.save(EXTRAS_ATLAS_PNG, "PNG")
    EXTRAS_ATLAS_JSON.write_text(
        json.dumps(
            {
                "frames": frames,
                "meta": {
                    "app": "El-Mashro3 Extras Slicer",
                    "version": "1.0",
                    "image": EXTRAS_ATLAS_PNG.name,
                    "format": "RGBA8888",
                    "size": {"w": canvas_w, "h": canvas_h},
                    "scale": "1",
                },
            },
            indent=2,
        ),
        encoding="utf-8",
    )


def main() -> None:
    INDIVIDUAL_DIR.mkdir(parents=True, exist_ok=True)
    exported: Dict[str, Image.Image] = {}

    # 1. Specialty Department Counters (2x2)
    if DEPTS_SRC.exists():
        card_depts = prepare_clean_cream_card(DEPTS_SRC, (0.045, 0.06, 0.945, 0.90), mask_bottom_right_pill=True)
        # Archive clean source sheet under assets/
        (ASSETS_DIR / "Supermarket_specialty_departments_sheet.jpg").write_bytes(DEPTS_SRC.read_bytes())
        keyed_depts, _ = key_full_sheet(card_depts)
        boxes = isolate_sprite_boxes(keyed_depts, 2, 2)
        for idx, k in enumerate(DEPT_KEYS):
            if idx < len(boxes):
                trimmed, _ = trim_and_normalize(keyed_depts.crop(boxes[idx]), max_dim=300)
                trimmed.save(INDIVIDUAL_DIR / f"{k}.png", "PNG")
                exported[k] = trimmed
                print(f"[dept] {k}.png -> {trimmed.size}")

    # 2. Floating Emote Bubbles (4x2) — use tighter edge tolerance so cream clay bubbles stay solid opaque
    if EMOTES_SRC.exists():
        card_emotes = prepare_clean_cream_card(EMOTES_SRC, (0.095, 0.105, 0.935, 0.885), mask_bottom_right_pill=False)
        (ASSETS_DIR / "Supermarket_emote_bubbles_sheet.jpg").write_bytes(EMOTES_SRC.read_bytes())
        # Tight backdrop threshold keeps warm cream bubble outlines intact, plus remove outer rim speckles
        arr_e = np.array(card_emotes.convert("RGBA"), dtype=np.float32)
        h_e, w_e, _ = arr_e.shape
        border_e = np.concatenate([arr_e[0, :, :3], arr_e[h_e - 1, :, :3], arr_e[:, 0, :3], arr_e[:, w_e - 1, :3]], axis=0)
        bg_e = np.median(border_e, axis=0)
        dist_e = np.linalg.norm(arr_e[:, :, :3] - bg_e, axis=2)
        # Strict tolerance so bubble specular highlights don't leak floodfill inward
        is_bg_e = dist_e < 6.5
        pad_e = np.full((h_e + 2, w_e + 2, 3), 255, dtype=np.uint8)
        inner_e = np.where(is_bg_e, 255, 0).astype(np.uint8)
        pad_e[1 : h_e + 1, 1 : w_e + 1] = inner_e[:, :, None]
        mask_img_e = Image.fromarray(pad_e, mode="RGB")
        ImageDraw.floodfill(mask_img_e, (0, 0), (128, 0, 0), thresh=0)
        bg_mask_e = np.array(mask_img_e, dtype=np.uint8)[1 : h_e + 1, 1 : w_e + 1, 0] == 128
        # Also floodfill inward gaps INSIDE each cell box? Keep original pixels solid inside convex bubble hull!
        keyed_alpha = np.where(bg_mask_e, 0, 255).astype(np.uint8)
        arr_e[:, :, 3] = keyed_alpha
        keyed_emotes = Image.fromarray(arr_e.astype(np.uint8), mode="RGBA")
        boxes = isolate_sprite_boxes(keyed_emotes, 4, 2)
        for idx, k in enumerate(EMOTE_KEYS):
            if idx < len(boxes):
                bx0, by0, bx1, by1 = boxes[idx]
                cell_rgba = keyed_emotes.crop((bx0, by0, bx1, by1))
                cell_arr = np.array(cell_rgba)
                src_crop = np.array(card_emotes.convert("RGBA").crop((bx0, by0, bx1, by1)))
                # Fill any interior transparent pockets inside row-wise bubble span with solid original bubble pixels
                ch, cw, _ = cell_arr.shape
                for ry in range(ch):
                    xs = np.flatnonzero(cell_arr[ry, :, 3] > 200)
                    if len(xs) >= 2:
                        lx, rx = int(xs[0]), int(xs[-1])
                        if rx - lx > cw * 0.22:
                            cell_arr[ry, lx : rx + 1] = src_crop[ry, lx : rx + 1]
                            cell_arr[ry, lx : rx + 1, 3] = 255
                cell_solid = Image.fromarray(cell_arr, mode="RGBA")
                trimmed, _ = trim_and_normalize(cell_solid, max_dim=220)
                trimmed.save(INDIVIDUAL_DIR / f"{k}.png", "PNG")
                exported[k] = trimmed
                print(f"[emote] {k}.png -> {trimmed.size}")

    # 3. Store Utilities from 2d40057f (3x2) -> util_* semantic keys
    util_sheet_path = find_sheet_file("2d40057f")
    if util_sheet_path and util_sheet_path.exists():
        keyed_utils, _ = key_full_sheet(Image.open(util_sheet_path))
        boxes = isolate_sprite_boxes(keyed_utils, 3, 2)
        for idx, k in enumerate(UTIL_KEYS):
            if idx < len(boxes):
                trimmed, _ = trim_and_normalize(keyed_utils.crop(boxes[idx]), max_dim=256)
                trimmed.save(INDIVIDUAL_DIR / f"{k}.png", "PNG")
                exported[k] = trimmed
                print(f"[util] {k}.png -> {trimmed.size}")

    if exported:
        pack_extras_atlas(exported)
        print(f"[atlas] Packed {len(exported)} sprites -> {EXTRAS_ATLAS_PNG.name} & {EXTRAS_ATLAS_JSON.name}")


if __name__ == "__main__":
    main()

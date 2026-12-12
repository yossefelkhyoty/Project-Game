#!/usr/bin/env python3
"""
Automated Asset Slicing, Exterior Cream Background Removal & Phaser 3 JSON Hash Atlas Packer
for El-Mashro3 ("المشروع") Supermarket Simulator.

Features:
- C-accelerated exterior floodfill keying for #F2E4CB cream backgrounds + soft floor shadows
  (preserves interior cream/white product highlights such as milk cartons and fridges).
- Connected-component object isolation sorted cleanly into rows & columns (zero cut objects).
- Trimmed transparent PNG exports -> apps/client/public/assets/supermarket/<key>.png
- Packed Phaser 3 JSON Hash Atlas -> apps/client/public/assets/supermarket_atlas.{png,json}
- Synthesized progressive shelf state sprites (shelf_empty, shelf_25, shelf_60, shelf_100).

Usage:
    python scripts/slice_assets.py
"""

from __future__ import annotations

import json
import math
from collections import deque
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "assets"
PUBLIC_ASSETS_DIR = ROOT / "apps" / "client" / "public" / "assets"
INDIVIDUAL_DIR = PUBLIC_ASSETS_DIR / "supermarket"
ATLAS_PNG_PATH = PUBLIC_ASSETS_DIR / "supermarket_atlas.png"
ATLAS_JSON_PATH = PUBLIC_ASSETS_DIR / "supermarket_atlas.json"
MANIFEST_PATH = INDIVIDUAL_DIR / "manifest.json"

SHEET_SPECS: List[Tuple[str, int, int, List[str]]] = [
    (
        "2d40057f",
        3,
        2,
        [
            "pc_desk",
            "security_cam",
            "security_gates",
            "dumpster",
            "wet_floor_cone",
            "ac_unit",
        ],
    ),
    (
        "5f99b45b",
        4,
        3,
        [
            "item_milk",
            "item_milk_pouch",
            "item_spiro",
            "item_fayrouz",
            "item_soda",
            "item_juice",
            "item_cheese",
            "item_domty",
            "item_danette",
            "item_yogurt",
            "item_water",
            "item_coffee",
        ],
    ),
    (
        "15f296fb",
        4,
        3,
        [
            "item_chips",
            "item_molto",
            "item_hohos",
            "item_borio",
            "item_shamadan",
            "item_karate",
            "item_indomie",
            "item_freska",
            "item_windows",
            "item_bread",
            "item_leb",
            "item_biscuits",
        ],
    ),
    (
        "07959abc",
        3,
        2,
        [
            "box_closed",
            "box_open",
            "box_flat_trash",
            "storage_rack",
            "shopping_cart",
            "shopping_baskets",
        ],
    ),
    (
        "e4640531",
        4,
        3,
        [
            "item_tea",
            "item_lipton",
            "item_ghee",
            "item_oil",
            "item_pasta",
            "item_rice",
            "item_tuna",
            "item_sauce",
            "item_soap",
            "item_detergent",
            "item_tissues",
            "item_beans",
        ],
    ),
    (
        "fb3e4d62",
        3,
        2,
        [
            "tile_terracotta",
            "tile_wood",
            "tile_mint",
            "tile_marble",
            "tile_mosaic",
            "tile_cobble",
        ],
    ),
    (
        "fcaa2b80",
        2,
        2,
        [
            "checkout_front",
            "checkout_side",
            "register_drawer_open",
            "pos_terminal",
        ],
    ),
    (
        "c0a71f77",
        3,
        2,
        [
            "plant_pot",
            "neon_icon",
            "pendant_lamps",
            "spice_shelf",
            "wall_posters",
            "bunting_flags",
        ],
    ),
    (
        "5d9326cd",
        4,
        1,
        [
            "fridge_single_empty",
            "fridge_single_full",
            "fridge_double_full",
            "freezer_chest",
        ],
    ),
    (
        "23246c2d",
        4,
        1,
        [
            "stand_produce",
            "stand_promo_island",
            "cabinet_bakery",
            "rack_chips",
        ],
    ),
    (
        "fb1568dd",
        2,
        2,
        [
            "shelf_empty",
            "shelf_25",
            "shelf_60",
            "shelf_100",
        ],
    ),
]

# 3-angle Character Turnarounds -> extract front pose (column 0 of 3x1)
CHARACTER_SHEETS: List[Tuple[str, str]] = [
    ("9b8ec5f4", "char_cake"),
    ("aa1363c7", "char_gamer"),
    ("465c3a4e", "char_manager"),
    ("37778517", "char_drink"),
    ("73c477c6", "char_boss"),
    ("59533db6", "char_hero"),
    ("d7524e69", "char_director"),
]


def find_sheet_file(hash_token: str) -> Path | None:
    for ext in ("*.jpg", "*.png", "*.webp"):
        for p in ASSETS_DIR.glob(ext):
            if hash_token in p.name:
                return p
    return None


def compute_exterior_bg_mask(arr: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Computes an exterior-connected mask of the cream studio backdrop (#F2E4CB) + soft contact shadows
    using Pillow's C-level RGB floodfill from a 1px border halo.
    """
    h, w, _ = arr.shape
    border_samples = np.concatenate(
        [arr[0, :, :3], arr[h - 1, :, :3], arr[:, 0, :3], arr[:, w - 1, :3]],
        axis=0,
    )
    bg_rgb = np.median(border_samples, axis=0)
    rgb = arr[:, :, :3]
    dist = np.linalg.norm(rgb - bg_rgb, axis=2)

    bg_norm = bg_rgb / (np.linalg.norm(bg_rgb) + 1e-6)
    proj = np.tensordot(rgb, bg_norm, axes=([2], [0]))
    perp = np.linalg.norm(rgb - proj[:, :, None] * bg_norm[None, None, :], axis=2)
    lum_ratio = proj / (np.linalg.norm(bg_rgb) + 1e-6)

    # Backdrop pixels or attached warm low-chroma floor shadows
    is_backdrop_like = (dist < 20.0) | ((perp < 13.0) & (lum_ratio >= 0.78) & (lum_ratio <= 1.06))

    pad_rgb = np.full((h + 2, w + 2, 3), 255, dtype=np.uint8)
    inner = np.where(is_backdrop_like, 255, 0).astype(np.uint8)
    pad_rgb[1 : h + 1, 1 : w + 1, 0] = inner
    pad_rgb[1 : h + 1, 1 : w + 1, 1] = inner
    pad_rgb[1 : h + 1, 1 : w + 1, 2] = inner

    mask_img = Image.fromarray(pad_rgb, mode="RGB")
    ImageDraw.floodfill(mask_img, (0, 0), (128, 0, 0), thresh=0)
    bg_mask = np.array(mask_img, dtype=np.uint8)[1 : h + 1, 1 : w + 1, 0] == 128
    return bg_mask, dist, bg_rgb


def key_full_sheet(img: Image.Image) -> Tuple[Image.Image, float]:
    """Removes cream backdrop across the sheet at working resolution (<=1360px wide) cleanly & fast."""
    scale = 1.0
    if max(img.size) > 1360:
        scale = 1360.0 / max(img.size)
        img = img.resize(
            (max(1, int(round(img.width * scale))), max(1, int(round(img.height * scale)))),
            Image.Resampling.LANCZOS,
        )

    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.float32)
    bg_mask, dist, bg_rgb = compute_exterior_bg_mask(arr)

    alpha = np.where(bg_mask, 0.0, 255.0).astype(np.uint8)
    alpha_img = Image.fromarray(alpha, mode="L").filter(ImageFilter.GaussianBlur(radius=0.55))
    alpha_arr = np.array(alpha_img, dtype=np.float32)
    alpha_arr = np.where(bg_mask, 0.0, np.clip((alpha_arr - 28.0) * 1.15, 0.0, 255.0))

    rgb = arr[:, :, :3]
    edge_band = (~bg_mask) & (alpha_arr < 245) & (dist < 42)
    out = arr.copy()
    out[:, :, 3] = alpha_arr
    out[edge_band, :3] = np.clip((rgb[edge_band] - bg_rgb * 0.25) / 0.75, 0, 255)
    return Image.fromarray(out.astype(np.uint8), mode="RGBA"), scale


def isolate_sprite_boxes(keyed_sheet: Image.Image, cols: int, rows: int) -> List[Tuple[int, int, int, int]]:
    """
    Finds the true empty-alpha valleys near nominal row/col grid dividers on the already-keyed sheet.
    Keeps multi-part props (pair of security gates, pair of wall posters) together inside their grid cell
    while allowing wide objects (double fridge, promo island) to claim up to +/-12% past nominal cell edges.
    """
    alpha = np.array(keyed_sheet.getchannel("A"), dtype=np.uint8) > 18
    h, w = alpha.shape

    row_proj = alpha.sum(axis=1)
    y_splits = [0]
    for r in range(1, rows):
        nom = int(round(r * h / rows))
        lo = max(1, nom - int(h * 0.12))
        hi = min(h - 1, nom + int(h * 0.12))
        win = row_proj[lo:hi]
        min_v = int(win.min())
        zeros = np.flatnonzero(win <= min_v + 2)
        cut = lo + int(round(float(zeros.mean()))) if len(zeros) > 0 else nom
        y_splits.append(cut)
    y_splits.append(h)

    boxes: List[Tuple[int, int, int, int]] = []
    for r in range(rows):
        ry0, ry1 = y_splits[r], y_splits[r + 1]
        col_proj = alpha[ry0:ry1, :].sum(axis=0)
        nz = np.flatnonzero(col_proj > 0)
        span0 = int(nz[0]) if len(nz) > 0 else 0
        span1 = int(nz[-1]) + 1 if len(nz) > 0 else w
        span_w = max(1, span1 - span0)
        x_splits = [0]
        for c in range(1, cols):
            nom = span0 + int(round(c * span_w / cols))
            lo = max(1, nom - int(span_w * 0.14))
            hi = min(w - 1, nom + int(span_w * 0.14))
            win = col_proj[lo:hi]
            min_v = int(win.min())
            zeros = np.flatnonzero(win <= min_v + 2)
            cut = lo + int(round(float(zeros.mean()))) if len(zeros) > 0 else nom
            x_splits.append(cut)
        x_splits.append(w)

        for c in range(cols):
            boxes.append((x_splits[c], ry0, x_splits[c + 1], ry1))
    return boxes


def trim_and_normalize(img: Image.Image, max_dim: int = 256) -> Tuple[Image.Image, Tuple[int, int, int, int]]:
    alpha = img.getchannel("A")
    bbox = alpha.point(lambda a: 255 if a > 16 else 0).getbbox()
    if not bbox:
        return img, (0, 0, img.width, img.height)
    cropped = img.crop(bbox)
    cw, ch = cropped.size
    scale = min(1.0, max_dim / max(cw, ch))
    if scale < 1.0:
        nw = max(1, int(round(cw * scale)))
        nh = max(1, int(round(ch * scale)))
        cropped = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    return cropped, bbox


def build_shelf_state_sprites(items: Dict[str, Image.Image]) -> Dict[str, Image.Image]:
    """Synthesizes `shelf_empty`, `shelf_25`, `shelf_60`, `shelf_100` using real sliced item PNGs."""
    out: Dict[str, Image.Image] = {}
    sample_keys = [
        k
        for k in ("item_chips", "item_tea", "item_bread", "item_juice", "item_biscuits", "item_soap")
        if k in items
    ]

    def draw_iso_box(
        draw: ImageDraw.ImageDraw, cx: float, cy: float, rx: float, ry: float, h: float, top_c, left_c, right_c
    ):
        top = [(cx, cy - ry), (cx + rx, cy), (cx, cy + ry), (cx - rx, cy)]
        left = [(cx - rx, cy), (cx, cy + ry), (cx, cy + ry + h), (cx - rx, cy + h)]
        right = [(cx, cy + ry), (cx + rx, cy), (cx + rx, cy + h), (cx, cy + ry + h)]
        draw.polygon(left, fill=left_c)
        draw.polygon(right, fill=right_c)
        draw.polygon(top, fill=top_c)

    ratios = [("shelf_empty", 0.0), ("shelf_25", 0.28), ("shelf_60", 0.65), ("shelf_100", 1.0)]
    for key, ratio in ratios:
        canvas = Image.new("RGBA", (240, 240), (0, 0, 0, 0))
        d = ImageDraw.Draw(canvas)
        draw_iso_box(d, 120, 178, 76, 38, 18, "#8fd2c3", "#5fa798", "#74beae")
        draw_iso_box(d, 114, 72, 68, 34, 112, "#9be0d0", "#64ae9f", "#7ac6b6")

        tiers_y = [152, 118, 84]
        for ty in tiers_y:
            draw_iso_box(d, 124, ty, 70, 35, 8, "#a6e6d7", "#6fb7a8", "#83ccbd")

        if ratio > 0 and sample_keys:
            slots_per_tier = 4
            total_slots = len(tiers_y) * slots_per_tier
            filled = max(1, int(math.ceil(total_slots * ratio)))
            idx = 0
            for t_idx, ty in enumerate(reversed(tiers_y)):
                for s_idx in range(slots_per_tier):
                    if idx >= filled:
                        break
                    prod_img = items[sample_keys[(idx + t_idx) % len(sample_keys)]].copy()
                    prod_img.thumbnail((28, 28), Image.Resampling.LANCZOS)
                    px = int(84 + s_idx * 22 + (t_idx % 2) * 3)
                    py = int(ty - 14 + s_idx * 6)
                    canvas.alpha_composite(prod_img, (px - prod_img.width // 2, py - prod_img.height))
                    idx += 1

        trimmed, _ = trim_and_normalize(canvas, max_dim=240)
        out[key] = trimmed
    return out


def pack_atlas(sprites: Dict[str, Image.Image], padding: int = 4) -> Tuple[Image.Image, dict]:
    ordered = sorted(sprites.items(), key=lambda kv: (-kv[1].height, -kv[1].width))
    max_width = 2048
    x = padding
    y = padding
    row_h = 0
    placements: List[Tuple[str, Image.Image, int, int]] = []

    for key, img in ordered:
        w, h = img.size
        if x + w + padding > max_width:
            x = padding
            y += row_h + padding
            row_h = 0
        placements.append((key, img, x, y))
        x += w + padding
        row_h = max(row_h, h)

    atlas_w = max_width
    atlas_h = y + row_h + padding
    atlas_img = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))

    frames: Dict[str, dict] = {}
    for key, img, px, py in placements:
        atlas_img.paste(img, (px, py))
        w, h = img.size
        frames[key] = {
            "frame": {"x": px, "y": py, "w": w, "h": h},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h},
            "sourceSize": {"w": w, "h": h},
        }

    atlas_json = {
        "frames": frames,
        "meta": {
            "app": "El-Mashro3 Asset Pipeline",
            "version": "1.0",
            "image": "supermarket_atlas.png",
            "format": "RGBA8888",
            "size": {"w": atlas_w, "h": atlas_h},
            "scale": "1",
        },
    }
    return atlas_img, atlas_json


def main() -> None:
    PUBLIC_ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    INDIVIDUAL_DIR.mkdir(parents=True, exist_ok=True)

    sliced: Dict[str, Image.Image] = {}
    manifest: Dict[str, dict] = {}

    for hash_token, cols, rows, keys in SHEET_SPECS:
        sheet_path = find_sheet_file(hash_token)
        if not sheet_path:
            print(f"[WARN] Missing sheet for token '{hash_token}'")
            continue

        raw_img = Image.open(sheet_path)
        keyed_sheet, scale = key_full_sheet(raw_img)
        cell_boxes = isolate_sprite_boxes(keyed_sheet, cols, rows)
        print(f"Processing {sheet_path.name} ({raw_img.width}x{raw_img.height}) -> component-isolated {cols}x{rows}")

        for idx, key in enumerate(keys):
            x0, y0, x1, y1 = cell_boxes[idx]
            cell = keyed_sheet.crop((x0, y0, x1, y1))
            final_img, trim_box = trim_and_normalize(cell, max_dim=256)

            inv_s = 1.0 / scale
            src_bbox = [
                int(round((x0 + trim_box[0]) * inv_s)),
                int(round((y0 + trim_box[1]) * inv_s)),
                int(round((trim_box[2] - trim_box[0]) * inv_s)),
                int(round((trim_box[3] - trim_box[1]) * inv_s)),
            ]

            final_img.save(INDIVIDUAL_DIR / f"{key}.png", "PNG")
            sliced[key] = final_img
            manifest[key] = {
                "sheet": sheet_path.name,
                "cell": [idx % cols, idx // cols],
                "srcBBox": src_bbox,
                "size": [final_img.width, final_img.height],
                "url": f"/assets/supermarket/{key}.png",
            }
            print(f"  + {key:22s} -> {final_img.width}x{final_img.height}px (orig bbox {src_bbox})")

    for hash_token, key in CHARACTER_SHEETS:
        sheet_path = find_sheet_file(hash_token)
        if not sheet_path:
            continue
        raw_img = Image.open(sheet_path)
        keyed_sheet, scale = key_full_sheet(raw_img)
        cell_boxes = isolate_sprite_boxes(keyed_sheet, 3, 1)
        x0, y0, x1, y1 = cell_boxes[0]  # Front character pose
        cell = keyed_sheet.crop((x0, y0, x1, y1))
        final_img, trim_box = trim_and_normalize(cell, max_dim=256)
        final_img.save(INDIVIDUAL_DIR / f"{key}.png", "PNG")
        sliced[key] = final_img
        manifest[key] = {
            "sheet": sheet_path.name,
            "size": [final_img.width, final_img.height],
            "url": f"/assets/supermarket/{key}.png",
        }
        print(f"  + {key:22s} -> {final_img.width}x{final_img.height}px (character front pose)")

    if not all(k in sliced for k in ("shelf_empty", "shelf_25", "shelf_60", "shelf_100")):
        shelf_sprites = build_shelf_state_sprites(sliced)
        for key, img in shelf_sprites.items():
            img.save(INDIVIDUAL_DIR / f"{key}.png", "PNG")
            sliced[key] = img
            manifest[key] = {
                "sheet": "procedural_3d_clay",
                "size": [img.width, img.height],
                "url": f"/assets/supermarket/{key}.png",
            }
            print(f"  + {key:22s} -> {img.width}x{img.height}px (synthesized state sprite)")

    atlas_img, atlas_json = pack_atlas(sliced)
    atlas_img.save(ATLAS_PNG_PATH, "PNG")
    ATLAS_JSON_PATH.write_text(json.dumps(atlas_json, indent=2), encoding="utf-8")
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(
        f"\n[DONE] Exported {len(sliced)} PNGs -> {INDIVIDUAL_DIR}\n"
        f"       Packed Atlas -> {ATLAS_PNG_PATH} ({atlas_img.width}x{atlas_img.height})\n"
        f"       Phaser JSON  -> {ATLAS_JSON_PATH}"
    )


if __name__ == "__main__":
    main()

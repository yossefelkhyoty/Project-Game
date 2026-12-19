"""
Automated 3D Sculpted Clay Character Builder & Humanoid Rigger for "Mr. Hazem"
===============================================================================
Builds a clean, smooth, game-ready low-poly rigged .GLB (~8,000-9,800 triangles)
matching the finalized 3D clay turnaround sheet (2.5-heads-tall Pixar/clay style)
with:
  - Smooth clay shading (welded vertex normals on head, torso, sleeves, legs, shoes)
  - 3D sculpted eyes (sclera + brown iris + pupil + white specular catchlight),
    expressive arched eyebrows, rounded nose, ears, neat mustache, subtle jaw
    stubble shading, thin bronze round wire glasses, and a full curly hair dome
    covering crown, front hairline, sideburns, and back down to the nape
  - Collared cream shirt (#EFE2C8), knitted taupe flower tie (#9C8978), surface-
    hugging olive-teal Y-back suspenders (#1F4B4F) with silver clips, flush belt,
    cuffed dark brown-teal trousers, brown leather shoes, and detachable right-
    hand wooden `clipboard` mesh
  - 19-bone humanoid Armature (Root, Hips, Spine, Chest, Neck, Head, Left/Right
    UpperArm, LowerArm, Hand, UpperLeg, LowerLeg, Foot)
  - 4 baked animation clips: Idle, Walk, CarryBox, PushTrolley

Usage:
    python scripts/build_hazem_3d.py
"""

from __future__ import annotations

import io
import json
import math
import os
import struct
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUTPUT_GLB = os.path.join("apps", "client", "public", "models", "mr_hazem.glb")

# ---------------------------------------------------------------------------
# 19-Bone Standardized Humanoid Skeleton (Y-up, facing +Z, height = 1.75m)
# Note: Character's Right side is at -X, Left side is at +X when facing +Z.
# ---------------------------------------------------------------------------
BONE_NAMES: List[str] = [
    "Root",           # 0
    "Hips",           # 1
    "Spine",          # 2
    "Chest",          # 3
    "Neck",           # 4
    "Head",           # 5
    "LeftUpperArm",   # 6
    "LeftLowerArm",   # 7
    "LeftHand",       # 8
    "RightUpperArm",  # 9
    "RightLowerArm",  # 10
    "RightHand",      # 11
    "LeftUpperLeg",   # 12
    "LeftLowerLeg",   # 13
    "LeftFoot",       # 14
    "RightUpperLeg",  # 15
    "RightLowerLeg",  # 16
    "RightFoot",      # 17
]
BONE_INDEX: Dict[str, int] = {n: i for i, n in enumerate(BONE_NAMES)}

BONE_DEFS: List[Tuple[int, Tuple[float, float, float]]] = [
    (-1, (0.0, 0.0, 0.0)),       # 0 Root
    (0, (0.0, 0.62, 0.0)),       # 1 Hips
    (1, (0.0, 0.14, 0.0)),       # 2 Spine
    (2, (0.0, 0.22, 0.0)),       # 3 Chest (world y = 0.98)
    (3, (0.0, 0.17, 0.0)),       # 4 Neck (world y = 1.15)
    (4, (0.0, 0.11, 0.0)),       # 5 Head (world y = 1.26)
    (3, (0.24, 0.10, 0.0)),      # 6 LeftUpperArm (world +0.24, 1.08)
    (6, (0.07, -0.18, 0.0)),     # 7 LeftLowerArm (world +0.31, 0.90)
    (7, (0.04, -0.18, 0.02)),    # 8 LeftHand (world +0.35, 0.72)
    (3, (-0.24, 0.10, 0.0)),     # 9 RightUpperArm (world -0.24, 1.08)
    (9, (-0.07, -0.18, 0.0)),    # 10 RightLowerArm (world -0.31, 0.90)
    (10, (-0.04, -0.18, 0.02)),  # 11 RightHand (world -0.35, 0.72)
    (1, (0.135, -0.04, 0.0)),    # 12 LeftUpperLeg (world +0.135, 0.58)
    (12, (0.0, -0.24, 0.0)),     # 13 LeftLowerLeg (world +0.135, 0.34)
    (13, (0.0, -0.24, 0.0)),     # 14 LeftFoot (world +0.135, 0.10)
    (1, (-0.135, -0.04, 0.0)),   # 15 RightUpperLeg (world -0.135, 0.58)
    (15, (0.0, -0.24, 0.0)),     # 16 RightLowerLeg (world -0.135, 0.34)
    (16, (0.0, -0.24, 0.0)),     # 17 RightFoot (world -0.135, 0.10)
]


def compute_bone_world_positions() -> np.ndarray:
    pos = np.zeros((len(BONE_DEFS), 3), dtype=np.float32)
    for idx, (parent, local) in enumerate(BONE_DEFS):
        if parent < 0:
            pos[idx] = np.array(local, dtype=np.float32)
        else:
            pos[idx] = pos[parent] + np.array(local, dtype=np.float32)
    return pos


# ---------------------------------------------------------------------------
# Procedural Texture Atlas (1024x1024 RGBA)
# ---------------------------------------------------------------------------
# UV Zones (pixel coords in 1024x1024, GLTF V=0 is top edge):
#   [0..512, 0..512]     -> Head skin with warm cheek blush + soft lower-jaw stubble
#   [0..256, 512..1024]  -> Knitted taupe necktie with white 5-petal flowers
#   [256..512, 512..1024]-> Cream button-up shirt with front button placket
#   [512..1024, 0..1024] -> 4x8 grid of 128x128 solid padded clay swatches
SWATCH_COLORS: Dict[str, Tuple[int, int, int]] = {
    "skin": (212, 152, 114),
    "hair": (46, 33, 27),
    "brow": (32, 22, 18),
    "sclera": (248, 246, 240),
    "iris": (82, 48, 28),
    "pupil": (20, 14, 11),
    "catchlight": (255, 255, 255),
    "lips": (182, 112, 88),
    "glasses": (120, 98, 76),
    "shirt": (241, 228, 202),
    "collar": (236, 222, 194),
    "suspenders": (44, 78, 56),
    "leather_patch": (74, 52, 38),
    "silver": (198, 206, 212),
    "trousers": (62, 50, 42),
    "cuff": (52, 42, 35),
    "belt": (70, 52, 40),
    "shoes": (106, 62, 38),
    "sole": (38, 30, 26),
    "clip_wood": (184, 130, 82),
    "clip_paper": (248, 244, 234),
}
SWATCH_UV: Dict[str, Tuple[float, float]] = {}


def build_texture_atlas() -> bytes:
    im = Image.new("RGBA", (1024, 1024), (212, 152, 114, 255))
    draw = ImageDraw.Draw(im)

    # 1. Head skin UV region [0..512, 0..512]: u=0.5 front, v=0 top -> v=1 chin
    skin_base = np.full((512, 512, 3), (212, 152, 114), dtype=np.float32)
    yy, xx = np.mgrid[0:512, 0:512].astype(np.float32)
    u = xx / 511.0
    v = yy / 511.0

    # Warm peach cheek blush (symmetric around front u=0.5)
    cheek_l = np.exp(-(((u - 0.36) / 0.075) ** 2 + ((v - 0.56) / 0.08) ** 2))
    cheek_r = np.exp(-(((u - 0.64) / 0.075) ** 2 + ((v - 0.56) / 0.08) ** 2))
    cheek = np.clip(cheek_l + cheek_r, 0.0, 1.0)[..., None]
    skin_base = skin_base * (1.0 - 0.14 * cheek) + np.array([224, 138, 114]) * (0.14 * cheek)

    # Subtle jaw stubble shading on lower cheeks & chin (matching turnaround side/front)
    rng = np.random.default_rng(42)
    speckle = rng.uniform(0.0, 1.0, (512, 512))
    jaw_band = np.exp(-((v - 0.77) / 0.10) ** 2) * np.exp(-((u - 0.50) / 0.24) ** 2)
    mouth_clear = 1.0 - np.exp(-(((u - 0.50) / 0.085) ** 2 + ((v - 0.72) / 0.055) ** 2))
    stubble_alpha = np.clip(jaw_band * mouth_clear * (0.20 + 0.16 * speckle), 0.0, 0.32)[..., None]
    skin_base = skin_base * (1.0 - stubble_alpha) + np.array([138, 98, 74]) * stubble_alpha

    # Soft forehead warm highlight
    brow_hi = np.exp(-(((u - 0.50) / 0.14) ** 2 + ((v - 0.33) / 0.07) ** 2))[..., None]
    skin_base = np.clip(skin_base + brow_hi * np.array([10, 8, 6]), 0, 255)
    im.paste(Image.fromarray(skin_base.astype(np.uint8), "RGB"), (0, 0))

    # 2. Knitted taupe tie with white flower pattern [0..256, 512..1024]
    tie_bg = Image.new("RGB", (256, 512), (156, 137, 120))
    td = ImageDraw.Draw(tie_bg)
    # Subtle woven knit diagonal ribs
    for y in range(0, 512, 6):
        c = (146, 127, 110) if (y // 6) % 2 == 0 else (164, 145, 128)
        td.line([(0, y), (256, y)], fill=c, width=2)
    for x in range(0, 256, 8):
        td.line([(x, 0), (x, 512)], fill=(150, 131, 114), width=1)

    def draw_flower(cx: float, cy: float, r: float):
        for k in range(5):
            ang = k * (2 * math.pi / 5.0) - math.pi / 2
            px = cx + math.cos(ang) * r * 1.18
            py = cy + math.sin(ang) * r * 1.18
            td.ellipse([px - r * 0.78, py - r * 0.78, px + r * 0.78, py + r * 0.78],
                       outline=(255, 252, 246), width=6)
        td.ellipse([cx - r * 0.56, cy - r * 0.56, cx + r * 0.56, cy + r * 0.56],
                   fill=(156, 137, 120), outline=(255, 252, 246), width=4)

    draw_flower(128, 75, 22)
    draw_flower(96, 185, 26)
    draw_flower(160, 295, 26)
    draw_flower(115, 408, 27)
    tie_bg = tie_bg.filter(ImageFilter.GaussianBlur(radius=0.5))
    im.paste(tie_bg, (0, 512))

    # 3. Cream shirt front placket & chest pocket [256..512, 512..1024]
    shirt_img = Image.new("RGB", (256, 512), (241, 228, 202))
    sd = ImageDraw.Draw(shirt_img)
    sd.line([(128, 0), (128, 512)], fill=(216, 198, 168), width=3)
    for by in [55, 135, 215, 295, 375, 455]:
        sd.ellipse([121, by - 7, 135, by + 7], fill=(246, 236, 216), outline=(196, 178, 148), width=2)
    # Subtle chest pocket on character's left chest side
    sd.rounded_rectangle([168, 125, 232, 205], radius=6, outline=(212, 194, 164), width=3)
    sd.line([(168, 140), (232, 140)], fill=(212, 194, 164), width=2)
    im.paste(shirt_img, (256, 512))

    # 4. Solid padded swatches on right half [512..1024, 0..1024]
    cols = 4
    cell = 128
    for idx, (name, rgb) in enumerate(SWATCH_COLORS.items()):
        gx = idx % cols
        gy = idx // cols
        x0 = 512 + gx * cell
        y0 = gy * cell
        draw.rectangle([x0, y0, x0 + cell - 1, y0 + cell - 1], fill=(*rgb, 255))
        SWATCH_UV[name] = ((x0 + cell * 0.5) / 1024.0, (y0 + cell * 0.5) / 1024.0)

    buf = io.BytesIO()
    im.save(buf, format="PNG")
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Smooth Mesh Builder Helpers (Welded Normals + Skin Weights)
# ---------------------------------------------------------------------------
class MeshAccumulator:
    def __init__(self) -> None:
        self.positions: List[np.ndarray] = []
        self.normals: List[np.ndarray] = []
        self.uvs: List[np.ndarray] = []
        self.joints: List[np.ndarray] = []
        self.weights: List[np.ndarray] = []
        self.indices: List[np.ndarray] = []
        self.vert_count = 0

    def add_submesh(
        self,
        pos: np.ndarray,
        tris: np.ndarray,
        uv: np.ndarray,
        bone_weights: List[Tuple[int, float]] | np.ndarray,
        smooth_normals: bool = True,
        norm_override: np.ndarray | None = None,
    ) -> None:
        n = len(pos)
        pos32 = pos.astype(np.float32)
        tris32 = tris.astype(np.uint32)

        if norm_override is not None:
            nrm = norm_override.astype(np.float32)
        else:
            nrm = np.zeros_like(pos32)
            v0 = pos32[tris32[:, 0]]
            v1 = pos32[tris32[:, 1]]
            v2 = pos32[tris32[:, 2]]
            fn = np.cross(v1 - v0, v2 - v0)
            np.add.at(nrm, tris32[:, 0], fn)
            np.add.at(nrm, tris32[:, 1], fn)
            np.add.at(nrm, tris32[:, 2], fn)
            if smooth_normals:
                # Weld identical spatial coordinates so UV seams share smooth normals
                rounded = np.round(pos32, 4)
                _, inv = np.unique(rounded, axis=0, return_inverse=True)
                summed = np.zeros((inv.max() + 1, 3), dtype=np.float32)
                np.add.at(summed, inv, nrm)
                nrm = summed[inv]
            lens = np.linalg.norm(nrm, axis=1, keepdims=True)
            nrm = np.where(lens > 1e-7, nrm / np.maximum(lens, 1e-7), np.array([0.0, 1.0, 0.0], dtype=np.float32))

        j_arr = np.zeros((n, 4), dtype=np.uint16)
        w_arr = np.zeros((n, 4), dtype=np.float32)
        if isinstance(bone_weights, np.ndarray):
            # Per-vertex (n, 4) joint & weight packed externally? Expect list if uniform
            raise TypeError("Pass uniform list or use add_submesh_skinned")
        else:
            for slot, (bi, wt) in enumerate(bone_weights[:4]):
                j_arr[:, slot] = bi
                w_arr[:, slot] = wt
            s = w_arr.sum(axis=1, keepdims=True)
            w_arr = np.where(s > 1e-6, w_arr / np.maximum(s, 1e-6), np.array([1, 0, 0, 0], dtype=np.float32))

        self.positions.append(pos32)
        self.normals.append(nrm)
        self.uvs.append(uv.astype(np.float32))
        self.joints.append(j_arr)
        self.weights.append(w_arr)
        self.indices.append(tris32.reshape(-1) + self.vert_count)
        self.vert_count += n

    def add_submesh_per_vert_skin(
        self,
        pos: np.ndarray,
        tris: np.ndarray,
        uv: np.ndarray,
        joints: np.ndarray,
        weights: np.ndarray,
        smooth_normals: bool = True,
    ) -> None:
        n = len(pos)
        pos32 = pos.astype(np.float32)
        tris32 = tris.astype(np.uint32)
        nrm = np.zeros_like(pos32)
        v0 = pos32[tris32[:, 0]]
        v1 = pos32[tris32[:, 1]]
        v2 = pos32[tris32[:, 2]]
        fn = np.cross(v1 - v0, v2 - v0)
        np.add.at(nrm, tris32[:, 0], fn)
        np.add.at(nrm, tris32[:, 1], fn)
        np.add.at(nrm, tris32[:, 2], fn)
        if smooth_normals:
            rounded = np.round(pos32, 4)
            _, inv = np.unique(rounded, axis=0, return_inverse=True)
            summed = np.zeros((inv.max() + 1, 3), dtype=np.float32)
            np.add.at(summed, inv, nrm)
            nrm = summed[inv]
        lens = np.linalg.norm(nrm, axis=1, keepdims=True)
        nrm = np.where(lens > 1e-7, nrm / np.maximum(lens, 1e-7), np.array([0.0, 1.0, 0.0], dtype=np.float32))

        self.positions.append(pos32)
        self.normals.append(nrm)
        self.uvs.append(uv.astype(np.float32))
        self.joints.append(joints.astype(np.uint16))
        self.weights.append(weights.astype(np.float32))
        self.indices.append(tris32.reshape(-1) + self.vert_count)
        self.vert_count += n

    def pack(self) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        return (
            np.concatenate(self.positions, axis=0),
            np.concatenate(self.normals, axis=0),
            np.concatenate(self.uvs, axis=0),
            np.concatenate(self.joints, axis=0),
            np.concatenate(self.weights, axis=0),
            np.concatenate(self.indices, axis=0),
        )


def make_ellipsoid(
    center: Tuple[float, float, float],
    radii: Tuple[float, float, float],
    rings: int = 12,
    segs: int = 16,
    rot_xyz: Tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> Tuple[np.ndarray, np.ndarray]:
    cx, cy, cz = center
    rx, ry, rz = radii
    pts = []
    for i in range(rings + 1):
        phi = math.pi * i / rings
        sp, cp = math.sin(phi), math.cos(phi)
        for j in range(segs + 1):
            theta = 2.0 * math.pi * j / segs
            x = rx * sp * math.sin(theta)
            y = ry * cp
            z = rz * sp * math.cos(theta)
            pts.append([x, y, z])
    arr = np.array(pts, dtype=np.float32)
    arr = rotate_points(arr, *rot_xyz)
    arr += np.array([cx, cy, cz], dtype=np.float32)

    tris = []
    row = segs + 1
    for i in range(rings):
        for j in range(segs):
            a = i * row + j
            b = a + 1
            c = a + row
            d = c + 1
            tris.append([a, c, b])
            tris.append([b, c, d])
    return arr, np.array(tris, dtype=np.uint32)


def make_torus(
    center: Tuple[float, float, float],
    major_r: float,
    minor_r: float,
    major_segs: int = 24,
    minor_segs: int = 8,
    rot_xyz: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    arc: float = 2.0 * math.pi,
) -> Tuple[np.ndarray, np.ndarray]:
    pts = []
    for i in range(major_segs + 1):
        u = arc * i / major_segs
        cu, su = math.cos(u), math.sin(u)
        for j in range(minor_segs + 1):
            v = 2.0 * math.pi * j / minor_segs
            cv, sv = math.cos(v), math.sin(v)
            r = major_r + minor_r * cv
            pts.append([r * cu, r * su, minor_r * sv])
    arr = rotate_points(np.array(pts, dtype=np.float32), *rot_xyz)
    arr += np.array(center, dtype=np.float32)
    tris = []
    row = minor_segs + 1
    for i in range(major_segs):
        for j in range(minor_segs):
            a = i * row + j
            b = a + 1
            c = a + row
            d = c + 1
            tris.append([a, b, c])
            tris.append([b, d, c])
    return arr, np.array(tris, dtype=np.uint32)


def make_capsule_limb(
    p0: Tuple[float, float, float],
    p1: Tuple[float, float, float],
    r0: float,
    r1: float,
    segs: int = 16,
    stacks: int = 10,
    cap_top: bool = True,
    cap_bot: bool = True,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Returns (positions, tris, t_along_0_to_1)."""
    a = np.array(p0, dtype=np.float32)
    b = np.array(p1, dtype=np.float32)
    axis = b - a
    length = float(np.linalg.norm(axis))
    d = axis / max(length, 1e-6)
    up_ref = np.array([0.0, 0.0, 1.0], dtype=np.float32) if abs(d[2]) < 0.9 else np.array([1.0, 0.0, 0.0], dtype=np.float32)
    u_ax = np.cross(up_ref, d)
    u_ax /= max(np.linalg.norm(u_ax), 1e-6)
    v_ax = np.cross(d, u_ax)

    pts = []
    ts = []
    ring_radii: List[Tuple[np.ndarray, float, float]] = []

    if cap_bot:
        for k in range(3, 0, -1):
            ang = (math.pi / 2.0) * (k / 3.0)
            c_pos = a - d * (r0 * math.sin(ang))
            c_rad = r0 * math.cos(ang)
            ring_radii.append((c_pos, max(c_rad, 0.002), 0.0))

    for s in range(stacks + 1):
        t = s / stacks
        c_pos = a + axis * t
        c_rad = r0 * (1.0 - t) + r1 * t
        ring_radii.append((c_pos, c_rad, t))

    if cap_top:
        for k in range(1, 4):
            ang = (math.pi / 2.0) * (k / 3.0)
            c_pos = b + d * (r1 * math.sin(ang))
            c_rad = r1 * math.cos(ang)
            ring_radii.append((c_pos, max(c_rad, 0.002), 1.0))

    for c_pos, rad, t in ring_radii:
        for j in range(segs + 1):
            th = 2.0 * math.pi * j / segs
            pt = c_pos + (u_ax * math.cos(th) + v_ax * math.sin(th)) * rad
            pts.append(pt)
            ts.append(t)

    tris = []
    row = segs + 1
    for i in range(len(ring_radii) - 1):
        for j in range(segs):
            i0 = i * row + j
            i1 = i0 + 1
            i2 = i0 + row
            i3 = i2 + 1
            tris.append([i0, i1, i2])
            tris.append([i1, i3, i2])
    return np.array(pts, dtype=np.float32), np.array(tris, dtype=np.uint32), np.array(ts, dtype=np.float32)


def make_box(
    center: Tuple[float, float, float],
    size: Tuple[float, float, float],
    rot_xyz: Tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> Tuple[np.ndarray, np.ndarray]:
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    # 24 verts for crisp flat box faces
    corners = [
        # +Z
        ([-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]),
        # -Z
        ([hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]),
        # +X
        ([hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]),
        # -X
        ([-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]),
        # +Y
        ([-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]),
        # -Y
        ([-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]),
    ]
    pts = []
    tris = []
    for f, quad in enumerate(corners):
        base = f * 4
        for p in quad:
            pts.append(p)
        tris.append([base, base + 1, base + 2])
        tris.append([base, base + 2, base + 3])
    arr = rotate_points(np.array(pts, dtype=np.float32), *rot_xyz)
    arr += np.array(center, dtype=np.float32)
    return arr, np.array(tris, dtype=np.uint32)


def rotate_points(arr: np.ndarray, rx: float, ry: float, rz: float) -> np.ndarray:
    res = arr.copy()
    if abs(rx) > 1e-6:
        c, s = math.cos(rx), math.sin(rx)
        y = res[:, 1] * c - res[:, 2] * s
        z = res[:, 1] * s + res[:, 2] * c
        res[:, 1], res[:, 2] = y, z
    if abs(ry) > 1e-6:
        c, s = math.cos(ry), math.sin(ry)
        x = res[:, 0] * c + res[:, 2] * s
        z = -res[:, 0] * s + res[:, 2] * c
        res[:, 0], res[:, 2] = x, z
    if abs(rz) > 1e-6:
        c, s = math.cos(rz), math.sin(rz)
        x = res[:, 0] * c - res[:, 1] * s
        y = res[:, 0] * s + res[:, 1] * c
        res[:, 0], res[:, 1] = x, y
    return res


def swatch_uvs(count: int, name: str) -> np.ndarray:
    u, v = SWATCH_UV[name]
    return np.tile(np.array([[u, v]], dtype=np.float32), (count, 1))


# ---------------------------------------------------------------------------
# Analytical Torso Surface (guarantees suspenders, tie & belt hug tightly!)
# ---------------------------------------------------------------------------
def torso_radii_at(y: float) -> Tuple[float, float, float]:
    """Returns (rx, rz, z_center) for torso y in [0.64, 1.13]."""
    t = max(0.0, min(1.0, (y - 0.64) / (1.13 - 0.64)))
    # Smooth pear/clay silhouette: slightly fuller belly around t=0.28, rounded shoulders at top
    belly = math.sin(t * math.pi)
    top_taper = 1.0 - 0.36 * (max(0.0, t - 0.72) / 0.28) ** 1.6
    rx = (0.245 + 0.032 * belly) * top_taper
    rz = (0.192 + 0.030 * belly) * top_taper
    zc = 0.010 * math.sin(t * math.pi)
    return rx, rz, zc


def torso_surface_z(x: float, y: float, sign: int = 1, offset: float = 0.008) -> float:
    rx, rz, zc = torso_radii_at(y)
    ratio = min(0.95, abs(x) / max(rx, 0.01))
    dz = rz * math.sqrt(max(0.02, 1.0 - ratio * ratio))
    return zc + sign * (dz + offset)


def make_surface_ribbon(
    pts_xy: List[Tuple[float, float]],
    half_w: float,
    sign: int,
    offset: float = 0.015,
    thickness: float = 0.010,
) -> Tuple[np.ndarray, np.ndarray]:
    """Extrudes a 3D strap hugging the torso contour with a crowned outer ridge."""
    verts = []
    tris = []
    n_steps = len(pts_xy)
    for i, (cx, cy) in enumerate(pts_xy):
        if i < n_steps - 1:
            dx = pts_xy[i + 1][0] - cx
            dy = pts_xy[i + 1][1] - cy
        else:
            dx = cx - pts_xy[i - 1][0]
            dy = cy - pts_xy[i - 1][1]
        dl = max(math.hypot(dx, dy), 1e-5)
        nx_dir, ny_dir = -dy / dl, dx / dl
        p_lx = cx - nx_dir * half_w
        p_ly = cy - ny_dir * half_w
        p_rx = cx + nx_dir * half_w
        p_ry = cy + ny_dir * half_w
        zl_out = torso_surface_z(p_lx, p_ly, sign, offset)
        zc_out = torso_surface_z(cx, cy, sign, offset + 0.002)
        zr_out = torso_surface_z(p_rx, p_ry, sign, offset)
        zl_in = torso_surface_z(p_lx, p_ly, sign, offset - thickness)
        zr_in = torso_surface_z(p_rx, p_ry, sign, offset - thickness)
        # 5 cross-section verts: outer-L, outer-C, outer-R, inner-R, inner-L
        verts.extend([
            [p_lx, p_ly, zl_out],
            [cx, cy, zc_out],
            [p_rx, p_ry, zr_out],
            [p_rx, p_ry, zr_in],
            [p_lx, p_ly, zl_in],
        ])
    for i in range(n_steps - 1):
        b0 = i * 5
        b1 = (i + 1) * 5
        for side in range(5):
            ns = (side + 1) % 5
            if sign > 0:
                tris.append([b0 + side, b1 + side, b0 + ns])
                tris.append([b0 + ns, b1 + side, b1 + ns])
            else:
                tris.append([b0 + side, b0 + ns, b1 + side])
                tris.append([b0 + ns, b1 + ns, b1 + side])
    return np.array(verts, dtype=np.float32), np.array(tris, dtype=np.uint32)


# ---------------------------------------------------------------------------
# Build Complete Character Mesh
# ---------------------------------------------------------------------------
def build_mr_hazem_meshes() -> Tuple[MeshAccumulator, MeshAccumulator]:
    body = MeshAccumulator()
    clipboard = MeshAccumulator()

    HIPS = BONE_INDEX["Hips"]
    SPINE = BONE_INDEX["Spine"]
    CHEST = BONE_INDEX["Chest"]
    NECK = BONE_INDEX["Neck"]
    HEAD = BONE_INDEX["Head"]
    LUA = BONE_INDEX["LeftUpperArm"]
    LLA = BONE_INDEX["LeftLowerArm"]
    LH = BONE_INDEX["LeftHand"]
    RUA = BONE_INDEX["RightUpperArm"]
    RLA = BONE_INDEX["RightLowerArm"]
    RH = BONE_INDEX["RightHand"]
    LUL = BONE_INDEX["LeftUpperLeg"]
    LLL = BONE_INDEX["LeftLowerLeg"]
    LF = BONE_INDEX["LeftFoot"]
    RUL = BONE_INDEX["RightUpperLeg"]
    RLL = BONE_INDEX["RightLowerLeg"]
    RF = BONE_INDEX["RightFoot"]

    # =======================================================================
    # 1. TORSO (Collared Cream Shirt with Smooth Placket & Pocket UV)
    # =======================================================================
    stacks = 12
    segs = 18
    t_pts = []
    t_uvs = []
    t_j = []
    t_w = []
    for i in range(stacks + 1):
        t = i / stacks
        y = 0.64 + t * (1.13 - 0.64)
        rx, rz, zc = torso_radii_at(y)
        for j in range(segs + 1):
            ang = 2.0 * math.pi * j / segs
            sx = math.sin(ang)
            cz = math.cos(ang)
            x = rx * sx
            z = zc + rz * cz
            t_pts.append([x, y, z])

            # Map front chest strip to shirt placket UV [256..512, 512..1024]
            if cz > 0.25 and abs(sx) < 0.72 and 0.05 < t < 0.94:
                u = (256.0 + ((sx / 0.72) * 0.5 + 0.5) * 250.0) / 1024.0
                v = (512.0 + (1.0 - t) * 504.0) / 1024.0
                t_uvs.append([u, v])
            else:
                t_uvs.append(list(SWATCH_UV["shirt"]))

            # Smooth Spine -> Chest blend
            if t < 0.35:
                t_j.append([HIPS, SPINE, 0, 0])
                w_sp = t / 0.35
                t_w.append([1.0 - w_sp * 0.7, w_sp * 0.7, 0.0, 0.0])
            else:
                w_ch = min(1.0, (t - 0.35) / 0.45)
                t_j.append([SPINE, CHEST, 0, 0])
                t_w.append([1.0 - w_ch, w_ch, 0.0, 0.0])

    t_tris = []
    row = segs + 1
    for i in range(stacks):
        for j in range(segs):
            a = i * row + j
            b = a + 1
            c = a + row
            d = c + 1
            t_tris.append([a, b, c])
            t_tris.append([b, d, c])

    body.add_submesh_per_vert_skin(
        np.array(t_pts, dtype=np.float32),
        np.array(t_tris, dtype=np.uint32),
        np.array(t_uvs, dtype=np.float32),
        np.array(t_j, dtype=np.uint16),
        np.array(t_w, dtype=np.float32),
        smooth_normals=True,
    )

    # Shirt Collar Band + Left/Right Folded Collar Flaps
    collar_pts, collar_tris = make_torus((0.0, 1.125, 0.005), 0.118, 0.022, 18, 6, (math.pi / 2 + 0.12, 0.0, 0.0))
    body.add_submesh(collar_pts, collar_tris, swatch_uvs(len(collar_pts), "collar"), [(CHEST, 0.85), (NECK, 0.15)])
    for sgn in (-1, 1):
        flap_pts, flap_tris = make_box((sgn * 0.056, 1.095, 0.115), (0.072, 0.055, 0.022), (-0.28, sgn * 0.35, -sgn * 0.34))
        body.add_submesh(flap_pts, flap_tris, swatch_uvs(len(flap_pts), "collar"), [(CHEST, 1.0)], smooth_normals=False)

    # =======================================================================
    # 2. KNITTED TAUPE FLOWER NECKTIE (Flush along front chest)
    # =======================================================================
    tie_knot, tie_knot_tris = make_ellipsoid((0.0, 1.095, torso_surface_z(0.0, 1.095, 1, 0.016)), (0.028, 0.024, 0.022), 8, 12)
    body.add_submesh(tie_knot, tie_knot_tris, np.tile(np.array([[128 / 1024.0, 560 / 1024.0]], dtype=np.float32), (len(tie_knot), 1)), [(CHEST, 1.0)])

    tie_rows = 12
    tie_pts = []
    tie_uvs = []
    tie_j = []
    tie_w = []
    for i in range(tie_rows + 1):
        t = i / tie_rows
        y = 1.08 - t * (1.08 - 0.70)
        # Taper softly: narrow under knot -> wider lower blade -> pointed tip
        if t < 0.82:
            hw = 0.024 + 0.022 * (t / 0.82)
        else:
            hw = 0.046 * (1.0 - (t - 0.82) / 0.18)
        hw = max(0.004, hw)
        zc_tie = torso_surface_z(0.0, y, 1, 0.007)
        for sx in (-1.0, 0.0, 1.0):
            px = sx * hw
            pz = zc_tie + (0.007 if sx == 0.0 else 0.001)
            tie_pts.append([px, y, pz])
            u = (8.0 + (sx * 0.5 + 0.5) * 240.0) / 1024.0
            v = (520.0 + t * 496.0) / 1024.0
            tie_uvs.append([u, v])
            wc = max(0.0, min(1.0, (y - 0.72) / 0.30))
            tie_j.append([SPINE, CHEST, 0, 0])
            tie_w.append([1.0 - wc, wc, 0.0, 0.0])
    tie_tris = []
    for i in range(tie_rows):
        b0 = i * 3
        b1 = (i + 1) * 3
        tie_tris.append([b0, b1, b0 + 1])
        tie_tris.append([b0 + 1, b1, b1 + 1])
        tie_tris.append([b0 + 1, b1 + 1, b0 + 2])
        tie_tris.append([b0 + 2, b1 + 1, b1 + 2])
    body.add_submesh_per_vert_skin(
        np.array(tie_pts, dtype=np.float32),
        np.array(tie_tris, dtype=np.uint32),
        np.array(tie_uvs, dtype=np.float32),
        np.array(tie_j, dtype=np.uint16),
        np.array(tie_w, dtype=np.float32),
        smooth_normals=True,
    )

    # =======================================================================
    # 3. Y-BACK OLIVE-TEAL SUSPENDERS & SILVER CLIPS (Flush to Torso!)
    # =======================================================================
    for sgn in (-1, 1):
        front_path = [
            (sgn * 0.135, 0.675),
            (sgn * 0.138, 0.78),
            (sgn * 0.138, 0.90),
            (sgn * 0.132, 1.01),
            (sgn * 0.116, 1.095),
        ]
        fs_pts, fs_tris = make_surface_ribbon(front_path, half_w=0.018, sign=1, offset=0.012, thickness=0.006)
        fj = np.zeros((len(fs_pts), 4), dtype=np.uint16)
        fw = np.zeros((len(fs_pts), 4), dtype=np.float32)
        for k, pt in enumerate(fs_pts):
            wc = max(0.0, min(1.0, (pt[1] - 0.70) / 0.34))
            fj[k, :2] = [SPINE, CHEST]
            fw[k, :2] = [1.0 - wc, wc]
        body.add_submesh_per_vert_skin(fs_pts, fs_tris, swatch_uvs(len(fs_pts), "suspenders"), fj, fw, smooth_normals=True)

        # Back upper diagonal arm of the Y-back
        back_diag_path = [
            (sgn * 0.116, 1.095),
            (sgn * 0.080, 1.02),
            (sgn * 0.036, 0.95),
            (0.0, 0.90),
        ]
        bd_pts, bd_tris = make_surface_ribbon(back_diag_path, half_w=0.017, sign=-1, offset=0.012, thickness=0.006)
        body.add_submesh(bd_pts, bd_tris, swatch_uvs(len(bd_pts), "suspenders"), [(CHEST, 0.85), (SPINE, 0.15)], smooth_normals=True)

        # Compact shoulder strap sitting directly atop shoulder ridge
        sh_pts, sh_tris = make_box((sgn * 0.116, 1.116, torso_radii_at(1.10)[2]), (0.034, 0.014, 0.068), (0.0, sgn * 0.04, -sgn * 0.18))
        body.add_submesh(sh_pts, sh_tris, swatch_uvs(len(sh_pts), "suspenders"), [(CHEST, 1.0)], smooth_normals=False)

        # Front silver chest slider & waist clip
        for cy_clip, bone_w in [(0.92, [(CHEST, 0.75), (SPINE, 0.25)]), (0.685, [(SPINE, 0.8), (HIPS, 0.2)])]:
            cx_clip = sgn * 0.138
            cz_clip = torso_surface_z(cx_clip, cy_clip, 1, 0.018)
            cl_pts, cl_tris = make_box((cx_clip, cy_clip, cz_clip), (0.044, 0.022, 0.012))
            body.add_submesh(cl_pts, cl_tris, swatch_uvs(len(cl_pts), "silver"), bone_w, smooth_normals=False)

    # Back vertical stem of Y-back + leather diamond Y-junction + back silver clip
    stem_pts, stem_tris = make_surface_ribbon([(0.0, 0.90), (0.0, 0.79), (0.0, 0.68)], half_w=0.020, sign=-1, offset=0.016, thickness=0.009)
    body.add_submesh(stem_pts, stem_tris, swatch_uvs(len(stem_pts), "suspenders"), [(SPINE, 0.7), (CHEST, 0.3)], smooth_normals=False)

    ypatch_pts, ypatch_tris = make_ellipsoid((0.0, 0.905, torso_surface_z(0.0, 0.905, -1, 0.016)), (0.036, 0.044, 0.012), 5, 8)
    body.add_submesh(ypatch_pts, ypatch_tris, swatch_uvs(len(ypatch_pts), "leather_patch"), [(CHEST, 0.8), (SPINE, 0.2)])

    bclip_pts, bclip_tris = make_box((0.0, 0.685, torso_surface_z(0.0, 0.685, -1, 0.017)), (0.044, 0.022, 0.012))
    body.add_submesh(bclip_pts, bclip_tris, swatch_uvs(len(bclip_pts), "silver"), [(HIPS, 0.6), (SPINE, 0.4)], smooth_normals=False)

    # =======================================================================
    # 4. PELVIS, FLUSH BELT, TROUSER LEGS, CUFFS & SHOES
    # =======================================================================
    pelvis_pts, pelvis_tris = make_ellipsoid((0.0, 0.56, 0.0), (0.252, 0.145, 0.195), 9, 18)
    body.add_submesh(pelvis_pts, pelvis_tris, swatch_uvs(len(pelvis_pts), "trousers"), [(HIPS, 1.0)])

    # Flush Belt hugging exact waist contour at y = 0.655
    belt_rx, belt_rz, belt_zc = torso_radii_at(0.655)
    b_pts = []
    b_tris = []
    for iy, by in enumerate([0.635, 0.678]):
        for j in range(segs + 1):
            ang = 2.0 * math.pi * j / segs
            b_pts.append([(belt_rx + 0.009) * math.sin(ang), by, belt_zc + (belt_rz + 0.009) * math.cos(ang)])
    for j in range(segs):
        a = j
        b = j + 1
        c = j + segs + 1
        d = c + 1
        b_tris.append([a, b, c])
        b_tris.append([b, d, c])
    body.add_submesh(np.array(b_pts, dtype=np.float32), np.array(b_tris, dtype=np.uint32), swatch_uvs(len(b_pts), "belt"), [(HIPS, 0.75), (SPINE, 0.25)])

    # Silver belt buckle
    bkl_pts, bkl_tris = make_box((0.0, 0.656, belt_zc + belt_rz + 0.012), (0.048, 0.044, 0.014))
    body.add_submesh(bkl_pts, bkl_tris, swatch_uvs(len(bkl_pts), "silver"), [(HIPS, 0.8), (SPINE, 0.2)], smooth_normals=False)

    # Left (+X) & Right (-X) Legs + Cuffs + Rounded Brown Leather Shoes (Sole at y=0)
    for sgn, ul, ll, ft in [(1, LUL, LLL, LF), (-1, RUL, RLL, RF)]:
        lx = sgn * 0.132
        leg_pts, leg_tris, leg_t = make_capsule_limb((lx, 0.54, 0.0), (lx, 0.14, 0.0), 0.118, 0.096, segs=12, stacks=7, cap_top=True, cap_bot=False)
        lj = np.zeros((len(leg_pts), 4), dtype=np.uint16)
        lw = np.zeros((len(leg_pts), 4), dtype=np.float32)
        for k, t in enumerate(leg_t):
            if t < 0.42:
                lj[k, :2] = [ul, ll]
                w_ll = max(0.0, (t - 0.22) / 0.20) * 0.5
                lw[k, :2] = [1.0 - w_ll, w_ll]
            else:
                lj[k, :2] = [ul, ll]
                w_ll = min(1.0, 0.5 + (t - 0.42) / 0.25 * 0.5)
                lw[k, :2] = [1.0 - w_ll, w_ll]
        body.add_submesh_per_vert_skin(leg_pts, leg_tris, swatch_uvs(len(leg_pts), "trousers"), lj, lw, smooth_normals=True)

        # Folded trouser cuff collar at ankle
        cuff_pts, cuff_tris = make_torus((lx, 0.155, 0.0), 0.098, 0.018, 12, 6, (math.pi / 2, 0.0, 0.0))
        body.add_submesh(cuff_pts, cuff_tris, swatch_uvs(len(cuff_pts), "cuff"), [(ll, 0.85), (ft, 0.15)])

        # Chunky Clay Leather Shoe Upper + Dark Flat Sole (sole bottom strictly y = 0.000)
        shoe_pts, shoe_tris = make_ellipsoid((lx, 0.068, 0.042), (0.094, 0.056, 0.132), 8, 14)
        shoe_pts[:, 1] = np.maximum(shoe_pts[:, 1], 0.024)
        body.add_submesh(shoe_pts, shoe_tris, swatch_uvs(len(shoe_pts), "shoes"), [(ft, 1.0)])

        sole_pts, sole_tris, _ = make_capsule_limb((lx, 0.014, 0.005), (lx, 0.014, 0.082), 0.090, 0.088, segs=12, stacks=3, cap_top=True, cap_bot=True)
        sole_pts[:, 1] = np.clip(sole_pts[:, 1], 0.0, 0.028)
        body.add_submesh(sole_pts, sole_tris, swatch_uvs(len(sole_pts), "sole"), [(ft, 1.0)])

    # =======================================================================
    # 5. NATURAL DOWNWARD-SLOPING SHORT SLEEVES, ARMS & CLAY HANDS
    # =======================================================================
    for sgn, ua, la, hd in [(1, LUA, LLA, LH), (-1, RUA, RLA, RH)]:
        sh_top = (sgn * 0.242, 1.065, 0.0)
        slv_end = (sgn * 0.305, 0.905, 0.005)
        arm_mid = (sgn * 0.320, 0.875, 0.010)
        wrist = (sgn * 0.350, 0.720, 0.022)

        # Short sleeve hugging shoulder cleanly downward (tapered, never sticking up)
        slv_pts, slv_tris, _ = make_capsule_limb(sh_top, slv_end, 0.086, 0.092, segs=12, stacks=4, cap_top=True, cap_bot=True)
        body.add_submesh(slv_pts, slv_tris, swatch_uvs(len(slv_pts), "shirt"), [(ua, 0.85), (CHEST, 0.15)])

        # Sleeve turned hem ring
        hem_pts, hem_tris = make_torus(slv_end, 0.088, 0.011, 12, 5, (math.pi / 2, 0.0, -sgn * 0.35))
        body.add_submesh(hem_pts, hem_tris, swatch_uvs(len(hem_pts), "collar"), [(ua, 0.9), (la, 0.1)])

        # Skin upper-arm -> forearm
        arm_pts, arm_tris, arm_t = make_capsule_limb(arm_mid, wrist, 0.072, 0.056, segs=12, stacks=6, cap_top=True, cap_bot=True)
        aj = np.zeros((len(arm_pts), 4), dtype=np.uint16)
        aw = np.zeros((len(arm_pts), 4), dtype=np.float32)
        for k, t in enumerate(arm_t):
            w_la = min(1.0, max(0.0, (t - 0.12) / 0.38))
            aj[k, :2] = [ua, la]
            aw[k, :2] = [1.0 - w_la, w_la]
        body.add_submesh_per_vert_skin(arm_pts, arm_tris, swatch_uvs(len(arm_pts), "skin"), aj, aw, smooth_normals=True)

        # Sculpted rounded clay hand + thumb
        hand_pts, hand_tris = make_ellipsoid((sgn * 0.352, 0.672, 0.025), (0.056, 0.068, 0.054), 7, 10)
        body.add_submesh(hand_pts, hand_tris, swatch_uvs(len(hand_pts), "skin"), [(hd, 0.9), (la, 0.1)])

        thumb_pts, thumb_tris, _ = make_capsule_limb((sgn * 0.320, 0.695, 0.048), (sgn * 0.308, 0.648, 0.064), 0.020, 0.016, segs=8, stacks=2)
        body.add_submesh(thumb_pts, thumb_tris, swatch_uvs(len(thumb_pts), "skin"), [(hd, 1.0)])

    # =======================================================================
    # 6. NECK, SMOOTH CLAY HEAD, SCULPTED FACE, GLASSES & FULL CURLY HAIR DOME
    # =======================================================================
    neck_pts, neck_tris, _ = make_capsule_limb((0.0, 1.11, 0.0), (0.0, 1.24, 0.0), 0.095, 0.088, segs=14, stacks=3, cap_top=False, cap_bot=False)
    body.add_submesh(neck_pts, neck_tris, swatch_uvs(len(neck_pts), "skin"), [(NECK, 0.65), (CHEST, 0.25), (HEAD, 0.10)])

    # Sculpted rounded Pixar-clay Head with subtle jaw & cheek softness
    h_rings, h_segs = 16, 20
    hc_y = 1.445
    h_pts = []
    h_uvs = []
    for i in range(h_rings + 1):
        phi = math.pi * i / h_rings
        sp, cp = math.sin(phi), math.cos(phi)
        # Slightly fuller cheeks/chin below equator
        jaw_plump = 1.0 + (0.055 * math.sin(min(math.pi, max(0.0, (phi - 1.45) * 1.9))) if phi > 1.45 else 0.0)
        for j in range(h_segs + 1):
            theta = 2.0 * math.pi * j / h_segs - math.pi  # 0 at front (+Z)
            x = 0.236 * jaw_plump * sp * math.sin(theta)
            y = hc_y + 0.246 * cp
            z = 0.228 * jaw_plump * sp * math.cos(theta)
            h_pts.append([x, y, z])

            # Map cleanly inside skin/stubble atlas region [0..512, 0..512]
            u_head = 0.5 + (theta / (2.0 * math.pi))
            v_head = phi / math.pi
            h_uvs.append([u_head * (506.0 / 1024.0) + 3.0 / 1024.0, v_head * (506.0 / 1024.0) + 3.0 / 1024.0])

    h_tris = []
    hrow = h_segs + 1
    for i in range(h_rings):
        for j in range(h_segs):
            a = i * hrow + j
            b = a + 1
            c = a + hrow
            d = c + 1
            h_tris.append([a, c, b])
            h_tris.append([b, c, d])
    body.add_submesh(
        np.array(h_pts, dtype=np.float32),
        np.array(h_tris, dtype=np.uint32),
        np.array(h_uvs, dtype=np.float32),
        [(HEAD, 0.96), (NECK, 0.04)],
        smooth_normals=True,
    )

    # Rounded Clay Ears
    for sgn in (-1, 1):
        ear_pts, ear_tris = make_ellipsoid((sgn * 0.236, 1.425, -0.010), (0.036, 0.054, 0.038), 10, 12, (0.0, 0.0, -sgn * 0.14))
        body.add_submesh(ear_pts, ear_tris, swatch_uvs(len(ear_pts), "skin"), [(HEAD, 1.0)])

    # Sculpted Warm Clay Nose (prominent rounded bridge + tip)
    nose_pts, nose_tris = make_ellipsoid((0.0, 1.425, 0.225), (0.034, 0.036, 0.038), 10, 14)
    body.add_submesh(nose_pts, nose_tris, swatch_uvs(len(nose_pts), "skin"), [(HEAD, 1.0)])

    # 3D Eyes: White Sclera + Warm Brown Iris + Pupil + Crisp Specular Catchlight Dot
    for sgn in (-1, 1):
        ex = sgn * 0.076
        ey = 1.468
        ez = 0.194
        scl_pts, scl_tris = make_ellipsoid((ex, ey, ez), (0.042, 0.040, 0.026), 7, 10)
        body.add_submesh(scl_pts, scl_tris, swatch_uvs(len(scl_pts), "sclera"), [(HEAD, 1.0)])

        ir_pts, ir_tris = make_ellipsoid((ex, ey, ez + 0.017), (0.025, 0.026, 0.014), 6, 10)
        body.add_submesh(ir_pts, ir_tris, swatch_uvs(len(ir_pts), "iris"), [(HEAD, 1.0)])

        pu_pts, pu_tris = make_ellipsoid((ex, ey, ez + 0.025), (0.013, 0.013, 0.009), 5, 8)
        body.add_submesh(pu_pts, pu_tris, swatch_uvs(len(pu_pts), "pupil"), [(HEAD, 1.0)])

        cl_pts, cl_tris = make_ellipsoid((ex + 0.008, ey + 0.009, ez + 0.031), (0.0055, 0.0055, 0.004), 4, 6)
        body.add_submesh(cl_pts, cl_tris, swatch_uvs(len(cl_pts), "catchlight"), [(HEAD, 1.0)])

        # Expressive Thick Curved Clay Eyebrows
        eb_pts, eb_tris, _ = make_capsule_limb(
            (ex - sgn * 0.038, 1.524, 0.205),
            (ex + sgn * 0.038, 1.528, 0.196),
            0.015,
            0.013,
            segs=8,
            stacks=2,
        )
        body.add_submesh(eb_pts, eb_tris, swatch_uvs(len(eb_pts), "brow"), [(HEAD, 1.0)])

    # Neat Sculpted Mustache + Gentle Smile Lips
    for sgn in (-1, 1):
        m_pts, m_tris, _ = make_capsule_limb(
            (0.0, 1.372, 0.228),
            (sgn * 0.068, 1.356, 0.210),
            0.020,
            0.013,
            segs=8,
            stacks=2,
        )
        body.add_submesh(m_pts, m_tris, swatch_uvs(len(m_pts), "brow"), [(HEAD, 1.0)])

    lip_pts, lip_tris = make_ellipsoid((0.0, 1.335, 0.216), (0.044, 0.012, 0.018), 6, 8)
    body.add_submesh(lip_pts, lip_tris, swatch_uvs(len(lip_pts), "lips"), [(HEAD, 1.0)])

    # Thin Metallic Round Wire Glasses (Clear of eyes & nose!)
    gz = 0.244
    for sgn in (-1, 1):
        rim_pts, rim_tris = make_torus((sgn * 0.078, 1.466, gz), 0.056, 0.0052, 16, 6)
        body.add_submesh(rim_pts, rim_tris, swatch_uvs(len(rim_pts), "glasses"), [(HEAD, 1.0)])
        # Temple arms going neatly back to ears
        tmp_pts, tmp_tris, _ = make_capsule_limb((sgn * 0.134, 1.468, gz), (sgn * 0.232, 1.452, -0.01), 0.0045, 0.0045, segs=6, stacks=2)
        body.add_submesh(tmp_pts, tmp_tris, swatch_uvs(len(tmp_pts), "glasses"), [(HEAD, 1.0)])
    # Nose bridge
    br_pts, br_tris = make_torus((0.0, 1.472, gz + 0.002), 0.022, 0.0045, 8, 5, (0.0, 0.0, 0.0), arc=math.pi)
    body.add_submesh(br_pts, br_tris, swatch_uvs(len(br_pts), "glasses"), [(HEAD, 1.0)])

    # Full Curly Hair Crown: Base Scalp Cap + ~70 Lush Curls (Top, Sides & Full Back!)
    cap_pts = []
    cap_tris = []
    cap_rings, cap_segs = 10, 18
    for i in range(cap_rings + 1):
        # Cover crown top down to back nape
        phi = (math.pi * 0.68) * (i / cap_rings)
        sp, cp = math.sin(phi), math.cos(phi)
        for j in range(cap_segs + 1):
            theta = 2.0 * math.pi * j / cap_segs - math.pi
            # Exclude face front lower than brow
            cz = math.cos(theta)
            rad_mul = 0.90 if (cz > 0.25 and phi > 0.85) else 1.06
            x = 0.236 * rad_mul * sp * math.sin(theta)
            y = hc_y + 0.246 * rad_mul * cp
            z = 0.228 * rad_mul * sp * cz
            cap_pts.append([x, y, z])
    crow = cap_segs + 1
    for i in range(cap_rings):
        for j in range(cap_segs):
            a = i * crow + j
            b = a + 1
            c = a + crow
            d = c + 1
            cap_tris.append([a, c, b])
            cap_tris.append([b, c, d])
    cap_arr = np.array(cap_pts, dtype=np.float32)
    body.add_submesh(cap_arr, np.array(cap_tris, dtype=np.uint32), swatch_uvs(len(cap_arr), "hair"), [(HEAD, 1.0)])

    # Dense sculpted clay hair curls around crown, front hairline, temples, & full back nape
    curl_rng = np.random.default_rng(107)
    for layer in range(8):
        phi = 0.14 + layer * 0.25  # 0.14 (top) down to 1.89 (nape in back!)
        n_ring = max(5, int(round(16 * math.sin(phi))))
        for k in range(n_ring):
            theta = (2.0 * math.pi * (k + 0.5 * (layer % 2)) / n_ring) - math.pi
            cz = math.cos(theta)
            # Keep forehead, eyes, ears clear; extend hair further down in back & sideburns!
            if cz > 0.20 and phi > 0.92:
                continue
            if abs(cz) <= 0.20 and phi > 1.38:
                continue
            sp, cp = math.sin(phi), math.cos(phi)
            cx = 0.246 * sp * math.sin(theta)
            cy = hc_y + 0.254 * cp
            cz_p = 0.238 * sp * cz
            r_curl = float(curl_rng.uniform(0.044, 0.056))
            c_pts, c_tris = make_ellipsoid((cx, cy, cz_p), (r_curl, r_curl * 0.92, r_curl), 4, 5)
            body.add_submesh(c_pts, c_tris, swatch_uvs(len(c_pts), "hair"), [(HEAD, 1.0)])

    # =======================================================================
    # 7. DETACHABLE WOODEN CLIPBOARD (Separate Node weighted to RightHand)
    # =======================================================================
    # Placed in right hand (-X side, palm facing inward)
    cb_center = (-0.415, 0.675, 0.042)
    cb_rot = (0.16, 0.06, 0.08)
    brd_pts, brd_tris = make_box(cb_center, (0.022, 0.235, 0.175), cb_rot)
    clipboard.add_submesh(brd_pts, brd_tris, swatch_uvs(len(brd_pts), "clip_wood"), [(RH, 1.0)], smooth_normals=False)

    pap_pts, pap_tris = make_box((-0.425, 0.672, 0.042), (0.008, 0.198, 0.145), cb_rot)
    clipboard.add_submesh(pap_pts, pap_tris, swatch_uvs(len(pap_pts), "clip_paper"), [(RH, 1.0)], smooth_normals=False)

    clp_pts, clp_tris = make_box((-0.429, 0.778, 0.044), (0.016, 0.030, 0.064), cb_rot)
    clipboard.add_submesh(clp_pts, clp_tris, swatch_uvs(len(clp_pts), "silver"), [(RH, 1.0)], smooth_normals=False)

    return body, clipboard


# ---------------------------------------------------------------------------
# Inverse Bind Matrices & Baked Animation Clips (Idle, Walk, CarryBox, PushTrolley)
# ---------------------------------------------------------------------------
def quat_from_euler_xyz(rx: float, ry: float, rz: float) -> List[float]:
    cx, sx = math.cos(rx * 0.5), math.sin(rx * 0.5)
    cy, sy = math.cos(ry * 0.5), math.sin(ry * 0.5)
    cz, sz = math.cos(rz * 0.5), math.sin(rz * 0.5)
    qx = sx * cy * cz + cx * sy * sz
    qy = cx * sy * cz - sx * cy * sz
    qz = cx * cy * sz + sx * sy * cz
    qw = cx * cy * cz - sx * sy * sz
    return [float(qx), float(qy), float(qz), float(qw)]


def build_animations(bone_node_start: int, bone_world_pos: np.ndarray):
    # Track per-bone animation curves cleanly
    def clip_from_fn(name: str, duration: float, n_frames: int, sampler_fn):
        times = np.linspace(0.0, duration, n_frames, dtype=np.float32)
        rot_tracks: Dict[int, List[List[float]]] = {}
        pos_tracks: Dict[int, List[List[float]]] = {}
        for t in times:
            rots, poss = sampler_fn(float(t) / duration)
            for bi, eul in rots.items():
                rot_tracks.setdefault(bi, []).append(quat_from_euler_xyz(*eul))
            for bi, dp in poss.items():
                base = BONE_DEFS[bi][1]
                pos_tracks.setdefault(bi, []).append([base[0] + dp[0], base[1] + dp[1], base[2] + dp[2]])
        return times, rot_tracks, pos_tracks

    def anim_idle(u: float):
        a = u * 2.0 * math.pi
        br = math.sin(a) * 0.018
        rots = {
            BONE_INDEX["Spine"]: (br, 0.0, 0.0),
            BONE_INDEX["Chest"]: (-br * 0.5, math.sin(a * 0.5) * 0.025, 0.0),
            BONE_INDEX["Head"]: (math.sin(a) * 0.02, math.sin(a * 0.5) * 0.04, 0.0),
            BONE_INDEX["LeftUpperArm"]: (0.04, 0.0, -0.04),
            BONE_INDEX["RightUpperArm"]: (-0.08, 0.0, 0.04),
            BONE_INDEX["RightLowerArm"]: (-0.24, 0.0, 0.0),
        }
        return rots, {}

    def anim_walk(u: float):
        a = u * 2.0 * math.pi
        sw = math.sin(a) * 0.52
        bob = abs(math.cos(a)) * 0.028
        rots = {
            BONE_INDEX["Spine"]: (0.04, -math.sin(a) * 0.04, 0.0),
            BONE_INDEX["Chest"]: (0.02, math.sin(a) * 0.07, 0.0),
            BONE_INDEX["Head"]: (-0.04, -math.sin(a) * 0.04, 0.0),
            BONE_INDEX["LeftUpperLeg"]: (-sw, 0.0, 0.0),
            BONE_INDEX["LeftLowerLeg"]: (max(0.0, math.sin(a + 0.4)) * 0.42, 0.0, 0.0),
            BONE_INDEX["RightUpperLeg"]: (sw, 0.0, 0.0),
            BONE_INDEX["RightLowerLeg"]: (max(0.0, -math.sin(a + 0.4)) * 0.42, 0.0, 0.0),
            BONE_INDEX["LeftUpperArm"]: (sw * 0.78, 0.0, -0.05),
            BONE_INDEX["LeftLowerArm"]: (-0.18 - max(0.0, -sw) * 0.25, 0.0, 0.0),
            BONE_INDEX["RightUpperArm"]: (-sw * 0.60 - 0.10, 0.0, 0.05),
            BONE_INDEX["RightLowerArm"]: (-0.28, 0.0, 0.0),
        }
        poss = {BONE_INDEX["Hips"]: (0.0, bob, 0.0)}
        return rots, poss

    def anim_carry(u: float):
        a = u * 2.0 * math.pi
        sw = math.sin(a) * 0.44
        bob = abs(math.cos(a)) * 0.024
        rots = {
            BONE_INDEX["Spine"]: (0.07, 0.0, 0.0),
            BONE_INDEX["Chest"]: (0.04, 0.0, 0.0),
            BONE_INDEX["Head"]: (-0.06, 0.0, 0.0),
            BONE_INDEX["LeftUpperLeg"]: (-sw, 0.0, 0.0),
            BONE_INDEX["LeftLowerLeg"]: (max(0.0, math.sin(a + 0.4)) * 0.36, 0.0, 0.0),
            BONE_INDEX["RightUpperLeg"]: (sw, 0.0, 0.0),
            BONE_INDEX["RightLowerLeg"]: (max(0.0, -math.sin(a + 0.4)) * 0.36, 0.0, 0.0),
            BONE_INDEX["LeftUpperArm"]: (-0.95, 0.18, 0.10),
            BONE_INDEX["LeftLowerArm"]: (-0.52, 0.24, 0.0),
            BONE_INDEX["RightUpperArm"]: (-0.95, -0.18, -0.10),
            BONE_INDEX["RightLowerArm"]: (-0.52, -0.24, 0.0),
        }
        poss = {BONE_INDEX["Hips"]: (0.0, bob, 0.0)}
        return rots, poss

    def anim_trolley(u: float):
        a = u * 2.0 * math.pi
        sw = math.sin(a) * 0.46
        bob = abs(math.cos(a)) * 0.022
        rots = {
            BONE_INDEX["Spine"]: (0.10, 0.0, 0.0),
            BONE_INDEX["Chest"]: (0.05, 0.0, 0.0),
            BONE_INDEX["Head"]: (-0.10, 0.0, 0.0),
            BONE_INDEX["LeftUpperLeg"]: (-sw, 0.0, 0.0),
            BONE_INDEX["LeftLowerLeg"]: (max(0.0, math.sin(a + 0.4)) * 0.38, 0.0, 0.0),
            BONE_INDEX["RightUpperLeg"]: (sw, 0.0, 0.0),
            BONE_INDEX["RightLowerLeg"]: (max(0.0, -math.sin(a + 0.4)) * 0.38, 0.0, 0.0),
            BONE_INDEX["LeftUpperArm"]: (-1.05, 0.08, 0.06),
            BONE_INDEX["LeftLowerArm"]: (-0.22, 0.05, 0.0),
            BONE_INDEX["RightUpperArm"]: (-1.05, -0.08, -0.06),
            BONE_INDEX["RightLowerArm"]: (-0.22, -0.05, 0.0),
        }
        poss = {BONE_INDEX["Hips"]: (0.0, bob, 0.0)}
        return rots, poss

    return [
        ("Idle", *clip_from_fn("Idle", 2.4, 25, anim_idle)),
        ("Walk", *clip_from_fn("Walk", 0.85, 21, anim_walk)),
        ("CarryBox", *clip_from_fn("CarryBox", 0.85, 21, anim_carry)),
        ("PushTrolley", *clip_from_fn("PushTrolley", 0.85, 21, anim_trolley)),
    ]


# ---------------------------------------------------------------------------
# Binary GLTF 2.0 (.glb) Exporter
# ---------------------------------------------------------------------------
def export_glb(out_path: str) -> None:
    tex_bytes = build_texture_atlas()
    body, clipboard = build_mr_hazem_meshes()
    bone_world = compute_bone_world_positions()

    bin_chunks = bytearray()
    buffer_views = []
    accessors = []

    def push_bytes(raw: bytes, target: int | None = None) -> int:
        while len(bin_chunks) % 4 != 0:
            bin_chunks.append(0)
        off = len(bin_chunks)
        bin_chunks.extend(raw)
        bv = {"buffer": 0, "byteOffset": off, "byteLength": len(raw)}
        if target is not None:
            bv["target"] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    def push_accessor(arr: np.ndarray, comp_type: int, acc_type: str, target: int | None = None, include_minmax: bool = False) -> int:
        raw = arr.tobytes()
        bv_idx = push_bytes(raw, target)
        acc = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": int(len(arr)),
            "type": acc_type,
        }
        if include_minmax:
            if arr.ndim == 1:
                acc["min"] = [float(arr.min())]
                acc["max"] = [float(arr.max())]
            else:
                acc["min"] = [float(x) for x in arr.min(axis=0)]
                acc["max"] = [float(x) for x in arr.max(axis=0)]
        idx = len(accessors)
        accessors.append(acc)
        return idx

    # Image BV
    img_bv = push_bytes(tex_bytes)

    def pack_mesh(acc_obj: MeshAccumulator, mesh_name: str):
        pos, nrm, uv, jnt, wgt, idx = acc_obj.pack()
        a_pos = push_accessor(pos, 5126, "VEC3", 34962, True)
        a_nrm = push_accessor(nrm, 5126, "VEC3", 34962)
        a_uv = push_accessor(uv, 5126, "VEC2", 34962)
        a_jnt = push_accessor(jnt, 5123, "VEC4", 34962)
        a_wgt = push_accessor(wgt, 5126, "VEC4", 34962)
        a_idx = push_accessor(idx, 5125, "SCALAR", 34963)
        return {
            "name": mesh_name,
            "primitives": [
                {
                    "attributes": {
                        "POSITION": a_pos,
                        "NORMAL": a_nrm,
                        "TEXCOORD_0": a_uv,
                        "JOINTS_0": a_jnt,
                        "WEIGHTS_0": a_wgt,
                    },
                    "indices": a_idx,
                    "material": 0,
                }
            ],
        }, len(idx) // 3

    body_mesh, body_tris = pack_mesh(body, "MrHazemMesh")
    clip_mesh, clip_tris = pack_mesh(clipboard, "clipboard")

    # Inverse bind matrices (column-major 4x4 translation = -bone_world)
    ibms = np.zeros((len(BONE_DEFS), 4, 4), dtype=np.float32)
    for bi in range(len(BONE_DEFS)):
        mat = np.eye(4, dtype=np.float32)
        # glTF stores matrices column-major; numpy row 3 becomes column 3 when transposed
        mat[3, 0:3] = -bone_world[bi]
        ibms[bi] = mat
    a_ibm = push_accessor(ibms.reshape(-1, 16), 5126, "MAT4")

    # Nodes: 0=Armature, 1..18=Bones, 19=MrHazemBody, 20=clipboard
    nodes = [{"name": "Armature", "children": [1, len(BONE_DEFS) + 1, len(BONE_DEFS) + 2]}]
    bone_node_start = 1
    children_map: Dict[int, List[int]] = {i: [] for i in range(len(BONE_DEFS))}
    for bi, (parent, _) in enumerate(BONE_DEFS):
        if parent >= 0:
            children_map[parent].append(bone_node_start + bi)

    for bi, (_, local) in enumerate(BONE_DEFS):
        node = {
            "name": BONE_NAMES[bi],
            "translation": [float(local[0]), float(local[1]), float(local[2])],
        }
        if children_map[bi]:
            node["children"] = children_map[bi]
        nodes.append(node)

    nodes.append({"name": "MrHazemBody", "mesh": 0, "skin": 0})
    nodes.append({"name": "clipboard", "mesh": 1, "skin": 0})

    joint_nodes = [bone_node_start + i for i in range(len(BONE_DEFS))]

    # Animations
    clips = build_animations(bone_node_start, bone_world)
    gltf_anims = []
    for cname, times, rot_tracks, pos_tracks in clips:
        a_time = push_accessor(times, 5126, "SCALAR", include_minmax=True)
        samplers = []
        channels = []
        for bi, rots in rot_tracks.items():
            a_rot = push_accessor(np.array(rots, dtype=np.float32), 5126, "VEC4")
            s_idx = len(samplers)
            samplers.append({"input": a_time, "interpolation": "LINEAR", "output": a_rot})
            channels.append({"sampler": s_idx, "target": {"node": bone_node_start + bi, "path": "rotation"}})
        for bi, poss in pos_tracks.items():
            a_pos_k = push_accessor(np.array(poss, dtype=np.float32), 5126, "VEC3")
            s_idx = len(samplers)
            samplers.append({"input": a_time, "interpolation": "LINEAR", "output": a_pos_k})
            channels.append({"sampler": s_idx, "target": {"node": bone_node_start + bi, "path": "translation"}})
        gltf_anims.append({"name": cname, "samplers": samplers, "channels": channels})

    gltf = {
        "asset": {"version": "2.0", "generator": "El-Mashro3 Clay Character Builder"},
        "scene": 0,
        "scenes": [{"name": "MrHazemScene", "nodes": [0]}],
        "nodes": nodes,
        "meshes": [body_mesh, clip_mesh],
        "skins": [{"name": "HazemArmature", "inverseBindMatrices": a_ibm, "joints": joint_nodes, "skeleton": bone_node_start}],
        "materials": [
            {
                "name": "HazemClayMat",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "metallicFactor": 0.04,
                    "roughnessFactor": 0.68,
                },
            }
        ],
        "textures": [{"sampler": 0, "source": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "images": [{"bufferView": img_bv, "mimeType": "image/png"}],
        "animations": gltf_anims,
        "buffers": [{"byteLength": len(bin_chunks)}],
        "bufferViews": buffer_views,
        "accessors": accessors,
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    while len(bin_chunks) % 4 != 0:
        bin_chunks.append(0)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_chunks)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_chunks), 0x004E4942))
        f.write(bin_chunks)

    print(
        f"Exported {out_path}: {total_len / 1024:.1f} KB, "
        f"{body_tris + clip_tris} triangles ({body_tris} body + {clip_tris} clipboard), "
        f"{len(BONE_NAMES)} bones, {len(gltf_anims)} clips."
    )


if __name__ == "__main__":
    export_glb(OUTPUT_GLB)

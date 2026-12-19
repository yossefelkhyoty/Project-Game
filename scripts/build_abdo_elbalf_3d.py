"""
Automated 3D Sculpted Clay Character Builder & Humanoid Rigger for "Abdo El-Balf"
=================================================================================
Builds a clean, smooth, game-ready low-poly rigged .GLB (~8,500-10,500 triangles)
matching the Abdo El-Balf reference photo & 2.5-heads-tall Pixar/clay style:
  - Dark charcoal ribbed knit beanie cap (#2B2B2E) with folded ribbed brim and a
    tiny warm amber patch (#E8B04B) on the front cuff
  - Warm clay skin (#DFAC86), calm amused smirk, relaxed eyes with catchlights,
    and thick full dark brown beard & mustache (#32231B)
  - Soft cream (#F2E4CB) short-sleeve polo shirt over a black (#1A1B1E) crew-neck
    undershirt, with deep teal (#1F4B4F) + coral (#F07A5B) trimmed collar & cuffs,
    plus a tiny black clip-on wireless mic on the collar (no logos/text)
  - Dark charcoal relaxed trousers (#27292D) and dark casual sneakers (#222428)
  - Stowable wooden stick/cane with black grip tape at the top (`cane` mesh
    skinned to RightHand, auto-hidden when carrying boxes or pushing a trolley)
  - Standardized 18-bone Armature + 4 clips (Idle, Walk, CarryBox, PushTrolley)

Usage:
    python scripts/build_abdo_elbalf_3d.py
"""

from __future__ import annotations

import io
import json
import math
import os
import struct
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image, ImageDraw

OUTPUT_GLB = os.path.join("apps", "client", "public", "models", "abdo_elbalf.glb")

# ---------------------------------------------------------------------------
# 18-Bone Standardized Humanoid Skeleton (identical across all game skins)
# ---------------------------------------------------------------------------
BONE_NAMES: List[str] = [
    "Root",
    "Hips",
    "Spine",
    "Chest",
    "Neck",
    "Head",
    "LeftUpperArm",
    "LeftLowerArm",
    "LeftHand",
    "RightUpperArm",
    "RightLowerArm",
    "RightHand",
    "LeftUpperLeg",
    "LeftLowerLeg",
    "LeftFoot",
    "RightUpperLeg",
    "RightLowerLeg",
    "RightFoot",
]
BONE_INDEX: Dict[str, int] = {n: i for i, n in enumerate(BONE_NAMES)}

BONE_DEFS: List[Tuple[int, Tuple[float, float, float]]] = [
    (-1, (0.0, 0.0, 0.0)),       # 0 Root
    (0, (0.0, 0.62, 0.0)),       # 1 Hips
    (1, (0.0, 0.14, 0.0)),       # 2 Spine
    (2, (0.0, 0.22, 0.0)),       # 3 Chest (world y = 0.98)
    (3, (0.0, 0.17, 0.0)),       # 4 Neck (world y = 1.15)
    (4, (0.0, 0.11, 0.0)),       # 5 Head (world y = 1.26)
    (3, (0.24, 0.10, 0.0)),      # 6 LeftUpperArm
    (6, (0.075, -0.175, 0.0)),   # 7 LeftLowerArm
    (7, (0.035, -0.175, 0.02)),  # 8 LeftHand
    (3, (-0.24, 0.10, 0.0)),     # 9 RightUpperArm
    (9, (-0.075, -0.175, 0.0)),  # 10 RightLowerArm
    (10, (-0.035, -0.175, 0.02)),# 11 RightHand
    (1, (0.128, -0.04, 0.0)),    # 12 LeftUpperLeg
    (12, (0.0, -0.24, 0.0)),     # 13 LeftLowerLeg
    (13, (0.0, -0.24, 0.0)),     # 14 LeftFoot
    (1, (-0.128, -0.04, 0.0)),   # 15 RightUpperLeg
    (15, (0.0, -0.24, 0.0)),     # 16 RightLowerLeg
    (16, (0.0, -0.24, 0.0)),     # 17 RightFoot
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
# UV Zones:
#   [0..512, 0..512]     -> Cream Polo Shirt + Black Crew-Neck Undershirt V-opening & collar placket
#   [512..1024, 0..1024] -> Solid padded clay swatches (4x7 grid)
SWATCH_COLORS: Dict[str, Tuple[int, int, int]] = {
    "skin": (223, 172, 134),
    "beard": (50, 35, 27),
    "beard_hi": (66, 46, 36),
    "brow": (36, 26, 21),
    "sclera": (250, 248, 243),
    "iris": (68, 40, 22),
    "pupil": (18, 12, 10),
    "catchlight": (255, 255, 255),
    "lips": (176, 110, 90),
    "beanie": (43, 43, 46),
    "beanie_rib": (34, 34, 37),
    "amber_patch": (232, 176, 75),
    "cream": (242, 228, 203),
    "teal": (31, 75, 79),
    "coral": (240, 122, 91),
    "black_tee": (26, 27, 30),
    "mic_body": (24, 24, 28),
    "mic_led": (240, 242, 245),
    "trousers": (39, 41, 45),
    "trouser_cuff": (32, 34, 38),
    "sneaker": (34, 36, 40),
    "sneaker_sole": (68, 70, 74),
    "wood_cane": (185, 125, 75),
    "wood_tip": (152, 98, 56),
    "grip_tape": (28, 28, 32),
}
SWATCH_UV: Dict[str, Tuple[float, float]] = {}


def build_texture_atlas() -> bytes:
    im = Image.new("RGBA", (1024, 1024), (242, 228, 203, 255))
    draw = ImageDraw.Draw(im)

    # 1. Cream Polo Shirt + Black Crew-Neck Undershirt V-Neck Opening [0..512, 0..512]
    # Symmetric UV mapped by |sx|: center top shows black undershirt V-cut cleanly;
    # below placket shows clean Cream polo fabric (no logos, no text).
    polo_img = Image.new("RGB", (512, 512), (242, 228, 203))
    pd = ImageDraw.Draw(polo_img)
    # Upper center V-neck revealing black undershirt
    pd.polygon([(0, 0), (138, 0), (52, 152), (0, 165)], fill=(26, 27, 30))
    # Clean Cream polo placket border along V-edge
    pd.line([(138, 0), (52, 152), (0, 165)], fill=(214, 198, 172), width=6)
    pd.line([(0, 178), (38, 178), (38, 245), (0, 245)], fill=(214, 198, 172), width=3)
    for by in (198, 226):
        pd.ellipse([10, by - 6, 22, by + 6], fill=(238, 232, 220), outline=(185, 170, 148), width=2)
    im.paste(polo_img, (0, 0))

    # 2. Solid padded swatches on right half [512..1024, 0..1024]
    cols = 4
    rows = 7
    cell_w = 512 // cols  # 128
    cell_h = 1024 // rows  # 146
    for idx, (name, rgb) in enumerate(SWATCH_COLORS.items()):
        gx = idx % cols
        gy = idx // cols
        x0 = 512 + gx * cell_w
        y0 = gy * cell_h
        draw.rectangle([x0, y0, x0 + cell_w - 1, y0 + cell_h - 1], fill=(*rgb, 255))
        SWATCH_UV[name] = ((x0 + cell_w * 0.5) / 1024.0, (y0 + cell_h * 0.5) / 1024.0)

    buf = io.BytesIO()
    im.save(buf, format="PNG")
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Smooth Mesh Builder Helpers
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
        bone_weights: List[Tuple[int, float]],
        smooth_normals: bool = True,
    ) -> None:
        n = len(pos)
        j_arr = np.zeros((n, 4), dtype=np.uint16)
        w_arr = np.zeros((n, 4), dtype=np.float32)
        for slot, (bi, wt) in enumerate(bone_weights[:4]):
            j_arr[:, slot] = bi
            w_arr[:, slot] = wt
        s = w_arr.sum(axis=1, keepdims=True)
        w_arr = np.where(s > 1e-6, w_arr / np.maximum(s, 1e-6), np.array([1, 0, 0, 0], dtype=np.float32))
        self.add_submesh_per_vert_skin(pos, tris, uv, j_arr, w_arr, smooth_normals)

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


def make_ellipsoid(
    center: Tuple[float, float, float],
    radii: Tuple[float, float, float],
    rings: int = 10,
    segs: int = 14,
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
            pts.append([rx * sp * math.sin(theta), ry * cp, rz * sp * math.cos(theta)])
    arr = rotate_points(np.array(pts, dtype=np.float32), *rot_xyz) + np.array([cx, cy, cz], dtype=np.float32)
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
    major_segs: int = 16,
    minor_segs: int = 6,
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
    arr = rotate_points(np.array(pts, dtype=np.float32), *rot_xyz) + np.array(center, dtype=np.float32)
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
    segs: int = 12,
    stacks: int = 6,
    cap_top: bool = True,
    cap_bot: bool = True,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    a = np.array(p0, dtype=np.float32)
    b = np.array(p1, dtype=np.float32)
    axis = b - a
    d = axis / max(float(np.linalg.norm(axis)), 1e-6)
    up_ref = np.array([0.0, 0.0, 1.0], dtype=np.float32) if abs(d[2]) < 0.9 else np.array([1.0, 0.0, 0.0], dtype=np.float32)
    u_ax = np.cross(up_ref, d)
    u_ax /= max(np.linalg.norm(u_ax), 1e-6)
    v_ax = np.cross(d, u_ax)

    pts = []
    ts = []
    rings: List[Tuple[np.ndarray, float, float]] = []
    if cap_bot:
        for k in range(2, 0, -1):
            ang = (math.pi / 2.0) * (k / 2.2)
            rings.append((a - d * (r0 * math.sin(ang)), max(r0 * math.cos(ang), 0.002), 0.0))
    for s in range(stacks + 1):
        t = s / stacks
        rings.append((a + axis * t, r0 * (1.0 - t) + r1 * t, t))
    if cap_top:
        for k in range(1, 3):
            ang = (math.pi / 2.0) * (k / 2.2)
            rings.append((b + d * (r1 * math.sin(ang)), max(r1 * math.cos(ang), 0.002), 1.0))

    for c_pos, rad, t in rings:
        for j in range(segs + 1):
            th = 2.0 * math.pi * j / segs
            pts.append(c_pos + (u_ax * math.cos(th) + v_ax * math.sin(th)) * rad)
            ts.append(t)

    tris = []
    row = segs + 1
    for i in range(len(rings) - 1):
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
    corners = [
        ([-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]),
        ([hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]),
        ([hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]),
        ([-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]),
        ([-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]),
        ([-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]),
    ]
    pts, tris = [], []
    for f, quad in enumerate(corners):
        base = f * 4
        pts.extend(quad)
        tris.append([base, base + 1, base + 2])
        tris.append([base, base + 2, base + 3])
    arr = rotate_points(np.array(pts, dtype=np.float32), *rot_xyz) + np.array(center, dtype=np.float32)
    return arr, np.array(tris, dtype=np.uint32)


def swatch_uvs(count: int, name: str) -> np.ndarray:
    u, v = SWATCH_UV[name]
    return np.tile(np.array([[u, v]], dtype=np.float32), (count, 1))


# ---------------------------------------------------------------------------
# Laid-Back Sturdy Clay Torso Contour
# ---------------------------------------------------------------------------
def torso_radii_at(y: float) -> Tuple[float, float, float]:
    t = max(0.0, min(1.0, (y - 0.64) / (1.13 - 0.64)))
    chest_swell = math.sin(min(1.0, t * 1.12) * math.pi * 0.86)
    top_taper = 1.0 - 0.34 * (max(0.0, t - 0.74) / 0.26) ** 1.6
    rx = (0.232 + 0.028 * chest_swell) * top_taper
    rz = (0.168 + 0.024 * chest_swell) * top_taper
    zc = 0.010 * math.sin(t * math.pi)
    return rx, rz, zc


# ---------------------------------------------------------------------------
# Build Complete Abdo El-Balf Mesh + Stowable Wooden Cane Prop
# ---------------------------------------------------------------------------
def build_abdo_meshes() -> Tuple[MeshAccumulator, MeshAccumulator]:
    body = MeshAccumulator()
    cane = MeshAccumulator()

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
    # 1. TORSO: Soft Cream Polo over Black Undershirt + Teal/Coral Collar + Wireless Mic
    # =======================================================================
    stacks, segs = 14, 24
    t_pts, t_uvs, t_j, t_w = [], [], [], []
    for i in range(stacks + 1):
        t = i / stacks
        y = 0.64 + t * (1.13 - 0.64)
        rx, rz, zc = torso_radii_at(y)
        for j in range(segs + 1):
            ang = 2.0 * math.pi * j / segs
            sx, cz = math.sin(ang), math.cos(ang)
            t_pts.append([rx * sx, y, zc + rz * cz])

            if cz > 0.22:
                u = (8.0 + min(1.0, abs(sx) / 0.52) * 484.0) / 1024.0
            else:
                u = 492.0 / 1024.0
            v = (8.0 + (1.0 - t) * 496.0) / 1024.0
            t_uvs.append([u, v])

            if t < 0.35:
                w_sp = t / 0.35
                t_j.append([HIPS, SPINE, 0, 0])
                t_w.append([1.0 - w_sp * 0.7, w_sp * 0.7, 0.0, 0.0])
            else:
                w_ch = min(1.0, (t - 0.35) / 0.45)
                t_j.append([SPINE, CHEST, 0, 0])
                t_w.append([1.0 - w_ch, w_ch, 0.0, 0.0])

    t_tris = []
    row = segs + 1
    for i in range(stacks):
        for j in range(segs):
            a, b = i * row + j, i * row + j + 1
            c, d = a + row, a + row + 1
            t_tris.extend([[a, b, c], [b, d, c]])
    body.add_submesh_per_vert_skin(
        np.array(t_pts, dtype=np.float32),
        np.array(t_tris, dtype=np.uint32),
        np.array(t_uvs, dtype=np.float32),
        np.array(t_j, dtype=np.uint16),
        np.array(t_w, dtype=np.float32),
        smooth_normals=True,
    )

    # Black Crew-Neck Undershirt Collar Ring + Chest Triangle
    un_pts, un_tris = make_torus((0.0, 1.132, 0.006), 0.106, 0.020, 18, 6, (math.pi / 2 + 0.10, 0.0, 0.0))
    body.add_submesh(un_pts, un_tris, swatch_uvs(len(un_pts), "black_tee"), [(NECK, 0.4), (CHEST, 0.6)])

    # Deep Teal Polo Collar + Coral Outer Trim Stripes
    col_pts, col_tris = make_torus((0.0, 1.120, 0.002), 0.128, 0.022, 18, 6, (math.pi / 2 + 0.16, 0.0, 0.0))
    body.add_submesh(col_pts, col_tris, swatch_uvs(len(col_pts), "teal"), [(CHEST, 0.85), (NECK, 0.15)])
    for sgn in (-1, 1):
        lap_pts, lap_tris = make_box((sgn * 0.072, 1.095, 0.118), (0.074, 0.050, 0.018), (-0.28, sgn * 0.34, -sgn * 0.36))
        body.add_submesh(lap_pts, lap_tris, swatch_uvs(len(lap_pts), "teal"), [(CHEST, 1.0)], smooth_normals=False)
        # Coral edge trim along collar tip
        tr_pts, tr_tris = make_box((sgn * 0.088, 1.084, 0.126), (0.018, 0.048, 0.020), (-0.28, sgn * 0.34, -sgn * 0.36))
        body.add_submesh(tr_pts, tr_tris, swatch_uvs(len(tr_pts), "coral"), [(CHEST, 1.0)], smooth_normals=False)

    # Tiny Black Clip-On Wireless Mic right at the center collar opening
    mic_pts, mic_tris = make_box((0.0, 1.028, 0.184), (0.042, 0.044, 0.022), (0.14, 0.0, 0.0))
    body.add_submesh(mic_pts, mic_tris, swatch_uvs(len(mic_pts), "mic_body"), [(CHEST, 1.0)], smooth_normals=False)
    led_pts, led_tris = make_ellipsoid((0.0, 1.036, 0.196), (0.008, 0.008, 0.004), 4, 6)
    body.add_submesh(led_pts, led_tris, swatch_uvs(len(led_pts), "mic_led"), [(CHEST, 1.0)])

    # =======================================================================
    # 2. DARK CHARCOAL RELAXED TROUSERS & CASUAL SNEAKERS
    # =======================================================================
    pelvis_pts, pelvis_tris = make_ellipsoid((0.0, 0.56, 0.004), (0.240, 0.144, 0.184), 9, 18)
    body.add_submesh(pelvis_pts, pelvis_tris, swatch_uvs(len(pelvis_pts), "trousers"), [(HIPS, 1.0)])

    for sgn, ul, ll, ft in [(1, LUL, LLL, LF), (-1, RUL, RLL, RF)]:
        lx = sgn * 0.128
        leg_pts, leg_tris, leg_t = make_capsule_limb((lx, 0.54, 0.0), (lx, 0.14, 0.0), 0.116, 0.094, segs=14, stacks=7, cap_top=True, cap_bot=False)
        lj = np.zeros((len(leg_pts), 4), dtype=np.uint16)
        lw = np.zeros((len(leg_pts), 4), dtype=np.float32)
        for k, t in enumerate(leg_t):
            w_ll = min(1.0, max(0.0, (t - 0.28) / 0.40))
            lj[k, :2] = [ul, ll]
            lw[k, :2] = [1.0 - w_ll, w_ll]
        body.add_submesh_per_vert_skin(leg_pts, leg_tris, swatch_uvs(len(leg_pts), "trousers"), lj, lw, smooth_normals=True)

        cuff_pts, cuff_tris = make_torus((lx, 0.155, 0.0), 0.096, 0.017, 14, 6, (math.pi / 2, 0.0, 0.0))
        body.add_submesh(cuff_pts, cuff_tris, swatch_uvs(len(cuff_pts), "trouser_cuff"), [(ll, 0.85), (ft, 0.15)])

        # Dark Casual Sneakers (Sole bottom strictly y = 0.000)
        sn_pts, sn_tris = make_ellipsoid((lx, 0.068, 0.042), (0.092, 0.054, 0.130), 8, 12)
        sn_pts[:, 1] = np.maximum(sn_pts[:, 1], 0.025)
        body.add_submesh(sn_pts, sn_tris, swatch_uvs(len(sn_pts), "sneaker"), [(ft, 1.0)])

        for lz in (0.052, 0.076, 0.098):
            lc_pts, lc_tris = make_box((lx, 0.105, lz), (0.056, 0.010, 0.012))
            body.add_submesh(lc_pts, lc_tris, swatch_uvs(len(lc_pts), "sneaker_sole"), [(ft, 1.0)], smooth_normals=False)

        sole_pts, sole_tris, _ = make_capsule_limb((lx, 0.014, 0.005), (lx, 0.014, 0.088), 0.090, 0.088, segs=12, stacks=3)
        sole_pts[:, 1] = np.clip(sole_pts[:, 1], 0.0, 0.028)
        body.add_submesh(sole_pts, sole_tris, swatch_uvs(len(sole_pts), "sneaker_sole"), [(ft, 1.0)])

    # =======================================================================
    # 3. CREAM SHORT SLEEVES WITH TEAL & CORAL TRIM, ARMS & RELAXED CLAY HANDS
    # =======================================================================
    for sgn, ua, la, hd in [(1, LUA, LLA, LH), (-1, RUA, RLA, RH)]:
        sh_top = (sgn * 0.242, 1.065, 0.0)
        slv_end = (sgn * 0.305, 0.905, 0.005)
        arm_mid = (sgn * 0.318, 0.875, 0.010)
        wrist = (sgn * 0.348, 0.720, 0.022)

        # Cream Polo Sleeve
        slv_pts, slv_tris, _ = make_capsule_limb(sh_top, slv_end, 0.086, 0.090, segs=12, stacks=4, cap_top=True, cap_bot=True)
        body.add_submesh(slv_pts, slv_tris, swatch_uvs(len(slv_pts), "cream"), [(ua, 0.85), (CHEST, 0.15)])

        # Deep Teal Sleeve Cuff + Thin Coral Edge Stripe
        teal_cuff, tc_tris = make_torus(slv_end, 0.088, 0.014, 12, 5, (math.pi / 2, 0.0, -sgn * 0.34))
        body.add_submesh(teal_cuff, tc_tris, swatch_uvs(len(teal_cuff), "teal"), [(ua, 0.9), (la, 0.1)])
        coral_rim, cr_tris = make_torus((sgn * 0.300, 0.922, 0.004), 0.089, 0.007, 12, 4, (math.pi / 2, 0.0, -sgn * 0.34))
        body.add_submesh(coral_rim, cr_tris, swatch_uvs(len(coral_rim), "coral"), [(ua, 0.9), (la, 0.1)])

        # Skin Arm + Hand
        arm_pts, arm_tris, arm_t = make_capsule_limb(arm_mid, wrist, 0.070, 0.054, segs=12, stacks=6, cap_top=True, cap_bot=True)
        aj = np.zeros((len(arm_pts), 4), dtype=np.uint16)
        aw = np.zeros((len(arm_pts), 4), dtype=np.float32)
        for k, t in enumerate(arm_t):
            w_la = min(1.0, max(0.0, (t - 0.12) / 0.38))
            aj[k, :2] = [ua, la]
            aw[k, :2] = [1.0 - w_la, w_la]
        body.add_submesh_per_vert_skin(arm_pts, arm_tris, swatch_uvs(len(arm_pts), "skin"), aj, aw, smooth_normals=True)

        hand_pts, hand_tris = make_ellipsoid((sgn * 0.350, 0.672, 0.025), (0.055, 0.066, 0.052), 7, 10)
        body.add_submesh(hand_pts, hand_tris, swatch_uvs(len(hand_pts), "skin"), [(hd, 0.9), (la, 0.1)])

        thumb_pts, thumb_tris, _ = make_capsule_limb((sgn * 0.320, 0.695, 0.048), (sgn * 0.310, 0.650, 0.064), 0.019, 0.015, segs=7, stacks=2)
        body.add_submesh(thumb_pts, thumb_tris, swatch_uvs(len(thumb_pts), "skin"), [(hd, 1.0)])

    # =======================================================================
    # 4. STOWABLE WOODEN STICK / CANE WITH BLACK GRIP TAPE (`cane` IN RIGHT HAND)
    # =======================================================================
    # Held by RightHand (-X side), tilted slightly forward so bottom sits cleanly at y ~ 0.05
    c_top = (-0.356, 0.725, 0.058)
    c_tape_bot = (-0.362, 0.565, 0.115)
    c_bot = (-0.378, 0.065, 0.285)

    # Black grip tape handle segment at the top of the stick
    grip_pts, grip_tris, _ = make_capsule_limb(c_top, c_tape_bot, 0.026, 0.024, segs=10, stacks=4)
    cane.add_submesh(grip_pts, grip_tris, swatch_uvs(len(grip_pts), "grip_tape"), [(RH, 1.0)])

    # Wooden shaft below the black grip tape down to tip
    shaft_pts, shaft_tris, _ = make_capsule_limb(c_tape_bot, c_bot, 0.021, 0.018, segs=10, stacks=6)
    cane.add_submesh(shaft_pts, shaft_tris, swatch_uvs(len(shaft_pts), "wood_cane"), [(RH, 1.0)])

    # Darker wood rubberized tip
    tip_pts, tip_tris = make_ellipsoid(c_bot, (0.021, 0.020, 0.021), 6, 8)
    cane.add_submesh(tip_pts, tip_tris, swatch_uvs(len(tip_pts), "wood_tip"), [(RH, 1.0)])

    # =======================================================================
    # 5. NECK, CALM AMUSED FACE, THICK FULL BEARD & RIBBED KNIT BEANIE + AMBER PATCH
    # =======================================================================
    neck_pts, neck_tris, _ = make_capsule_limb((0.0, 1.11, 0.0), (0.0, 1.24, 0.0), 0.098, 0.090, segs=14, stacks=3, cap_top=False, cap_bot=False)
    body.add_submesh(neck_pts, neck_tris, swatch_uvs(len(neck_pts), "skin"), [(NECK, 0.65), (CHEST, 0.25), (HEAD, 0.10)])

    hc_y = 1.445
    hd_pts, hd_tris = make_ellipsoid((0.0, hc_y, 0.0), (0.228, 0.242, 0.220), 16, 20)
    body.add_submesh(hd_pts, hd_tris, swatch_uvs(len(hd_pts), "skin"), [(HEAD, 0.96), (NECK, 0.04)])

    for sgn in (-1, 1):
        ear_pts, ear_tris = make_ellipsoid((sgn * 0.224, 1.425, -0.012), (0.034, 0.050, 0.034), 7, 9, (0.0, 0.0, -sgn * 0.14))
        body.add_submesh(ear_pts, ear_tris, swatch_uvs(len(ear_pts), "skin"), [(HEAD, 1.0)])

    nose_pts, nose_tris = make_ellipsoid((0.0, 1.422, 0.218), (0.033, 0.036, 0.038), 7, 10, (-0.12, 0.0, 0.0))
    body.add_submesh(nose_pts, nose_tris, swatch_uvs(len(nose_pts), "skin"), [(HEAD, 1.0)])

    # Laid-Back Calm Eyes + Arched Dark Eyebrows
    for sgn in (-1, 1):
        ex, ey, ez = sgn * 0.072, 1.468, 0.194
        scl_pts, scl_tris = make_ellipsoid((ex, ey, ez), (0.036, 0.026, 0.020), 7, 10)
        body.add_submesh(scl_pts, scl_tris, swatch_uvs(len(scl_pts), "sclera"), [(HEAD, 1.0)])
        ir_pts, ir_tris = make_ellipsoid((ex, ey, ez + 0.013), (0.022, 0.020, 0.012), 6, 8)
        body.add_submesh(ir_pts, ir_tris, swatch_uvs(len(ir_pts), "iris"), [(HEAD, 1.0)])
        pu_pts, pu_tris = make_ellipsoid((ex, ey, ez + 0.020), (0.011, 0.011, 0.008), 5, 7)
        body.add_submesh(pu_pts, pu_tris, swatch_uvs(len(pu_pts), "pupil"), [(HEAD, 1.0)])
        cl_pts, cl_tris = make_ellipsoid((ex + 0.007, ey + 0.005, ez + 0.025), (0.005, 0.005, 0.004), 4, 5)
        body.add_submesh(cl_pts, cl_tris, swatch_uvs(len(cl_pts), "catchlight"), [(HEAD, 1.0)])

        # Relaxed slightly drooping upper eyelid + amused brow
        lid_pts, lid_tris = make_ellipsoid((ex, ey + 0.015, ez + 0.010), (0.038, 0.014, 0.020), 5, 8)
        body.add_submesh(lid_pts, lid_tris, swatch_uvs(len(lid_pts), "skin"), [(HEAD, 1.0)])

        y_tilt = 0.006 if sgn > 0 else 0.0
        eb_pts, eb_tris, _ = make_capsule_limb((ex - sgn * 0.038, 1.516 + y_tilt, 0.200), (ex + sgn * 0.038, 1.518 + y_tilt, 0.190), 0.016, 0.014, segs=7, stacks=2)
        body.add_submesh(eb_pts, eb_tris, swatch_uvs(len(eb_pts), "brow"), [(HEAD, 1.0)])

    # Calm Amused Smirk Lips
    lip_pts, lip_tris = make_ellipsoid((0.006, 1.334, 0.214), (0.044, 0.011, 0.016), 6, 8, (0.0, 0.0, 0.07))
    body.add_submesh(lip_pts, lip_tris, swatch_uvs(len(lip_pts), "lips"), [(HEAD, 1.0)])

    # Thick Full Dark Brown Beard + Bushy Mustache (matching reference photo!)
    chin_bd, chin_bd_tris = make_ellipsoid((0.0, 1.268, 0.095), (0.204, 0.125, 0.165), 10, 16)
    body.add_submesh(chin_bd, chin_bd_tris, swatch_uvs(len(chin_bd), "beard"), [(HEAD, 0.92), (NECK, 0.08)])
    front_bd, front_bd_tris = make_ellipsoid((0.0, 1.298, 0.145), (0.165, 0.095, 0.105), 8, 14)
    body.add_submesh(front_bd, front_bd_tris, swatch_uvs(len(front_bd), "beard"), [(HEAD, 0.95), (NECK, 0.05)])

    for sgn in (-1, 1):
        # Full cheek beard lobes
        chk_bd, chk_tris = make_ellipsoid((sgn * 0.155, 1.350, 0.095), (0.075, 0.095, 0.095), 8, 10)
        body.add_submesh(chk_bd, chk_tris, swatch_uvs(len(chk_bd), "beard"), [(HEAD, 1.0)])
        # Bushy drooping mustache
        mu_pts, mu_tris, _ = make_capsule_limb((0.0, 1.372, 0.228), (sgn * 0.072, 1.338, 0.202), 0.025, 0.020, segs=8, stacks=3)
        body.add_submesh(mu_pts, mu_tris, swatch_uvs(len(mu_pts), "beard_hi"), [(HEAD, 1.0)])

    # Dark Charcoal Ribbed Knit Beanie Cap with Folded Brim & Tiny Warm Amber Patch!
    # 1) Snug upper knit dome (covers top crown down to forehead & upper ears)
    bn_rings, bn_segs = 11, 28
    bn_pts, bn_tris = [], []
    for i in range(bn_rings + 1):
        frac = i / bn_rings
        phi = frac * 1.48  # covers upper dome cleanly down above eyebrows
        sp, cp = math.sin(phi), math.cos(phi)
        rib = 1.0 + 0.014 * math.sin(bn_segs * 0.5 * (2.0 * math.pi))  # smooth silhouette
        for j in range(bn_segs + 1):
            theta = 2.0 * math.pi * j / bn_segs
            rib_bump = 1.0 + 0.012 * math.cos(theta * 18.0) * math.sin(phi)
            bn_pts.append([
                0.236 * rib * rib_bump * sp * math.sin(theta),
                hc_y + 0.022 + 0.256 * cp,
                0.228 * rib * rib_bump * sp * math.cos(theta),
            ])
    bn_row = bn_segs + 1
    for i in range(bn_rings):
        for j in range(bn_segs):
            a, b = i * bn_row + j, i * bn_row + j + 1
            c, d = a + bn_row, a + bn_row + 1
            bn_tris.extend([[a, c, b], [b, c, d]])
    bn_arr = np.array(bn_pts, dtype=np.float32)
    body.add_submesh(bn_arr, np.array(bn_tris, dtype=np.uint32), swatch_uvs(len(bn_arr), "beanie"), [(HEAD, 1.0)])

    # 2) Folded thicker ribbed cuff band around forehead / temples / nape
    cuff_rings, cuff_segs = 6, 28
    cf_pts, cf_tris = [], []
    for i in range(cuff_rings + 1):
        t = i / cuff_rings
        y_off = hc_y + 0.068 + t * 0.088
        bulge = math.sin(t * math.pi) * 0.014
        tilt_z = -0.025 + t * 0.032  # sits naturally slightly tilted back like a real beanie
        for j in range(cuff_segs + 1):
            theta = 2.0 * math.pi * j / cuff_segs
            rib_bump = 1.0 + 0.018 * math.cos(theta * 20.0)
            cf_pts.append([
                (0.244 + bulge) * rib_bump * math.sin(theta),
                y_off - 0.016 * math.cos(theta),
                tilt_z + (0.238 + bulge) * rib_bump * math.cos(theta),
            ])
    cf_row = cuff_segs + 1
    for i in range(cuff_rings):
        for j in range(cuff_segs):
            a, b = i * cf_row + j, i * cf_row + j + 1
            c, d = a + cf_row, a + cf_row + 1
            cf_tris.extend([[a, b, c], [b, d, c]])
    cf_arr = np.array(cf_pts, dtype=np.float32)
    body.add_submesh(cf_arr, np.array(cf_tris, dtype=np.uint32), swatch_uvs(len(cf_arr), "beanie_rib"), [(HEAD, 1.0)])

    # 3) Tiny Warm Amber Woven Patch on the front-left beanie cuff (matching reference photo!)
    patch_pts, patch_tris = make_box((0.105, hc_y + 0.108, 0.214), (0.044, 0.034, 0.012), (-0.12, 0.44, 0.02))
    body.add_submesh(patch_pts, patch_tris, swatch_uvs(len(patch_pts), "amber_patch"), [(HEAD, 1.0)], smooth_normals=False)

    return body, cane


# ---------------------------------------------------------------------------
# Baked Animation Clips (Idle, Walk, CarryBox, PushTrolley)
# ---------------------------------------------------------------------------
def quat_from_euler_xyz(rx: float, ry: float, rz: float) -> List[float]:
    cx, sx = math.cos(rx * 0.5), math.sin(rx * 0.5)
    cy, sy = math.cos(ry * 0.5), math.sin(ry * 0.5)
    cz, sz = math.cos(rz * 0.5), math.sin(rz * 0.5)
    return [
        float(sx * cy * cz + cx * sy * sz),
        float(cx * sy * cz - sx * cy * sz),
        float(cx * cy * sz + sx * sy * cz),
        float(cx * cy * cz - sx * sy * sz),
    ]


def build_animations():
    def clip_from_fn(duration: float, n_frames: int, sampler_fn):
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
        return {
            BONE_INDEX["Spine"]: (br, 0.0, 0.0),
            BONE_INDEX["Chest"]: (-br * 0.5, math.sin(a * 0.5) * 0.025, 0.0),
            BONE_INDEX["Head"]: (math.sin(a) * 0.022, math.sin(a * 0.5) * 0.05, 0.0),
            BONE_INDEX["LeftUpperArm"]: (0.04, 0.0, -0.05),
            BONE_INDEX["RightUpperArm"]: (-0.06, 0.0, 0.05),
            BONE_INDEX["LeftLowerArm"]: (-0.12, 0.0, 0.0),
            BONE_INDEX["RightLowerArm"]: (-0.18, 0.0, 0.0),
        }, {}

    def anim_walk(u: float):
        a = u * 2.0 * math.pi
        sw = math.sin(a) * 0.52
        bob = abs(math.cos(a)) * 0.026
        return {
            BONE_INDEX["Spine"]: (0.04, -math.sin(a) * 0.04, 0.0),
            BONE_INDEX["Chest"]: (0.02, math.sin(a) * 0.07, 0.0),
            BONE_INDEX["Head"]: (-0.04, -math.sin(a) * 0.04, 0.0),
            BONE_INDEX["LeftUpperLeg"]: (-sw, 0.0, 0.0),
            BONE_INDEX["LeftLowerLeg"]: (max(0.0, math.sin(a + 0.4)) * 0.42, 0.0, 0.0),
            BONE_INDEX["RightUpperLeg"]: (sw, 0.0, 0.0),
            BONE_INDEX["RightLowerLeg"]: (max(0.0, -math.sin(a + 0.4)) * 0.42, 0.0, 0.0),
            BONE_INDEX["LeftUpperArm"]: (sw * 0.85, 0.0, -0.05),
            BONE_INDEX["LeftLowerArm"]: (-0.16 - max(0.0, -sw) * 0.24, 0.0, 0.0),
            BONE_INDEX["RightUpperArm"]: (-sw * 0.55 - 0.12, 0.0, 0.05),
            BONE_INDEX["RightLowerArm"]: (-0.22 - max(0.0, sw) * 0.15, 0.0, 0.0),
        }, {BONE_INDEX["Hips"]: (0.0, bob, 0.0)}

    def anim_carry(u: float):
        a = u * 2.0 * math.pi
        sw = math.sin(a) * 0.46
        bob = abs(math.cos(a)) * 0.024
        return {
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
        }, {BONE_INDEX["Hips"]: (0.0, bob, 0.0)}

    def anim_trolley(u: float):
        a = u * 2.0 * math.pi
        sw = math.sin(a) * 0.48
        bob = abs(math.cos(a)) * 0.022
        return {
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
        }, {BONE_INDEX["Hips"]: (0.0, bob, 0.0)}

    return [
        ("Idle", *clip_from_fn(2.4, 25, anim_idle)),
        ("Walk", *clip_from_fn(0.85, 21, anim_walk)),
        ("CarryBox", *clip_from_fn(0.85, 21, anim_carry)),
        ("PushTrolley", *clip_from_fn(0.85, 21, anim_trolley)),
    ]


# ---------------------------------------------------------------------------
# Binary GLTF 2.0 (.glb) Exporter
# ---------------------------------------------------------------------------
def export_glb(out_path: str) -> None:
    tex_bytes = build_texture_atlas()
    body, cane = build_abdo_meshes()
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
        bv_idx = push_bytes(arr.tobytes(), target)
        acc = {"bufferView": bv_idx, "componentType": comp_type, "count": int(len(arr)), "type": acc_type}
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
                    "attributes": {"POSITION": a_pos, "NORMAL": a_nrm, "TEXCOORD_0": a_uv, "JOINTS_0": a_jnt, "WEIGHTS_0": a_wgt},
                    "indices": a_idx,
                    "material": 0,
                }
            ],
        }, len(idx) // 3

    body_mesh, body_tris = pack_mesh(body, "AbdoElBalfMesh")
    cane_mesh, cane_tris = pack_mesh(cane, "cane")

    ibms = np.zeros((len(BONE_DEFS), 4, 4), dtype=np.float32)
    for bi in range(len(BONE_DEFS)):
        mat = np.eye(4, dtype=np.float32)
        mat[3, 0:3] = -bone_world[bi]
        ibms[bi] = mat
    a_ibm = push_accessor(ibms.reshape(-1, 16), 5126, "MAT4")

    nodes = [{"name": "Armature", "children": [1, len(BONE_DEFS) + 1, len(BONE_DEFS) + 2]}]
    bone_node_start = 1
    children_map: Dict[int, List[int]] = {i: [] for i in range(len(BONE_DEFS))}
    for bi, (parent, _) in enumerate(BONE_DEFS):
        if parent >= 0:
            children_map[parent].append(bone_node_start + bi)

    for bi, (_, local) in enumerate(BONE_DEFS):
        node = {"name": BONE_NAMES[bi], "translation": [float(local[0]), float(local[1]), float(local[2])]}
        if children_map[bi]:
            node["children"] = children_map[bi]
        nodes.append(node)

    nodes.append({"name": "AbdoElBalfBody", "mesh": 0, "skin": 0})
    nodes.append({"name": "cane", "mesh": 1, "skin": 0})
    joint_nodes = [bone_node_start + i for i in range(len(BONE_DEFS))]

    clips = build_animations()
    gltf_anims = []
    for cname, times, rot_tracks, pos_tracks in clips:
        a_time = push_accessor(times, 5126, "SCALAR", include_minmax=True)
        samplers, channels = [], []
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
        "scenes": [{"name": "AbdoElBalfScene", "nodes": [0]}],
        "nodes": nodes,
        "meshes": [body_mesh, cane_mesh],
        "skins": [{"name": "AbdoArmature", "inverseBindMatrices": a_ibm, "joints": joint_nodes, "skeleton": bone_node_start}],
        "materials": [{"name": "AbdoClayMat", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0.04, "roughnessFactor": 0.68}}],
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
        f"{body_tris + cane_tris} triangles ({cane_tris} cane), {len(BONE_NAMES)} bones, {len(gltf_anims)} clips."
    )


if __name__ == "__main__":
    export_glb(OUTPUT_GLB)

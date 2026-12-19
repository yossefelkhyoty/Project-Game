"""
Automated 3D Sculpted Clay Character Builder & Humanoid Rigger for "Marwan Serry"
=================================================================================
Builds a clean, smooth, game-ready low-poly rigged .GLB (~8,500-10,500 triangles)
matching the finalized 3D clay turnaround sheet (2.5-heads-tall Pixar/clay style):
  - Warm tan clay skin tone (#DFA882), friendly chubby-cheeked face, joyful open
    smile with white teeth, neat trimmed dark jawline beard + mustache, thick
    arched dark eyebrows, warm brown eyes with white catchlights, and sculpted
    curly dark brown hair crown & tapered nape
  - Mint green (#7FBFB0) short-sleeve polo shirt with collar & button placket
  - Coral (#F07A5B) apron with front chest & belly pockets, criss-cross X-back
    shoulder straps, and a cute tied bow on the lower back
  - Khaki (#B79C75) cuffed trousers and brown/cream two-tone clay sneakers
  - Stowable gourmet sandwich held in RightHand (`sandwich` mesh, auto-hidden when
    carrying cardboard boxes or pushing a trolley)
  - Standardized 18-bone Armature + 4 clips (Idle, Walk, CarryBox, PushTrolley)

Usage:
    python scripts/build_marwan_serry_3d.py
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

OUTPUT_GLB = os.path.join("apps", "client", "public", "models", "marwan_serry.glb")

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
#   [0..512, 0..512]     -> Mint polo shirt + center placket & buttons
#   [512..1024, 0..1024] -> Solid padded clay swatches (128x128 grid)
SWATCH_COLORS: Dict[str, Tuple[int, int, int]] = {
    "skin": (223, 168, 130),
    "hair": (54, 40, 34),
    "hair_hi": (68, 52, 44),
    "beard": (46, 34, 28),
    "brow": (38, 27, 22),
    "sclera": (250, 248, 243),
    "iris": (72, 42, 24),
    "pupil": (18, 12, 10),
    "catchlight": (255, 255, 255),
    "mouth_dark": (146, 54, 48),
    "teeth": (250, 248, 244),
    "mint": (127, 191, 176),
    "mint_dark": (103, 168, 153),
    "coral": (240, 122, 91),
    "coral_dark": (214, 96, 66),
    "khaki": (183, 156, 117),
    "khaki_cuff": (162, 135, 97),
    "shoe_brown": (141, 92, 60),
    "shoe_cream": (244, 237, 226),
    "bread_crust": (214, 152, 92),
    "bread_crumb": (244, 224, 186),
    "lettuce": (106, 176, 76),
    "tomato": (231, 76, 60),
    "cheese": (241, 196, 15),
    "patty": (142, 81, 50),
}
SWATCH_UV: Dict[str, Tuple[float, float]] = {}


def build_texture_atlas() -> bytes:
    im = Image.new("RGBA", (1024, 1024), (127, 191, 176, 255))
    draw = ImageDraw.Draw(im)

    # 1. Mint Polo Shirt Front Placket Texture [0..512, 0..512]
    # Symmetric UV mapped by |sx|: u=0..65 is center button placket, rest is crisp Mint Polo!
    polo_img = Image.new("RGB", (512, 512), (127, 191, 176))
    pd = ImageDraw.Draw(polo_img)
    pd.rectangle([0, 0, 36, 155], fill=(112, 176, 161))
    pd.line([(36, 0), (36, 155), (0, 155)], fill=(95, 156, 142), width=3)
    for by in (55, 110):
        pd.ellipse([8, by - 7, 22, by + 7], fill=(242, 234, 218), outline=(100, 158, 144), width=2)
    im.paste(polo_img, (0, 0))

    # 2. Solid padded swatches on right half + bottom-left fallback [512..1024, 0..1024]
    # We have 25 swatches: use 5x5 grid in [512..1024, 0..1024] -> each cell ~102x204 or 4x7 grid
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
# Friendly Slightly Sturdy Clay Torso Contour
# ---------------------------------------------------------------------------
def torso_radii_at(y: float) -> Tuple[float, float, float]:
    t = max(0.0, min(1.0, (y - 0.64) / (1.13 - 0.64)))
    chest_swell = math.sin(min(1.0, t * 1.1) * math.pi * 0.88)
    top_taper = 1.0 - 0.34 * (max(0.0, t - 0.74) / 0.26) ** 1.6
    rx = (0.232 + 0.030 * chest_swell) * top_taper
    rz = (0.170 + 0.026 * chest_swell) * top_taper
    zc = 0.010 * math.sin(t * math.pi)
    return rx, rz, zc


# ---------------------------------------------------------------------------
# Build Complete Marwan Serry Mesh + Stowable Sandwich Prop
# ---------------------------------------------------------------------------
def build_marwan_meshes() -> Tuple[MeshAccumulator, MeshAccumulator]:
    body = MeshAccumulator()
    sandwich = MeshAccumulator()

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
    # 1. TORSO: Mint Polo Shirt + Placket + Folded Polo Collar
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

            if cz > 0.25:
                u = (8.0 + min(1.0, abs(sx) / 0.55) * 484.0) / 1024.0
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

    # Polo Collar + Two Folded Mint Lapels
    col_pts, col_tris = make_torus((0.0, 1.125, 0.005), 0.120, 0.024, 18, 6, (math.pi / 2 + 0.12, 0.0, 0.0))
    body.add_submesh(col_pts, col_tris, swatch_uvs(len(col_pts), "mint_dark"), [(CHEST, 0.85), (NECK, 0.15)])
    for sgn in (-1, 1):
        lap_pts, lap_tris = make_box((sgn * 0.064, 1.100, 0.114), (0.066, 0.048, 0.018), (-0.25, sgn * 0.30, -sgn * 0.32))
        body.add_submesh(lap_pts, lap_tris, swatch_uvs(len(lap_pts), "mint"), [(CHEST, 1.0)], smooth_normals=False)

    # =======================================================================
    # 2. CORAL APRON: Front Bib, Pockets, Waist Skirt, X-Back Straps & Tied Bow
    # =======================================================================
    # Front Apron Sheet wrapping cleanly across front chest -> waist -> upper thighs
    ap_stacks, ap_segs = 14, 16
    ap_pts, ap_j, ap_w = [], [], []
    for i in range(ap_stacks + 1):
        t = i / ap_stacks
        y = 0.50 + t * (1.035 - 0.50)
        if y >= 0.64:
            rx, rz, zc = torso_radii_at(y)
            rx_a = rx + 0.011
            rz_a = rz + 0.013
        else:
            # Skirt flares slightly below hips over upper thighs
            flare = (0.64 - y) * 0.04
            rx_a = 0.244 + flare
            rz_a = 0.184 + flare * 0.7
            zc = 0.004
        # Bib narrows toward top chest (t > 0.72), wide at waist/skirt
        max_ang = 0.46 * math.pi if t < 0.72 else (0.46 - 0.20 * ((t - 0.72) / 0.28)) * math.pi
        for j in range(ap_segs + 1):
            ang = -max_ang + (2.0 * max_ang * j / ap_segs)
            ap_pts.append([rx_a * math.sin(ang), y, zc + rz_a * math.cos(ang)])
            if y < 0.65:
                ap_j.append([HIPS, 0, 0, 0])
                ap_w.append([1.0, 0.0, 0.0, 0.0])
            elif y < 0.80:
                w_sp = (y - 0.65) / 0.15
                ap_j.append([HIPS, SPINE, 0, 0])
                ap_w.append([1.0 - w_sp, w_sp, 0.0, 0.0])
            else:
                w_ch = min(1.0, (y - 0.80) / 0.18)
                ap_j.append([SPINE, CHEST, 0, 0])
                ap_w.append([1.0 - w_ch, w_ch, 0.0, 0.0])

    ap_tris = []
    ap_row = ap_segs + 1
    for i in range(ap_stacks):
        for j in range(ap_segs):
            a, b = i * ap_row + j, i * ap_row + j + 1
            c, d = a + ap_row, a + ap_row + 1
            ap_tris.extend([[a, b, c], [b, d, c]])
    ap_arr = np.array(ap_pts, dtype=np.float32)
    body.add_submesh_per_vert_skin(
        ap_arr,
        np.array(ap_tris, dtype=np.uint32),
        swatch_uvs(len(ap_arr), "coral"),
        np.array(ap_j, dtype=np.uint16),
        np.array(ap_w, dtype=np.float32),
        smooth_normals=True,
    )

    # Chest Bib Pocket + Belly Pocket (sculpted coral pouches with dark seam trim)
    cp_pts, cp_tris = make_ellipsoid((0.0, 0.935, 0.194), (0.068, 0.048, 0.015), 6, 10)
    body.add_submesh(cp_pts, cp_tris, swatch_uvs(len(cp_pts), "coral_dark"), [(CHEST, 0.85), (SPINE, 0.15)])
    bp_pts, bp_tris = make_ellipsoid((0.0, 0.720, 0.196), (0.118, 0.068, 0.018), 6, 12)
    body.add_submesh(bp_pts, bp_tris, swatch_uvs(len(bp_pts), "coral_dark"), [(SPINE, 0.6), (HIPS, 0.4)])

    # Coral Waist Tie Belt wrapping full 360 around y = 0.675
    wrx, wrz, wzc = torso_radii_at(0.675)
    wb_pts, wb_tris = [], []
    for iy, wy in enumerate([0.658, 0.692]):
        for j in range(segs + 1):
            ang = 2.0 * math.pi * j / segs
            wb_pts.append([(wrx + 0.016) * math.sin(ang), wy, wzc + (wrz + 0.016) * math.cos(ang)])
    for j in range(segs):
        a, b = j, j + 1
        c, d = a + segs + 1, b + segs + 1
        wb_tris.extend([[a, b, c], [b, d, c]])
    body.add_submesh(np.array(wb_pts, dtype=np.float32), np.array(wb_tris, dtype=np.uint32), swatch_uvs(len(wb_pts), "coral_dark"), [(HIPS, 0.55), (SPINE, 0.45)])

    # Back X-Cross Shoulder Straps (from front bib corners over shoulders -> X cross on back -> waist tie)
    for sgn in (-1, 1):
        # Front strap up to shoulder crest
        fs_pts, fs_tris, fs_t = make_capsule_limb(
            (sgn * 0.105, 1.025, 0.148),
            (sgn * 0.118, 1.125, -0.015),
            0.018, 0.018, segs=8, stacks=5
        )
        body.add_submesh(fs_pts, fs_tris, swatch_uvs(len(fs_pts), "coral"), [(CHEST, 1.0)])

        # Criss-cross diagonal strap on back (-Z): left shoulder -> right waist & vice versa
        bs_pts, bs_tris, bs_t = make_capsule_limb(
            (sgn * 0.116, 1.120, -0.035),
            (-sgn * 0.112, 0.690, -0.174),
            0.017, 0.017, segs=8, stacks=8
        )
        # Push midpoint slightly clear of back spine mesh (-Z)
        for k, t in enumerate(bs_t):
            arc_z = -0.030 * math.sin(t * math.pi)
            bs_pts[k, 2] += arc_z
        bj = np.zeros((len(bs_pts), 4), dtype=np.uint16)
        bw = np.zeros((len(bs_pts), 4), dtype=np.float32)
        for k, t in enumerate(bs_t):
            bj[k, :2] = [CHEST, SPINE]
            bw[k, :2] = [1.0 - t * 0.75, t * 0.75]
        body.add_submesh_per_vert_skin(bs_pts, bs_tris, swatch_uvs(len(bs_pts), "coral"), bj, bw, smooth_normals=True)

    # Cute Coral Back Bow Knot + Two Ribbon Loops + Hanging Tails at lower back (-Z)
    bow_z = -(wrz + 0.025)
    knot_pts, knot_tris = make_ellipsoid((0.0, 0.675, bow_z), (0.026, 0.022, 0.018), 6, 8)
    body.add_submesh(knot_pts, knot_tris, swatch_uvs(len(knot_pts), "coral_dark"), [(HIPS, 0.6), (SPINE, 0.4)])
    for sgn in (-1, 1):
        loop_pts, loop_tris = make_ellipsoid((sgn * 0.044, 0.684, bow_z - 0.004), (0.036, 0.020, 0.014), 6, 8, (0.0, -sgn * 0.18, sgn * 0.25))
        body.add_submesh(loop_pts, loop_tris, swatch_uvs(len(loop_pts), "coral"), [(HIPS, 0.6), (SPINE, 0.4)])
        tail_pts, tail_tris, _ = make_capsule_limb((sgn * 0.014, 0.665, bow_z - 0.002), (sgn * 0.040, 0.590, bow_z - 0.014), 0.014, 0.018, segs=7, stacks=3)
        body.add_submesh(tail_pts, tail_tris, swatch_uvs(len(tail_pts), "coral"), [(HIPS, 0.75), (SPINE, 0.25)])

    # =======================================================================
    # 3. KHAKI ROLLED-UP TROUSERS & BROWN/CREAM TWO-TONE SNEAKERS
    # =======================================================================
    pelvis_pts, pelvis_tris = make_ellipsoid((0.0, 0.56, 0.004), (0.236, 0.142, 0.180), 9, 18)
    body.add_submesh(pelvis_pts, pelvis_tris, swatch_uvs(len(pelvis_pts), "khaki"), [(HIPS, 1.0)])

    for sgn, ul, ll, ft in [(1, LUL, LLL, LF), (-1, RUL, RLL, RF)]:
        lx = sgn * 0.128
        leg_pts, leg_tris, leg_t = make_capsule_limb((lx, 0.54, 0.0), (lx, 0.14, 0.0), 0.114, 0.092, segs=14, stacks=7, cap_top=True, cap_bot=False)
        lj = np.zeros((len(leg_pts), 4), dtype=np.uint16)
        lw = np.zeros((len(leg_pts), 4), dtype=np.float32)
        for k, t in enumerate(leg_t):
            w_ll = min(1.0, max(0.0, (t - 0.28) / 0.40))
            lj[k, :2] = [ul, ll]
            lw[k, :2] = [1.0 - w_ll, w_ll]
        body.add_submesh_per_vert_skin(leg_pts, leg_tris, swatch_uvs(len(leg_pts), "khaki"), lj, lw, smooth_normals=True)

        # Rolled trouser cuff ring
        cuff_pts, cuff_tris = make_torus((lx, 0.155, 0.0), 0.094, 0.018, 14, 6, (math.pi / 2, 0.0, 0.0))
        body.add_submesh(cuff_pts, cuff_tris, swatch_uvs(len(cuff_pts), "khaki_cuff"), [(ll, 0.85), (ft, 0.15)])

        # Two-tone Clay Sneakers (Warm Brown main upper + Cream toe cap + Cream flat sole at y = 0.000)
        sn_pts, sn_tris = make_ellipsoid((lx, 0.068, 0.030), (0.090, 0.052, 0.115), 8, 12)
        sn_pts[:, 1] = np.maximum(sn_pts[:, 1], 0.025)
        body.add_submesh(sn_pts, sn_tris, swatch_uvs(len(sn_pts), "shoe_brown"), [(ft, 1.0)])

        toe_pts, toe_tris = make_ellipsoid((lx, 0.054, 0.118), (0.072, 0.038, 0.058), 7, 10)
        toe_pts[:, 1] = np.maximum(toe_pts[:, 1], 0.025)
        body.add_submesh(toe_pts, toe_tris, swatch_uvs(len(toe_pts), "shoe_cream"), [(ft, 1.0)])

        for lz in (0.042, 0.066, 0.088):
            lc_pts, lc_tris = make_box((lx, 0.105, lz), (0.056, 0.010, 0.012))
            body.add_submesh(lc_pts, lc_tris, swatch_uvs(len(lc_pts), "shoe_cream"), [(ft, 1.0)], smooth_normals=False)

        sole_pts, sole_tris, _ = make_capsule_limb((lx, 0.014, 0.005), (lx, 0.014, 0.090), 0.088, 0.086, segs=12, stacks=3)
        sole_pts[:, 1] = np.clip(sole_pts[:, 1], 0.0, 0.028)
        body.add_submesh(sole_pts, sole_tris, swatch_uvs(len(sole_pts), "shoe_cream"), [(ft, 1.0)])

    # =======================================================================
    # 4. SHORT MINT POLO SLEEVES, ARMS & CLAY HANDS (+ THUMBS-UP LEFT / SANDWICH RIGHT)
    # =======================================================================
    for sgn, ua, la, hd in [(1, LUA, LLA, LH), (-1, RUA, RLA, RH)]:
        sh_top = (sgn * 0.242, 1.065, 0.0)
        slv_end = (sgn * 0.305, 0.905, 0.005)
        arm_mid = (sgn * 0.320, 0.875, 0.010)
        wrist = (sgn * 0.350, 0.720, 0.022)

        slv_pts, slv_tris, _ = make_capsule_limb(sh_top, slv_end, 0.084, 0.088, segs=12, stacks=4, cap_top=True, cap_bot=True)
        body.add_submesh(slv_pts, slv_tris, swatch_uvs(len(slv_pts), "mint"), [(ua, 0.85), (CHEST, 0.15)])

        hem_pts, hem_tris = make_torus(slv_end, 0.086, 0.011, 12, 5, (math.pi / 2, 0.0, -sgn * 0.35))
        body.add_submesh(hem_pts, hem_tris, swatch_uvs(len(hem_pts), "mint_dark"), [(ua, 0.9), (la, 0.1)])

        arm_pts, arm_tris, arm_t = make_capsule_limb(arm_mid, wrist, 0.068, 0.052, segs=12, stacks=6, cap_top=True, cap_bot=True)
        aj = np.zeros((len(arm_pts), 4), dtype=np.uint16)
        aw = np.zeros((len(arm_pts), 4), dtype=np.float32)
        for k, t in enumerate(arm_t):
            w_la = min(1.0, max(0.0, (t - 0.12) / 0.38))
            aj[k, :2] = [ua, la]
            aw[k, :2] = [1.0 - w_la, w_la]
        body.add_submesh_per_vert_skin(arm_pts, arm_tris, swatch_uvs(len(arm_pts), "skin"), aj, aw, smooth_normals=True)

        hand_pts, hand_tris = make_ellipsoid((sgn * 0.352, 0.672, 0.025), (0.054, 0.066, 0.050), 7, 10)
        body.add_submesh(hand_pts, hand_tris, swatch_uvs(len(hand_pts), "skin"), [(hd, 0.9), (la, 0.1)])

        if sgn > 0:
            # Cheerful thumbs-up gesture on Left Hand (+X)!
            thumb_pts, thumb_tris, _ = make_capsule_limb((sgn * 0.335, 0.698, 0.048), (sgn * 0.330, 0.768, 0.060), 0.020, 0.015, segs=8, stacks=2)
        else:
            thumb_pts, thumb_tris, _ = make_capsule_limb((sgn * 0.320, 0.695, 0.046), (sgn * 0.310, 0.650, 0.062), 0.019, 0.015, segs=8, stacks=2)
        body.add_submesh(thumb_pts, thumb_tris, swatch_uvs(len(thumb_pts), "skin"), [(hd, 1.0)])

    # =======================================================================
    # 5. STOWABLE GOURMET SANDWICH IN RIGHT HAND (`sandwich`)
    # =======================================================================
    # Placed cleanly in RightHand (-X side) tilted forward/outward so it shows in Idle/Walk
    # and automatically hides when carrying boxes or pushing the trolley!
    sw_c = (-0.365, 0.640, 0.088)
    sw_rot = (0.35, 0.38, -0.45)

    def add_sw_layer(dy: float, size: Tuple[float, float, float], swatch: str) -> None:
        pts, tris = make_box((0.0, dy, 0.0), size)
        pts = rotate_points(pts, *sw_rot) + np.array(sw_c, dtype=np.float32)
        sandwich.add_submesh(pts, tris, swatch_uvs(len(pts), swatch), [(RH, 1.0)], smooth_normals=False)

    add_sw_layer(-0.024, (0.125, 0.020, 0.105), "bread_crust")
    add_sw_layer(-0.016, (0.112, 0.012, 0.094), "bread_crumb")
    add_sw_layer(-0.004, (0.122, 0.014, 0.102), "patty")
    add_sw_layer(0.007, (0.128, 0.008, 0.106), "cheese")
    add_sw_layer(0.015, (0.126, 0.010, 0.108), "tomato")
    add_sw_layer(0.023, (0.132, 0.010, 0.112), "lettuce")
    add_sw_layer(0.036, (0.125, 0.020, 0.105), "bread_crust")

    # =======================================================================
    # 6. NECK, CHUBBY-CHEEKED CLAY HEAD, BIG SMILE, BEARD & CURLY HAIR
    # =======================================================================
    neck_pts, neck_tris, _ = make_capsule_limb((0.0, 1.11, 0.0), (0.0, 1.24, 0.0), 0.096, 0.088, segs=14, stacks=3, cap_top=False, cap_bot=False)
    body.add_submesh(neck_pts, neck_tris, swatch_uvs(len(neck_pts), "skin"), [(NECK, 0.65), (CHEST, 0.25), (HEAD, 0.10)])

    h_rings, h_segs = 16, 20
    hc_y = 1.448
    h_pts = []
    for i in range(h_rings + 1):
        phi = math.pi * i / h_rings
        sp, cp = math.sin(phi), math.cos(phi)
        # Warm friendly chubby cheeks below equator
        cheek_plump = 1.0 + (0.070 * math.sin(min(math.pi, max(0.0, (phi - 1.38) * 1.85))) if phi > 1.38 else 0.0)
        for j in range(h_segs + 1):
            theta = 2.0 * math.pi * j / h_segs - math.pi
            x = 0.232 * cheek_plump * sp * math.sin(theta)
            y = hc_y + 0.244 * cp
            z = 0.222 * cheek_plump * sp * math.cos(theta)
            h_pts.append([x, y, z])
    h_tris = []
    hrow = h_segs + 1
    for i in range(h_rings):
        for j in range(h_segs):
            a, b = i * hrow + j, i * hrow + j + 1
            c, d = a + hrow, a + hrow + 1
            h_tris.extend([[a, c, b], [b, c, d]])
    h_arr = np.array(h_pts, dtype=np.float32)
    body.add_submesh(h_arr, np.array(h_tris, dtype=np.uint32), swatch_uvs(len(h_arr), "skin"), [(HEAD, 0.96), (NECK, 0.04)])

    # Rounded Ears + Warm Nose
    for sgn in (-1, 1):
        ear_pts, ear_tris = make_ellipsoid((sgn * 0.228, 1.425, -0.010), (0.036, 0.054, 0.036), 7, 9, (0.0, 0.0, -sgn * 0.14))
        body.add_submesh(ear_pts, ear_tris, swatch_uvs(len(ear_pts), "skin"), [(HEAD, 1.0)])

    nose_pts, nose_tris = make_ellipsoid((0.0, 1.425, 0.222), (0.034, 0.038, 0.036), 7, 10, (-0.12, 0.0, 0.0))
    body.add_submesh(nose_pts, nose_tris, swatch_uvs(len(nose_pts), "skin"), [(HEAD, 1.0)])

    # Warm Friendly Eyes + Thick Expressive Eyebrows
    for sgn in (-1, 1):
        ex, ey, ez = sgn * 0.072, 1.475, 0.194
        scl_pts, scl_tris = make_ellipsoid((ex, ey, ez), (0.038, 0.036, 0.022), 7, 10)
        body.add_submesh(scl_pts, scl_tris, swatch_uvs(len(scl_pts), "sclera"), [(HEAD, 1.0)])
        ir_pts, ir_tris = make_ellipsoid((ex, ey, ez + 0.015), (0.024, 0.024, 0.012), 6, 8)
        body.add_submesh(ir_pts, ir_tris, swatch_uvs(len(ir_pts), "iris"), [(HEAD, 1.0)])
        pu_pts, pu_tris = make_ellipsoid((ex, ey, ez + 0.022), (0.012, 0.012, 0.008), 5, 7)
        body.add_submesh(pu_pts, pu_tris, swatch_uvs(len(pu_pts), "pupil"), [(HEAD, 1.0)])
        cl_pts, cl_tris = make_ellipsoid((ex + 0.008, ey + 0.008, ez + 0.027), (0.006, 0.006, 0.004), 4, 5)
        body.add_submesh(cl_pts, cl_tris, swatch_uvs(len(cl_pts), "catchlight"), [(HEAD, 1.0)])

        eb_pts, eb_tris, _ = make_capsule_limb((ex - sgn * 0.040, 1.528, 0.200), (ex + sgn * 0.040, 1.530, 0.190), 0.017, 0.014, segs=7, stacks=2)
        body.add_submesh(eb_pts, eb_tris, swatch_uvs(len(eb_pts), "brow"), [(HEAD, 1.0)])

    # Joyful Open Smile (Dark interior + Crisp White Teeth)
    mo_pts, mo_tris = make_ellipsoid((0.0, 1.335, 0.212), (0.056, 0.024, 0.016), 6, 10)
    body.add_submesh(mo_pts, mo_tris, swatch_uvs(len(mo_pts), "mouth_dark"), [(HEAD, 1.0)])
    th_pts, th_tris = make_ellipsoid((0.0, 1.344, 0.220), (0.048, 0.013, 0.012), 6, 8)
    body.add_submesh(th_pts, th_tris, swatch_uvs(len(th_pts), "teeth"), [(HEAD, 1.0)])

    # Neat Sculpted Jawline Beard & Mustache framing the smile
    chin_bd, chin_bd_tris = make_ellipsoid((0.0, 1.278, 0.115), (0.172, 0.088, 0.130), 8, 12)
    body.add_submesh(chin_bd, chin_bd_tris, swatch_uvs(len(chin_bd), "beard"), [(HEAD, 0.94), (NECK, 0.06)])
    for sgn in (-1, 1):
        jaw_pts, jaw_tris, _ = make_capsule_limb((sgn * 0.192, 1.430, 0.045), (sgn * 0.116, 1.278, 0.155), 0.032, 0.040, segs=8, stacks=4)
        body.add_submesh(jaw_pts, jaw_tris, swatch_uvs(len(jaw_pts), "beard"), [(HEAD, 1.0)])
        mu_pts, mu_tris, _ = make_capsule_limb((0.0, 1.374, 0.228), (sgn * 0.066, 1.348, 0.205), 0.019, 0.015, segs=7, stacks=2)
        body.add_submesh(mu_pts, mu_tris, swatch_uvs(len(mu_pts), "beard"), [(HEAD, 1.0)])

    # Curly Dark Hair Dome + Layered Sculpted Clay Curls (Front hairline, crown & back nape)
    hcap_rings, hcap_segs = 10, 26
    hcap_pts, hcap_tris = [], []

    def hair_phi_max(theta: float) -> float:
        cz = math.cos(theta)
        t_back = 0.5 * (1.0 - cz)
        forehead_dip = 0.18 * math.exp(-((theta / 0.50) ** 2))
        return 0.92 + 1.12 * (t_back ** 1.05) - forehead_dip

    for i in range(hcap_rings + 1):
        frac = i / hcap_rings
        for j in range(hcap_segs + 1):
            theta = 2.0 * math.pi * j / hcap_segs - math.pi
            phi = frac * hair_phi_max(theta)
            sp, cp = math.sin(phi), math.cos(phi)
            top_lift = 1.06 + (0.04 * math.exp(-((phi / 0.6) ** 2)))
            hcap_pts.append([
                0.232 * top_lift * sp * math.sin(theta),
                hc_y + 0.014 + 0.244 * top_lift * cp,
                0.222 * top_lift * sp * math.cos(theta),
            ])
    hcrow = hcap_segs + 1
    for i in range(hcap_rings):
        for j in range(hcap_segs):
            a, b = i * hcrow + j, i * hcrow + j + 1
            c, d = a + hcrow, a + hcrow + 1
            hcap_tris.extend([[a, c, b], [b, c, d]])
    hcap_arr = np.array(hcap_pts, dtype=np.float32)
    body.add_submesh(hcap_arr, np.array(hcap_tris, dtype=np.uint32), swatch_uvs(len(hcap_arr), "hair"), [(HEAD, 1.0)])

    for sgn in (-1, 1):
        sb_pts, sb_tris, _ = make_capsule_limb((sgn * 0.212, 1.515, 0.036), (sgn * 0.194, 1.420, 0.048), 0.028, 0.024, segs=7, stacks=2)
        body.add_submesh(sb_pts, sb_tris, swatch_uvs(len(sb_pts), "hair"), [(HEAD, 1.0)])

    # Sculpted curly dark hair coils around top crown and upper back
    curl_clusters = [
        ((-0.095, hc_y + 0.210, 0.125), 0.068),
        ((-0.005, hc_y + 0.230, 0.130), 0.075),
        ((0.090, hc_y + 0.212, 0.118), 0.068),
        ((-0.155, hc_y + 0.180, 0.055), 0.064),
        ((0.155, hc_y + 0.180, 0.055), 0.064),
        ((-0.085, hc_y + 0.245, 0.025), 0.074),
        ((0.085, hc_y + 0.245, 0.025), 0.074),
        ((0.000, hc_y + 0.262, -0.020), 0.084),
        ((-0.150, hc_y + 0.175, -0.065), 0.068),
        ((0.150, hc_y + 0.175, -0.065), 0.068),
        ((-0.070, hc_y + 0.215, -0.125), 0.074),
        ((0.070, hc_y + 0.215, -0.125), 0.074),
        ((0.000, hc_y + 0.150, -0.185), 0.078),
        ((-0.105, hc_y + 0.120, -0.165), 0.064),
        ((0.105, hc_y + 0.120, -0.165), 0.064),
        ((0.000, hc_y + 0.065, -0.205), 0.070),
    ]
    for ctr, rad in curl_clusters:
        c_pts, c_tris = make_ellipsoid(ctr, (rad, rad * 0.85, rad * 0.92), 6, 8)
        body.add_submesh(c_pts, c_tris, swatch_uvs(len(c_pts), "hair_hi"), [(HEAD, 1.0)])

    return body, sandwich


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
        br = math.sin(a) * 0.020
        return {
            BONE_INDEX["Spine"]: (br, 0.0, 0.0),
            BONE_INDEX["Chest"]: (-br * 0.5, math.sin(a * 0.5) * 0.030, 0.0),
            BONE_INDEX["Head"]: (math.sin(a) * 0.025, math.sin(a * 0.5) * 0.055, 0.0),
            BONE_INDEX["LeftUpperArm"]: (0.04, 0.0, -0.05),
            BONE_INDEX["RightUpperArm"]: (-0.08, 0.0, 0.05),
            BONE_INDEX["LeftLowerArm"]: (-0.18, 0.0, 0.0),
            BONE_INDEX["RightLowerArm"]: (-0.28, 0.0, 0.0),
        }, {}

    def anim_walk(u: float):
        a = u * 2.0 * math.pi
        sw = math.sin(a) * 0.54
        bob = abs(math.cos(a)) * 0.028
        return {
            BONE_INDEX["Spine"]: (0.04, -math.sin(a) * 0.04, 0.0),
            BONE_INDEX["Chest"]: (0.02, math.sin(a) * 0.08, 0.0),
            BONE_INDEX["Head"]: (-0.04, -math.sin(a) * 0.04, 0.0),
            BONE_INDEX["LeftUpperLeg"]: (-sw, 0.0, 0.0),
            BONE_INDEX["LeftLowerLeg"]: (max(0.0, math.sin(a + 0.4)) * 0.44, 0.0, 0.0),
            BONE_INDEX["RightUpperLeg"]: (sw, 0.0, 0.0),
            BONE_INDEX["RightLowerLeg"]: (max(0.0, -math.sin(a + 0.4)) * 0.44, 0.0, 0.0),
            BONE_INDEX["LeftUpperArm"]: (sw * 0.85, 0.0, -0.05),
            BONE_INDEX["LeftLowerArm"]: (-0.16 - max(0.0, -sw) * 0.24, 0.0, 0.0),
            BONE_INDEX["RightUpperArm"]: (-sw * 0.72, 0.0, 0.05),
            BONE_INDEX["RightLowerArm"]: (-0.24 - max(0.0, sw) * 0.20, 0.0, 0.0),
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
    body, sandwich = build_marwan_meshes()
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

    body_mesh, body_tris = pack_mesh(body, "MarwanSerryMesh")
    sandwich_mesh, sw_tris = pack_mesh(sandwich, "sandwich")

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

    nodes.append({"name": "MarwanSerryBody", "mesh": 0, "skin": 0})
    nodes.append({"name": "sandwich", "mesh": 1, "skin": 0})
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
        "scenes": [{"name": "MarwanSerryScene", "nodes": [0]}],
        "nodes": nodes,
        "meshes": [body_mesh, sandwich_mesh],
        "skins": [{"name": "MarwanArmature", "inverseBindMatrices": a_ibm, "joints": joint_nodes, "skeleton": bone_node_start}],
        "materials": [{"name": "MarwanClayMat", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0.04, "roughnessFactor": 0.68}}],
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
        f"{body_tris + sw_tris} triangles ({sw_tris} sandwich), {len(BONE_NAMES)} bones, {len(gltf_anims)} clips."
    )


if __name__ == "__main__":
    export_glb(OUTPUT_GLB)

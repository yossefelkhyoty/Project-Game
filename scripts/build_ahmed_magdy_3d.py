"""
Automated 3D Sculpted Clay Character Builder & Humanoid Rigger for "Ahmed Magdy"
===============================================================================
Builds a clean, smooth, game-ready low-poly rigged .GLB (~8,500-9,500 triangles)
matching the finalized 3D clay turnaround sheet (2.5-heads-tall Pixar/clay style)
with EMPTY hands (no camera or stopwatch):
  - Warm tan clay skin tone (#DFAC86), lush messy wavy-curly dark hair crown,
    bold charcoal rounded-square glasses, thick expressive dark eyebrows, bright
    eyes with white specular catchlights, big enthusiastic open smile with white
    teeth, and neat jawline beard + mustache
  - Bold coral (#F07A5B) & cream (#F5ECDA) color-block bomber jacket over a crisp
    white tee, with striped collar/hem/cuffs, silver zipper trim, and angled
    cream pocket welts
  - Dark teal (#1F4B4F) cargo pants with sculpted side cargo pockets, coral &
    off-white chunky clay sneakers, and EMPTY relaxed hands
  - Standardized 18-bone Armature + 4 clips (Idle, Walk, CarryBox, PushTrolley)

Usage:
    python scripts/build_ahmed_magdy_3d.py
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

OUTPUT_GLB = os.path.join("apps", "client", "public", "models", "ahmed_magdy.glb")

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
    (6, (0.08, -0.18, 0.0)),     # 7 LeftLowerArm
    (7, (0.04, -0.18, 0.02)),    # 8 LeftHand
    (3, (-0.24, 0.10, 0.0)),     # 9 RightUpperArm
    (9, (-0.08, -0.18, 0.0)),    # 10 RightLowerArm
    (10, (-0.04, -0.18, 0.02)),  # 11 RightHand
    (1, (0.130, -0.04, 0.0)),    # 12 LeftUpperLeg
    (12, (0.0, -0.24, 0.0)),     # 13 LeftLowerLeg
    (13, (0.0, -0.24, 0.0)),     # 14 LeftFoot
    (1, (-0.130, -0.04, 0.0)),   # 15 RightUpperLeg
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
#   [0..512, 0..512]     -> Symmetric bomber jacket + white center tee + ribbed hem/collar + pocket welts
#   [512..1024, 0..1024] -> Solid padded clay swatches (128x128 grid)
SWATCH_COLORS: Dict[str, Tuple[int, int, int]] = {
    "skin": (223, 172, 134),
    "hair": (50, 38, 32),
    "hair_hi": (64, 48, 40),
    "beard": (44, 33, 28),
    "brow": (36, 26, 22),
    "sclera": (250, 248, 243),
    "iris": (74, 42, 24),
    "pupil": (18, 12, 10),
    "catchlight": (255, 255, 255),
    "mouth_dark": (146, 54, 48),
    "teeth": (250, 248, 244),
    "glasses": (40, 40, 44),
    "coral": (240, 122, 91),
    "coral_rib": (218, 96, 66),
    "cream_sleeve": (244, 234, 212),
    "cream_trim": (247, 240, 225),
    "teal_cargo": (31, 75, 79),
    "teal_cuff": (24, 60, 64),
    "sneaker_white": (245, 240, 232),
    "sneaker_coral": (240, 122, 91),
    "silver": (192, 200, 208),
}
SWATCH_UV: Dict[str, Tuple[float, float]] = {}


def build_texture_atlas() -> bytes:
    im = Image.new("RGBA", (1024, 1024), (240, 122, 91, 255))
    draw = ImageDraw.Draw(im)

    # 1. Bomber Jacket + White Inner Tee [0..512, 0..512] (Symmetric by |sx|!)
    # u = 0..150 -> White Tee; u = 151..168 -> Silver zipper & cream edge; u = 169..511 -> Coral Bomber
    jkt = Image.new("RGB", (512, 512), (240, 122, 91))
    jd = ImageDraw.Draw(jkt)
    x_open = 152
    jd.rectangle([0, 0, x_open, 511], fill=(248, 246, 240))
    # Subtle silver zipper border along open jacket edge
    jd.rectangle([x_open - 4, 0, x_open + 6, 511], fill=(192, 200, 208))
    jd.rectangle([x_open + 7, 0, x_open + 14, 511], fill=(247, 240, 225))
    # Angled cream welt pocket on lower front bomber panel
    jd.polygon([(275, 315), (295, 305), (345, 392), (325, 402)], fill=(247, 240, 225))
    # Striped ribbed bottom waistband (coral + crisp cream stripes) across full jacket lower edge
    jd.rectangle([x_open + 6, 456, 511, 511], fill=(230, 108, 78))
    jd.rectangle([x_open + 6, 466, 511, 476], fill=(247, 240, 225))
    jd.rectangle([x_open + 6, 488, 511, 498], fill=(247, 240, 225))
    # Striped collar rim at very top
    jd.rectangle([x_open + 6, 0, 511, 28], fill=(230, 108, 78))
    jd.rectangle([x_open + 6, 8, 511, 18], fill=(247, 240, 225))
    im.paste(jkt, (0, 0))

    # 2. Solid padded swatches on right half [512..1024, 0..1024]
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
            a, b = i * row + j, i * row + j + 1
            c, d = a + row, a + row + 1
            tris.extend([[a, c, b], [b, c, d]])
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
            a, b = i * row + j, i * row + j + 1
            c, d = a + row, a + row + 1
            tris.extend([[a, b, c], [b, d, c]])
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

    pts, ts = [], []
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
            tris.extend([[i0, i1, i2], [i1, i3, i2]])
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
        tris.extend([[base, base + 1, base + 2], [base, base + 2, base + 3]])
    arr = rotate_points(np.array(pts, dtype=np.float32), *rot_xyz) + np.array(center, dtype=np.float32)
    return arr, np.array(tris, dtype=np.uint32)


def swatch_uvs(count: int, name: str) -> np.ndarray:
    u, v = SWATCH_UV[name]
    return np.tile(np.array([[u, v]], dtype=np.float32), (count, 1))


# ---------------------------------------------------------------------------
# Bomber Jacket Torso Contour (slightly puffy blouson shape!)
# ---------------------------------------------------------------------------
def torso_radii_at(y: float) -> Tuple[float, float, float]:
    t = max(0.0, min(1.0, (y - 0.64) / (1.13 - 0.64)))
    puff = math.sin(min(1.0, t * 1.1) * math.pi * 0.9)
    top_taper = 1.0 - 0.34 * (max(0.0, t - 0.74) / 0.26) ** 1.6
    rx = (0.232 + 0.036 * puff) * top_taper
    rz = (0.172 + 0.030 * puff) * top_taper
    zc = 0.010 * math.sin(t * math.pi)
    return rx, rz, zc


# ---------------------------------------------------------------------------
# Build Complete Ahmed Magdy Mesh (Empty Hands!)
# ---------------------------------------------------------------------------
def build_ahmed_meshes() -> MeshAccumulator:
    body = MeshAccumulator()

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
    # 1. BOMBER JACKET TORSO (Coral + White Inner Tee + Striped Ribbed Collar)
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

            if cz > 0.05:
                u = (8.0 + min(1.0, abs(sx) / 0.78) * 484.0) / 1024.0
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

    # Ribbed Coral+Cream Bomber Stand Collar
    col_pts, col_tris = make_torus((0.0, 1.125, 0.004), 0.122, 0.024, 18, 6, (math.pi / 2 + 0.10, 0.0, 0.0))
    body.add_submesh(col_pts, col_tris, swatch_uvs(len(col_pts), "coral_rib"), [(CHEST, 0.85), (NECK, 0.15)])

    # =======================================================================
    # 2. DARK TEAL CARGO PANTS WITH SIDE CARGO POCKETS + CORAL/WHITE SNEAKERS
    # =======================================================================
    pelvis_pts, pelvis_tris = make_ellipsoid((0.0, 0.56, 0.004), (0.228, 0.142, 0.172), 9, 18)
    body.add_submesh(pelvis_pts, pelvis_tris, swatch_uvs(len(pelvis_pts), "teal_cargo"), [(HIPS, 1.0)])

    for sgn, ul, ll, ft in [(1, LUL, LLL, LF), (-1, RUL, RLL, RF)]:
        lx = sgn * 0.128
        leg_pts, leg_tris, leg_t = make_capsule_limb((lx, 0.54, 0.0), (lx, 0.15, 0.0), 0.110, 0.088, segs=14, stacks=7, cap_top=True, cap_bot=False)
        lj = np.zeros((len(leg_pts), 4), dtype=np.uint16)
        lw = np.zeros((len(leg_pts), 4), dtype=np.float32)
        for k, t in enumerate(leg_t):
            w_ll = min(1.0, max(0.0, (t - 0.28) / 0.40))
            lj[k, :2] = [ul, ll]
            lw[k, :2] = [1.0 - w_ll, w_ll]
        body.add_submesh_per_vert_skin(leg_pts, leg_tris, swatch_uvs(len(leg_pts), "teal_cargo"), lj, lw, smooth_normals=True)

        # Sculpted Side Cargo Pocket + Flap on outer thigh
        pk_pts, pk_tris = make_box((lx + sgn * 0.098, 0.385, 0.004), (0.036, 0.128, 0.105))
        body.add_submesh(pk_pts, pk_tris, swatch_uvs(len(pk_pts), "teal_cargo"), [(ul, 0.7), (ll, 0.3)], smooth_normals=False)
        flp_pts, flp_tris = make_box((lx + sgn * 0.102, 0.438, 0.004), (0.038, 0.030, 0.108))
        body.add_submesh(flp_pts, flp_tris, swatch_uvs(len(flp_pts), "teal_cuff"), [(ul, 0.7), (ll, 0.3)], smooth_normals=False)

        # Ribbed ankle cuff
        cuff_pts, cuff_tris = make_torus((lx, 0.158, 0.0), 0.088, 0.017, 14, 6, (math.pi / 2, 0.0, 0.0))
        body.add_submesh(cuff_pts, cuff_tris, swatch_uvs(len(cuff_pts), "teal_cuff"), [(ll, 0.85), (ft, 0.15)])

        # Chunky White + Coral Sneakers (flat soles strictly at y = 0.000)
        sn_pts, sn_tris = make_ellipsoid((lx, 0.072, 0.042), (0.090, 0.054, 0.132), 8, 12)
        sn_pts[:, 1] = np.maximum(sn_pts[:, 1], 0.028)
        body.add_submesh(sn_pts, sn_tris, swatch_uvs(len(sn_pts), "sneaker_white"), [(ft, 1.0)])

        # Coral heel cap + tongue/lace patch
        hc_pts, hc_tris = make_ellipsoid((lx, 0.068, -0.058), (0.076, 0.042, 0.044), 6, 8)
        body.add_submesh(hc_pts, hc_tris, swatch_uvs(len(hc_pts), "sneaker_coral"), [(ft, 1.0)])
        tg_pts, tg_tris = make_box((lx, 0.105, 0.072), (0.064, 0.014, 0.042))
        body.add_submesh(tg_pts, tg_tris, swatch_uvs(len(tg_pts), "sneaker_coral"), [(ft, 1.0)], smooth_normals=False)

        sole_pts, sole_tris, _ = make_capsule_limb((lx, 0.015, 0.005), (lx, 0.015, 0.084), 0.086, 0.084, segs=12, stacks=3)
        sole_pts[:, 1] = np.clip(sole_pts[:, 1], 0.0, 0.030)
        body.add_submesh(sole_pts, sole_tris, swatch_uvs(len(sole_pts), "sneaker_coral"), [(ft, 1.0)])

    # =======================================================================
    # 3. CREAM BOMBER SLEEVES + CORAL STRIPED CUFFS + EMPTY CLAY HANDS
    # =======================================================================
    for sgn, ua, la, hd in [(1, LUA, LLA, LH), (-1, RUA, RLA, RH)]:
        sh_top = (sgn * 0.240, 1.065, 0.0)
        cuff_pos = (sgn * 0.342, 0.768, 0.018)
        wrist = (sgn * 0.352, 0.720, 0.022)

        slv_pts, slv_tris, slv_t = make_capsule_limb(sh_top, cuff_pos, 0.084, 0.072, segs=12, stacks=7)
        sj = np.zeros((len(slv_pts), 4), dtype=np.uint16)
        sw = np.zeros((len(slv_pts), 4), dtype=np.float32)
        for k, t in enumerate(slv_t):
            if t < 0.15:
                sj[k, :2] = [CHEST, ua]
                sw[k, :2] = [0.25 * (1.0 - t / 0.15), 1.0 - 0.25 * (1.0 - t / 0.15)]
            else:
                w_la = min(1.0, max(0.0, (t - 0.35) / 0.45))
                sj[k, :2] = [ua, la]
                sw[k, :2] = [1.0 - w_la, w_la]
        body.add_submesh_per_vert_skin(slv_pts, slv_tris, swatch_uvs(len(slv_pts), "cream_sleeve"), sj, sw, smooth_normals=True)

        # Coral & cream ribbed cuff bands
        rc_pts, rc_tris = make_torus(cuff_pos, 0.072, 0.014, 12, 5, (math.pi / 2, 0.0, -sgn * 0.34))
        body.add_submesh(rc_pts, rc_tris, swatch_uvs(len(rc_pts), "coral"), [(la, 0.85), (hd, 0.15)])
        rc2_pts, rc2_tris = make_torus((cuff_pos[0] + sgn * 0.004, cuff_pos[1] - 0.014, cuff_pos[2] + 0.002), 0.068, 0.008, 12, 4, (math.pi / 2, 0.0, -sgn * 0.34))
        body.add_submesh(rc2_pts, rc2_tris, swatch_uvs(len(rc2_pts), "cream_trim"), [(la, 0.75), (hd, 0.25)])

        # Wrist + Clean EMPTY Clay Hand + Thumb (zero camera or stopwatch!)
        wr_pts, wr_tris, _ = make_capsule_limb(cuff_pos, wrist, 0.052, 0.048, segs=10, stacks=2)
        body.add_submesh(wr_pts, wr_tris, swatch_uvs(len(wr_pts), "skin"), [(la, 0.4), (hd, 0.6)])

        hand_pts, hand_tris = make_ellipsoid((sgn * 0.356, 0.672, 0.025), (0.050, 0.066, 0.048), 7, 10)
        body.add_submesh(hand_pts, hand_tris, swatch_uvs(len(hand_pts), "skin"), [(hd, 0.9), (la, 0.1)])

        thumb_pts, thumb_tris, _ = make_capsule_limb((sgn * 0.324, 0.695, 0.046), (sgn * 0.314, 0.650, 0.062), 0.018, 0.014, segs=7, stacks=2)
        body.add_submesh(thumb_pts, thumb_tris, swatch_uvs(len(thumb_pts), "skin"), [(hd, 1.0)])

    # =======================================================================
    # 4. NECK, BIG SMILE, SQUARE GLASSES, BEARD & MESSY WAVY CURLY HAIR
    # =======================================================================
    neck_pts, neck_tris, _ = make_capsule_limb((0.0, 1.11, 0.0), (0.0, 1.24, 0.0), 0.090, 0.084, segs=14, stacks=3, cap_top=False, cap_bot=False)
    body.add_submesh(neck_pts, neck_tris, swatch_uvs(len(neck_pts), "skin"), [(NECK, 0.65), (CHEST, 0.25), (HEAD, 0.10)])

    hc_y = 1.448
    hd_pts, hd_tris = make_ellipsoid((0.0, hc_y, 0.0), (0.224, 0.242, 0.214), 16, 20)
    body.add_submesh(hd_pts, hd_tris, swatch_uvs(len(hd_pts), "skin"), [(HEAD, 0.96), (NECK, 0.04)])

    for sgn in (-1, 1):
        ear_pts, ear_tris = make_ellipsoid((sgn * 0.222, 1.430, -0.010), (0.034, 0.052, 0.036), 7, 9, (0.0, 0.0, -sgn * 0.12))
        body.add_submesh(ear_pts, ear_tris, swatch_uvs(len(ear_pts), "skin"), [(HEAD, 1.0)])

    nose_pts, nose_tris = make_ellipsoid((0.0, 1.422, 0.218), (0.031, 0.033, 0.035), 7, 10)
    body.add_submesh(nose_pts, nose_tris, swatch_uvs(len(nose_pts), "skin"), [(HEAD, 1.0)])

    # Bright Enthusiastic Eyes + Thick Dark Eyebrows
    for sgn in (-1, 1):
        ex, ey, ez = sgn * 0.074, 1.472, 0.186
        scl_pts, scl_tris = make_ellipsoid((ex, ey, ez), (0.038, 0.036, 0.024), 7, 10)
        body.add_submesh(scl_pts, scl_tris, swatch_uvs(len(scl_pts), "sclera"), [(HEAD, 1.0)])
        ir_pts, ir_tris = make_ellipsoid((ex, ey, ez + 0.015), (0.023, 0.024, 0.013), 6, 8)
        body.add_submesh(ir_pts, ir_tris, swatch_uvs(len(ir_pts), "iris"), [(HEAD, 1.0)])
        pu_pts, pu_tris = make_ellipsoid((ex, ey, ez + 0.022), (0.012, 0.012, 0.008), 5, 7)
        body.add_submesh(pu_pts, pu_tris, swatch_uvs(len(pu_pts), "pupil"), [(HEAD, 1.0)])
        cl_pts, cl_tris = make_ellipsoid((ex + 0.007, ey + 0.007, ez + 0.027), (0.005, 0.005, 0.004), 4, 5)
        body.add_submesh(cl_pts, cl_tris, swatch_uvs(len(cl_pts), "catchlight"), [(HEAD, 1.0)])

        eb_pts, eb_tris, _ = make_capsule_limb((ex - sgn * 0.038, 1.530, 0.194), (ex + sgn * 0.038, 1.534, 0.184), 0.014, 0.012, segs=7, stacks=2)
        body.add_submesh(eb_pts, eb_tris, swatch_uvs(len(eb_pts), "brow"), [(HEAD, 1.0)])

    # Big Enthusiastic Open Smile (Mouth cavity + White Teeth)
    cav_pts, cav_tris = make_ellipsoid((0.0, 1.338, 0.202), (0.064, 0.030, 0.022), 6, 10)
    body.add_submesh(cav_pts, cav_tris, swatch_uvs(len(cav_pts), "mouth_dark"), [(HEAD, 1.0)])
    tth_pts, tth_tris = make_ellipsoid((0.0, 1.348, 0.214), (0.054, 0.014, 0.015), 6, 10)
    body.add_submesh(tth_pts, tth_tris, swatch_uvs(len(tth_pts), "teeth"), [(HEAD, 1.0)])

    # Bold Rounded-Square Charcoal Glasses Frames + Bridge + Side Temples
    gz = 0.232
    for sgn in (-1, 1):
        gx = sgn * 0.076
        gy = 1.468
        # Build clean rounded-square frame out of 4 rounded segments
        hw, hh, r_bar = 0.052, 0.044, 0.0075
        for p_a, p_b in [
            ((gx - hw, gy + hh, gz), (gx + hw, gy + hh, gz)),
            ((gx - hw, gy - hh, gz), (gx + hw, gy - hh, gz)),
            ((gx - hw, gy + hh, gz), (gx - hw, gy - hh, gz)),
            ((gx + hw, gy + hh, gz), (gx + hw, gy - hh, gz)),
        ]:
            fr_pts, fr_tris, _ = make_capsule_limb(p_a, p_b, r_bar, r_bar, segs=6, stacks=2)
            body.add_submesh(fr_pts, fr_tris, swatch_uvs(len(fr_pts), "glasses"), [(HEAD, 1.0)])
        # Temple arm back to ear
        tmp_pts, tmp_tris, _ = make_capsule_limb((gx + sgn * hw, gy + 0.012, gz), (sgn * 0.218, 1.456, -0.010), 0.006, 0.0055, segs=6, stacks=2)
        body.add_submesh(tmp_pts, tmp_tris, swatch_uvs(len(tmp_pts), "glasses"), [(HEAD, 1.0)])
    # Thick nose bridge
    br_pts, br_tris, _ = make_capsule_limb((-0.024, 1.484, gz), (0.024, 1.484, gz), 0.0075, 0.0075, segs=6, stacks=2)
    body.add_submesh(br_pts, br_tris, swatch_uvs(len(br_pts), "glasses"), [(HEAD, 1.0)])

    # Neat Trimmed Jawline Beard + Mustache
    chin_bd, chin_bd_tris = make_ellipsoid((0.0, 1.278, 0.110), (0.168, 0.084, 0.118), 8, 12)
    body.add_submesh(chin_bd, chin_bd_tris, swatch_uvs(len(chin_bd), "beard"), [(HEAD, 0.94), (NECK, 0.06)])
    for sgn in (-1, 1):
        jaw_pts, jaw_tris, _ = make_capsule_limb((sgn * 0.188, 1.430, 0.048), (sgn * 0.115, 1.285, 0.150), 0.028, 0.036, segs=8, stacks=4)
        body.add_submesh(jaw_pts, jaw_tris, swatch_uvs(len(jaw_pts), "beard"), [(HEAD, 1.0)])
        mu_pts, mu_tris, _ = make_capsule_limb((0.0, 1.372, 0.218), (sgn * 0.066, 1.352, 0.198), 0.017, 0.013, segs=7, stacks=2)
        body.add_submesh(mu_pts, mu_tris, swatch_uvs(len(mu_pts), "beard"), [(HEAD, 1.0)])

    # Lush Messy Wavy-Curly Hair Dome + Sculpted Textured Curls (matching reference silhouette!)
    hcap_rings, hcap_segs = 10, 26
    hcap_pts, hcap_tris = [], []

    def hair_phi_max(theta: float) -> float:
        cz = math.cos(theta)
        t_back = 0.5 * (1.0 - cz)
        forehead_dip = 0.14 * math.exp(-((theta / 0.45) ** 2))
        return 0.92 + 1.12 * (t_back ** 1.05) - forehead_dip

    for i in range(hcap_rings + 1):
        frac = i / hcap_rings
        for j in range(hcap_segs + 1):
            theta = 2.0 * math.pi * j / hcap_segs - math.pi
            phi = frac * hair_phi_max(theta)
            sp, cp = math.sin(phi), math.cos(phi)
            top_lift = 1.07 + (0.04 * math.exp(-((phi / 0.55) ** 2)))
            hcap_pts.append([
                0.226 * top_lift * sp * math.sin(theta),
                hc_y + 0.014 + 0.244 * top_lift * cp,
                0.218 * top_lift * sp * math.cos(theta),
            ])
    hcrow = hcap_segs + 1
    for i in range(hcap_rings):
        for j in range(hcap_segs):
            a, b = i * hcrow + j, i * hcrow + j + 1
            c, d = a + hcrow, a + hcrow + 1
            hcap_tris.extend([[a, c, b], [b, c, d]])
    hcap_arr = np.array(hcap_pts, dtype=np.float32)
    body.add_submesh(hcap_arr, np.array(hcap_tris, dtype=np.uint32), swatch_uvs(len(hcap_arr), "hair"), [(HEAD, 1.0)])

    # Sideburn tapers into beard
    for sgn in (-1, 1):
        sb_pts, sb_tris, _ = make_capsule_limb((sgn * 0.205, 1.515, 0.036), (sgn * 0.190, 1.418, 0.048), 0.028, 0.022, segs=7, stacks=2)
        body.add_submesh(sb_pts, sb_tris, swatch_uvs(len(sb_pts), "hair"), [(HEAD, 1.0)])

    # Wavy Messy Curl Cluster around Crown, Temples & Back
    curl_rng = np.random.default_rng(208)
    for layer in range(5):
        phi = 0.22 + layer * 0.28
        n_ring = max(5, int(round(12 * math.sin(phi))))
        for k in range(n_ring):
            theta = (2.0 * math.pi * (k + 0.4 * (layer % 2)) / n_ring) - math.pi
            cz = math.cos(theta)
            if cz > 0.25 and phi > 0.88:
                continue
            if abs(cz) <= 0.25 and phi > 1.32:
                continue
            sp, cp = math.sin(phi), math.cos(phi)
            cx = 0.240 * sp * math.sin(theta)
            cy = hc_y + 0.015 + 0.258 * cp
            cz_p = 0.232 * sp * cz
            rx = float(curl_rng.uniform(0.052, 0.068))
            ry = float(curl_rng.uniform(0.044, 0.058))
            rz = float(curl_rng.uniform(0.054, 0.072))
            c_pts, c_tris = make_ellipsoid((cx, cy, cz_p), (rx, ry, rz), 4, 6, (float(curl_rng.uniform(-0.4, 0.4)), float(curl_rng.uniform(-0.4, 0.4)), 0.0))
            body.add_submesh(c_pts, c_tris, swatch_uvs(len(c_pts), "hair_hi"), [(HEAD, 1.0)])

    return body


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
            BONE_INDEX["Chest"]: (-br * 0.5, math.sin(a * 0.5) * 0.035, 0.0),
            BONE_INDEX["Head"]: (math.sin(a) * 0.025, math.sin(a * 0.5) * 0.06, 0.0),
            BONE_INDEX["LeftUpperArm"]: (0.04, 0.0, -0.05),
            BONE_INDEX["RightUpperArm"]: (0.04, 0.0, 0.05),
            BONE_INDEX["LeftLowerArm"]: (-0.12, 0.0, 0.0),
            BONE_INDEX["RightLowerArm"]: (-0.12, 0.0, 0.0),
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
            BONE_INDEX["RightUpperArm"]: (-sw * 0.85, 0.0, 0.05),
            BONE_INDEX["RightLowerArm"]: (-0.16 - max(0.0, sw) * 0.24, 0.0, 0.0),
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
    body = build_ahmed_meshes()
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
    pos, nrm, uv, jnt, wgt, idx = body.pack()
    a_pos = push_accessor(pos, 5126, "VEC3", 34962, True)
    a_nrm = push_accessor(nrm, 5126, "VEC3", 34962)
    a_uv = push_accessor(uv, 5126, "VEC2", 34962)
    a_jnt = push_accessor(jnt, 5123, "VEC4", 34962)
    a_wgt = push_accessor(wgt, 5126, "VEC4", 34962)
    a_idx = push_accessor(idx, 5125, "SCALAR", 34963)
    body_mesh = {
        "name": "AhmedMagdyMesh",
        "primitives": [
            {
                "attributes": {"POSITION": a_pos, "NORMAL": a_nrm, "TEXCOORD_0": a_uv, "JOINTS_0": a_jnt, "WEIGHTS_0": a_wgt},
                "indices": a_idx,
                "material": 0,
            }
        ],
    }
    body_tris = len(idx) // 3

    ibms = np.zeros((len(BONE_DEFS), 4, 4), dtype=np.float32)
    for bi in range(len(BONE_DEFS)):
        mat = np.eye(4, dtype=np.float32)
        mat[3, 0:3] = -bone_world[bi]
        ibms[bi] = mat
    a_ibm = push_accessor(ibms.reshape(-1, 16), 5126, "MAT4")

    nodes = [{"name": "Armature", "children": [1, len(BONE_DEFS) + 1]}]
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

    nodes.append({"name": "AhmedMagdyBody", "mesh": 0, "skin": 0})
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
        "scenes": [{"name": "AhmedMagdyScene", "nodes": [0]}],
        "nodes": nodes,
        "meshes": [body_mesh],
        "skins": [{"name": "AhmedArmature", "inverseBindMatrices": a_ibm, "joints": joint_nodes, "skeleton": bone_node_start}],
        "materials": [{"name": "AhmedClayMat", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0.04, "roughnessFactor": 0.68}}],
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
        f"{body_tris} triangles, {len(BONE_NAMES)} bones, {len(gltf_anims)} clips (empty hands)."
    )


if __name__ == "__main__":
    export_glb(OUTPUT_GLB)

"""
Automated 3D Sculpted Clay Character Builder & Humanoid Rigger for "Abdelaty"
=============================================================================
Builds a clean, smooth, game-ready low-poly rigged .GLB (~8,000-9,500 triangles)
matching the finalized 3D clay turnaround sheet (sturdy broad-shouldered
2.5-heads-tall Pixar/clay proportions) with:
  - Warm medium-dark clay skin tone (#B47551), shaved/bald scalp under a
    backward-worn slate-blue baseball cap (#48607E) with front strap cutout &
    rear curved brim
  - Thick sculpted dark eyebrows, warm laughing eyes, broad charismatic smile
    with white teeth, full thick sculpted dark beard + mustache (no glasses)
  - Crisp white short-sleeve crew-neck t-shirt with small red/black chest emblem,
    subtle forearm tattoo decals, chunky gold watch (right wrist), silver link
    bracelet (left wrist), khaki/tan chinos, deep teal (#1F4B4F) belt with gold
    buckle, dark teal-grey sneakers, and detachable right-hand `cash_stack`
  - Identical 18-bone humanoid Armature and 4 clips (Idle, Walk, CarryBox,
    PushTrolley) as `mr_hazem.glb`

Usage:
    python scripts/build_abdelaty_3d.py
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

OUTPUT_GLB = os.path.join("apps", "client", "public", "models", "abdelaty.glb")

# ---------------------------------------------------------------------------
# 18-Bone Standardized Humanoid Skeleton (identical bone names to mr_hazem.glb)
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
    (3, (0.27, 0.10, 0.0)),      # 6 LeftUpperArm (broad shoulders!)
    (6, (0.08, -0.18, 0.0)),     # 7 LeftLowerArm
    (7, (0.04, -0.18, 0.02)),    # 8 LeftHand
    (3, (-0.27, 0.10, 0.0)),     # 9 RightUpperArm
    (9, (-0.08, -0.18, 0.0)),    # 10 RightLowerArm
    (10, (-0.04, -0.18, 0.02)),  # 11 RightHand
    (1, (0.140, -0.04, 0.0)),    # 12 LeftUpperLeg
    (12, (0.0, -0.24, 0.0)),     # 13 LeftLowerLeg
    (13, (0.0, -0.24, 0.0)),     # 14 LeftFoot
    (1, (-0.140, -0.04, 0.0)),   # 15 RightUpperLeg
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
#   [0..512, 0..512]     -> White tee chest UV with red crown/fox emblem + swoosh
#   [0..512, 512..1024]  -> Forearm skin UV with dark tribal tattoo pattern
#   [512..1024, 0..1024] -> Solid clay material swatches (128x128 padded grid)
SWATCH_COLORS: Dict[str, Tuple[int, int, int]] = {
    "skin": (180, 117, 81),
    "beard": (36, 28, 24),
    "brow": (28, 21, 18),
    "sclera": (250, 248, 242),
    "iris": (62, 34, 20),
    "pupil": (18, 12, 10),
    "catchlight": (255, 255, 255),
    "mouth_dark": (62, 26, 24),
    "teeth": (248, 246, 242),
    "cap_blue": (72, 96, 126),
    "cap_dark": (54, 74, 100),
    "shirt": (246, 243, 237),
    "collar": (236, 232, 224),
    "chinos": (197, 179, 146),
    "chinos_cuff": (182, 164, 132),
    "belt_teal": (31, 75, 79),
    "gold": (218, 174, 72),
    "silver": (205, 212, 220),
    "sneaker": (56, 74, 82),
    "sneaker_trim": (42, 52, 58),
    "sole": (152, 158, 164),
    "cash_green": (118, 152, 112),
    "cash_band": (238, 228, 202),
}
SWATCH_UV: Dict[str, Tuple[float, float]] = {}


def build_texture_atlas() -> bytes:
    im = Image.new("RGBA", (1024, 1024), (246, 243, 237, 255))
    draw = ImageDraw.Draw(im)

    # 1. White Tee Chest Emblem Zone [0..512, 0..512]
    tee_img = Image.new("RGB", (512, 512), (246, 243, 237))
    td = ImageDraw.Draw(tee_img)
    # Small red geometric crown/fox emblem centered around (256, 175)
    td.polygon([(236, 155), (246, 165), (256, 152), (266, 165), (276, 155), (274, 184), (256, 198), (238, 184)],
               fill=(206, 56, 46), outline=(55, 24, 22))
    # Tiny inner eye lines on emblem
    td.line([(245, 173), (253, 177)], fill=(40, 20, 20), width=3)
    td.line([(267, 173), (259, 177)], fill=(40, 20, 20), width=3)
    # Small black swoosh arc directly underneath
    td.polygon([(238, 214), (246, 224), (279, 210), (249, 219)], fill=(28, 28, 30))
    im.paste(tee_img, (0, 0))

    # 2. Forearm Skin + Subtle Dark Tattoo Decal Zone [0..512, 512..1024]
    arm_img = Image.new("RGB", (512, 512), (180, 117, 81))
    ad = ImageDraw.Draw(arm_img)
    # Subtle stylized tribal / geometric arm markings on outer face (u in 0.25..0.75)
    ink = (78, 56, 44)
    ad.arc([165, 95, 345, 225], start=15, end=195, fill=ink, width=10)
    ad.arc([185, 130, 325, 240], start=200, end=355, fill=ink, width=8)
    ad.polygon([(220, 260), (256, 232), (292, 260), (256, 325)], outline=ink, width=7)
    ad.arc([190, 290, 322, 395], start=10, end=175, fill=ink, width=8)
    ad.line([(215, 355), (295, 355)], fill=ink, width=7)
    im.paste(arm_img, (0, 512))

    # 3. Solid padded swatches on right half [512..1024, 0..1024]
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
# Smooth Mesh Builder Helpers (Shared across character scripts)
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
    major_segs: int = 18,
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
# Sturdy Broad-Shouldered Torso Contour
# ---------------------------------------------------------------------------
def torso_radii_at(y: float) -> Tuple[float, float, float]:
    t = max(0.0, min(1.0, (y - 0.64) / (1.13 - 0.64)))
    belly = math.sin(t * math.pi)
    top_taper = 1.0 - 0.34 * (max(0.0, t - 0.74) / 0.26) ** 1.6
    rx = (0.278 + 0.036 * belly) * top_taper
    rz = (0.214 + 0.036 * belly) * top_taper
    zc = 0.015 * math.sin(t * math.pi)
    return rx, rz, zc


# ---------------------------------------------------------------------------
# Build Complete Abdelaty Mesh
# ---------------------------------------------------------------------------
def build_abdelaty_meshes() -> Tuple[MeshAccumulator, MeshAccumulator]:
    body = MeshAccumulator()
    cash_stack = MeshAccumulator()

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
    # 1. STURDY TORSO (Crisp White Crew-Neck T-Shirt + Chest Emblem UV)
    # =======================================================================
    stacks, segs = 12, 20
    t_pts, t_uvs, t_j, t_w = [], [], [], []
    for i in range(stacks + 1):
        t = i / stacks
        y = 0.64 + t * (1.13 - 0.64)
        rx, rz, zc = torso_radii_at(y)
        for j in range(segs + 1):
            ang = 2.0 * math.pi * j / segs
            sx, cz = math.sin(ang), math.cos(ang)
            t_pts.append([rx * sx, y, zc + rz * cz])

            # Map ALL torso vertices cleanly inside white-tee zone [0..512, 0..512]
            # so triangle interpolation NEVER crosses unrelated palette swatches!
            if cz > 0.25 and abs(sx) < 0.72 and 0.10 < t < 0.94:
                u = (8.0 + ((sx / 0.72) * 0.5 + 0.5) * 496.0) / 1024.0
                v = (8.0 + (1.0 - (t - 0.10) / 0.84) * 496.0) / 1024.0
                t_uvs.append([u, v])
            else:
                # Corner of the exact same white tee quadrant [0..512, 0..512]
                t_uvs.append([16.0 / 1024.0, 16.0 / 1024.0])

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

    # Crew-neck collar ring
    cr_pts, cr_tris = make_torus((0.0, 1.125, 0.014), 0.125, 0.020, 18, 6, (math.pi / 2 + 0.14, 0.0, 0.0))
    body.add_submesh(cr_pts, cr_tris, swatch_uvs(len(cr_pts), "collar"), [(CHEST, 0.85), (NECK, 0.15)])

    # =======================================================================
    # 2. KHAKI CHINOS, FLUSH DEEP-TEAL BELT + GOLD BUCKLE, SNEAKERS
    # =======================================================================
    pelvis_pts, pelvis_tris = make_ellipsoid((0.0, 0.56, 0.005), (0.280, 0.148, 0.215), 9, 18)
    body.add_submesh(pelvis_pts, pelvis_tris, swatch_uvs(len(pelvis_pts), "chinos"), [(HIPS, 1.0)])

    belt_rx, belt_rz, belt_zc = torso_radii_at(0.655)
    b_pts, b_tris = [], []
    for by in (0.635, 0.678):
        for j in range(segs + 1):
            ang = 2.0 * math.pi * j / segs
            b_pts.append([(belt_rx + 0.008) * math.sin(ang), by, belt_zc + (belt_rz + 0.008) * math.cos(ang)])
    for j in range(segs):
        a, b = j, j + 1
        c, d = j + segs + 1, j + segs + 2
        b_tris.extend([[a, b, c], [b, d, c]])
    body.add_submesh(np.array(b_pts, dtype=np.float32), np.array(b_tris, dtype=np.uint32), swatch_uvs(len(b_pts), "belt_teal"), [(HIPS, 0.75), (SPINE, 0.25)])

    # Gold buckle + 4 belt loops
    bkl_pts, bkl_tris = make_box((0.0, 0.656, belt_zc + belt_rz + 0.012), (0.052, 0.044, 0.014))
    body.add_submesh(bkl_pts, bkl_tris, swatch_uvs(len(bkl_pts), "gold"), [(HIPS, 0.8), (SPINE, 0.2)], smooth_normals=False)
    for lx_l, lz_l in [(-0.11, belt_rz + 0.009), (0.11, belt_rz + 0.009), (-0.11, -belt_rz - 0.009), (0.11, -belt_rz - 0.009)]:
        lp_pts, lp_tris = make_box((lx_l, 0.656, belt_zc + lz_l), (0.022, 0.048, 0.012))
        body.add_submesh(lp_pts, lp_tris, swatch_uvs(len(lp_pts), "chinos"), [(HIPS, 0.8), (SPINE, 0.2)], smooth_normals=False)

    for sgn, ul, ll, ft in [(1, LUL, LLL, LF), (-1, RUL, RLL, RF)]:
        lx = sgn * 0.140
        leg_pts, leg_tris, leg_t = make_capsule_limb((lx, 0.54, 0.0), (lx, 0.14, 0.0), 0.124, 0.100, segs=12, stacks=6, cap_top=True, cap_bot=False)
        lj = np.zeros((len(leg_pts), 4), dtype=np.uint16)
        lw = np.zeros((len(leg_pts), 4), dtype=np.float32)
        for k, t in enumerate(leg_t):
            w_ll = min(1.0, max(0.0, (t - 0.28) / 0.40))
            lj[k, :2] = [ul, ll]
            lw[k, :2] = [1.0 - w_ll, w_ll]
        body.add_submesh_per_vert_skin(leg_pts, leg_tris, swatch_uvs(len(leg_pts), "chinos"), lj, lw, smooth_normals=True)

        cuff_pts, cuff_tris = make_torus((lx, 0.155, 0.0), 0.102, 0.016, 12, 5, (math.pi / 2, 0.0, 0.0))
        body.add_submesh(cuff_pts, cuff_tris, swatch_uvs(len(cuff_pts), "chinos_cuff"), [(ll, 0.85), (ft, 0.15)])

        # Dark Teal-Grey Sneakers + Light Grey Sole (strictly flat at y = 0.000)
        sn_pts, sn_tris = make_ellipsoid((lx, 0.070, 0.042), (0.098, 0.056, 0.136), 8, 12)
        sn_pts[:, 1] = np.maximum(sn_pts[:, 1], 0.028)
        body.add_submesh(sn_pts, sn_tris, swatch_uvs(len(sn_pts), "sneaker"), [(ft, 1.0)])

        sole_pts, sole_tris, _ = make_capsule_limb((lx, 0.015, 0.004), (lx, 0.015, 0.084), 0.092, 0.090, segs=12, stacks=3)
        sole_pts[:, 1] = np.clip(sole_pts[:, 1], 0.0, 0.030)
        body.add_submesh(sole_pts, sole_tris, swatch_uvs(len(sole_pts), "sole"), [(ft, 1.0)])

    # =======================================================================
    # 3. MUSCULAR ARMS, TATTOO DECAL UV, GOLD WATCH, SILVER BRACELET & HANDS
    # =======================================================================
    for sgn, ua, la, hd in [(1, LUA, LLA, LH), (-1, RUA, RLA, RH)]:
        sh_top = (sgn * 0.272, 1.065, 0.0)
        slv_end = (sgn * 0.342, 0.905, 0.006)
        arm_mid = (sgn * 0.352, 0.875, 0.010)
        wrist = (sgn * 0.390, 0.715, 0.024)

        slv_pts, slv_tris, _ = make_capsule_limb(sh_top, slv_end, 0.095, 0.102, segs=12, stacks=4)
        body.add_submesh(slv_pts, slv_tris, swatch_uvs(len(slv_pts), "shirt"), [(ua, 0.85), (CHEST, 0.15)])

        hem_pts, hem_tris = make_torus(slv_end, 0.098, 0.012, 12, 5, (math.pi / 2, 0.0, -sgn * 0.35))
        body.add_submesh(hem_pts, hem_tris, swatch_uvs(len(hem_pts), "collar"), [(ua, 0.9), (la, 0.1)])

        arm_pts, arm_tris, arm_t = make_capsule_limb(arm_mid, wrist, 0.084, 0.064, segs=12, stacks=6)
        aj = np.zeros((len(arm_pts), 4), dtype=np.uint16)
        aw = np.zeros((len(arm_pts), 4), dtype=np.float32)
        arm_uvs = np.zeros((len(arm_pts), 2), dtype=np.float32)
        for k, t in enumerate(arm_t):
            w_la = min(1.0, max(0.0, (t - 0.12) / 0.38))
            aj[k, :2] = [ua, la]
            aw[k, :2] = [1.0 - w_la, w_la]
            # Map ALL forearm vertices inside tattoo/skin zone [0..512, 512..1024]
            # so triangles never interpolate across white swatches!
            is_outer = (arm_pts[k, 0] * sgn) > (sgn * (arm_mid[0] * sgn + t * 0.02))
            if 0.16 < t < 0.84 and is_outer:
                u = (110.0 + ((arm_pts[k, 2] + 0.08) / 0.16) * 280.0) / 1024.0
                v = (540.0 + ((t - 0.16) / 0.68) * 440.0) / 1024.0
                arm_uvs[k] = [max(0.02, min(0.48, u)), max(0.52, min(0.98, v))]
            else:
                arm_uvs[k] = [24.0 / 1024.0, 536.0 / 1024.0]
        body.add_submesh_per_vert_skin(arm_pts, arm_tris, arm_uvs, aj, aw, smooth_normals=True)

        # Wrist accessory: Chunky Gold Watch on Right (-X), Silver Link Bracelet on Left (+X)
        w_center = (sgn * 0.386, 0.735, 0.022)
        if sgn < 0:
            wt_pts, wt_tris = make_torus(w_center, 0.068, 0.013, 12, 5, (math.pi / 2, 0.0, -0.18))
            body.add_submesh(wt_pts, wt_tris, swatch_uvs(len(wt_pts), "gold"), [(la, 0.65), (hd, 0.35)])
            dial_pts, dial_tris = make_ellipsoid((w_center[0] - 0.068, w_center[1], w_center[2] + 0.01), (0.014, 0.026, 0.026), 6, 8)
            body.add_submesh(dial_pts, dial_tris, swatch_uvs(len(dial_pts), "gold"), [(la, 0.65), (hd, 0.35)])
        else:
            br_pts, br_tris = make_torus(w_center, 0.067, 0.011, 12, 5, (math.pi / 2, 0.0, 0.18))
            body.add_submesh(br_pts, br_tris, swatch_uvs(len(br_pts), "silver"), [(la, 0.65), (hd, 0.35)])

        hand_pts, hand_tris = make_ellipsoid((sgn * 0.392, 0.668, 0.026), (0.060, 0.070, 0.058), 7, 10)
        body.add_submesh(hand_pts, hand_tris, swatch_uvs(len(hand_pts), "skin"), [(hd, 0.9), (la, 0.1)])
        thumb_pts, thumb_tris, _ = make_capsule_limb((sgn * 0.356, 0.692, 0.050), (sgn * 0.342, 0.646, 0.066), 0.021, 0.016, segs=7, stacks=2)
        body.add_submesh(thumb_pts, thumb_tris, swatch_uvs(len(thumb_pts), "skin"), [(hd, 1.0)])

    # =======================================================================
    # 4. NECK, SHAVED CLAY HEAD, LAUGHING FACE, FULL BEARD & BACKWARD CAP
    # =======================================================================
    neck_pts, neck_tris, _ = make_capsule_limb((0.0, 1.11, 0.0), (0.0, 1.25, 0.0), 0.114, 0.106, segs=14, stacks=3, cap_top=False, cap_bot=False)
    body.add_submesh(neck_pts, neck_tris, swatch_uvs(len(neck_pts), "skin"), [(NECK, 0.65), (CHEST, 0.25), (HEAD, 0.10)])

    hc_y = 1.448
    hd_pts, hd_tris = make_ellipsoid((0.0, hc_y, 0.0), (0.242, 0.248, 0.232), 16, 20)
    body.add_submesh(hd_pts, hd_tris, swatch_uvs(len(hd_pts), "skin"), [(HEAD, 0.96), (NECK, 0.04)])

    for sgn in (-1, 1):
        ear_pts, ear_tris = make_ellipsoid((sgn * 0.242, 1.430, -0.012), (0.036, 0.054, 0.038), 7, 9, (0.0, 0.0, -sgn * 0.12))
        body.add_submesh(ear_pts, ear_tris, swatch_uvs(len(ear_pts), "skin"), [(HEAD, 1.0)])

    # Warm Rounded Nose
    nose_pts, nose_tris = make_ellipsoid((0.0, 1.422, 0.228), (0.038, 0.032, 0.038), 7, 10)
    body.add_submesh(nose_pts, nose_tris, swatch_uvs(len(nose_pts), "skin"), [(HEAD, 1.0)])

    # Laughing Expressive Eyes + Thick Arched Dark Eyebrows
    for sgn in (-1, 1):
        ex, ey, ez = sgn * 0.078, 1.472, 0.198
        scl_pts, scl_tris = make_ellipsoid((ex, ey, ez), (0.038, 0.028, 0.024), 6, 9)
        body.add_submesh(scl_pts, scl_tris, swatch_uvs(len(scl_pts), "sclera"), [(HEAD, 1.0)])
        ir_pts, ir_tris = make_ellipsoid((ex, ey, ez + 0.015), (0.022, 0.020, 0.013), 6, 8)
        body.add_submesh(ir_pts, ir_tris, swatch_uvs(len(ir_pts), "iris"), [(HEAD, 1.0)])
        pu_pts, pu_tris = make_ellipsoid((ex, ey, ez + 0.022), (0.011, 0.011, 0.008), 5, 7)
        body.add_submesh(pu_pts, pu_tris, swatch_uvs(len(pu_pts), "pupil"), [(HEAD, 1.0)])
        cl_pts, cl_tris = make_ellipsoid((ex + 0.007, ey + 0.007, ez + 0.027), (0.005, 0.005, 0.004), 4, 5)
        body.add_submesh(cl_pts, cl_tris, swatch_uvs(len(cl_pts), "catchlight"), [(HEAD, 1.0)])

        eb_pts, eb_tris, _ = make_capsule_limb((ex - sgn * 0.042, 1.522, 0.205), (ex + sgn * 0.042, 1.526, 0.194), 0.018, 0.015, segs=7, stacks=2)
        body.add_submesh(eb_pts, eb_tris, swatch_uvs(len(eb_pts), "brow"), [(HEAD, 1.0)])

    # Big Charismatic Laugh: Dark Mouth Cavity + Broad White Smile Teeth
    cav_pts, cav_tris = make_ellipsoid((0.0, 1.352, 0.214), (0.072, 0.030, 0.024), 6, 10)
    body.add_submesh(cav_pts, cav_tris, swatch_uvs(len(cav_pts), "mouth_dark"), [(HEAD, 1.0)])
    tth_pts, tth_tris = make_ellipsoid((0.0, 1.358, 0.228), (0.060, 0.018, 0.016), 6, 10)
    body.add_submesh(tth_pts, tth_tris, swatch_uvs(len(tth_pts), "teeth"), [(HEAD, 1.0)])

    # Full Thick Sculpted Dark Beard + Mustache hugging jawline & cheeks
    # Lower beard mass
    bd_main, bd_main_tris = make_ellipsoid((0.0, 1.275, 0.125), (0.192, 0.132, 0.140), 10, 14)
    body.add_submesh(bd_main, bd_main_tris, swatch_uvs(len(bd_main), "beard"), [(HEAD, 0.92), (NECK, 0.08)])
    # Chin fullness
    bd_chin, bd_chin_tris = make_ellipsoid((0.0, 1.242, 0.175), (0.138, 0.105, 0.105), 8, 12)
    body.add_submesh(bd_chin, bd_chin_tris, swatch_uvs(len(bd_chin), "beard"), [(HEAD, 0.95), (NECK, 0.05)])
    # Sideburn & jaw beard cheeks wrapping up to ears
    for sgn in (-1, 1):
        sb_pts, sb_tris, _ = make_capsule_limb((sgn * 0.210, 1.445, 0.068), (sgn * 0.145, 1.275, 0.160), 0.044, 0.062, segs=8, stacks=4)
        body.add_submesh(sb_pts, sb_tris, swatch_uvs(len(sb_pts), "beard"), [(HEAD, 1.0)])
        # Mustache framing smile
        mu_pts, mu_tris, _ = make_capsule_limb((0.0, 1.384, 0.232), (sgn * 0.075, 1.362, 0.214), 0.022, 0.017, segs=7, stacks=2)
        body.add_submesh(mu_pts, mu_tris, swatch_uvs(len(mu_pts), "beard"), [(HEAD, 1.0)])

    # Backward Slate-Blue Baseball Cap (Seamless smooth crown + clean D-arch cutout + curved visor)
    # Parameterize phi(theta) smoothly so there is ZERO jagged denting and a crisp forehead keyhole!
    cap_rings, cap_segs = 10, 28
    cap_pts, cap_tris = [], []
    cap_cy = hc_y + 0.026
    cap_rx, cap_ry, cap_rz = 0.252, 0.236, 0.242

    def cap_phi_max(theta: float) -> float:
        # theta = 0 is front (+Z), +-pi is back (-Z)
        # Normal rim sits near ear tops (phi ~ 1.32); at forehead center (|theta| < 0.48),
        # rises cleanly into a semicircular snapback keyhole arch (phi ~ 0.72)!
        d_front = abs(theta)
        cutout = math.exp(-((d_front / 0.36) ** 2.6))
        return 1.32 - 0.56 * cutout

    for i in range(cap_rings + 1):
        frac = i / cap_rings
        for j in range(cap_segs + 1):
            theta = 2.0 * math.pi * j / cap_segs - math.pi
            phi = frac * cap_phi_max(theta)
            sp, cp = math.sin(phi), math.cos(phi)
            # Subtle plumpness at lower crown band
            flare = 1.0 + 0.015 * math.sin(frac * math.pi)
            cap_pts.append([
                cap_rx * flare * sp * math.sin(theta),
                cap_cy + cap_ry * cp,
                cap_rz * flare * sp * math.cos(theta),
            ])
    crow = cap_segs + 1
    for i in range(cap_rings):
        for j in range(cap_segs):
            a, b = i * crow + j, i * crow + j + 1
            c, d = a + crow, a + crow + 1
            cap_tris.extend([[a, c, b], [b, c, d]])
    cap_arr = np.array(cap_pts, dtype=np.float32)
    body.add_submesh(cap_arr, np.array(cap_tris, dtype=np.uint32), swatch_uvs(len(cap_arr), "cap_blue"), [(HEAD, 1.0)])

    # Flat subtle cloth cap button centered cleanly on crown
    btn_pts, btn_tris = make_ellipsoid((0.0, cap_cy + cap_ry + 0.004, 0.0), (0.018, 0.007, 0.018), 5, 8)
    body.add_submesh(btn_pts, btn_tris, swatch_uvs(len(btn_pts), "cap_dark"), [(HEAD, 1.0)])

    # Flush Curved Forehead Snapback Strap + Buckle spanning across keyhole cutout (+Z)
    strap_segs = 10
    strap_pts, strap_tris = [], []
    strap_phi_top = 1.03
    strap_phi_bot = 1.15
    for r_idx, phi_s in enumerate((strap_phi_top, strap_phi_bot)):
        for j in range(strap_segs + 1):
            th = -0.38 + 0.76 * (j / strap_segs)
            sp, cp = math.sin(phi_s), math.cos(phi_s)
            strap_pts.append([
                (cap_rx - 0.002) * sp * math.sin(th),
                cap_cy + cap_ry * cp,
                (cap_rz - 0.002) * sp * math.cos(th),
            ])
    for j in range(strap_segs):
        a, b = j, j + 1
        c, d = j + strap_segs + 1, j + strap_segs + 2
        strap_tris.extend([[a, c, b], [b, c, d]])
    body.add_submesh(np.array(strap_pts, dtype=np.float32), np.array(strap_tris, dtype=np.uint32), swatch_uvs(len(strap_pts), "cap_dark"), [(HEAD, 1.0)])

    # Center snapback buckle flush on strap
    bk_phi = 1.09
    bk_pts, bk_tris = make_box(
        (0.0, cap_cy + cap_ry * math.cos(bk_phi), (cap_rz + 0.002) * math.sin(bk_phi)),
        (0.036, 0.026, 0.010),
    )
    body.add_submesh(bk_pts, bk_tris, swatch_uvs(len(bk_pts), "cap_blue"), [(HEAD, 1.0)], smooth_normals=False)

    # Seamless Curved Backward Visor Brim growing smoothly out of the rear cap rim (-Z)
    brim_u_segs = 14
    brim_r_segs = 6
    # Build top + bottom visor shell so it has realistic ~1.4cm thickness and rounded lip
    brim_pts, brim_tris = [], []
    for k_rad in range(brim_r_segs + 1):
        rt = k_rad / brim_r_segs  # 0 at skull rim -> 1 at outer tip
        ext = rt * 0.165 * math.sin((math.pi * 0.5) * (1.0 - 0.0) if k_rad > 0 else 0.0)
        for j in range(brim_u_segs + 1):
            ut = (j / brim_u_segs) * 2.0 - 1.0  # -1 (left ear) .. +1 (right ear)
            th = math.pi + ut * 1.02  # rear arc centered on -Z (theta = pi)
            phi_r = cap_phi_max(th)
            # Base anchor tucked slightly inside lower back cap rim
            sp, cp = math.sin(phi_r), math.cos(phi_r)
            bx0 = cap_rx * 0.99 * sp * math.sin(th)
            by0 = cap_cy + cap_ry * cp
            bz0 = cap_rz * 0.99 * sp * math.cos(th)
            # Visor sweeps cleanly backward (-Z) with curved baseball visor width & gentle downward slope
            reach = ext * (1.0 - 0.55 * (ut * ut))
            vx = bx0 * (1.0 + 0.14 * rt)
            vy = by0 - 0.052 * rt - 0.022 * (1.0 - ut * ut) * rt + 0.012 * (ut * ut) * rt
            vz = bz0 - reach
            brim_pts.append([vx, vy, vz])
    # Extrude slightly downward for visor bottom thickness and stitch closed rim
    n_top = len(brim_pts)
    for idx_t in range(n_top):
        p = brim_pts[idx_t]
        brim_pts.append([p[0], p[1] - 0.015, p[2]])

    brow_w = brim_u_segs + 1
    for i in range(brim_r_segs):
        for j in range(brim_u_segs):
            # Top surface (+Y facing)
            a, b = i * brow_w + j, i * brow_w + j + 1
            c, d = a + brow_w, a + brow_w + 1
            brim_tris.extend([[a, c, b], [b, c, d]])
            # Bottom surface (-Y facing)
            ba, bb, bc, bd = n_top + a, n_top + b, n_top + c, n_top + d
            brim_tris.extend([[ba, bb, bc], [bb, bd, bc]])
    # Stitch outer rim wall (k_rad == brim_r_segs)
    i_edge = brim_r_segs * brow_w
    for j in range(brim_u_segs):
        a, b = i_edge + j, i_edge + j + 1
        ba, bb = n_top + a, n_top + b
        brim_tris.extend([[a, ba, b], [b, ba, bb]])
    # Stitch left/right side edges
    for i in range(brim_r_segs):
        a0, c0 = i * brow_w, (i + 1) * brow_w
        brim_tris.extend([[a0, n_top + a0, c0], [c0, n_top + a0, n_top + c0]])
        a1, c1 = i * brow_w + brim_u_segs, (i + 1) * brow_w + brim_u_segs
        brim_tris.extend([[a1, c1, n_top + a1], [c1, n_top + c1, n_top + a1]])

    body.add_submesh(np.array(brim_pts, dtype=np.float32), np.array(brim_tris, dtype=np.uint32), swatch_uvs(len(brim_pts), "cap_blue"), [(HEAD, 1.0)], smooth_normals=True)

    # =======================================================================
    # 5. DETACHABLE CASH STACK IN RIGHT HAND (`cash_stack` node, -X side)
    # =======================================================================
    cs_center = (-0.415, 0.625, 0.038)
    cs_rot = (0.35, -0.18, 0.28)
    notes_pts, notes_tris = make_box(cs_center, (0.044, 0.135, 0.072), cs_rot)
    cash_stack.add_submesh(notes_pts, notes_tris, swatch_uvs(len(notes_pts), "cash_green"), [(RH, 1.0)], smooth_normals=False)
    band_pts, band_tris = make_box(cs_center, (0.047, 0.034, 0.075), cs_rot)
    cash_stack.add_submesh(band_pts, band_tris, swatch_uvs(len(band_pts), "cash_band"), [(RH, 1.0)], smooth_normals=False)

    return body, cash_stack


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
            BONE_INDEX["Chest"]: (-br * 0.5, math.sin(a * 0.5) * 0.03, 0.0),
            BONE_INDEX["Head"]: (math.sin(a) * 0.02, math.sin(a * 0.5) * 0.05, 0.0),
            BONE_INDEX["LeftUpperArm"]: (0.04, 0.0, -0.05),
            BONE_INDEX["RightUpperArm"]: (-0.06, 0.0, 0.05),
            BONE_INDEX["RightLowerArm"]: (-0.18, 0.0, 0.0),
        }, {}

    def anim_walk(u: float):
        a = u * 2.0 * math.pi
        sw = math.sin(a) * 0.50
        bob = abs(math.cos(a)) * 0.028
        return {
            BONE_INDEX["Spine"]: (0.04, -math.sin(a) * 0.04, 0.0),
            BONE_INDEX["Chest"]: (0.02, math.sin(a) * 0.07, 0.0),
            BONE_INDEX["Head"]: (-0.04, -math.sin(a) * 0.04, 0.0),
            BONE_INDEX["LeftUpperLeg"]: (-sw, 0.0, 0.0),
            BONE_INDEX["LeftLowerLeg"]: (max(0.0, math.sin(a + 0.4)) * 0.40, 0.0, 0.0),
            BONE_INDEX["RightUpperLeg"]: (sw, 0.0, 0.0),
            BONE_INDEX["RightLowerLeg"]: (max(0.0, -math.sin(a + 0.4)) * 0.40, 0.0, 0.0),
            BONE_INDEX["LeftUpperArm"]: (sw * 0.78, 0.0, -0.06),
            BONE_INDEX["LeftLowerArm"]: (-0.18 - max(0.0, -sw) * 0.24, 0.0, 0.0),
            BONE_INDEX["RightUpperArm"]: (-sw * 0.65 - 0.08, 0.0, 0.06),
            BONE_INDEX["RightLowerArm"]: (-0.24, 0.0, 0.0),
        }, {BONE_INDEX["Hips"]: (0.0, bob, 0.0)}

    def anim_carry(u: float):
        a = u * 2.0 * math.pi
        sw = math.sin(a) * 0.44
        bob = abs(math.cos(a)) * 0.024
        return {
            BONE_INDEX["Spine"]: (0.07, 0.0, 0.0),
            BONE_INDEX["Chest"]: (0.04, 0.0, 0.0),
            BONE_INDEX["Head"]: (-0.06, 0.0, 0.0),
            BONE_INDEX["LeftUpperLeg"]: (-sw, 0.0, 0.0),
            BONE_INDEX["LeftLowerLeg"]: (max(0.0, math.sin(a + 0.4)) * 0.36, 0.0, 0.0),
            BONE_INDEX["RightUpperLeg"]: (sw, 0.0, 0.0),
            BONE_INDEX["RightLowerLeg"]: (max(0.0, -math.sin(a + 0.4)) * 0.36, 0.0, 0.0),
            BONE_INDEX["LeftUpperArm"]: (-0.95, 0.20, 0.10),
            BONE_INDEX["LeftLowerArm"]: (-0.52, 0.24, 0.0),
            BONE_INDEX["RightUpperArm"]: (-0.95, -0.20, -0.10),
            BONE_INDEX["RightLowerArm"]: (-0.52, -0.24, 0.0),
        }, {BONE_INDEX["Hips"]: (0.0, bob, 0.0)}

    def anim_trolley(u: float):
        a = u * 2.0 * math.pi
        sw = math.sin(a) * 0.46
        bob = abs(math.cos(a)) * 0.022
        return {
            BONE_INDEX["Spine"]: (0.10, 0.0, 0.0),
            BONE_INDEX["Chest"]: (0.05, 0.0, 0.0),
            BONE_INDEX["Head"]: (-0.10, 0.0, 0.0),
            BONE_INDEX["LeftUpperLeg"]: (-sw, 0.0, 0.0),
            BONE_INDEX["LeftLowerLeg"]: (max(0.0, math.sin(a + 0.4)) * 0.38, 0.0, 0.0),
            BONE_INDEX["RightUpperLeg"]: (sw, 0.0, 0.0),
            BONE_INDEX["RightLowerLeg"]: (max(0.0, -math.sin(a + 0.4)) * 0.38, 0.0, 0.0),
            BONE_INDEX["LeftUpperArm"]: (-1.05, 0.10, 0.06),
            BONE_INDEX["LeftLowerArm"]: (-0.22, 0.05, 0.0),
            BONE_INDEX["RightUpperArm"]: (-1.05, -0.10, -0.06),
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
    body, cash_stack = build_abdelaty_meshes()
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

    body_mesh, body_tris = pack_mesh(body, "AbdelatyMesh")
    cash_mesh, cash_tris = pack_mesh(cash_stack, "cash_stack")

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

    nodes.append({"name": "AbdelatyBody", "mesh": 0, "skin": 0})
    nodes.append({"name": "cash_stack", "mesh": 1, "skin": 0})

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
        "scenes": [{"name": "AbdelatyScene", "nodes": [0]}],
        "nodes": nodes,
        "meshes": [body_mesh, cash_mesh],
        "skins": [{"name": "AbdelatyArmature", "inverseBindMatrices": a_ibm, "joints": joint_nodes, "skeleton": bone_node_start}],
        "materials": [{"name": "AbdelatyClayMat", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0.04, "roughnessFactor": 0.68}}],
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
        f"{body_tris + cash_tris} triangles ({body_tris} body + {cash_tris} cash_stack), "
        f"{len(BONE_NAMES)} bones, {len(gltf_anims)} clips."
    )


if __name__ == "__main__":
    export_glb(OUTPUT_GLB)

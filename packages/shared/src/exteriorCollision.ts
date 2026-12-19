import { computeStoreBuildingFootprint } from "./StoreLotLayout";

export interface ExteriorColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  tag?: string;
}

export const STREET_LAMP_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [-11.5, -3.2],
  [11.5, -3.2],
  [-23.0, -3.2],
  [23.0, -3.2],
  [-11.5, 4.2],
  [11.5, 4.2],
  [-11.5, 22.8],
  [11.5, 22.8],
  [-11.5, 30.2],
  [11.5, 30.2],
  [-23.0, 30.2],
  [23.0, 30.2],
];

export const STREET_TREE_SPOTS: ReadonlyArray<readonly [number, number, "palm" | "round", number]> = [
  [-27.0, -3.5, "palm", 1.15],
  [-32.2, -5.2, "palm", 1.05],
  [-26.5, -19.0, "palm", 1.1],
  [-33.5, -18.5, "round", 1.0],
  [-14.2, -3.8, "round", 1.1],
  [14.2, -3.8, "palm", 1.15],
  [38.5, -3.8, "round", 1.05],
  [-38.5, -3.8, "round", 1.05],
  [-21.2, 4.5, "round", 1.0],
  [-21.2, 22.2, "palm", 1.1],
  [21.2, 4.5, "palm", 1.1],
  [21.2, 22.2, "round", 1.05],
  [38.5, 5.5, "round", 1.0],
  [-38.5, 5.5, "palm", 1.05],
  [-14.2, 30.6, "round", 1.1],
  [14.2, 30.6, "palm", 1.1],
  [-38.5, 30.6, "palm", 1.05],
  [38.5, 30.6, "round", 1.05],
  [-14.2, 46.5, "round", 1.0],
  [14.2, 46.5, "round", 1.05],
];

// Central Fountain Plaza origin is (0, 13.5)
export const PLAZA_CENTER = { x: 0, z: 13.5 } as const;

export const PLAZA_PALM_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-9.8, -6.2],
  [9.8, -6.2],
  [-9.8, 6.2],
  [9.8, 6.2],
];

export const PLAZA_BENCH_OFFSETS: ReadonlyArray<readonly [number, number, number]> = [
  [0, -6.2, 0],
  [0, 6.2, Math.PI],
  [-7.2, 0, Math.PI / 2],
  [7.2, 0, -Math.PI / 2],
];

export const PLAZA_LAMP_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-5.5, -4.5],
  [5.5, -4.5],
  [-5.5, 4.5],
  [5.5, 4.5],
];

export type ExteriorVehicleKind = "van_mint" | "van_tan" | "sedan_teal" | "car_pink" | "scooter_red";

export function getVehicleWorldAABB(
  x: number,
  z: number,
  yaw: number,
  kind: ExteriorVehicleKind,
  tag = "vehicle",
): ExteriorColliderBox {
  // Match actual 3D vehicle body lengths & widths from CityArchitecture.ts
  const baseHalfW =
    kind === "scooter_red"
      ? 0.42
      : kind === "van_mint" || kind === "van_tan"
        ? 0.92
        : 0.88;
  const baseHalfL =
    kind === "scooter_red"
      ? 0.8
      : kind === "van_mint" || kind === "van_tan"
        ? 1.72
        : 1.56;
  const c = Math.abs(Math.cos(yaw));
  const s = Math.abs(Math.sin(yaw));
  const halfX = c * baseHalfW + s * baseHalfL;
  const halfZ = s * baseHalfW + c * baseHalfL;
  return {
    minX: x - halfX,
    maxX: x + halfX,
    minZ: z - halfZ,
    maxZ: z + halfZ,
    maxY: kind === "scooter_red" ? 1.25 : 1.9,
    tag,
  };
}

export const PARKED_EXTERIOR_VEHICLES: ReadonlyArray<{
  x: number;
  z: number;
  yaw: number;
  kind: ExteriorVehicleKind;
  halfW: number;
  halfD: number;
}> = [
  // Parked delivery scooter beside Hero sidewalk right wing
  { x: 12.6, z: -4.2, yaw: -Math.PI / 2, kind: "scooter_red", halfW: 0.8, halfD: 0.42 },
  // Parked customer sedan near South-Center sidewalk
  { x: -12.6, z: 29.9, yaw: Math.PI / 2, kind: "sedan_teal", halfW: 1.56, halfD: 0.88 },
];

export const REALISM_STREET_PROPS: ReadonlyArray<{
  kind: "utility_box" | "street_bollards" | "street_cats";
  x: number;
  z: number;
  rotY: number;
  halfX: number;
  halfZ: number;
  maxY: number;
}> = [
  { kind: "utility_box", x: -9.8, z: -4.1, rotY: 0, halfX: 0.56, halfZ: 0.44, maxY: 1.45 },
  { kind: "utility_box", x: 15.8, z: 22.8, rotY: Math.PI / 2, halfX: 0.44, halfZ: 0.56, maxY: 1.45 },
  { kind: "street_bollards", x: -8.3, z: -2.4, rotY: 0, halfX: 0.85, halfZ: 0.25, maxY: 0.9 },
  { kind: "street_bollards", x: 8.3, z: -2.4, rotY: 0, halfX: 0.85, halfZ: 0.25, maxY: 0.9 },
  { kind: "street_cats", x: 3.4, z: -3.55, rotY: -0.25, halfX: 0.42, halfZ: 0.3, maxY: 0.65 },
  { kind: "street_cats", x: -3.2, z: 7.4, rotY: 0.35, halfX: 0.42, halfZ: 0.3, maxY: 0.65 },
];

export function buildExteriorStaticColliders(
  plotBoxes: Array<{ x: number; z: number }>,
  shopGridSize = 10,
  showOutdoorCrates = false,
): ExteriorColliderBox[] {
  const fp = computeStoreBuildingFootprint(shopGridSize);
  const b = fp.floorBounds;
  const wallOuterMinX = b.minX - 0.28;
  const wallOuterMaxX = b.maxX + 0.28;
  const wallOuterMinZ = b.minZ - 0.28;
  const frontWallZ = fp.frontWallZ;

  const list: ExteriorColliderBox[] = [
    // Central Fountain Basin
    { minX: -4.25, maxX: 4.25, minZ: 9.25, maxZ: 17.75, maxY: 1.6, tag: "fountain" },

    // Standalone Single-Story Supermarket exterior perimeter walls (front entrance X:-2..2 open!)
    { minX: wallOuterMinX, maxX: -2.0, minZ: frontWallZ - 0.22, maxZ: frontWallZ + 0.22, maxY: 5.5, tag: "hero_front_left" },
    { minX: 2.0, maxX: wallOuterMaxX, minZ: frontWallZ - 0.22, maxZ: frontWallZ + 0.22, maxY: 5.5, tag: "hero_front_right" },
    { minX: wallOuterMinX, maxX: b.minX, minZ: wallOuterMinZ, maxZ: frontWallZ + 0.2, maxY: 5.5, tag: "hero_left_wall" },
    { minX: b.maxX, maxX: wallOuterMaxX, minZ: wallOuterMinZ, maxZ: frontWallZ + 0.2, maxY: 5.5, tag: "hero_right_wall" },
    { minX: wallOuterMinX, maxX: wallOuterMaxX, minZ: wallOuterMinZ, maxZ: b.minZ, maxY: 5.5, tag: "hero_back_wall" },
    // Spacious brick-clad rear storage room strictly inside rear sidewalk curb
    {
      minX: fp.backroomMinX - 0.08,
      maxX: fp.backroomMaxX + 0.08,
      minZ: fp.backroomMinZ,
      maxZ: fp.backroomMaxZ,
      maxY: 4.5,
      tag: "hero_backroom",
    },

    // Outdoor Wheeled Trash Dumpster (-5.7, -3.65)
    { minX: -6.42, maxX: -4.98, minZ: -4.18, maxZ: -3.12, maxY: 1.5, tag: "dumpster" },
    // Doorway Potted Planters (-2.5, -4.1) & (2.5, -4.1)
    { minX: -2.86, maxX: -2.14, minZ: -4.46, maxZ: -3.74, maxY: 1.3, tag: "planter" },
    { minX: 2.14, maxX: 2.86, minZ: -4.46, maxZ: -3.74, maxY: 1.3, tag: "planter" },

    // Grand Emerald Landmark (slightly inset from rendered Box3)
    { minX: 27.5, maxX: 38.9, minZ: -14.7, maxZ: -6.3, maxY: 12, tag: "landmark" },
    // Cafe Alley Buildings (leaves X: -33 .. -26 lane open)
    { minX: -26.3, maxX: -22.4, minZ: -19.8, maxZ: -5.2, maxY: 11, tag: "cafe_alley" },
    { minX: -37.0, maxX: -33.0, minZ: -19.8, maxZ: -5.2, maxY: 11, tag: "cafe_alley" },
  ];

  if (showOutdoorCrates) {
    // Outdoor produce display crates under front-left glass window
    list.push({ minX: -6.2, maxX: -3.1, minZ: -4.55, maxZ: -3.75, maxY: 0.9, tag: "produce_crates" });
  }

  // Plaza Palms, Benches & Lamps
  for (const [ox, oz] of PLAZA_PALM_OFFSETS) {
    const x = PLAZA_CENTER.x + ox;
    const z = PLAZA_CENTER.z + oz;
    list.push({ minX: x - 0.55, maxX: x + 0.55, minZ: z - 0.55, maxZ: z + 0.55, maxY: 4.5, tag: "plaza_palm" });
  }
  for (const [ox, oz, ry] of PLAZA_BENCH_OFFSETS) {
    const x = PLAZA_CENTER.x + ox;
    const z = PLAZA_CENTER.z + oz;
    const horiz = Math.abs(Math.cos(ry)) > 0.5;
    const hw = horiz ? 1.15 : 0.48;
    const hd = horiz ? 0.48 : 1.15;
    list.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, maxY: 1.0, tag: "plaza_bench" });
  }
  for (const [ox, oz] of PLAZA_LAMP_OFFSETS) {
    const x = PLAZA_CENTER.x + ox;
    const z = PLAZA_CENTER.z + oz;
    list.push({ minX: x - 0.28, maxX: x + 0.28, minZ: z - 0.28, maxZ: z + 0.28, maxY: 3.6, tag: "plaza_lamp" });
  }

  // Street Lamps
  for (const [lx, lz] of STREET_LAMP_SPOTS) {
    list.push({ minX: lx - 0.28, maxX: lx + 0.28, minZ: lz - 0.28, maxZ: lz + 0.28, maxY: 3.6, tag: "street_lamp" });
  }

  // Street Trees
  for (const [tx, tz, , sc] of STREET_TREE_SPOTS) {
    const r = 0.52 * sc;
    list.push({ minX: tx - r, maxX: tx + r, minZ: tz - r, maxZ: tz + r, maxY: 4.5, tag: "street_tree" });
  }

  // Parked Vehicles (full multi-tile footprint rotated by yaw)
  for (const pv of PARKED_EXTERIOR_VEHICLES) {
    list.push(getVehicleWorldAABB(pv.x, pv.z, pv.yaw, pv.kind, `parked_${pv.kind}`));
  }

  // Realism Sidewalk Props: Utility Box, Stone Bollards, & Cute Street Cats
  for (const sp of REALISM_STREET_PROPS) {
    list.push({
      minX: sp.x - sp.halfX,
      maxX: sp.x + sp.halfX,
      minZ: sp.z - sp.halfZ,
      maxZ: sp.z + sp.halfZ,
      maxY: sp.maxY,
      tag: sp.kind,
    });
  }

  // District Plot Buildings (slightly inset so sidewalks stay unobstructed)
  for (const s of plotBoxes) {
    list.push({ minX: s.x - 3.75, maxX: s.x + 3.75, minZ: s.z - 3.15, maxZ: s.z + 3.15, maxY: 11, tag: "plot" });
  }

  return list;
}

/**
 * Resolves smooth circle-vs-AABB sliding collision so players never clip inside
 * exterior objects or snag on corners.
 */
export function resolveSlidingCircleVsBoxes(
  x: number,
  z: number,
  radius: number,
  boxes: ExteriorColliderBox[],
): { x: number; z: number; hit: boolean } {
  let rx = x;
  let rz = z;
  let hit = false;

  for (let pass = 0; pass < 2; pass++) {
    for (const b of boxes) {
      const cx = Math.max(b.minX, Math.min(b.maxX, rx));
      const cz = Math.max(b.minZ, Math.min(b.maxZ, rz));
      const dx = rx - cx;
      const dz = rz - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq >= radius * radius) continue;
      hit = true;
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        rx += (dx / dist) * push;
        rz += (dz / dist) * push;
      } else {
        // Inside AABB: push out through nearest face
        const dL = Math.abs(rx - b.minX);
        const dR = Math.abs(b.maxX - rx);
        const dT = Math.abs(rz - b.minZ);
        const dB = Math.abs(b.maxZ - rz);
        const m = Math.min(dL, dR, dT, dB);
        if (m === dL) rx = b.minX - radius;
        else if (m === dR) rx = b.maxX + radius;
        else if (m === dT) rz = b.minZ - radius;
        else rz = b.maxZ + radius;
      }
    }
  }
  return { x: rx, z: rz, hit };
}

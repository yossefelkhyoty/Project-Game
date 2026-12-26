import type { ExteriorColliderBox } from "./exteriorCollision";
import { computeStoreBuildingFootprint } from "./StoreLotLayout";

export type MultiplayerJoinMode = "coop" | "competitive";
export type SupermarketLotId = "lot_A" | "lot_B" | "lot_C" | "lot_D";

export interface SupermarketLotDef {
  id: SupermarketLotId;
  plotId: string;
  labelAr: string;
  shortLabelAr: string;
  /** World X/Z center of the exterior storefront building */
  buildingX: number;
  buildingZ: number;
  /** World anchor origin for the store prefab & live interior (`StorefrontBuilder` / `SupermarketBuilder`) */
  originX: number;
  originZ: number;
  /** Facing Y rotation in radians (0 faces +Z toward Main Victory Ave; Math.PI faces -Z) */
  rotY: number;
  /** Exact exterior sidewalk coordinates right outside the store door */
  doorX: number;
  doorZ: number;
  /** Delivery box drop zone outside this storefront */
  deliveryX: number;
  deliveryZ: number;
  /** Base accent color for storefront trim & minimap pin */
  accentHex: string;
  wallHex: string;
}

export function storeLocalToWorld(
  lx: number,
  lz: number,
  lot: Pick<SupermarketLotDef, "originX" | "originZ" | "rotY">,
): { x: number; z: number } {
  const c = Math.cos(lot.rotY);
  const s = Math.sin(lot.rotY);
  return {
    x: lot.originX + lx * c + lz * s,
    z: lot.originZ - lx * s + lz * c,
  };
}

export function worldToStoreLocal(
  wx: number,
  wz: number,
  lot: Pick<SupermarketLotDef, "originX" | "originZ" | "rotY">,
): { x: number; z: number } {
  const dx = wx - lot.originX;
  const dz = wz - lot.originZ;
  const c = Math.cos(lot.rotY);
  const s = Math.sin(lot.rotY);
  return {
    x: dx * c - dz * s,
    z: dx * s + dz * c,
  };
}

export function transformLocalBoxToWorld<
  T extends { minX: number; maxX: number; minZ: number; maxZ: number },
>(box: T, lot: Pick<SupermarketLotDef, "originX" | "originZ" | "rotY">): T {
  const p1 = storeLocalToWorld(box.minX, box.minZ, lot);
  const p2 = storeLocalToWorld(box.maxX, box.maxZ, lot);
  return {
    ...box,
    minX: Math.min(p1.x, p2.x),
    maxX: Math.max(p1.x, p2.x),
    minZ: Math.min(p1.z, p2.z),
    maxZ: Math.max(p1.z, p2.z),
  };
}

export interface CityLandmarkDef {
  id: string;
  kind: "warehouse_depot" | "residential" | "park" | "cafe" | "bakery" | "pharmacy" | "arcade" | "plaza";
  labelAr: string;
  emoji: string;
  x: number;
  z: number;
  w: number;
  d: number;
  rotY: number;
  maxY: number;
}

export interface CityStreetLabel {
  id: string;
  nameAr: string;
  x: number;
  z: number;
  orientation: "h" | "v";
}

/**
 * Expanded Multi-Store City Island Bounds (~2.52x the original 84x74 diorama):
 * X: -70 .. +70 (140m), Z: -42 .. +70 (112m) => 15,680 m² centered at (0, 14).
 */
export const CITY_ISLAND_BOUNDS = {
  minX: -70,
  maxX: 70,
  minZ: -42,
  maxZ: 70,
  width: 140,
  depth: 112,
  centerZ: 14,
} as const;

export const CITY_HORIZONTAL_ROADS_Z = [-23.5, 0.5, 26.5, 52.5] as const;
export const CITY_VERTICAL_ROADS_X = [-45.5, -17.5, 17.5, 45.5] as const;

export const CITY_STREET_LABELS: ReadonlyArray<CityStreetLabel> = [
  { id: "north_blvd", nameAr: "شارع المخازن والجملة", x: 0, z: -23.5, orientation: "h" },
  { id: "main_ave", nameAr: "شارع النصر الرئيسي", x: 0, z: 0.5, orientation: "h" },
  { id: "south_ave", nameAr: "شارع الميدان الجنوبي", x: 0, z: 26.5, orientation: "h" },
  { id: "ring_south", nameAr: "الطريق الدائري الجنوبي", x: 0, z: 52.5, orientation: "h" },
  { id: "west_depot_ave", nameAr: "محور التوريد الغربي", x: -45.5, z: 13.5, orientation: "v" },
  { id: "west_ave", nameAr: "شارع الورشة", x: -17.5, z: 13.5, orientation: "v" },
  { id: "east_ave", nameAr: "شارع النزهة", x: 17.5, z: 13.5, orientation: "v" },
  { id: "east_park_ave", nameAr: "محور المنتزه الشرقي", x: 45.5, z: 13.5, orientation: "v" },
];

/**
 * 4 pre-designated supermarket lots along the main avenues & intersections.
 * Lot A sits in the signature Hero location (0, -12.2); Lots B, C, D serve
 * competing friend-owned supermarkets or co-op rival branches on the exact same server.
 */
export const CITY_SUPERMARKET_LOTS: ReadonlyArray<SupermarketLotDef> = [
  {
    id: "lot_A",
    plotId: "p_006",
    labelAr: "الفرع المركزي (أ) — شارع النصر",
    shortLabelAr: "موقع أ",
    buildingX: 0,
    buildingZ: -11.5,
    originX: 0,
    originZ: 0,
    rotY: 0,
    doorX: 0,
    doorZ: -3.65,
    deliveryX: 4.6,
    deliveryZ: -3.75,
    accentHex: "#E8B04B",
    wallHex: "#F2E4CB",
  },
  {
    id: "lot_B",
    plotId: "p_003",
    labelAr: "ناصية النصر الشرقي (ب)",
    shortLabelAr: "موقع ب",
    buildingX: 57.5,
    buildingZ: -11.5,
    originX: 57.5,
    originZ: 0,
    rotY: 0,
    doorX: 57.5,
    doorZ: -3.65,
    deliveryX: 62.0,
    deliveryZ: -3.75,
    accentHex: "#7FBFB0",
    wallHex: "#EED6B8",
  },
  {
    id: "lot_C",
    plotId: "p_005",
    labelAr: "ناصية النصر الغربي (ج)",
    shortLabelAr: "موقع ج",
    buildingX: -57.5,
    buildingZ: -11.5,
    originX: -57.5,
    originZ: 0,
    rotY: 0,
    doorX: -57.5,
    doorZ: -3.65,
    deliveryX: -53.0,
    deliveryZ: -3.75,
    accentHex: "#F07A5B",
    wallHex: "#F4DFC4",
  },
  {
    id: "lot_D",
    plotId: "p_011",
    labelAr: "ناصية المنتزه الجنوبي (د)",
    shortLabelAr: "موقع د",
    buildingX: 57.5,
    buildingZ: 38.6,
    originX: 57.5,
    originZ: 26.4,
    rotY: Math.PI,
    doorX: 57.5,
    doorZ: 30.05,
    deliveryX: 53.0,
    deliveryZ: 30.15,
    accentHex: "#559E8E",
    wallHex: "#EED8BD",
  },
];

export const CITY_LOT_MAP: Record<SupermarketLotId, SupermarketLotDef> = Object.fromEntries(
  CITY_SUPERMARKET_LOTS.map((l) => [l.id, l]),
) as Record<SupermarketLotId, SupermarketLotDef>;

export const OWNER_LOT_ID: SupermarketLotId = "lot_A";
export const RIVAL_LOT_IDS: ReadonlyArray<SupermarketLotId> = ["lot_B", "lot_C", "lot_D"];

export function isRivalLotId(lotId?: string | null): lotId is Exclude<SupermarketLotId, "lot_A"> {
  return lotId === "lot_B" || lotId === "lot_C" || lotId === "lot_D";
}

export function resolveLotDef(lotId?: string | null): SupermarketLotDef {
  if (lotId && lotId in CITY_LOT_MAP) {
    return CITY_LOT_MAP[lotId as SupermarketLotId];
  }
  return CITY_LOT_MAP.lot_A;
}

/**
 * Stylized low-poly landmarks populating the expanded multi-block city.
 * All footprints remain strictly non-overlapping with roads and supermarket lots.
 */
export const CITY_LANDMARKS: ReadonlyArray<CityLandmarkDef> = [
  // North-West Wholesale Supply Depot / Warehouse District
  {
    id: "lm_warehouse_west",
    kind: "warehouse_depot",
    labelAr: "منطقة مخازن الجملة",
    emoji: "🏭",
    x: -57.5,
    z: -33.2,
    w: 14.5,
    d: 9.6,
    rotY: 0,
    maxY: 8.5,
  },
  {
    id: "lm_warehouse_north",
    kind: "warehouse_depot",
    labelAr: "مستودع التوريد المركزي",
    emoji: "🚛",
    x: -31.5,
    z: -33.5,
    w: 16.0,
    d: 9.4,
    rotY: 0,
    maxY: 8.0,
  },
  // Northern Residential Apartment Blocks (balconies, awnings & ACs -> foot traffic)
  {
    id: "lm_res_north_1",
    kind: "residential",
    labelAr: "عمارات النصر السكنية",
    emoji: "🏢",
    x: 0,
    z: -33.8,
    w: 18.0,
    d: 9.2,
    rotY: 0,
    maxY: 13.5,
  },
  {
    id: "lm_res_north_2",
    kind: "residential",
    labelAr: "أبراج الياسمين",
    emoji: "🏢",
    x: 31.5,
    z: -33.8,
    w: 16.5,
    d: 9.2,
    rotY: 0,
    maxY: 13.5,
  },
  // North-East Corner Pharmacy (non-playable background shop)
  {
    id: "lm_pharmacy_east",
    kind: "pharmacy",
    labelAr: "صيدلية الشفاء",
    emoji: "💊",
    x: 57.5,
    z: -33.2,
    w: 13.0,
    d: 9.2,
    rotY: 0,
    maxY: 9.5,
  },
  // West Outer Block: Corner Cafe & Cozy Bakery
  {
    id: "lm_cafe_corner",
    kind: "cafe",
    labelAr: "مقهى الفيشاوي",
    emoji: "☕",
    x: -57.5,
    z: 6.8,
    w: 11.5,
    d: 8.2,
    rotY: Math.PI / 2,
    maxY: 9.5,
  },
  {
    id: "lm_bakery_west",
    kind: "bakery",
    labelAr: "مخبز الأمل البلدي",
    emoji: "🥖",
    x: -57.5,
    z: 19.6,
    w: 11.5,
    d: 8.2,
    rotY: Math.PI / 2,
    maxY: 9.5,
  },
  // Central Fountain Plaza
  {
    id: "lm_central_plaza",
    kind: "plaza",
    labelAr: "ميدان النافورة",
    emoji: "⛲",
    x: 0,
    z: 13.5,
    w: 24.0,
    d: 16.0,
    rotY: 0,
    maxY: 4.5,
  },
  // East Outer Block: Botanical Park
  {
    id: "lm_east_park",
    kind: "park",
    labelAr: "حديقة الحي والمنتزه",
    emoji: "🌳",
    x: 57.5,
    z: 13.5,
    w: 15.0,
    d: 18.0,
    rotY: 0,
    maxY: 5.5,
  },
  // Southern Residential Towers & Arcade
  {
    id: "lm_res_south_w",
    kind: "residential",
    labelAr: "عمارة الأندلس",
    emoji: "🏢",
    x: -31.5,
    z: 61.5,
    w: 16.0,
    d: 9.2,
    rotY: Math.PI,
    maxY: 13.0,
  },
  {
    id: "lm_res_south_c",
    kind: "residential",
    labelAr: "عمارة النخيل السكنية",
    emoji: "🏢",
    x: 0,
    z: 61.5,
    w: 18.0,
    d: 9.2,
    rotY: Math.PI,
    maxY: 13.5,
  },
  {
    id: "lm_arcade_sw",
    kind: "arcade",
    labelAr: "صالة جيمرز الحي",
    emoji: "🎮",
    x: -57.5,
    z: 39.2,
    w: 11.5,
    d: 9.5,
    rotY: Math.PI / 2,
    maxY: 9.5,
  },
  {
    id: "lm_res_south_e",
    kind: "residential",
    labelAr: "برج الصفوة السكني",
    emoji: "🏢",
    x: 31.5,
    z: 61.5,
    w: 16.0,
    d: 9.2,
    rotY: Math.PI,
    maxY: 13.0,
  },
];

/**
 * Generates solid collision boxes for the expanded 2.5x city landmarks,
 * lot B/C/D commercial shells, and outer world perimeter.
 */
export function buildExpandedCityColliders(
  activeLots: ReadonlyArray<SupermarketLotId> = ["lot_A", "lot_B", "lot_C", "lot_D"],
  heroGridSize = 10,
  lotGridSizes?: Partial<Record<SupermarketLotId, number>>,
): ExteriorColliderBox[] {
  const boxes: ExteriorColliderBox[] = [];

  // Landmarks with solid building colliders slightly inset (-0.12m) so players never snag on corners
  for (const lm of CITY_LANDMARKS) {
    if (lm.kind === "plaza" || lm.kind === "park") continue;
    boxes.push({
      minX: lm.x - Math.max(0.4, lm.w * 0.45),
      maxX: lm.x + Math.max(0.4, lm.w * 0.45),
      minZ: lm.z - Math.max(0.4, lm.d * 0.45),
      maxZ: lm.z + Math.max(0.4, lm.d * 0.45),
      maxY: lm.maxY,
      tag: lm.id,
    });
  }

  // East Botanical Park fountain/gazebo centerpiece collider
  boxes.push({
    minX: 55.1,
    maxX: 59.9,
    minZ: 11.1,
    maxZ: 15.9,
    maxY: 3.4,
    tag: "east_park_gazebo",
  });

  // Supermarket Lot B, C, D building walls (1:1 matched to unified storefront + spacious backroom!)
  for (const lotId of activeLots) {
    if (lotId === "lot_A") continue; // Lot A hero walls handled by buildExteriorStaticColliders
    const lot = CITY_LOT_MAP[lotId];
    if (!lot) continue;
    const fp = computeStoreBuildingFootprint(lotGridSizes?.[lotId] ?? heroGridSize);
    const fb = fp.floorBounds;
    const wallMinX = fb.minX - 0.25;
    const wallMaxX = fb.maxX + 0.25;
    const doorGap = fp.doorGapHalfWidth;
    const localBoxes: ExteriorColliderBox[] = [
      { minX: wallMinX, maxX: -doorGap, minZ: fp.frontWallZ - 0.22, maxZ: fp.frontWallZ + 0.22, maxY: 5.5, tag: `${lotId}_front_l` },
      { minX: doorGap, maxX: wallMaxX, minZ: fp.frontWallZ - 0.22, maxZ: fp.frontWallZ + 0.22, maxY: 5.5, tag: `${lotId}_front_r` },
      { minX: wallMinX, maxX: wallMaxX, minZ: fb.minZ - 0.24, maxZ: fp.frontWallZ - 0.24, maxY: 5.5, tag: `${lotId}_body` },
      {
        minX: fp.backroomMinX - 0.08,
        maxX: fp.backroomMaxX + 0.08,
        minZ: fp.backroomMinZ,
        maxZ: fp.backroomMaxZ,
        maxY: 4.5,
        tag: `${lotId}_backroom`,
      },
      // Outdoor Wheeled Trash Dumpster matching StorefrontBuilder (-5.7, frontWallZ + 1.0)
      {
        minX: -6.42,
        maxX: -4.98,
        minZ: fp.frontWallZ + 0.47,
        maxZ: fp.frontWallZ + 1.53,
        maxY: 1.5,
        tag: `${lotId}_dumpster`,
      },
    ];
    for (const lb of localBoxes) {
      boxes.push(transformLocalBoxToWorld(lb, lot));
    }
  }

  // Expanded City Outer Perimeter Bounds
  boxes.push(
    { minX: -71.5, maxX: -68.5, minZ: -43.5, maxZ: 71.5, maxY: 20, tag: "city_bound_w" },
    { minX: 68.5, maxX: 71.5, minZ: -43.5, maxZ: 71.5, maxY: 20, tag: "city_bound_e" },
    { minX: -71.5, maxX: 71.5, minZ: -43.5, maxZ: -40.5, maxY: 20, tag: "city_bound_n" },
    { minX: -71.5, maxX: 71.5, minZ: 68.5, maxZ: 71.5, maxY: 20, tag: "city_bound_s" },
  );

  return boxes;
}

export interface CityStoreSummary {
  storeId: string;
  lotId: SupermarketLotId;
  projectId: string;
  groupId: string;
  shopName: string;
  ownerId?: string;
  ownerName: string;
  teamTag: string;
  cash: number;
  shiftRevenue: number;
  starRating: number;
  shopLevel: number;
  gridTier?: number;
  gridSize?: number;
  shopXP: number;
  customersServed: number;
  shopOpen: boolean;
  hype: number;
  totalStock: number;
  avgPriceRatio: number; // retail / marketAvg (1.0 = fair, >1.15 = expensive)
  playerCount: number;
}

export interface CityStoreLeaderboardEntry extends CityStoreSummary {
  rank: number;
  score: number;
}

/**
 * Computes competitive foot-traffic appeal for an open store so exterior city
 * pedestrians dynamically choose which supermarket to enter.
 */
export function computeStorePedestrianWeight(store: CityStoreSummary): number {
  if (!store.shopOpen) return 0;
  const starWeight = Math.max(0.5, store.starRating) * 2.2;
  const hypeWeight = Math.max(0, store.hype) * 0.08;
  const stockWeight = store.totalStock <= 0 ? 0.2 : Math.min(3.5, 0.8 + store.totalStock * 0.04);
  const fairnessWeight =
    store.avgPriceRatio <= 0.95
      ? 2.2
      : store.avgPriceRatio <= 1.08
        ? 1.5
        : store.avgPriceRatio <= 1.22
          ? 0.75
          : 0.25;
  return Math.max(0.1, (starWeight + hypeWeight) * stockWeight * fairnessWeight);
}

/**
 * Picks an OPEN store from the city using weighted competitive attraction
 * (5-Star Rating, Hype, Product Availability, and Price Fairness).
 */
export function pickBestStoreForPedestrian(
  stores: ReadonlyArray<CityStoreSummary>,
  roll01: number,
): CityStoreSummary | null {
  const openStores = stores.filter((s) => s.shopOpen);
  if (openStores.length === 0) return null;
  if (openStores.length === 1) return openStores[0];

  const weights = openStores.map((s) => computeStorePedestrianWeight(s));
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return openStores[0];

  let target = Math.max(0, Math.min(0.999999, roll01)) * total;
  for (let i = 0; i < openStores.length; i++) {
    target -= weights[i];
    if (target <= 0) return openStores[i];
  }
  return openStores[openStores.length - 1];
}

/**
 * Ranks active stores in the shared city server by composite performance
 * (Revenue & Cash, Star Rating, Shop Level & XP, Customers Served).
 */
export function rankCityStoresLeaderboard(
  stores: ReadonlyArray<CityStoreSummary>,
): CityStoreLeaderboardEntry[] {
  const scored = stores.map((s) => {
    const score = Math.round(
      s.shiftRevenue * 1.4 +
        s.cash * 0.25 +
        s.starRating * 850 +
        s.shopLevel * 600 +
        s.shopXP * 0.1 +
        s.customersServed * 120,
    );
    return { ...s, score, rank: 1 };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.shiftRevenue !== a.shiftRevenue) return b.shiftRevenue - a.shiftRevenue;
    if (b.starRating !== a.starRating) return b.starRating - a.starRating;
    return b.customersServed - a.customersServed;
  });

  return scored.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}

export type TrafficLightPhase = "ew_green" | "ew_amber" | "ns_green" | "ns_amber";

export const TRAFFIC_LIGHT_CYCLE: ReadonlyArray<{ phase: TrafficLightPhase; durationMs: number }> = [
  { phase: "ew_green", durationMs: 8000 },
  { phase: "ew_amber", durationMs: 2200 },
  { phase: "ns_green", durationMs: 8000 },
  { phase: "ns_amber", durationMs: 2200 },
];

export interface TrafficSignalState {
  phase: TrafficLightPhase;
  ewVehicle: "green" | "amber" | "red";
  nsVehicle: "green" | "amber" | "red";
  ewPedWalk: boolean;
  nsPedWalk: boolean;
}

export function getTrafficSignalState(phaseRaw?: string): TrafficSignalState {
  const phase: TrafficLightPhase =
    phaseRaw === "ew_amber" || phaseRaw === "ns_green" || phaseRaw === "ns_amber"
      ? phaseRaw
      : "ew_green";
  if (phase === "ew_green") {
    return { phase, ewVehicle: "green", nsVehicle: "red", ewPedWalk: false, nsPedWalk: true };
  }
  if (phase === "ew_amber") {
    return { phase, ewVehicle: "amber", nsVehicle: "red", ewPedWalk: false, nsPedWalk: false };
  }
  if (phase === "ns_green") {
    return { phase, ewVehicle: "red", nsVehicle: "green", ewPedWalk: true, nsPedWalk: false };
  }
  return { phase, ewVehicle: "red", nsVehicle: "amber", ewPedWalk: false, nsPedWalk: false };
}

export function stepTrafficCyclePhase(elapsedMs: number): TrafficLightPhase {
  const totalMs = TRAFFIC_LIGHT_CYCLE.reduce((s, c) => s + c.durationMs, 0);
  let cursor = ((Math.round(elapsedMs) % totalMs) + totalMs) % totalMs;
  for (const step of TRAFFIC_LIGHT_CYCLE) {
    if (cursor < step.durationMs) return step.phase;
    cursor -= step.durationMs;
  }
  return "ew_green";
}

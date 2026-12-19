import {
  CITY_HORIZONTAL_ROADS_Z,
  CITY_ISLAND_BOUNDS,
  CITY_LANDMARKS,
  CITY_STREET_LABELS,
  CITY_SUPERMARKET_LOTS,
  CITY_VERTICAL_ROADS_X,
  computeStoreBuildingFootprint,
  transformLocalBoxToWorld,
  type CityStoreSummary,
} from "@mashro3/shared";
import type { FurnitureKind, PlotSnapshot } from "@mashro3/shared/types";

export interface ShopMinimapBlueprint {
  gridSize: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  furniture: Array<{
    id: string;
    kind: FurnitureKind;
    x: number;
    z: number;
    w: number;
    d: number;
    rot: number;
  }>;
  decor: Array<{ x: number; z: number }>;
  customers: Array<{ x: number; z: number; isVip?: boolean }>;
  pcDesk: { x: number; z: number; w: number; d: number } | null;
}

export interface MinimapRenderState {
  mode: "street" | "shop";
  cameraMode: "first" | "third";
  player: { x: number; z: number; yaw: number };
  others: Array<{ x: number; z: number }>;
  npcs: Array<{ x: number; z: number }>;
  shopBlueprint?: ShopMinimapBlueprint;
}

interface Rect2D {
  x: number;
  z: number;
  w: number;
  d: number;
}

const STREET_BOUNDS = {
  minX: CITY_ISLAND_BOUNDS.minX - 2,
  maxX: CITY_ISLAND_BOUNDS.maxX + 2,
  minZ: CITY_ISLAND_BOUNDS.minZ - 2,
  maxZ: CITY_ISLAND_BOUNDS.maxZ + 2,
};
const FALLBACK_SHOP_BOUNDS = { minX: -7.6, maxX: 7.6, minZ: -18.6, maxZ: -5.4 };

const STREET_SLOTS: Array<Rect2D & { plotId: string }> = [
  { plotId: "p_002", x: -24.5, z: -8.5, w: 8.2, d: 7.2 },
  { plotId: "p_001", x: 24.5, z: -8.5, w: 8.2, d: 7.2 },
  { plotId: "p_015", x: 24.5, z: -17.5, w: 8.2, d: 7.2 },
  { plotId: "p_005", x: -25.0, z: 9.2, w: 8.2, d: 7.2 },
  { plotId: "p_013", x: -25.0, z: 18.2, w: 8.2, d: 7.2 },
  { plotId: "p_014", x: -34.5, z: 13.5, w: 8.2, d: 7.2 },
  { plotId: "p_003", x: 25.0, z: 9.2, w: 8.2, d: 7.2 },
  { plotId: "p_004", x: 25.0, z: 18.2, w: 8.2, d: 7.2 },
  { plotId: "p_016", x: 34.5, z: 13.5, w: 8.2, d: 7.2 },
  { plotId: "p_009", x: -25.0, z: 35.2, w: 8.2, d: 7.2 },
  { plotId: "p_010", x: -34.2, z: 35.2, w: 8.2, d: 7.2 },
  { plotId: "p_006", x: -8.6, z: 35.2, w: 8.2, d: 7.2 },
  { plotId: "p_007", x: 0.0, z: 35.2, w: 8.2, d: 7.2 },
  { plotId: "p_011", x: 8.6, z: 35.2, w: 8.2, d: 7.2 },
  { plotId: "p_008", x: 25.0, z: 35.2, w: 8.2, d: 7.2 },
  { plotId: "p_012", x: 34.2, z: 35.2, w: 8.2, d: 7.2 },
];

const COLORS = {
  panel: "#F6E8CF",
  panelEdge: "rgba(196,98,63,0.38)",
  road: "#CDB592",
  sidewalk: "#E9D7B9",
  hero: "#E8B04B",
  heroEdge: "#7A4816",
  empty: "#D9C5A5",
  rival: "#C85241",
  owned: "#62A999",
  npc: "rgba(92,62,36,0.5)",
  customer: "#2B9E8F",
  customerVip: "#E8B04B",
  other: "#2B7A78",
  player: "#E65F45",
};

function furniturePalette(kind: FurnitureKind): { fill: string; stroke: string } {
  if (kind === "counter_coral") return { fill: "#F07A5B", stroke: "#B5492E" };
  if (kind === "fridge_double") return { fill: "#7BC8D9", stroke: "#388598" };
  if (kind === "stand_produce" || kind === "dept_produce_scale") return { fill: "#69B87A", stroke: "#3D7E4C" };
  if (kind === "storage_rack") return { fill: "#D4A373", stroke: "#8C5E35" };
  if (kind.startsWith("dept_")) return { fill: "#E8B04B", stroke: "#996A18" };
  return { fill: "#7FBFB0", stroke: "#4E9484" };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders either the live dynamic Supermarket radar (scaled cleanly to the current
 * `gridSize` and synced from live `furniture`, `decor`, `customers`, and `players`)
 * or the neighborhood Street map.
 */
export function renderMinimapCanvas(
  canvas: HTMLCanvasElement,
  state: MinimapRenderState,
  opts: {
    big: boolean;
    plots: Record<string, PlotSnapshot>;
    myGroupId?: string;
    cityStores?: CityStoreSummary[];
    myStoreId?: string;
  },
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  const { big, plots } = opts;

  ctx.clearRect(0, 0, W, H);
  const r = big ? 22 : 16;
  roundRect(ctx, 0, 0, W, H, r);
  ctx.fillStyle = COLORS.panel;
  ctx.fill();

  const rawShopBounds = state.shopBlueprint?.bounds ?? FALLBACK_SHOP_BOUNDS;
  const shopFp = computeStoreBuildingFootprint(state.shopBlueprint?.gridSize || 10);
  const shopViewBounds = {
    minX: rawShopBounds.minX - 0.9,
    maxX: rawShopBounds.maxX + 0.9,
    minZ: shopFp.backroomMinZ - 0.7,
    maxZ: rawShopBounds.maxZ + 1.2,
  };
  const b = state.mode === "shop" ? shopViewBounds : STREET_BOUNDS;
  const pad = big ? 40 : 10;
  const scale = Math.min((W - pad * 2) / Math.max(1, b.maxX - b.minX), (H - pad * 2) / Math.max(1, b.maxZ - b.minZ));
  const ox = (W - (b.maxX - b.minX) * scale) / 2;
  const oy = (H - (b.maxZ - b.minZ) * scale) / 2;
  const tx = (x: number) => ox + (x - b.minX) * scale;
  const tz = (z: number) => oy + (z - b.minZ) * scale;

  const rect = (x: number, z: number, w: number, d: number, fill: string, stroke?: string, lw = 1) => {
    const px = tx(x - w / 2);
    const py = tz(z - d / 2);
    ctx.fillStyle = fill;
    ctx.fillRect(px, py, w * scale, d * scale);
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.strokeRect(px, py, w * scale, d * scale);
    }
  };

  if (state.mode === "street") {
    rect(0, CITY_ISLAND_BOUNDS.centerZ, CITY_ISLAND_BOUNDS.width, CITY_ISLAND_BOUNDS.depth, COLORS.sidewalk);
    for (const rz of CITY_HORIZONTAL_ROADS_Z) {
      rect(0, rz, CITY_ISLAND_BOUNDS.width - 3.6, 6.4, COLORS.road);
    }
    for (const rx of CITY_VERTICAL_ROADS_X) {
      rect(rx, CITY_ISLAND_BOUNDS.centerZ, 6.4, CITY_ISLAND_BOUNDS.depth - 3.6, COLORS.road);
    }

    // Neighborhood Landmarks (Warehouses, Residentials, Parks, Cafe/Bakery/Pharmacy)
    for (const lm of CITY_LANDMARKS) {
      if (lm.kind === "plaza") {
        rect(lm.x, lm.z, lm.w, lm.d, "#465b58");
        ctx.beginPath();
        ctx.arc(tx(lm.x), tz(lm.z), 4.1 * scale, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(86,185,200,0.68)";
        ctx.fill();
        ctx.strokeStyle = "rgba(242,228,203,0.65)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (lm.kind === "park") {
        rect(lm.x, lm.z, lm.w, lm.d, "#7EC088", "#4F8F5A", 1.5);
      } else if (lm.kind === "warehouse_depot") {
        rect(lm.x, lm.z, lm.w, lm.d, "#D9C2A0", "#1F4B4F", 1.2);
      } else if (lm.kind === "residential") {
        rect(lm.x, lm.z, lm.w, lm.d, "#E7CFAF", "rgba(140,86,44,0.45)", 1);
      } else {
        rect(lm.x, lm.z, lm.w * 0.78, lm.d * 0.78, "#DFC3A1", "rgba(140,86,44,0.4)", 1);
      }
      if (big) {
        ctx.fillStyle = lm.kind === "plaza" ? "#FFF6DF" : "#2E251A";
        ctx.font = "800 10px Cairo, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`${lm.emoji} ${lm.labelAr}`, tx(lm.x), tz(lm.z) + 3);
      }
    }

    // Existing inner district blocks
    rect(33.2, -10.5, 11.4, 8.4, "#185c5e", COLORS.heroEdge, 1.5);
    for (const slot of STREET_SLOTS) {
      if (CITY_SUPERMARKET_LOTS.some((l) => l.plotId === slot.plotId)) continue;
      const p = plots[slot.plotId];
      const isEmpty = !p || p.businessType === "empty";
      const isRival = Boolean(p?.isRival);
      const fill = isEmpty ? COLORS.empty : isRival ? COLORS.rival : COLORS.owned;
      rect(slot.x, slot.z, slot.w, slot.d, fill, "rgba(0,0,0,0.25)", 1);
    }

    // 4 Pre-designated Competitive & Co-op Supermarket Lots (color-coded pins + backroom footprint!)
    const stores = opts.cityStores || [];
    for (const lot of CITY_SUPERMARKET_LOTS) {
      const store = stores.find((st) => st.lotId === lot.id);
      const lotFp = computeStoreBuildingFootprint(store?.gridSize || 10);
      const isMine = Boolean(store && (store.storeId === opts.myStoreId || (!opts.myStoreId && lot.id === "lot_A")));
      const fill = isMine ? COLORS.hero : store ? COLORS.owned : COLORS.empty;
      const edge = isMine ? COLORS.heroEdge : store ? "#1F4B4F" : "rgba(60,40,20,0.45)";

      const bodyW = transformLocalBoxToWorld(
        {
          minX: lotFp.floorBounds.minX - 0.25,
          maxX: lotFp.floorBounds.maxX + 0.25,
          minZ: lotFp.floorBounds.minZ - 0.24,
          maxZ: lotFp.frontWallZ,
        },
        lot,
      );
      rect((bodyW.minX + bodyW.maxX) * 0.5, (bodyW.minZ + bodyW.maxZ) * 0.5, bodyW.maxX - bodyW.minX, bodyW.maxZ - bodyW.minZ, fill, edge, isMine ? 2.4 : 1.5);

      const storW = transformLocalBoxToWorld(
        {
          minX: lotFp.backroomMinX,
          maxX: lotFp.backroomMaxX,
          minZ: lotFp.backroomMinZ,
          maxZ: lotFp.backroomMaxZ,
        },
        lot,
      );
      rect((storW.minX + storW.maxX) * 0.5, (storW.minZ + storW.maxZ) * 0.5, storW.maxX - storW.minX, storW.maxZ - storW.minZ, "#E6D2B2", edge, 1.1);

      ctx.beginPath();
      ctx.arc(tx(lot.buildingX), tz(lot.buildingZ), big ? 6.5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = isMine ? "#FFF6DF" : lot.accentHex;
      ctx.fill();
      ctx.strokeStyle = "#1F4B4F";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      if (big) {
        ctx.fillStyle = "#1F4B4F";
        ctx.font = "900 12px Cairo, sans-serif";
        ctx.textAlign = "center";
        const label = store
          ? `🛒 ${store.shopName.slice(0, 14)} (⭐${store.starRating.toFixed(1)})`
          : `🏷️ ${lot.shortLabelAr} (متاح)`;
        ctx.fillText(label, tx(lot.buildingX), tz(lot.buildingZ) - 10);
      }
    }

    if (big) {
      ctx.fillStyle = "rgba(31,75,79,0.75)";
      ctx.font = "800 10px Cairo, sans-serif";
      ctx.textAlign = "center";
      for (const sl of CITY_STREET_LABELS) {
        if (sl.orientation === "h") {
          ctx.fillText(sl.nameAr, tx(sl.x), tz(sl.z) + 3);
        }
      }
    }

    for (const n of state.npcs) {
      ctx.beginPath();
      ctx.arc(tx(n.x), tz(n.z), big ? 4 : 2.2, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.npc;
      ctx.fill();
    }
  } else {
    // Dynamic live store floor + spacious backroom fitted to current expanded grid bounds
    const fb = rawShopBounds;
    const floorCx = (fb.minX + fb.maxX) * 0.5;
    const floorCz = (fb.minZ + fb.maxZ) * 0.5;
    const floorW = fb.maxX - fb.minX;
    const floorD = fb.maxZ - fb.minZ;
    rect(shopFp.backroomCenterX, shopFp.backroomCenterZ, shopFp.backroomWidth, shopFp.backroomDepth, "#EFE2CA", "#C4623F", 1.5);
    rect(floorCx, floorCz, floorW, floorD, "#FFF9EE", "#C4623F", 2);

    // Subtle interior grid lines when full map is open
    if (big && state.shopBlueprint?.gridSize) {
      ctx.save();
      ctx.strokeStyle = "rgba(196, 98, 63, 0.12)";
      ctx.lineWidth = 1;
      const n = state.shopBlueprint.gridSize;
      for (let i = 1; i < n; i++) {
        const gx = fb.minX + (floorW * i) / n;
        ctx.beginPath();
        ctx.moveTo(tx(gx), tz(fb.minZ));
        ctx.lineTo(tx(gx), tz(fb.maxZ));
        ctx.stroke();

        const gz = fb.minZ + (floorD * i) / n;
        ctx.beginPath();
        ctx.moveTo(tx(fb.minX), tz(gz));
        ctx.lineTo(tx(fb.maxX), tz(gz));
        ctx.stroke();
      }
      ctx.restore();
    }

    // Live entrance door gap centered on front wall (fb.maxZ)
    ctx.fillStyle = "#E8B04B";
    ctx.fillRect(tx(-1.6), tz(fb.maxZ) - 2, 3.2 * scale, Math.max(3, 0.55 * scale));

    // PC Desk (if present)
    const pc = state.shopBlueprint?.pcDesk;
    if (pc) {
      rect(pc.x, pc.z, pc.w, pc.d, "#9B89B3", "#5D4B73", 1);
    }

    // Live furniture synced from Colyseus ShopRoom state (exact rotated w x d & live x,z)
    const items = state.shopBlueprint?.furniture ?? [];
    for (const f of items) {
      const pal = furniturePalette(f.kind);
      rect(f.x, f.z, Math.max(0.55, f.w), Math.max(0.55, f.d), pal.fill, pal.stroke, big ? 1.5 : 1);
    }

    // Live placed decor props
    const decor = state.shopBlueprint?.decor ?? [];
    for (const d of decor) {
      ctx.beginPath();
      ctx.arc(tx(d.x), tz(d.z), big ? 4.2 : 2.1, 0, Math.PI * 2);
      ctx.fillStyle = "#E8B04B";
      ctx.fill();
      ctx.strokeStyle = "#7A4816";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Live simulated customers inside the shop
    const customers = state.shopBlueprint?.customers ?? [];
    for (const c of customers) {
      ctx.beginPath();
      ctx.arc(tx(c.x), tz(c.z), big ? 5.2 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = c.isVip ? COLORS.customerVip : COLORS.customer;
      ctx.fill();
    }

    ctx.fillStyle = "#6A3D20";
    ctx.font = `800 ${big ? 17 : 8.5}px Cairo, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("🚪 المدخل", tx(0), tz(fb.maxZ) + (big ? 22 : 9));
  }

  // Connected teammates
  for (const o of state.others) {
    ctx.beginPath();
    ctx.arc(tx(o.x), tz(o.z), big ? 7 : 3.4, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.other;
    ctx.fill();
    ctx.strokeStyle = COLORS.panel;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Player directional arrow
  const px = tx(state.player.x);
  const py = tz(state.player.z);
  const a = state.player.yaw;
  const size = big ? 15 : 7.5;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(Math.atan2(-Math.sin(a), -Math.cos(a)) + Math.PI / 2);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.72, size * 0.72);
  ctx.lineTo(0, size * 0.34);
  ctx.lineTo(-size * 0.72, size * 0.72);
  ctx.closePath();
  ctx.fillStyle = COLORS.player;
  ctx.fill();
  ctx.strokeStyle = "#FFF6DF";
  ctx.lineWidth = big ? 2.5 : 1.6;
  ctx.stroke();
  ctx.restore();

  roundRect(ctx, 0.5, 0.5, W - 1, H - 1, r);
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
}

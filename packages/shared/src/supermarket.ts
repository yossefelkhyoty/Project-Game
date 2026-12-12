import { clamp, safeInt } from "./economy";
import type { FurnitureKind, MarketProductDef, PlacedFurnitureRecord } from "./types";

export const MARKET_PRODUCTS: MarketProductDef[] = [
  {
    id: "milk",
    labelAr: "لبن طازج",
    emoji: "🥛",
    category: "fridge",
    wholesaleCost: 16,
    recommendedPrice: 26,
    boxCapacity: 12,
    colorHex: "#42a5f5",
  },
  {
    id: "bread",
    labelAr: "عيش وباتيه",
    emoji: "🥐",
    category: "shelf",
    wholesaleCost: 12,
    recommendedPrice: 22,
    boxCapacity: 12,
    colorHex: "#eab049",
  },
  {
    id: "chips",
    labelAr: "شيبسي عائلي",
    emoji: "🍿",
    category: "shelf",
    wholesaleCost: 14,
    recommendedPrice: 25,
    boxCapacity: 12,
    colorHex: "#ef5350",
  },
  {
    id: "soda",
    labelAr: "مشروب غازي",
    emoji: "🥫",
    category: "fridge",
    wholesaleCost: 15,
    recommendedPrice: 24,
    boxCapacity: 12,
    colorHex: "#e53935",
  },
  {
    id: "rice",
    labelAr: "أرز مصري",
    emoji: "🍚",
    category: "shelf",
    wholesaleCost: 24,
    recommendedPrice: 38,
    boxCapacity: 10,
    colorHex: "#f5eedc",
  },
  {
    id: "coffee",
    labelAr: "قهوة تركي",
    emoji: "☕",
    category: "shelf",
    wholesaleCost: 30,
    recommendedPrice: 48,
    boxCapacity: 10,
    colorHex: "#7b4b2a",
  },
  {
    id: "snacks",
    labelAr: "شوكولاتة وبسكوت",
    emoji: "🍫",
    category: "shelf",
    wholesaleCost: 18,
    recommendedPrice: 30,
    boxCapacity: 12,
    colorHex: "#8d5524",
  },
  {
    id: "cleaning",
    labelAr: "منظفات بيت",
    emoji: "🧴",
    category: "shelf",
    wholesaleCost: 28,
    recommendedPrice: 44,
    boxCapacity: 8,
    colorHex: "#4db6ac",
  },
];

export const MARKET_PRODUCT_MAP: Record<string, MarketProductDef> = Object.fromEntries(
  MARKET_PRODUCTS.map((p) => [p.id, p]),
);

export interface FurnitureCatalogItem {
  id: FurnitureKind | "security_camera" | "ai_cashier";
  titleAr: string;
  emoji: string;
  cost: number;
  descAr: string;
  slotCapacity: number;
}

export const SHOP_FURNITURE_CATALOG: FurnitureCatalogItem[] = [
  {
    id: "shelf_mint",
    titleAr: "رف جندولا نعناعي",
    emoji: "🗄️",
    cost: 450,
    descAr: "رف مزدوج يساع منتجين (12 قطعة لكل خانة).",
    slotCapacity: 12,
  },
  {
    id: "fridge_double",
    titleAr: "ثلاجة مشروبات زجاج",
    emoji: "🧊",
    cost: 750,
    descAr: "مطلوبة للألبان والمشروبات الساقعة.",
    slotCapacity: 12,
  },
  {
    id: "counter_coral",
    titleAr: "كاونتر كاشير إضافي",
    emoji: "🧾",
    cost: 900,
    descAr: "بيفتح طابور دفع تاني لتقليل زحمة الكاشير.",
    slotCapacity: 0,
  },
  {
    id: "storage_rack",
    titleAr: "ستاند مخزن خلفي",
    emoji: "📦",
    cost: 350,
    descAr: "تخزين كراتين إضافية للرص السريع وقت الذروة.",
    slotCapacity: 24,
  },
  {
    id: "security_camera",
    titleAr: "كاميرا مراقبة",
    emoji: "📹",
    cost: 400,
    descAr: "تمنع الحرامية تلقائيًا وتحمي أرباحك.",
    slotCapacity: 0,
  },
  {
    id: "ai_cashier",
    titleAr: "تعيين كاشير آلي (NPC)",
    emoji: "🤖",
    cost: 650,
    descAr: "يساعد في الكاشير لو الفريق مشغول (أبطأ من اللاعب وبدون بقشيش).",
    slotCapacity: 0,
  },
];

export const SHOP_EXPANSIONS = [
  { tier: 1, gridSize: 10, labelAr: "مساحة 10×10 (الأساسية)", cost: 0 },
  { tier: 2, gridSize: 16, labelAr: "توسعة 16×16 (متوسط)", cost: 1600 },
  { tier: 3, gridSize: 24, labelAr: "توسعة 24×24 (هايبر ماركت)", cost: 3200 },
] as const;

export function getGridSizeForTier(tier: number): number {
  const found = SHOP_EXPANSIONS.find((e) => e.tier === tier);
  return found ? found.gridSize : 10;
}

export function createStarterFurniture(): PlacedFurnitureRecord[] {
  return [
    {
      id: "furn_counter_1",
      kind: "counter_coral",
      gx: 2,
      gz: 7,
      rot: 0,
      productA: "",
      countA: 0,
      productB: "",
      countB: 0,
    },
    {
      id: "furn_shelf_1",
      kind: "shelf_mint",
      gx: 6,
      gz: 5,
      rot: 0,
      productA: "bread",
      countA: 8,
      productB: "chips",
      countB: 8,
    },
    {
      id: "furn_shelf_2",
      kind: "shelf_mint",
      gx: 6,
      gz: 3,
      rot: 0,
      productA: "coffee",
      countA: 6,
      productB: "snacks",
      countB: 8,
    },
    {
      id: "furn_fridge_1",
      kind: "fridge_double",
      gx: 8,
      gz: 3,
      rot: 3,
      productA: "milk",
      countA: 8,
      productB: "soda",
      countB: 8,
    },
    {
      id: "furn_rack_1",
      kind: "storage_rack",
      gx: 1,
      gz: 1,
      rot: 0,
      productA: "rice",
      countA: 10,
      productB: "cleaning",
      countB: 6,
    },
  ];
}

export function evaluatePriceSentiment(
  retailPrice: number,
  marketPrice: number,
): { ratio: number; sentiment: "cheap" | "fair" | "overpriced"; conversionFactor: number } {
  const safeRetail = clamp(retailPrice, 1, 5000);
  const safeMarket = Math.max(1, marketPrice);
  const ratio = safeRetail / safeMarket;

  if (ratio <= 0.92) {
    return { ratio, sentiment: "cheap", conversionFactor: 1.18 };
  }
  if (ratio <= 1.2) {
    return { ratio, sentiment: "fair", conversionFactor: 1.0 };
  }
  // Overpriced steeply reduces conversion
  const penalty = clamp(1.0 - (ratio - 1.2) * 0.9, 0.2, 0.95);
  return { ratio, sentiment: "overpriced", conversionFactor: penalty };
}

export function calcWholesaleBoxCost(productId: string, boxes: number): number {
  const prod = MARKET_PRODUCT_MAP[productId];
  if (!prod) return 0;
  const safeBoxes = safeInt(boxes, 1, 20);
  return prod.wholesaleCost * prod.boxCapacity * safeBoxes;
}

export function pickCashTendered(totalDue: number): number {
  const safeTotal = safeInt(totalDue, 1, 50_000);
  const bills = [20, 50, 100, 200, 500, 1000];
  for (const b of bills) {
    if (b >= safeTotal) return b;
  }
  return Math.ceil(safeTotal / 50) * 50;
}

export function validateCashChange(totalDue: number, cashTendered: number, changeGiven: number): boolean {
  const expected = Math.max(0, Math.round(cashTendered - totalDue));
  return Math.round(changeGiven) === expected;
}

export function validateCardAmount(totalDue: number, enteredAmount: number): boolean {
  return Math.round(enteredAmount) === Math.round(totalDue);
}

/**
 * Validates whether placing furniture at (gx, gz) fits within the grid,
 * avoids the front entrance doorway, and doesn't overlap existing furniture.
 */
export function isValidGridPlacement(
  furniture: PlacedFurnitureRecord[],
  gridSize: number,
  gx: number,
  gz: number,
  excludeId?: string,
): boolean {
  if (gx < 0 || gz < 0 || gx >= gridSize || gz >= gridSize) return false;
  // Keep front entrance clear (center bottom row)
  const doorX = Math.floor(gridSize / 2);
  if (gz >= gridSize - 2 && Math.abs(gx - doorX) <= 1) return false;

  for (const f of furniture) {
    if (excludeId && f.id === excludeId) continue;
    if (f.gx === gx && f.gz === gz) return false;
  }
  return true;
}

/**
 * A* Grid Pathfinding for customer AI routing inside the supermarket.
 */
export function findGridPath(
  gridSize: number,
  blocked: Set<string>,
  start: { x: number; z: number },
  goal: { x: number; z: number },
): Array<{ x: number; z: number }> {
  const key = (x: number, z: number) => `${x},${z}`;
  const sx = clamp(Math.round(start.x), 0, gridSize - 1);
  const sz = clamp(Math.round(start.z), 0, gridSize - 1);
  const gx = clamp(Math.round(goal.x), 0, gridSize - 1);
  const gz = clamp(Math.round(goal.z), 0, gridSize - 1);

  if (sx === gx && sz === gz) return [{ x: gx, z: gz }];

  const open: Array<{ x: number; z: number; g: number; f: number }> = [
    { x: sx, z: sz, g: 0, f: Math.abs(gx - sx) + Math.abs(gz - sz) },
  ];
  const cameFrom = new Map<string, { x: number; z: number }>();
  const gScore = new Map<string, number>([[key(sx, sz), 0]]);
  const closed = new Set<string>();
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let iterations = 0;
  while (open.length > 0 && iterations++ < 600) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift()!;
    const ck = key(cur.x, cur.z);
    if (cur.x === gx && cur.z === gz) {
      const path: Array<{ x: number; z: number }> = [];
      let trace: { x: number; z: number } | undefined = { x: gx, z: gz };
      while (trace && !(trace.x === sx && trace.z === sz)) {
        path.unshift(trace);
        trace = cameFrom.get(key(trace.x, trace.z));
      }
      return path;
    }
    closed.add(ck);

    for (const [dx, dz] of dirs) {
      const nx = cur.x + dx;
      const nz = cur.z + dz;
      if (nx < 0 || nz < 0 || nx >= gridSize || nz >= gridSize) continue;
      const nk = key(nx, nz);
      if (closed.has(nk)) continue;
      if (blocked.has(nk) && !(nx === gx && nz === gz)) continue;

      const tentativeG = cur.g + 1;
      const prevG = gScore.get(nk);
      if (prevG === undefined || tentativeG < prevG) {
        cameFrom.set(nk, { x: cur.x, z: cur.z });
        gScore.set(nk, tentativeG);
        const h = Math.abs(gx - nx) + Math.abs(gz - nz);
        const existing = open.find((n) => n.x === nx && n.z === nz);
        if (existing) {
          existing.g = tentativeG;
          existing.f = tentativeG + h;
        } else {
          open.push({ x: nx, z: nz, g: tentativeG, f: tentativeG + h });
        }
      }
    }
  }

  return [];
}

export interface FloorThemeDef {
  id: string;
  titleAr: string;
  emoji: string;
  colorA: string;
  colorB: string;
  pattern: "checker" | "parquet" | "ceramic" | "marble" | "mosaic";
  cost: number;
  ambienceBonus: number;
}

export interface WallThemeDef {
  id: string;
  titleAr: string;
  emoji: string;
  wallHex: string;
  trimHex: string;
  cost: number;
  ambienceBonus: number;
}

export interface DecorPropDef {
  id: string;
  titleAr: string;
  emoji: string;
  cost: number;
  ambienceBonus: number;
  descAr: string;
}

export const FLOOR_THEMES: FloorThemeDef[] = [
  { id: "terracotta_cream", titleAr: "بلاط كريمة وتيراكوتا", emoji: "🟫", colorA: "#F4E8D2", colorB: "#D6825E", pattern: "checker", cost: 0, ambienceBonus: 4 },
  { id: "wood_parquet", titleAr: "باركيه خشبي دافئ", emoji: "🪵", colorA: "#D7A36E", colorB: "#BD844D", pattern: "parquet", cost: 420, ambienceBonus: 12 },
  { id: "mint_ceramic", titleAr: "سيراميك نعناعي عصري", emoji: "🟩", colorA: "#E7F5F2", colorB: "#7FBFB0", pattern: "ceramic", cost: 520, ambienceBonus: 15 },
  { id: "luxury_marble", titleAr: "رخام فاخر", emoji: "⬜", colorA: "#FAF7F2", colorB: "#D8D3CA", pattern: "marble", cost: 880, ambienceBonus: 22 },
  { id: "egyptian_mosaic", titleAr: "فسيفساء مصري أصيل", emoji: "🕌", colorA: "#F2E4CB", colorB: "#1F4B4F", pattern: "mosaic", cost: 740, ambienceBonus: 20 },
];

export const WALL_THEMES: WallThemeDef[] = [
  { id: "pastel_cream", titleAr: "كريمي دافئ", emoji: "🍦", wallHex: "#F7EEDF", trimHex: "#D17954", cost: 0, ambienceBonus: 4 },
  { id: "warm_terracotta", titleAr: "تيراكوتا مصري", emoji: "🧱", wallHex: "#DF9270", trimHex: "#9C4729", cost: 340, ambienceBonus: 10 },
  { id: "cozy_mint", titleAr: "نعناعي هادئ", emoji: "🌿", wallHex: "#C5E7DF", trimHex: "#4E9484", cost: 410, ambienceBonus: 13 },
  { id: "deep_teal", titleAr: "بترولي فاخر", emoji: "🌊", wallHex: "#2F666B", trimHex: "#E8B04B", cost: 560, ambienceBonus: 17 },
  { id: "exposed_brick", titleAr: "طوب أحمر عصري", emoji: "🏛️", wallHex: "#C87358", trimHex: "#4B352A", cost: 640, ambienceBonus: 19 },
];

export const DECOR_PROPS_CATALOG: DecorPropDef[] = [
  { id: "potted_plant", titleAr: "نباتات زينة داخلية", emoji: "🪴", cost: 220, ambienceBonus: 8, descAr: "أصص زرع طبيعية تعطي راحة للزباين." },
  { id: "neon_open_sign", titleAr: "لافتة نيون مضيئة", emoji: "✨", cost: 320, ambienceBonus: 10, descAr: "لافتة ترحيب نيون بتزود الجاذبية." },
  { id: "fairy_lights", titleAr: "إضاءة زينة دافئة", emoji: "💡", cost: 290, ambienceBonus: 9, descAr: "حبل أنوار دافئ فوق الممرات." },
  { id: "pendant_lamps", titleAr: "نجف إضاءة مودرن", emoji: "🛋️", cost: 450, ambienceBonus: 14, descAr: "إضاءة احترافية للمنتجات." },
  { id: "wall_poster", titleAr: "بوسترات عروض الحي", emoji: "🖼️", cost: 180, ambienceBonus: 6, descAr: "لوحات دعائية أنيقة على الحوائط." },
];

export function calcAmbienceScore(
  floorThemeId: string,
  wallThemeId: string,
  ownedDecorIds: string[],
  cleanliness = 85,
): number {
  const fl = FLOOR_THEMES.find((f) => f.id === floorThemeId) ?? FLOOR_THEMES[0];
  const wl = WALL_THEMES.find((w) => w.id === wallThemeId) ?? WALL_THEMES[0];
  const decorSum = ownedDecorIds.reduce((sum, id) => {
    const d = DECOR_PROPS_CATALOG.find((x) => x.id === id);
    return sum + (d ? d.ambienceBonus : 0);
  }, 0);
  const cleanPart = Math.round(clamp(cleanliness, 0, 100) * 0.25);
  return Math.round(clamp(15 + fl.ambienceBonus + wl.ambienceBonus + decorSum + cleanPart, 0, 100));
}

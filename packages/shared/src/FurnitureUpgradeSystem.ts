import type { FurnitureKind } from "./types";

export type UpgradeableFurnitureKind = "shelf_mint" | "fridge_double" | "stand_produce";
export type FurnitureTier = 1 | 2 | 3;

export const MAX_UNITS_PER_FURNITURE_SLOT = 12;

export interface FurnitureTierSpec {
  kind: UpgradeableFurnitureKind;
  tier: FurnitureTier;
  titleAr: string;
  shortLabelAr: string;
  descAr: string;
  slotCount: number;
  slotCapacity: number;
  dims: { w: number; d: number; h: number };
  upgradeCost: number;
  requiredShopLevel: number;
  ambienceBonus: number;
  starBonusPct: number;
  visualBadgeAr: string;
}

export const UPGRADEABLE_FURNITURE_KINDS: UpgradeableFurnitureKind[] = [
  "shelf_mint",
  "fridge_double",
  "stand_produce",
];

export const FURNITURE_TIER_SPECS: Record<UpgradeableFurnitureKind, Record<FurnitureTier, FurnitureTierSpec>> = {
  shelf_mint: {
    1: {
      kind: "shelf_mint",
      tier: 1,
      titleAr: "رف خشب وتيراكوتا (4 أصناف)",
      shortLabelAr: "المستوى 1 · أساسي",
      descAr: "رف بقالة مدمج يساع 4 خانات لأصناف مختلفة (12 قطعة/خانة).",
      slotCount: 4,
      slotCapacity: MAX_UNITS_PER_FURNITURE_SLOT,
      dims: { w: 1.71, d: 0.96, h: 1.65 },
      upgradeCost: 0,
      requiredShopLevel: 1,
      ambienceBonus: 0,
      starBonusPct: 0,
      visualBadgeAr: "🪵 4 خانات",
    },
    2: {
      kind: "shelf_mint",
      tier: 2,
      titleAr: "رف نعناعي وكريمي (8 أصناف)",
      shortLabelAr: "المستوى 2 · موسّع",
      descAr: "جندولا 4 أدوار تضيف +4 خانات جديدة لأصناف مختلفة (8 خانات).",
      slotCount: 8,
      slotCapacity: MAX_UNITS_PER_FURNITURE_SLOT,
      dims: { w: 2.18, d: 1.0, h: 1.85 },
      upgradeCost: 750,
      requiredShopLevel: 2,
      ambienceBonus: 2,
      starBonusPct: 0,
      visualBadgeAr: "🌿 8 خانات",
    },
    3: {
      kind: "shelf_mint",
      tier: 3,
      titleAr: "رف مزدوج LED ذهبي (12 صنف)",
      shortLabelAr: "المستوى 3 · ديلوكس LED",
      descAr: "رف عرض فخم يضيف +4 خانات أخرى لـ 12 صنف مختلف + إضاءة LED ذهبية (+5% تقييم).",
      slotCount: 12,
      slotCapacity: MAX_UNITS_PER_FURNITURE_SLOT,
      dims: { w: 2.68, d: 1.08, h: 2.15 },
      upgradeCost: 1650,
      requiredShopLevel: 4,
      ambienceBonus: 5,
      starBonusPct: 5,
      visualBadgeAr: "✨ 12 خانة LED",
    },
  },
  fridge_double: {
    1: {
      kind: "fridge_double",
      tier: 1,
      titleAr: "ثلاجة باب واحد (4 أصناف)",
      shortLabelAr: "المستوى 1 · باب واحد",
      descAr: "ثلاجة عرض مدمجة بباب واحد تساع 4 خانات مشروبات وألبان.",
      slotCount: 4,
      slotCapacity: MAX_UNITS_PER_FURNITURE_SLOT,
      dims: { w: 1.18, d: 0.84, h: 1.94 },
      upgradeCost: 0,
      requiredShopLevel: 1,
      ambienceBonus: 0,
      starBonusPct: 0,
      visualBadgeAr: "🧊 4 خانات",
    },
    2: {
      kind: "fridge_double",
      tier: 2,
      titleAr: "ثلاجة بابين (8 أصناف)",
      shortLabelAr: "المستوى 2 · بابين",
      descAr: "ثلاجة مبردة ببابين تضيف +4 خانات جديدة لمشروبات متنوعة (8 خانات).",
      slotCount: 8,
      slotCapacity: MAX_UNITS_PER_FURNITURE_SLOT,
      dims: { w: 1.66, d: 0.86, h: 2.04 },
      upgradeCost: 1100,
      requiredShopLevel: 2,
      ambienceBonus: 2,
      starBonusPct: 0,
      visualBadgeAr: "🚪 8 خانات",
    },
    3: {
      kind: "fridge_double",
      tier: 3,
      titleAr: "ثلاجة بانوراما 3 أبواب (12 صنف)",
      shortLabelAr: "المستوى 3 · 3 أبواب بانوراما",
      descAr: "ثلاجة بانوراما بـ 3 أبواب تساع 12 صنف مبرد مختلف + إضاءة ذهبية (+5% تقييم).",
      slotCount: 12,
      slotCapacity: MAX_UNITS_PER_FURNITURE_SLOT,
      dims: { w: 2.38, d: 0.9, h: 2.16 },
      upgradeCost: 2200,
      requiredShopLevel: 4,
      ambienceBonus: 5,
      starBonusPct: 5,
      visualBadgeAr: "👑 12 خانة",
    },
  },
  stand_produce: {
    1: {
      kind: "stand_produce",
      tier: 1,
      titleAr: "صندوق خضار خشبي (صنفين)",
      shortLabelAr: "المستوى 1 · صندوق خشبي",
      descAr: "صندوق خضار وفواكه مدمج يساع خانتين لصنفين طازجين.",
      slotCount: 2,
      slotCapacity: MAX_UNITS_PER_FURNITURE_SLOT,
      dims: { w: 1.24, d: 0.84, h: 0.95 },
      upgradeCost: 0,
      requiredShopLevel: 1,
      ambienceBonus: 0,
      starBonusPct: 0,
      visualBadgeAr: "🧺 خانتان",
    },
    2: {
      kind: "stand_produce",
      tier: 2,
      titleAr: "ستاند تيراكوتا دورين (6 أصناف)",
      shortLabelAr: "المستوى 2 · ستاند وميزان",
      descAr: "ستاند عرض مزدوج بميزان يضيف +4 خانات جديدة (6 أصناف خضار وفواكه).",
      slotCount: 6,
      slotCapacity: MAX_UNITS_PER_FURNITURE_SLOT,
      dims: { w: 1.64, d: 0.96, h: 1.48 },
      upgradeCost: 850,
      requiredShopLevel: 2,
      ambienceBonus: 2,
      starBonusPct: 0,
      visualBadgeAr: "⚖️ 6 خانات",
    },
    3: {
      kind: "stand_produce",
      tier: 3,
      titleAr: "جزيرة سوق بمظلة (9 أصناف)",
      shortLabelAr: "المستوى 3 · جزيرة سوق L",
      descAr: "جزيرة خضار حرف L بمظلة وميزان رقمي تساع 9 أصناف مختلفة (+5% تقييم).",
      slotCount: 9,
      slotCapacity: MAX_UNITS_PER_FURNITURE_SLOT,
      dims: { w: 2.36, d: 1.38, h: 2.24 },
      upgradeCost: 1850,
      requiredShopLevel: 4,
      ambienceBonus: 5,
      starBonusPct: 5,
      visualBadgeAr: "⛱️ 9 خانات",
    },
  },
};

export function isUpgradeableFurnitureKind(kind: string): kind is UpgradeableFurnitureKind {
  return kind === "shelf_mint" || kind === "fridge_double" || kind === "stand_produce";
}

export function normalizeFurnitureTier(tier?: number): FurnitureTier {
  const n = Math.round(Number(tier) || 1);
  if (n >= 3) return 3;
  if (n === 2) return 2;
  return 1;
}

export function getFurnitureTierSpec(kind: FurnitureKind | string, tier?: number): FurnitureTierSpec | null {
  if (!isUpgradeableFurnitureKind(kind)) return null;
  const t = normalizeFurnitureTier(tier);
  return FURNITURE_TIER_SPECS[kind][t];
}

export function getNextFurnitureTierSpec(
  kind: FurnitureKind | string,
  currentTier?: number,
): FurnitureTierSpec | null {
  if (!isUpgradeableFurnitureKind(kind)) return null;
  const t = normalizeFurnitureTier(currentTier);
  if (t >= 3) return null;
  return FURNITURE_TIER_SPECS[kind][(t + 1) as FurnitureTier];
}

export function getFurnitureTierSlotCapacity(kind: FurnitureKind | string, tier?: number): number {
  const spec = getFurnitureTierSpec(kind, tier);
  if (spec) return spec.slotCapacity;
  return kind === "storage_rack" ? 24 : MAX_UNITS_PER_FURNITURE_SLOT;
}

export function getFurnitureTierSlotCount(kind: FurnitureKind | string, tier?: number): number {
  const spec = getFurnitureTierSpec(kind, tier);
  if (spec) return spec.slotCount;
  if (
    kind.startsWith("dept_") ||
    kind === "ice_cream_freezer" ||
    kind === "bakery_rack" ||
    kind === "coffee_station"
  ) {
    return 4;
  }
  return 0;
}

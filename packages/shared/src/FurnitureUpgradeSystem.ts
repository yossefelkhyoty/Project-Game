import type { FurnitureKind } from "./types";

export type UpgradeableFurnitureKind = "shelf_mint" | "fridge_double" | "stand_produce";
export type FurnitureTier = 1 | 2 | 3;

export interface FurnitureTierSpec {
  kind: UpgradeableFurnitureKind;
  tier: FurnitureTier;
  titleAr: string;
  shortLabelAr: string;
  descAr: string;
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
      titleAr: "رف خشب وتيراكوتا (3 أدوار)",
      shortLabelAr: "المستوى 1 · أساسي",
      descAr: "رف بقالة مدمج (3 أدوار) يساع 12 قطعة لكل خانة.",
      slotCapacity: 12,
      dims: { w: 1.71, d: 0.96, h: 1.65 },
      upgradeCost: 0,
      requiredShopLevel: 1,
      ambienceBonus: 0,
      starBonusPct: 0,
      visualBadgeAr: "🪵 خشب وتيراكوتا",
    },
    2: {
      kind: "shelf_mint",
      tier: 2,
      titleAr: "رف نعناعي وكريمي (4 أدوار)",
      shortLabelAr: "المستوى 2 · موسّع",
      descAr: "جندولا أوسع (4 أدوار) تضاعف السعة إلى 24 قطعة لكل خانة.",
      slotCapacity: 24,
      dims: { w: 2.18, d: 1.0, h: 1.85 },
      upgradeCost: 750,
      requiredShopLevel: 2,
      ambienceBonus: 2,
      starBonusPct: 0,
      visualBadgeAr: "🌿 نعناعي عريض",
    },
    3: {
      kind: "shelf_mint",
      tier: 3,
      titleAr: "رف مزدوج LED ذهبي (5 أدوار)",
      shortLabelAr: "المستوى 3 · ديلوكس LED",
      descAr: "رف عرض ضخم 5 أدوار بإضاءة LED ذهبية علوية (+5% تقييم وديكور).",
      slotCapacity: 40,
      dims: { w: 2.68, d: 1.08, h: 2.15 },
      upgradeCost: 1650,
      requiredShopLevel: 4,
      ambienceBonus: 5,
      starBonusPct: 5,
      visualBadgeAr: "✨ تيل وذهبي LED",
    },
  },
  fridge_double: {
    1: {
      kind: "fridge_double",
      tier: 1,
      titleAr: "ثلاجة باب واحد (كريمي ونعناعي)",
      shortLabelAr: "المستوى 1 · باب واحد",
      descAr: "ثلاجة عرض مدمجة بباب زجاجي واحد (12 قطعة/خانة).",
      slotCapacity: 12,
      dims: { w: 1.18, d: 0.84, h: 1.94 },
      upgradeCost: 0,
      requiredShopLevel: 1,
      ambienceBonus: 0,
      starBonusPct: 0,
      visualBadgeAr: "🧊 باب واحد",
    },
    2: {
      kind: "fridge_double",
      tier: 2,
      titleAr: "ثلاجة بابين (نعناعي ومرجاني)",
      shortLabelAr: "المستوى 2 · بابين",
      descAr: "ثلاجة مبردة ببابين عريضين (24 قطعة/خانة — ضعف السعة!).",
      slotCapacity: 24,
      dims: { w: 1.66, d: 0.86, h: 2.04 },
      upgradeCost: 1100,
      requiredShopLevel: 2,
      ambienceBonus: 2,
      starBonusPct: 0,
      visualBadgeAr: "🚪 بابين نعناعي",
    },
    3: {
      kind: "fridge_double",
      tier: 3,
      titleAr: "ثلاجة بانوراما 3 أبواب (تيل وذهبي)",
      shortLabelAr: "المستوى 3 · 3 أبواب بانوراما",
      descAr: "ثلاجة عرض بانوراما فاخرة بـ 3 أبواب وإضاءة ذهبية (+5% تقييم وديكور).",
      slotCapacity: 40,
      dims: { w: 2.38, d: 0.9, h: 2.16 },
      upgradeCost: 2200,
      requiredShopLevel: 4,
      ambienceBonus: 5,
      starBonusPct: 5,
      visualBadgeAr: "👑 3 أبواب بانوراما",
    },
  },
  stand_produce: {
    1: {
      kind: "stand_produce",
      tier: 1,
      titleAr: "صندوق خضار خشبي (سبتين)",
      shortLabelAr: "المستوى 1 · صندوق خشبي",
      descAr: "صندوق خضار وفواكه مدمج بسبتين (12 قطعة لكل خانة).",
      slotCapacity: 12,
      dims: { w: 1.24, d: 0.84, h: 0.95 },
      upgradeCost: 0,
      requiredShopLevel: 1,
      ambienceBonus: 0,
      starBonusPct: 0,
      visualBadgeAr: "🧺 سبتين خشب",
    },
    2: {
      kind: "stand_produce",
      tier: 2,
      titleAr: "ستاند تيراكوتا دورين بميزان",
      shortLabelAr: "المستوى 2 · ستاند وميزان",
      descAr: "ستاند عرض مزدوج بميزان و6 صناديق طازجة (24 قطعة/خانة).",
      slotCapacity: 24,
      dims: { w: 1.64, d: 0.96, h: 1.48 },
      upgradeCost: 850,
      requiredShopLevel: 2,
      ambienceBonus: 2,
      starBonusPct: 0,
      visualBadgeAr: "⚖️ دورين + ميزان",
    },
    3: {
      kind: "stand_produce",
      tier: 3,
      titleAr: "جزيرة سوق بمظلة مخططة وميزان رقمي",
      shortLabelAr: "المستوى 3 · جزيرة سوق L",
      descAr: "جزيرة خضار حرف L بمظلة نعناعي وميزان رقمي (+5% تقييم وديكور).",
      slotCapacity: 40,
      dims: { w: 2.36, d: 1.38, h: 2.24 },
      upgradeCost: 1850,
      requiredShopLevel: 4,
      ambienceBonus: 5,
      starBonusPct: 5,
      visualBadgeAr: "⛱️ جزيرة بمظلة",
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
  return kind === "storage_rack" ? 24 : 12;
}

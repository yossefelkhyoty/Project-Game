/**
 * @mashro3/shared — Store 5-Star Rating, Dynamic Electricity Billing & Single-File Queue Helpers
 */

export interface StoreRatingBreakdown {
  starRating: number; // 1.0 to 5.0
  totalPercent: number; // 0 to 100
  decorScore: number; // 0..100 (weight 30%)
  layoutScore: number; // 0..100 (weight 25%)
  cleanlinessScore: number; // 0..100 (weight 25%)
  stockScore: number; // 0..100 (weight 20%)
  tipsAr: string[];
}

export interface CalcStoreRatingInput {
  decorCount: number;
  uniqueDecorKinds: number;
  floorThemeId: string;
  wallThemeId: string;
  gridTier: number;
  walkableTilesCount: number;
  totalTilesCount: number;
  crampedTilesCount: number;
  hasLightsOn: boolean;
  cleanliness: number; // 0..100
  floorEmptyBoxes: number;
  activeSpills: number;
  stockedProductIds: string[];
  stockedCategoriesCount: number;
  unlockedDepartmentCount: number;
  deluxeFurnitureCount?: number;
  specialtyAppealBonus?: number;
}

export function calcStoreStarRating(input: CalcStoreRatingInput): StoreRatingBreakdown {
  // 1. Decor & Theme Variety (30%)
  let decorScore = Math.min(60, input.decorCount * 10 + input.uniqueDecorKinds * 8);
  if (input.floorThemeId && input.floorThemeId !== "terracotta_check") decorScore += 18;
  if (input.wallThemeId && input.wallThemeId !== "warm_cream") decorScore += 14;
  if (input.gridTier >= 2) decorScore += 8;
  if ((input.deluxeFurnitureCount ?? 0) > 0) {
    decorScore += Math.min(20, (input.deluxeFurnitureCount ?? 0) * 5);
  }
  if ((input.specialtyAppealBonus ?? 0) > 0) {
    decorScore += Math.min(15, Math.round(input.specialtyAppealBonus ?? 0));
  }
  decorScore = Math.max(10, Math.min(100, Math.round(decorScore)));

  // 2. Spatial Layout & Flow (25%)
  const walkableRatio = input.totalTilesCount > 0 ? input.walkableTilesCount / input.totalTilesCount : 0.6;
  let layoutScore = 68;
  if (walkableRatio >= 0.45 && walkableRatio <= 0.82) layoutScore += 22;
  else if (walkableRatio < 0.35) layoutScore -= 25;
  layoutScore -= Math.min(35, input.crampedTilesCount * 7);
  if (input.hasLightsOn) layoutScore += 10;
  else layoutScore -= 18;
  layoutScore = Math.max(10, Math.min(100, Math.round(layoutScore)));

  // 3. Cleanliness & Maintenance (25%)
  let cleanlinessScore = Math.max(0, Math.min(100, input.cleanliness));
  cleanlinessScore -= Math.min(35, input.floorEmptyBoxes * 12);
  cleanlinessScore -= Math.min(30, input.activeSpills * 15);
  cleanlinessScore = Math.max(5, Math.min(100, Math.round(cleanlinessScore)));

  // 4. Stock Diversity & Freshness (20%)
  let stockScore = Math.min(55, input.stockedProductIds.length * 7);
  stockScore += Math.min(30, input.stockedCategoriesCount * 8);
  stockScore += Math.min(15, input.unlockedDepartmentCount * 5);
  stockScore = Math.max(5, Math.min(100, Math.round(stockScore)));

  const totalPercent = Math.round(
    decorScore * 0.3 +
      layoutScore * 0.25 +
      cleanlinessScore * 0.25 +
      stockScore * 0.2,
  );
  const starRating = Math.round((1 + (totalPercent / 100) * 4) * 10) / 10;

  const tipsAr: string[] = [];
  if (decorScore < 70) {
    tipsAr.push("أضف نباتات، سجاد أو غيّر بلاط الأرضية والدهان من MarketOS (+30% للتقييم)");
  }
  if (input.crampedTilesCount > 1 || layoutScore < 70) {
    tipsAr.push("وسّع الممرات بين الرفوف واحرص على إنارة المحل (+25% للتقييم)");
  }
  if (input.floorEmptyBoxes > 0 || input.activeSpills > 0 || cleanlinessScore < 80) {
    tipsAr.push("ارمِ الكراتين الفارغة في الصندوق الخارجي ونظّف البقع (+25% للتقييم)");
  }
  if (stockScore < 70) {
    tipsAr.push("نوّع البضاعة على الرفوف وافتح أقسام طازجة أكثر (+20% للتقييم)");
  }
  if (tipsAr.length === 0) {
    tipsAr.push("تنسيق ممتاز! المحل في قمة جاهزيته لجذب أعلى الزبائن والبقشيش 🌟");
  }

  return {
    starRating: Math.max(1, Math.min(5, starRating)),
    totalPercent,
    decorScore,
    layoutScore,
    cleanlinessScore,
    stockScore,
    tipsAr,
  };
}

/** +12% traffic per star above 1.0 */
export function calcStarTrafficMultiplier(starRating: number): number {
  return Math.round((1 + Math.max(0, starRating - 1) * 0.12) * 100) / 100;
}

/** Bonus tip multiplier from 5-star rating */
export function calcStarTipBonusMultiplier(starRating: number): number {
  return Math.round((1 + Math.max(0, starRating - 1) * 0.1) * 100) / 100;
}

// ---------------------------------------------------------------------------
// Dynamic Shop Electricity Billing System
// ---------------------------------------------------------------------------

export const APPLIANCE_POWER_RATES = {
  lightsOpen: 15,
  fridgeLvl1: 25,
  fridgeLvl2: 40,
  fridgeLvl3: 60,
  acUnit: 35,
  bakeryOven: 30,
  coffeeSlushie: 30,
  securitySystem: 10,
} as const;

export interface ElectricityBreakdownInput {
  isOpen: boolean;
  nonEssentialPowerOn: boolean;
  fridgeCountByTier: { lvl1: number; lvl2: number; lvl3: number };
  acCount: number;
  hasBakeryOven: boolean;
  hasCoffeeSlushie: boolean;
  securityActive: boolean;
}

export interface ElectricityBreakdown {
  lightsCost: number;
  fridgesCost: number;
  acCost: number;
  departmentsCost: number;
  securityCost: number;
  totalShiftRate: number;
  lightsActive: boolean;
  acCoolingActive: boolean;
}

export function calcShiftElectricityRates(input: ElectricityBreakdownInput): ElectricityBreakdown {
  const lightsActive = input.isOpen && input.nonEssentialPowerOn;
  const acCoolingActive = input.acCount > 0 && input.nonEssentialPowerOn;

  const lightsCost = lightsActive ? APPLIANCE_POWER_RATES.lightsOpen : 0;
  const fridgesCost =
    input.fridgeCountByTier.lvl1 * APPLIANCE_POWER_RATES.fridgeLvl1 +
    input.fridgeCountByTier.lvl2 * APPLIANCE_POWER_RATES.fridgeLvl2 +
    input.fridgeCountByTier.lvl3 * APPLIANCE_POWER_RATES.fridgeLvl3;
  const acCost = acCoolingActive ? input.acCount * APPLIANCE_POWER_RATES.acUnit : 0;
  const departmentsCost =
    (input.hasBakeryOven ? APPLIANCE_POWER_RATES.bakeryOven : 0) +
    (input.hasCoffeeSlushie ? APPLIANCE_POWER_RATES.coffeeSlushie : 0);
  const securityCost = input.securityActive ? APPLIANCE_POWER_RATES.securitySystem : 0;

  return {
    lightsCost,
    fridgesCost,
    acCost,
    departmentsCost,
    securityCost,
    totalShiftRate: lightsCost + fridgesCost + acCost + departmentsCost + securityCost,
    lightsActive,
    acCoolingActive,
  };
}

// ---------------------------------------------------------------------------
// Single-File Checkout Queue Compaction Helper
// ---------------------------------------------------------------------------

export interface QueueMemberEntry {
  customerId: string;
  counterId: string;
  joinedOrder: number;
}

/**
 * Given all queued/checkout customers per counter ordered by arrival,
 * compacts indices cleanly into discrete single-file slots `[0, 1, 2, ...]`.
 * Returns a map of `customerId -> slotIndex` (0 = front at conveyor belt).
 */
export function compactSingleFileQueue(
  entries: QueueMemberEntry[],
): Map<string, { counterId: string; slotIndex: number; queueLength: number }> {
  const byCounter = new Map<string, QueueMemberEntry[]>();
  for (const e of entries) {
    const arr = byCounter.get(e.counterId) ?? [];
    arr.push(e);
    byCounter.set(e.counterId, arr);
  }
  const result = new Map<string, { counterId: string; slotIndex: number; queueLength: number }>();
  for (const [counterId, list] of byCounter.entries()) {
    list.sort((a, b) => a.joinedOrder - b.joinedOrder);
    for (let i = 0; i < list.length; i++) {
      result.set(list[i].customerId, {
        counterId,
        slotIndex: i,
        queueLength: list.length,
      });
    }
  }
  return result;
}

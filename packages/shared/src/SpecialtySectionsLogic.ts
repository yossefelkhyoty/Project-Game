import type { PlacedFurnitureRecord } from "./types";

export const SPECIALTY_SECTION_KINDS = new Set([
  "dept_bakery_oven",
  "dept_coffee_slushie",
  "ice_cream_freezer",
  "bakery_rack",
  "coffee_station",
]);

export const IMPULSE_SECTION_KINDS = new Set([
  "dept_bakery_oven",
  "dept_coffee_slushie",
  "bakery_rack",
  "coffee_station",
  "ice_cream_freezer",
]);

export const PERISHABLE_FRESH_PRODUCT_IDS = new Set([
  "bread",
  "croissant_fresh",
  "espresso_cup",
  "baladi_bread",
  "fino_bread",
  "molto_croissant",
  "richbake_sesame",
  "takeaway_cup",
]);

export const IMPULSE_PREFERRED_PRODUCT_IDS = new Set([
  "espresso_cup",
  "croissant_fresh",
  "coffee",
  "bread",
  "ice_cream_cup",
  "kimo_kono",
  "mega_icecream",
  "dolphin_mango",
  "nestle_family_tub",
  "baladi_bread",
  "fino_bread",
  "molto_croissant",
  "richbake_sesame",
  "abu_auf_coffee",
  "nescafe_classic",
  "nescafe_3in1",
  "takeaway_cup",
  "al_ameed_coffee",
  "todo_brownie",
]);

export interface SpecialtyAppealResult {
  stockedSpecialtyCount: number;
  ambienceBonus: number;
  starBonus: number;
}

/**
 * Calculates Ambience & Star Rating appeal granted by stocked Bakery, Coffee, and Ice Cream stations.
 */
export function calcSpecialtySectionsBoost(
  furniture: Array<{ kind: string; slots?: Array<{ productId?: string; count?: number }> }>,
): SpecialtyAppealResult {
  let stockedCount = 0;
  for (const f of furniture) {
    if (!SPECIALTY_SECTION_KINDS.has(f.kind)) continue;
    const hasStock = (f.slots || []).some((s) => s.productId && (s.count ?? 0) > 0);
    if (hasStock) stockedCount += 1;
  }
  return {
    stockedSpecialtyCount: stockedCount,
    ambienceBonus: Math.min(15, stockedCount * 5),
    starBonus: Math.min(0.5, Math.round(stockedCount * 0.18 * 10) / 10),
  };
}

export interface SpoilageDeduction {
  furnitureId: string;
  slotIndex: number;
  productId: string;
  spoiledUnits: number;
  valueLoss: number;
}

export interface ShiftSpoilageReport {
  totalSpoiledUnits: number;
  spoiledValueLoss: number;
  deductions: SpoilageDeduction[];
  warningTextAr: string;
}

/**
 * Checks stocked fresh Bakery & Coffee perishables at shift end and calculates overnight spoilage (~35%).
 */
export function evaluatePerishableSpoilage(
  furniture: PlacedFurnitureRecord[],
  getUnitCost: (productId: string) => number,
): ShiftSpoilageReport {
  const deductions: SpoilageDeduction[] = [];
  let totalSpoiledUnits = 0;
  let spoiledValueLoss = 0;

  for (const f of furniture) {
    const slots = f.slots || [];
    for (let i = 0; i < slots.length; i += 1) {
      const sl = slots[i];
      if (!sl.productId || sl.count < 3) continue;
      if (!PERISHABLE_FRESH_PRODUCT_IDS.has(sl.productId)) continue;
      const spoiled = Math.max(1, Math.min(sl.count, Math.floor(sl.count * 0.35)));
      const loss = spoiled * Math.max(1, getUnitCost(sl.productId));
      deductions.push({
        furnitureId: f.id,
        slotIndex: i,
        productId: sl.productId,
        spoiledUnits: spoiled,
        valueLoss: loss,
      });
      totalSpoiledUnits += spoiled;
      spoiledValueLoss += loss;
    }
  }

  const warningTextAr =
    totalSpoiledUnits > 0
      ? `🥐 تنبيه طزاجة: تلف ${totalSpoiledUnits} وحدة مخبوزات/قهوة طازجة نهاية اليوم (خسارة ~${spoiledValueLoss} ج.م) — خزّن كميات متوازنة!`
      : "";

  return {
    totalSpoiledUnits,
    spoiledValueLoss,
    deductions,
    warningTextAr,
  };
}

export interface ImpulseOfferHit {
  furnitureId: string;
  slotIndex: number;
  productId: string;
}

/**
 * If a stocked Coffee Station, Bakery Rack, or Ice Cream Freezer sits within `maxTileDist` (~3.5 tiles)
 * of a Checkout Counter, queued shoppers can grab an impulse coffee/croissant/ice cream before paying.
 */
export function findCheckoutImpulseOffer(
  furniture: PlacedFurnitureRecord[],
  counter: { gx: number; gz: number },
  maxTileDist = 3.5,
): ImpulseOfferHit | null {
  for (const f of furniture) {
    if (!IMPULSE_SECTION_KINDS.has(f.kind)) continue;
    const dist = Math.hypot(f.gx - counter.gx, f.gz - counter.gz);
    if (dist > maxTileDist) continue;
    const slots = f.slots || [];
    for (let i = 0; i < slots.length; i += 1) {
      const sl = slots[i];
      if (!sl.productId || sl.count <= 0) continue;
      if (IMPULSE_PREFERRED_PRODUCT_IDS.has(sl.productId) || f.kind !== "ice_cream_freezer") {
        return {
          furnitureId: f.id,
          slotIndex: i,
          productId: sl.productId,
        };
      }
    }
  }
  return null;
}

import type { BusinessType, PlotPosition } from "./types";

export const POSITION_BONUS: Record<PlotPosition, number> = {
  corner: 1.3,
  mid: 1.0,
  end: 0.85,
  alley: 0.7,
};

export const MAX_SAFE_CASH = 1_000_000_000;
export const MIN_PRICE_MULTIPLIER = 0.5;
export const MAX_PRICE_MULTIPLIER = 2.0;

export function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function safeInt(val: number, min = 0, max = MAX_SAFE_CASH): number {
  if (!Number.isFinite(val)) return min;
  return Math.round(clamp(val, min, max));
}

export interface NeighborInput {
  businessType: BusinessType;
  reputation: number;
}

/**
 * معامل الجيران (المتوسط الهندسي من TECH_PLAN.md §9)
 */
export function calcNeighborModifier(
  myBusiness: BusinessType,
  neighbors: NeighborInput[],
  synergyMatrix: Record<string, number>,
): number {
  if (myBusiness === "empty" || neighbors.length === 0) return 1.0;

  let product = 1.0;
  for (const n of neighbors) {
    let factor = 1.0;
    if (n.businessType === "empty") {
      factor = synergyMatrix["*|empty"] ?? 0.95;
    } else {
      const k1 = `${myBusiness}|${n.businessType}`;
      const k2 = `${n.businessType}|${myBusiness}`;
      factor = synergyMatrix[k1] ?? synergyMatrix[k2] ?? 1.0;
      if (n.reputation >= 80) {
        factor *= 1.1; // محل مشهور بيرفع زحمة الشارع
      }
    }
    product *= clamp(factor, 0.5, 1.5);
  }

  return Number(Math.pow(product, 1 / neighbors.length).toFixed(3));
}

/**
 * حساب الزحمة اليومية على المحل (TECH_PLAN.md §9)
 */
export function calcTraffic(params: {
  baseTraffic: number;
  position: PlotPosition;
  neighborModifier: number;
  reputation: number;
  hype: number;
  eventMultiplier?: number;
}): number {
  const base = clamp(params.baseTraffic, 10, 1000);
  const posBonus = POSITION_BONUS[params.position] ?? 1.0;
  const neighborMod = clamp(params.neighborModifier, 0.5, 1.8);
  const rep = clamp(params.reputation, 0, 100);
  const hype = clamp(params.hype, 0, 200);
  const evtMult = clamp(params.eventMultiplier ?? 1.0, 0.2, 5.0);

  const repFactor = 0.5 + rep / 100;
  const hypeSpike = 1 + hype / 100;

  return Math.max(1, Math.round(base * posBonus * neighborMod * repFactor * hypeSpike * evtMult));
}

/**
 * الإيجار اليومي لقطعة الأرض (TECH_PLAN.md §9)
 */
export function calcRentPerDay(baseTraffic: number, position: PlotPosition): number {
  const base = clamp(baseTraffic, 20, 500);
  const posBonus = POSITION_BONUS[position] ?? 1.0;
  const raw = base * 2 + Math.max(0, posBonus - 1) * 400;
  return safeInt(raw, 50, 50000);
}

/**
 * معدل تحويل العميل إلى مشتري حسب السعر والجودة والانتظار
 */
export function calcConversionRate(
  priceMultiplier: number,
  qualityScore: number,
  avgWaitRatio: number,
): number {
  const p = clamp(priceMultiplier, MIN_PRICE_MULTIPLIER, MAX_PRICE_MULTIPLIER);
  const q = clamp(qualityScore, 10, 100) / 100;
  const waitPenalty = clamp(avgWaitRatio, 0, 1) * 0.35;

  // السعر العالي بيقلل التحويل، السعر القليل بيزوده
  const priceScore = clamp(1.25 - p * 0.45, 0.15, 0.98);
  return clamp(priceScore * (0.55 + 0.45 * q) - waitPenalty, 0.1, 0.98);
}

/**
 * تكلفة شراء بضاعة بأمان (تمنع الأسعار السالبة أو الكميات الوهمية)
 */
export function calcSafePurchaseCost(
  unitPrice: number,
  quantity: number,
  discountRatio = 0,
): number {
  const safePrice = clamp(unitPrice, 1, 100_000);
  const safeQty = safeInt(quantity, 1, 10_000);
  const safeDiscount = clamp(discountRatio, 0, 0.4); // أقصى خصم مفاوضة 40%
  return Math.max(1, Math.round(safePrice * safeQty * (1 - safeDiscount)));
}

/**
 * حساب ربح/خسارة البيع الفوري مع حماية ضد الأرقام السالبة
 */
export function calcOrderSale(basePrice: number, priceMultiplier: number, tipBonus = 0): number {
  const safeBase = clamp(basePrice, 1, 50_000);
  const safeMult = clamp(priceMultiplier, MIN_PRICE_MULTIPLIER, MAX_PRICE_MULTIPLIER);
  const safeTip = clamp(tipBonus, 0, 500);
  return safeInt(safeBase * safeMult + safeTip, 1, 100_000);
}

/**
 * تلاشي الهايب بعد الشيفت: الهايب سريع الزوال!
 */
export function calcHypeAfterShift(currentHype: number): number {
  const h = clamp(currentHype, 0, 200);
  return safeInt(h * 0.45, 0, 200);
}

/**
 * تغير السمعة بعد الشيفت (CorsixTH / OpenRCT2 inspired)
 * الهايب العالي مع خدمة سيئة = كارثة سمعة!
 */
export function calcReputationDelta(params: {
  customersServed: number;
  customersLost: number;
  qualityScore: number;
  cleanliness: number;
  priceMultiplier: number;
}): number {
  const total = params.customersServed + params.customersLost;
  if (total <= 0) return 0;

  const servedRatio = params.customersServed / total;
  const quality = clamp(params.qualityScore, 0, 100);
  const clean = clamp(params.cleanliness, 0, 100);
  const priceMult = clamp(params.priceMultiplier, MIN_PRICE_MULTIPLIER, MAX_PRICE_MULTIPLIER);

  let delta = 0;
  if (servedRatio >= 0.8 && quality >= 65 && clean >= 60) {
    delta += 4;
  } else if (servedRatio >= 0.6) {
    delta += 2;
  } else if (servedRatio < 0.45) {
    delta -= 5; // زحمة من غير خدمة = سمعة تقع!
  } else {
    delta -= 2;
  }

  if (priceMult > 1.35) delta -= 2;
  if (priceMult < 0.85 && servedRatio > 0.7) delta += 1;
  if (clean < 40) delta -= 3;

  return clamp(Math.round(delta), -10, 8);
}

/**
 * حساب سكور البوست التسويقي (ميني-جيم التسويق)
 */
export function calcPostTrendScore(
  platformWeight: number,
  contentWeight: number,
  hashtagSynergy: number,
  randomJitter = 0,
): number {
  const raw =
    clamp(platformWeight, 0.5, 2.0) *
      clamp(contentWeight, 0.5, 2.0) *
      clamp(hashtagSynergy, 0.5, 2.0) *
      22 +
    clamp(randomJitter, -8, 12);
  return safeInt(raw, 5, 100);
}

/**
 * حساب مستوى الفصل (5 فصول من PLAN.md)
 */
export function getChapterForXp(xp: number): {
  level: number;
  titleAr: string;
  nextXp: number;
} {
  const safeXp = Math.max(0, xp);
  if (safeXp < 150) return { level: 1, titleAr: "الفصل 1: العربية على الرصيف", nextXp: 150 };
  if (safeXp < 400) return { level: 2, titleAr: "الفصل 2: المحل الصغير", nextXp: 400 };
  if (safeXp < 800) return { level: 3, titleAr: "الفصل 3: المحل الكبير", nextXp: 800 };
  if (safeXp < 1400) return { level: 4, titleAr: "الفصل 4: الفرع التاني", nextXp: 1400 };
  return { level: 5, titleAr: "الفصل 5: السلسلة والفرانشايز", nextXp: 2500 };
}

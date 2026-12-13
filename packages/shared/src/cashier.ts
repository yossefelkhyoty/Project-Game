import { clamp } from "./economy";

export const EGYPTIAN_BILLS = [200, 100, 50, 20, 10, 5] as const;
export const EGYPTIAN_COINS = [1] as const;

export type CustomerMood = "normal" | "impatient" | "coupon" | "vip";

export interface CashierCheckoutPayload {
  customerId: string;
  scannedCount: number;
  tenderedValue: number;
  comboPeak?: number;
  bagsUsed?: number;
  couponApplied?: boolean;
  elapsedSeconds?: number;
}

export interface CashierShiftMetrics {
  customersServed: number;
  totalRevenue: number;
  totalTipsEarned: number;
  averageCheckoutSeconds: number;
  mistakeCount: number;
}

/**
 * Speed combo multiplier awarded when scanning consecutive items within 1.2s.
 */
export function calcComboMultiplier(comboStreak: number): number {
  if (comboStreak >= 5) return 2.0;
  if (comboStreak >= 3) return 1.5;
  if (comboStreak >= 2) return 1.2;
  return 1.0;
}

/**
 * Computes how many bags are required for packing (4 items per bag).
 */
export function calcBagCount(totalItems: number): number {
  return Math.max(1, Math.ceil(Math.max(1, totalItems) / 4));
}

/**
 * Calculates cash tip for fast/combo human checkouts when patience > 75%.
 * AI cashier operates cleanly without speed/human tips.
 */
export function calcCashierTip(
  totalPrice: number,
  patienceRatio: number,
  comboPeak: number,
  mood: CustomerMood,
  isHumanCashier = true,
): number {
  if (!isHumanCashier || totalPrice <= 0) return 0;
  if (patienceRatio <= 0.75 && mood !== "vip") return 0;

  let basePct = patienceRatio > 0.88 ? 0.16 : patienceRatio > 0.75 ? 0.1 : 0.05;
  if (mood === "impatient") basePct += 0.04;
  if (mood === "vip") basePct += 0.06;

  const comboFactor = comboPeak >= 5 ? 1.25 : comboPeak >= 3 ? 1.12 : 1.0;
  return Math.max(1, Math.round(clamp(totalPrice * basePct * comboFactor, 1, 200)));
}

/**
 * Validates exact Egyptian Pound cash change (supports 0.5 EGP coins).
 */
export function validateExactChange(totalDue: number, cashTendered: number, changeGiven: number): boolean {
  const expected = Math.max(0, Math.round((cashTendered - totalDue) * 2) / 2);
  return Math.abs(changeGiven - expected) < 0.01;
}

/**
 * Validates POS card payment input (supports decimal values).
 */
export function validatePosCardAmount(totalDue: number, enteredAmount: number): boolean {
  return Math.abs(Number(totalDue) - Number(enteredAmount)) < 0.01;
}

/**
 * Applies a coupon discount safely (never below 5 EGP).
 */
export function applyCouponTotal(rawTotal: number, couponDiscount: number, applied: boolean): number {
  if (!applied || couponDiscount <= 0) return Math.max(0, rawTotal);
  return Math.max(5, Math.round((rawTotal - couponDiscount) * 2) / 2);
}

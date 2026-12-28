import type { FakkaAmount } from "./types";

export const THIEF_CHASE_DURATION_MS = 45_000;
export const THIEF_CATCH_DISTANCE = 4.2;
export const THIEF_REPEAT_ORDER_BAN_SHIFTS = 2;

export const FAKKA_REWARDS: Record<FakkaAmount, { helperBonus: number; requesterBonus: number; repBonus: number; xpBonus: number }> = {
  50: { helperBonus: 20, requesterBonus: 10, repBonus: 1, xpBonus: 12 },
  100: { helperBonus: 35, requesterBonus: 15, repBonus: 2, xpBonus: 20 },
  200: { helperBonus: 60, requesterBonus: 25, repBonus: 3, xpBonus: 30 },
};

export function normalizeFakkaAmount(raw: unknown): FakkaAmount {
  const num = Number(raw);
  if (num >= 180) return 200;
  if (num >= 80) return 100;
  return 50;
}

export interface TheftCatchPenaltyResult {
  fineCash: number;
  banShifts: number;
  isRepeatOffense: boolean;
}

/**
 * Computes escalating penalties when catching a player stealing from another shop:
 * - Every catch imposes a cash fine (400 EGP base, scaling with stolen box value).
 * - From the 2nd caught offense onward, blocks placing new wholesale orders for 2 shifts.
 */
export function calcTheftCatchPenalty(
  previousOffenses: number,
  stolenValue = 120,
): TheftCatchPenaltyResult {
  const offenseNumber = Math.max(1, Math.floor(previousOffenses || 0) + 1);
  const fineCash = Math.max(350, Math.round(350 + Math.max(0, stolenValue) * 0.5));
  const isRepeatOffense = offenseNumber >= 2;
  return {
    fineCash,
    banShifts: isRepeatOffense ? THIEF_REPEAT_ORDER_BAN_SHIFTS : 0,
    isRepeatOffense,
  };
}

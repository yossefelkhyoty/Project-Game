export const SHIFT_CLOSING_CLOCK_MINUTES = 21 * 60; // 9:00 PM

export interface ShiftClosingInput {
  shopOpen: boolean;
  isClosing: boolean;
  shiftTimeLeft: number;
  dayClockMinutes: number;
  customersInsideCount: number;
  shiftActive?: boolean;
}

export interface ShiftClosingDecision {
  nextShopOpen: boolean;
  nextIsClosing: boolean;
  allowNewSpawns: boolean;
  shouldFinalizeShift: boolean;
  enteredClosingNow: boolean;
}

/**
 * Evaluates end-of-shift transitions gracefully so shoppers already inside or queued
 * at the register can finish checking out before the shift summary is tallied.
 */
export function evaluateShiftClosingTransition(input: ShiftClosingInput): ShiftClosingDecision {
  const customersRemaining = Math.max(0, Math.round(input.customersInsideCount));
  const clockExpired = input.dayClockMinutes >= SHIFT_CLOSING_CLOCK_MINUTES;
  const timeExpired = input.shiftTimeLeft <= 0 || clockExpired;

  // Already in closing grace period: wait for remaining customers to finish checkout & exit
  if (input.isClosing) {
    if (customersRemaining <= 0) {
      return {
        nextShopOpen: false,
        nextIsClosing: false,
        allowNewSpawns: false,
        shouldFinalizeShift: true,
        enteredClosingNow: false,
      };
    }
    return {
      nextShopOpen: false,
      nextIsClosing: true,
      allowNewSpawns: false,
      shouldFinalizeShift: false,
      enteredClosingNow: false,
    };
  }

  // Shop was closed manually mid-shift (no longer open): let remaining shoppers finish, or finalize when empty
  if (!input.shopOpen && input.shiftActive) {
    if (customersRemaining <= 0) {
      return {
        nextShopOpen: false,
        nextIsClosing: false,
        allowNewSpawns: false,
        shouldFinalizeShift: true,
        enteredClosingNow: false,
      };
    }
    return {
      nextShopOpen: false,
      nextIsClosing: timeExpired,
      allowNewSpawns: false,
      shouldFinalizeShift: false,
      enteredClosingNow: timeExpired,
    };
  }

  // Shift clock ran out while store is open
  if (input.shopOpen && timeExpired) {
    if (customersRemaining > 0) {
      return {
        nextShopOpen: false,
        nextIsClosing: true,
        allowNewSpawns: false,
        shouldFinalizeShift: false,
        enteredClosingNow: true,
      };
    }
    return {
      nextShopOpen: false,
      nextIsClosing: false,
      allowNewSpawns: false,
      shouldFinalizeShift: true,
      enteredClosingNow: false,
    };
  }

  return {
    nextShopOpen: input.shopOpen,
    nextIsClosing: false,
    allowNewSpawns: input.shopOpen,
    shouldFinalizeShift: false,
    enteredClosingNow: false,
  };
}

export function getShiftClosingBannerText(customersRemaining: number): string {
  const count = Math.max(1, Math.round(customersRemaining));
  return `⏰ انتهى وقت الشيفت! خلّص الزباين اللي على الكاشير (متبقي: ${count}) لإغلاق اليوم.`;
}

export interface DoorSignVisual {
  badgeMode: "open" | "closing" | "closed";
  labelAr: string;
  subAr: string;
}

export function getDoorSignState(shopOpen: boolean, isClosing: boolean): DoorSignVisual {
  if (isClosing) {
    return {
      badgeMode: "closing",
      labelAr: "مغلق — جاري إنهاء الحسابات",
      subAr: "خلّص الزباين بالداخل",
    };
  }
  if (shopOpen) {
    return {
      badgeMode: "open",
      labelAr: "مفتوح",
      subAr: "أهلاً بالزباين",
    };
  }
  return {
    badgeMode: "closed",
    labelAr: "مغلق",
    subAr: "مغلق حالياً",
  };
}

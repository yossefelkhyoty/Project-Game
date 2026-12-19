import type { Client } from "colyseus";
import {
  applyCouponTotal,
  calcCashierTip,
  calcComboMultiplier,
  calcStarTipBonusMultiplier,
  clamp,
  validateExactChange,
  validatePosCardAmount,
  type CashierCheckoutPayload,
  type CustomerMood,
} from "@mashro3/shared";

export interface CashierCustomerRecord {
  id: string;
  nameAr: string;
  totalPrice: number;
  paymentMethod: "cash" | "card";
  cashTendered: number;
  patience: number;
  maxPatience: number;
  isVip: boolean;
  mood: string;
  hasCoupon: boolean;
  couponApplied: boolean;
  couponDiscount: number;
  thoughtBubble: string;
}

export interface CashierRoomContext {
  cash: number;
  shiftRevenue: number;
  tipsEarned: number;
  customersServed: number;
  mistakeCount: number;
  xp: number;
  starRating?: number;
  reputation: number;
  hype: number;
  cleanliness: number;
  checkoutDurations: number[];
  getCustomer: (id: string) => CashierCustomerRecord | undefined;
  getCartUnitCount: (id: string) => number;
  getCartWholesaleCost: (id: string) => number;
  removeCustomer: (id: string) => void;
  addCash: (amount: number) => void;
  addShiftRevenue: (amount: number) => void;
  addTipsEarned: (amount: number) => void;
  recordCheckoutFinancials: (salesAmount: number, tipBonus: number, cogsCost: number, customerName: string) => void;
  incrementCustomersServed: () => void;
  incrementMistakeCount: () => void;
  addXp: (amount: number) => void;
  adjustMoodMetrics: (repDelta: number, hypeDelta: number, cleanDelta: number) => void;
  pushLog: (msg: string) => void;
  persistGroup: () => void;
}

export function handleScanCustomerCoupon(
  ctx: CashierRoomContext,
  client: Client,
  msg: { customerId: string },
) {
  const cust = ctx.getCustomer(msg?.customerId);
  if (!cust || !cust.hasCoupon || cust.couponApplied) return;
  cust.couponApplied = true;
  cust.thoughtBubble = `🎟️ خصم ${cust.couponDiscount} ج.م!`;
  client.send("toast", {
    type: "success",
    text: `🎟️ تم مسح كوبون ${cust.nameAr} (-${cust.couponDiscount} ج.م)!`,
  });
}

export function handleCompleteCheckout(
  ctx: CashierRoomContext,
  client: Client,
  msg: CashierCheckoutPayload,
) {
  const cust = ctx.getCustomer(msg?.customerId);
  if (!cust) return;

  const expectedItems = ctx.getCartUnitCount(msg.customerId);
  if (expectedItems <= 0 || (msg.scannedCount ?? 0) < expectedItems) {
    client.send("cashier_error", { reason: "scan_incomplete" });
    client.send("toast", { type: "error", text: "امسح كل المنتجات بالباركود الأول! 🔍" });
    return;
  }

  const dueTotal = applyCouponTotal(cust.totalPrice, cust.couponDiscount, cust.couponApplied);

  if (cust.paymentMethod === "cash") {
    if (!validateExactChange(dueTotal, cust.cashTendered, Number(msg.tenderedValue ?? -1))) {
      ctx.incrementMistakeCount();
      cust.patience = Math.max(2, cust.patience - 5);
      const expectedChange = Math.max(0, Math.round((cust.cashTendered - dueTotal) * 2) / 2);
      client.send("cashier_error", { reason: "wrong_change", expected: expectedChange });
      client.send("toast", {
        type: "error",
        text: `❌ الحساب مش مظبوط! المطلوب ترجع ${expectedChange} ج.م`,
      });
      return;
    }
  } else if (!validatePosCardAmount(dueTotal, Number(msg.tenderedValue ?? -1))) {
    ctx.incrementMistakeCount();
    cust.patience = Math.max(2, cust.patience - 5);
    client.send("cashier_error", { reason: "wrong_card", expected: dueTotal });
    client.send("toast", {
      type: "error",
      text: `❌ مبلغ الفيزا غلط! اكتب ${dueTotal} ج.م بالظبط`,
    });
    return;
  }

  const patienceRatio = cust.patience / Math.max(1, cust.maxPatience);
  const comboPeak = clamp(Math.round(Number(msg.comboPeak) || 1), 1, 20);
  const comboMult = calcComboMultiplier(comboPeak);
  const mood = (cust.mood || (cust.isVip ? "vip" : "normal")) as CustomerMood;
  const baseTip = calcCashierTip(dueTotal, patienceRatio, comboPeak, mood, true);
  const tipBonus = Math.round(baseTip * calcStarTipBonusMultiplier(ctx.starRating ?? 1));
  const totalEarned = Math.round((dueTotal + tipBonus) * 2) / 2;
  const cogsCost = ctx.getCartWholesaleCost(msg.customerId);

  ctx.addCash(totalEarned);
  ctx.addShiftRevenue(totalEarned);
  ctx.addTipsEarned(tipBonus);
  ctx.recordCheckoutFinancials(dueTotal, tipBonus, cogsCost, cust.nameAr);
  ctx.incrementCustomersServed();
  ctx.addXp(Math.round(12 * comboMult));
  ctx.checkoutDurations.push(clamp(Number(msg.elapsedSeconds) || 8, 2, 120));

  let repGain = 0;
  let hypeGain = 0;
  if (cust.isVip && patienceRatio > 0.6) {
    repGain = 1;
    hypeGain = 3;
    ctx.pushLog(`🌟 المؤثر ${cust.nameAr} انبسط بالخدمة السريعة! (+3 هايب، +1 سمعة)`);
  }
  ctx.adjustMoodMetrics(repGain, hypeGain, -1);

  ctx.removeCustomer(msg.customerId);
  const tipLabel = tipBonus > 0 ? ` (بقشيش +${tipBonus} 🪙)` : "";
  const comboLabel = comboMult > 1 ? ` · كومبو ×${comboMult}` : "";
  ctx.pushLog(`💳 كاشير لـ ${cust.nameAr}: +${totalEarned} ج.م${tipLabel}${comboLabel}`);
  client.send("toast", {
    type: "success",
    text: `✅ تم الحساب +${totalEarned} ج.م!${tipLabel}`,
  });
  ctx.persistGroup();
}

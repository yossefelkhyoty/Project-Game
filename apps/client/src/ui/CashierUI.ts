import {
  EGYPTIAN_BILLS,
  EGYPTIAN_COINS,
  MARKET_PRODUCT_MAP,
  applyCouponTotal,
  calcBagCount,
  calcComboMultiplier,
} from "@mashro3/shared";
import type { CustomerSimSnapshot } from "@mashro3/shared/types";
import { breakdownEgyptianCurrency, renderCurrencyThumb, renderSpriteThumb, spriteUrl } from "../assets/supermarketSprites";

let cashierStylesInjected = false;

export function ensureCashierStyles() {
  if (cashierStylesInjected || typeof document === "undefined") return;
  cashierStylesInjected = true;
  const style = document.createElement("style");
  style.id = "cashier-clay-styles";
  style.textContent = `
    .cui-backdrop {
      position: fixed; inset: 0; z-index: 10500;
      background: rgba(18, 35, 37, 0.34);
      backdrop-filter: blur(4px);
      display: flex; align-items: center; justify-content: center;
      padding: 8px 12px; direction: rtl; font-family: "Cairo", sans-serif;
      pointer-events: auto;
    }
    .cui-card {
      width: min(1090px, 97vw);
      max-height: min(90vh, 760px);
      display: flex; flex-direction: column;
      overflow: hidden;
      background: linear-gradient(180deg, #F6EBDC 0%, #EFE0C6 100%);
      color: #1F4B4F;
      border-radius: 22px; border: 3px solid #E97B5E;
      padding: 8px 12px;
      box-shadow: 0 22px 48px rgba(15, 32, 34, 0.45), inset 0 2px 0 rgba(255,255,255,0.9);
    }
    @keyframes cuiShake {
      0%, 100% { transform: translateX(0); }
      20% { transform: translateX(-8px); }
      40% { transform: translateX(8px); }
      60% { transform: translateX(-6px); }
      80% { transform: translateX(6px); }
    }
    .cui-card.cui-shake { animation: cuiShake 0.36s ease; border-color: #d63c2f; }
    .cui-arch-header {
      flex-shrink: 0;
      display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;
      background: #FFF9EE; border: 2px solid #7FBFB0; border-radius: 18px; padding: 8px 12px;
      margin-bottom: 8px;
    }
    .cui-queue-bar {
      display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-bottom: 8px;
    }
    .cui-queue-pill {
      border: 2px solid rgba(31,75,79,0.16); border-radius: 999px;
      padding: 3px 10px; font-family: inherit; font-weight: 800; font-size: 11px;
      cursor: pointer; background: #FFF9EE; color: #1F4B4F;
    }
    .cui-queue-pill.active { background: #1F4B4F; color: #FFF8EB; border-color: #1F4B4F; }
    .cui-main-grid {
      display: grid; grid-template-columns: 1.55fr 0.85fr; gap: 10px; align-items: stretch;
    }
    @media (max-width: 740px) { .cui-main-grid { grid-template-columns: 1fr; } }
    .cui-belt-frame {
      position: relative;
      background: #F5ECDC;
      border-radius: 18px; padding: 8px;
      border: 3px solid #E97B5E;
      box-shadow: 0 5px 0 #7FBFB0;
    }
    .cui-conveyor {
      position: relative;
      background: repeating-linear-gradient(
        90deg,
        #2b3338 0px,
        #2b3338 56px,
        #3a444b 56px,
        #3a444b 60px
      );
      border-radius: 12px; padding: 6px 8px; border: 2px solid #1b2226;
      display: flex; gap: 6px; flex-wrap: wrap; align-items: center; min-height: 76px;
      box-shadow: inset 0 4px 10px rgba(0,0,0,0.4);
    }
    .cui-laser-arch {
      position: absolute; top: -4px; bottom: -4px; left: 50%; width: 6px;
      transform: translateX(-50%);
      border-radius: 99px;
      background: linear-gradient(180deg, #E97B5E 0%, #ff3b3b 25%, #ff3b3b 75%, #E97B5E 100%);
      box-shadow: 0 0 12px rgba(255, 50, 50, 0.85);
      pointer-events: none; z-index: 2;
    }
    .cui-item-btn {
      position: relative; z-index: 3;
      min-width: 82px; border-radius: 13px; padding: 6px 8px;
      font-family: inherit; cursor: pointer;
      display: flex; flex-direction: column; align-items: center; gap: 2px;
      border: 2px solid transparent; transition: transform .14s ease, opacity .15s ease, box-shadow .14s ease;
    }
    .cui-sprite-stage {
      position: relative; width: 64px; height: 64px;
      display: flex; align-items: center; justify-content: center;
    }
    .cui-sprite-stage::after {
      content: ""; position: absolute; bottom: 2px; left: 50%; transform: translateX(-50%);
      width: 44px; height: 8px; border-radius: 50%;
      background: radial-gradient(ellipse at center, rgba(0,0,0,0.34), rgba(0,0,0,0));
      pointer-events: none;
    }
    .cui-price-pop {
      position: absolute; top: -6px; right: -4px;
      background: #1F4B4F; color: #FFE866; border-radius: 999px;
      padding: 1px 6px; font-size: 9.5px; font-weight: 900;
      box-shadow: 0 2px 6px rgba(0,0,0,0.22);
    }
    .cui-item-btn.next {
      background: #FFF9EE; border-color: #F07A5B;
      box-shadow: 0 0 0 3px rgba(240, 122, 91, 0.38); transform: scale(1.04);
    }
    .cui-item-btn.pending { background: #FFF9EE; }
    .cui-item-btn.pending:hover { border-color: #E8B04B; transform: translateY(-2px); }
    .cui-item-btn.scanned {
      background: rgba(127, 191, 176, 0.92); color: #0F2E30; border-color: #1F4B4F;
      opacity: 0.72;
    }
    .cui-receipt {
      background: #FFFFFF; border-radius: 16px; padding: 8px 11px;
      border: 2px dashed rgba(31, 75, 79, 0.25);
      font-size: 11.5px; display: flex; flex-direction: column; justify-content: space-between;
      min-height: 180px;
    }
    .cui-drawer {
      background: #1b2226; border-radius: 16px; padding: 8px 10px;
      border: 3px solid #2e3940; margin-top: 7px;
      box-shadow: 0 10px 24px rgba(0,0,0,0.32), inset 0 2px 0 rgba(255,255,255,0.08);
      color: #FFF8EB;
    }
    .cui-register-bezel {
      background: #161c1f; border-radius: 12px; padding: 7px 10px;
      border: 2px solid #39464e; margin-bottom: 7px;
    }
    .cui-register-lcd {
      background: linear-gradient(180deg, #6bbce6 0%, #52a4d1 100%);
      color: #ffffff; border-radius: 8px; padding: 6px 12px;
      box-shadow: inset 0 2px 6px rgba(15,40,60,0.28);
    }
    .cui-lcd-row {
      display: flex; justify-content: space-between; align-items: center;
      font-weight: 900; font-size: 12.5px; line-height: 1.45;
    }
    .cui-lcd-giving {
      background: #232d33; color: #ff6b8b; border-radius: 7px;
      padding: 3px 10px; margin-top: 4px;
      display: flex; justify-content: space-between; align-items: center;
      font-weight: 900; font-size: 13px; border: 1.5px solid #485861;
    }
    .cui-pay-grid {
      display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: start;
    }
    @media (max-width: 560px) { .cui-pay-grid { grid-template-columns: 1fr; } }
    .cui-bill-grid { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 5px; margin-bottom: 7px; }
    @media (max-width: 820px) { .cui-bill-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
    .cui-bill {
      border: 2px solid #3c4a52; border-radius: 9px;
      padding: 4px 4px; font-family: inherit; font-weight: 900; font-size: 11px;
      cursor: pointer; background: linear-gradient(180deg, #2d373d, #1f272b); color: #FFF8EB;
      box-shadow: inset 0 2px 4px rgba(0,0,0,0.45);
      display: flex; flex-direction: column; align-items: center; gap: 2px;
      transition: transform .1s ease, border-color .12s ease;
    }
    .cui-bill:hover { border-color: #7FBFB0; transform: translateY(-1px); }
    .cui-bill.coin { background: linear-gradient(180deg, #3c3522, #252014); color: #ffe799; }
    .cui-bill:active { transform: translateY(1px); }
    .cui-keypad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; width: 220px; }
    .cui-pos-screen {
      background: #172f32; color: #95f2db; font-weight: 900; font-size: 20px;
      border-radius: 12px; padding: 6px 10px; text-align: center;
      letter-spacing: 1px; margin-bottom: 6px; border: 2px solid #7FBFB0;
    }
    .cui-stack-preview {
      display: flex; gap: 4px; flex-wrap: wrap; align-items: center; min-height: 24px;
      margin-bottom: 7px; background: #f8f0df; padding: 4px 8px; border-radius: 10px;
    }
    .cui-chip {
      background: #e9f6f3; border: 1px solid #7FBFB0; border-radius: 8px;
      padding: 1px 6px; font-size: 11px; font-weight: 900;
    }
  `;
  document.head.appendChild(style);
}

export interface CashierUIProps {
  customer: CustomerSimSnapshot;
  waitingCustomers?: CustomerSimSnapshot[];
  aiCashierHired?: boolean;
  scannedIndices?: number[];
  scannedCount: number;
  comboStreak?: number;
  bagsPacked?: number;
  cashChangeStack?: number[];
  cardKeypadStr: string;
  shakeError?: boolean;
}

export function renderCashierUI(opts: CashierUIProps): string {
  ensureCashierStyles();
  const c = opts.customer;
  const safeCart = Array.isArray(c.cartItems) ? c.cartItems : [];

  const flatUnits: Array<{ productId: string; labelAr: string; emoji: string; unitPrice: number }> = [];
  for (const line of safeCart) {
    const def = MARKET_PRODUCT_MAP[line.productId];
    const qty = Math.max(1, Number(line.qty) || 1);
    for (let i = 0; i < qty; i++) {
      flatUnits.push({
        productId: line.productId,
        labelAr: line.labelAr || def?.labelAr || line.productId,
        emoji: line.emoji || def?.emoji || "📦",
        unitPrice: Number(line.unitPrice) || def?.recommendedPrice || 10,
      });
    }
  }

  const scannedSet = new Set<number>(
    opts.scannedIndices && opts.scannedIndices.length > 0
      ? opts.scannedIndices
      : Array.from({ length: opts.scannedCount }, (_, i) => i),
  );
  const scannedCount = scannedSet.size;
  const allScanned = flatUnits.length > 0 && scannedCount >= flatUnits.length;
  const effectiveTotal = applyCouponTotal(c.totalPrice, Number(c.couponDiscount || 0), Boolean(c.couponApplied));
  const scannedTotal = flatUnits.reduce((sum, u, idx) => (scannedSet.has(idx) ? sum + u.unitPrice : sum), 0);
  const dueChange = Math.max(0, Math.round((c.cashTendered - effectiveTotal) * 2) / 2);

  const stack = opts.cashChangeStack ?? [];
  const cashChangeSum = Math.round(stack.reduce((s, v) => s + v, 0) * 2) / 2;
  const cashExact = Math.abs(cashChangeSum - dueChange) < 0.01;
  const cashRemaining = Math.round((dueChange - cashChangeSum) * 2) / 2;

  const cardVal = Number(opts.cardKeypadStr || 0);
  const cardExact = opts.cardKeypadStr.length > 0 && Math.abs(cardVal - effectiveTotal) < 0.01;

  const comboStreak = opts.comboStreak ?? 0;
  const comboMult = calcComboMultiplier(comboStreak);
  const neededBags = calcBagCount(flatUnits.length);
  const bagsPacked = Math.max(1, opts.bagsPacked ?? Math.ceil(Math.max(1, scannedCount) / 4));
  const patiencePct = Math.round((c.patience / Math.max(1, c.maxPatience)) * 100);

  const moodBadge =
    c.mood === "impatient"
      ? `<span class="badge" style="background:#ffe2d8; color:#b52d20;">⚡ زبون مستعجل</span>`
      : c.mood === "coupon"
        ? `<span class="badge" style="background:#fff4d6; color:#9c660c;">🎟️ معاه كوبون خصم</span>`
        : c.isVip || c.mood === "vip"
          ? `<span class="badge" style="background:#ffeeb0; color:#8f5d00;">🌟 VIP / إنفلونسر</span>`
          : `<span class="badge">🙂 زبون عادي</span>`;

  const queue = opts.waitingCustomers ?? [];
  const nextUnscanned = flatUnits.findIndex((_, i) => !scannedSet.has(i));

  return `
    <div class="cui-backdrop" id="cashier-backdrop">
      <div class="cui-card ${opts.shakeError ? "cui-shake" : ""}">
        <div class="cui-arch-header">
          <div style="display:flex; align-items:center; gap:10px;">
            <img src="${spriteUrl("checkout_front")}" alt="Cashier Counter" style="width:52px; height:40px; object-fit:contain;" />
            <div>
              <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
                <h2 style="margin:0; font-size:15.5px; font-weight:900; color:#1F4B4F;">
                  🧾 الكاشير — ${c.avatarEmoji} ${c.nameAr}
                </h2>
                ${moodBadge}
                ${comboMult > 1 ? `<span class="badge" style="background:#dff7eb; color:#1d7a4a;">🔥 كومبو ×${comboMult}</span>` : ""}
                ${opts.aiCashierHired ? `<span class="badge" style="background:#e5f3ff; color:#1c5680;">🤖 AI متاح</span>` : ""}
              </div>
              <div style="display:flex; align-items:center; gap:8px; margin-top:3px;">
                <div class="patience-bar" style="width:160px; margin:0;">
                  <div class="patience-fill ${patiencePct < 35 ? "low" : ""}" style="width:${patiencePct}%;"></div>
                </div>
                <span style="font-size:11px; font-weight:800; color:#5a7577;">صبر: ${patiencePct}%</span>
                <span style="font-size:11px; font-weight:800; color:#5a7577;">· 🛍️ أكياس ${bagsPacked}/${neededBags}</span>
              </div>
            </div>
          </div>

          <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
            ${
              !allScanned && flatUnits.length > 0
                ? `<button class="clay-btn btn-coral" id="btn-scan-next" style="padding:6px 12px; font-size:12px;">🔍 امسح التالي (${scannedCount}/${flatUnits.length}) [Space]</button>`
                : `<span class="badge" style="background:#dff7eb; color:#1d7a4a; font-size:12px;">✅ كل المنتجات اتسحبت!</span>`
            }
            <button class="clay-btn btn-ghost" id="btn-cashier-close" style="padding:6px 11px;">✕ إغلاق</button>
          </div>
        </div>
        <div class="clay-modal-scroll">

        ${
          queue.length > 1
            ? `<div class="cui-queue-bar">
                 <span style="font-size:11px; font-weight:800;">الطابور (${queue.length}):</span>
                 ${queue
                   .map(
                     (q) => `<button class="cui-queue-pill ${q.id === c.id ? "active" : ""}" data-switch-cust="${q.id}">${q.avatarEmoji} ${q.nameAr} (${q.totalPrice}ج)</button>`,
                   )
                   .join("")}
               </div>`
            : ""
        }

        ${
          c.hasCoupon
            ? `<div style="margin-bottom:8px; background:${c.couponApplied ? "#dff7eb" : "#fff4d6"}; border:2px dashed #E8B04B; border-radius:12px; padding:5px 12px; display:flex; justify-content:space-between; align-items:center;">
                 <span style="font-size:12px; font-weight:900;">🎟️ كوبون خصم العميل (-${c.couponDiscount || 10} ج.م)</span>
                 ${
                   c.couponApplied
                     ? `<b style="color:#1d7a4a; font-size:12px;">✅ الخصم مفعّل!</b>`
                     : `<button class="clay-btn btn-mustard" style="padding:4px 10px; font-size:11.5px;" data-scan-coupon="${c.id}">امسح الكوبون أولاً 🔍</button>`
                 }
               </div>`
            : ""
        }

        <div class="cui-main-grid">
          <!-- Conveyor Belt + Payment Section -->
          <div style="display:flex; flex-direction:column;">
            <div class="cui-belt-frame">
              <div style="font-weight:900; font-size:11.5px; margin-bottom:5px; display:flex; justify-content:space-between; align-items:center;">
                <span>1️⃣ السير — اضغط للمسح [Space] (${scannedCount}/${flatUnits.length})</span>
                <button class="clay-btn btn-ghost" id="btn-new-bag" style="padding:2px 8px; font-size:10.5px;">🛍️ كيس</button>
              </div>
              <div class="cui-conveyor">
                <div class="cui-laser-arch"></div>
                ${
                  flatUnits.length === 0
                    ? `<div style="color:#fff8eb; font-size:12.5px; font-weight:800; padding:12px; width:100%; text-align:center;">
                         🛒 سلة الزبون فارغة حالياً
                       </div>`
                    : flatUnits
                        .map((u, idx) => {
                          const done = scannedSet.has(idx);
                          const isNext = idx === nextUnscanned;
                          const stateCls = done ? "scanned" : isNext ? "next" : "pending";
                          const tiltDeg = ((idx * 19) % 11) - 5;
                          return `
                            <button class="cui-item-btn ${stateCls}" data-scan-unit="${idx}" ${done ? "disabled" : ""}>
                              <div class="cui-sprite-stage" style="transform:rotate(${done ? 0 : tiltDeg}deg);">
                                ${renderSpriteThumb(u.productId, u.emoji, 58, "product")}
                              </div>
                              ${done ? `<span class="cui-price-pop">+${u.unitPrice}ج</span>` : ""}
                              <span style="font-size:10.5px; font-weight:800; max-width:80px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${u.labelAr}</span>
                              <span style="font-size:11px; font-weight:900;">${u.unitPrice} ج.م</span>
                              <span style="font-size:9.5px; font-weight:900;">${done ? "✅ اتسحب" : isNext ? "📍 امسح بالباركود" : "🔍 امسح"}</span>
                            </button>
                          `;
                        })
                        .join("")
                }
              </div>
            </div>

            <!-- Payment Drawer / Visa POS ALWAYS visible so full cashier cockpit fits on 1 screen -->
            ${
              c.paymentMethod === "cash"
                ? `
                  <div class="cui-drawer" id="cash-drawer-box">
                    <!-- Cash Register Monitor Screen matching over-the-counter register UI -->
                    <div class="cui-register-bezel">
                      <div style="display:flex; justify-content:space-between; align-items:center; font-size:10.5px; font-weight:800; color:#b6c7d1; margin-bottom:4px;">
                        <span>🖥️ شاشة الكاشير (Cash Register) · المدفوع: ${breakdownEgyptianCurrency(c.cashTendered).map((d) => `${d}ج`).join("+")}</span>
                        <span style="color:#95f2db;">[كليك يسار: إضافة · كليك يمين: حذف]</span>
                      </div>
                      <div class="cui-register-lcd">
                        <div class="cui-lcd-row">
                          <span>المدفوع (Received)</span>
                          <span>${c.cashTendered.toFixed(2)} ج.م</span>
                        </div>
                        <div class="cui-lcd-row" style="border-bottom:1.5px solid rgba(255,255,255,0.45); padding-bottom:2px; margin-bottom:2px;">
                          <span>الإجمالي (Total)</span>
                          <span>${effectiveTotal.toFixed(2)} ج.م</span>
                        </div>
                        <div class="cui-lcd-row" style="font-size:14px;">
                          <span>الباقي للعميل (Change)</span>
                          <span style="color:#FFE866;">${dueChange.toFixed(2)} ج.م</span>
                        </div>
                        <div class="cui-lcd-giving">
                          <span style="color:#dce8ee; font-size:11.5px;">المجمّع بالدرج (Giving...)</span>
                          <span style="color:${cashExact ? "#6ef2a8" : "#ff859d"};">
                            ${cashChangeSum.toFixed(2)} ج.م · ${cashExact ? "✅ مظبوط" : cashRemaining > 0 ? `ناقص ${cashRemaining}ج` : `زيادة ${Math.abs(cashRemaining)}ج`}
                          </span>
                        </div>
                      </div>
                    </div>

                    ${
                      stack.length > 0
                        ? `<div class="cui-stack-preview" style="background:#263036; color:#FFF8EB; margin-bottom:5px; padding:3px 8px;">
                             <span style="font-size:10.5px; font-weight:800; color:#b6c7d1;">المُختار:</span>
                             ${stack.map((b) => `<span class="cui-chip" style="background:#1c2529; color:#FFF8EB; border-color:#7FBFB0; display:inline-flex; align-items:center; gap:3px;">${renderCurrencyThumb(b, 13)} ${b}ج</span>`).join("")}
                           </div>`
                        : ""
                    }

                    <div class="cui-bill-grid">
                      ${EGYPTIAN_BILLS.map(
                        (b, idx) =>
                          `<button class="cui-bill" data-add-bill="${b}">
                             ${renderCurrencyThumb(b, 20)}
                             <span>${b}ج <small style="opacity:0.65;">[${idx + 1}]</small></span>
                           </button>`,
                      ).join("")}
                      ${EGYPTIAN_COINS.map(
                        (cn) =>
                          `<button class="cui-bill coin" data-add-bill="${cn}">
                             ${renderCurrencyThumb(cn, 20)}
                             <span>${cn}ج <small style="opacity:0.65;">[7]</small></span>
                           </button>`,
                      ).join("")}
                      <button class="clay-btn btn-ghost" style="padding:4px; font-size:11px; background:#344047; color:#FFF8EB; border-color:#4d5c66;" id="btn-undo-cash">↩️ تراجع</button>
                    </div>

                    <div style="display:flex; gap:8px;">
                      <button class="clay-btn btn-ghost" id="btn-clear-cash" style="font-size:12px; background:#2d373d; color:#FFF8EB; border-color:#4b5a63;">🔄 تصفير</button>
                      <button class="clay-btn ${allScanned ? "btn-mint" : "btn-ghost"}" style="flex:1; font-size:13.5px;" id="btn-confirm-cash" ${!allScanned ? "disabled" : ""}>
                        ${allScanned ? `✅ اعتماد وإتمام الحساب (${cashChangeSum}/${dueChange} ج) [Enter]` : `⏳ امسح المنتجات أولاً (${scannedCount}/${flatUnits.length})`}
                      </button>
                    </div>
                  </div>
                `
                : `
                  <div class="cui-drawer">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; font-weight:900; font-size:13px; margin-bottom:6px;">
                      <div style="display:flex; align-items:center; gap:7px;">
                        <img src="${spriteUrl("pos_terminal")}" alt="POS" style="width:46px; height:32px; object-fit:contain;" />
                        <span>2️⃣ الدفع بالفيزا (POS)</span>
                      </div>
                      <span>المطلوب إدخاله: <b style="color:#C4623F; font-size:14.5px;">${effectiveTotal} ج.م</b></span>
                    </div>
                    <div class="cui-pay-grid">
                      <div>
                        <div class="cui-pos-screen">${opts.cardKeypadStr || "0"} ج.م</div>
                        <div style="font-size:11px; font-weight:800; margin-bottom:8px; color:${cardExact ? "#1d7a4a" : "#5a7577"};">
                          ${cardExact ? "✅ المبلغ مطابق تماماً — اضغط تأكيد!" : `اكتب ${effectiveTotal} بالظبط بالكيبورد أو بالأزرار`}
                        </div>
                        <div style="display:flex; gap:6px;">
                          <button class="clay-btn btn-ghost" data-pos-key="C" style="font-size:12px;">مسح C</button>
                          <button class="clay-btn ${allScanned ? "btn-coral" : "btn-ghost"}" style="flex:1; font-size:13px;" id="btn-confirm-card" ${!allScanned ? "disabled" : ""}>
                            ${allScanned ? "✅ سحب البطاقة وإتمام الحساب [Enter]" : `⏳ امسح المنتجات أولاً (${scannedCount}/${flatUnits.length})`}
                          </button>
                        </div>
                      </div>
                      <div class="cui-keypad">
                        ${["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"]
                          .map((k) => `<button class="clay-btn btn-ghost" style="font-weight:900; font-size:14px; padding:6px;" data-pos-key="${k}">${k}</button>`)
                          .join("")}
                      </div>
                    </div>
                  </div>
                `
            }
          </div>

          <!-- Thermal Receipt Column -->
          <div class="cui-receipt">
            <div>
              <div style="font-weight:900; text-align:center; border-bottom:1.5px dashed #9cb3b5; padding-bottom:5px; margin-bottom:6px; font-size:12.5px;">
                🧾 الفاتورة الحرارية المباشرة
              </div>
              ${
                scannedCount === 0
                  ? `<div style="text-align:center; color:#7c9496; padding:18px 0;">اضغط على المنتجات على السير لمسحها واحد واحد...</div>`
                  : (() => {
                      const grouped = new Map<string, { labelAr: string; emoji: string; qty: number; unitPrice: number }>();
                      flatUnits.forEach((u, idx) => {
                        if (!scannedSet.has(idx)) return;
                        const cur = grouped.get(u.productId) || {
                          labelAr: u.labelAr,
                          emoji: u.emoji,
                          qty: 0,
                          unitPrice: u.unitPrice,
                        };
                        cur.qty += 1;
                        grouped.set(u.productId, cur);
                      });
                      return Array.from(grouped.values())
                        .map(
                          (g) => `<div style="display:flex; justify-content:space-between; font-weight:700; padding:2.5px 0; border-bottom:1px dotted rgba(31,75,79,0.08);">
                                    <span>✓ ${g.emoji} ${g.labelAr} ${g.qty > 1 ? `×${g.qty}` : ""}</span>
                                    <b>${g.unitPrice * g.qty} ج</b>
                                  </div>`,
                        )
                        .join("");
                    })()
              }
            </div>

            <div style="border-top:2px solid #1F4B4F; margin-top:10px; padding-top:6px;">
              ${
                c.couponApplied
                  ? `<div style="display:flex; justify-content:space-between; font-weight:900; color:#1d7a4a; margin-bottom:3px;"><span>🎟️ خصم كوبون</span><span>-${c.couponDiscount} ج.م</span></div>`
                  : ""
              }
              <div style="display:flex; justify-content:space-between; font-weight:800; color:#5a7577; font-size:11.5px;">
                <span>تم مسحهم:</span>
                <span>${scannedTotal} ج.م</span>
              </div>
              <div style="display:flex; justify-content:space-between; font-weight:900; font-size:14.5px; color:#1F4B4F; margin-top:2px;">
                <span>الصافي المطلوب:</span>
                <span style="color:#C4623F;">${effectiveTotal} ج.م</span>
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>
    </div>
  `;
}

export class CashierUI {
  static render(opts: CashierUIProps): string {
    return renderCashierUI(opts);
  }
}

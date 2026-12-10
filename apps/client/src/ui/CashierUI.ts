import { MARKET_PRODUCT_MAP } from "@mashro3/shared";
import type { CustomerSimSnapshot } from "@mashro3/shared/types";

let cashierStylesInjected = false;

export function ensureCashierStyles() {
  if (cashierStylesInjected || typeof document === "undefined") return;
  cashierStylesInjected = true;
  const style = document.createElement("style");
  style.id = "cashier-clay-styles";
  style.textContent = `
    .cui-backdrop {
      position: fixed; inset: 0; z-index: 92;
      background: rgba(18, 35, 37, 0.56);
      backdrop-filter: blur(5px);
      display: flex; align-items: center; justify-content: center;
      padding: 16px; direction: rtl; font-family: "Cairo", sans-serif;
      pointer-events: auto;
    }
    .cui-card {
      width: 100%; max-width: 680px; max-height: 92vh; overflow-y: auto;
      background: #F2E4CB; color: #1F4B4F;
      border-radius: 26px; border: 3px solid #E8B04B;
      padding: 18px 20px;
      box-shadow: 0 22px 48px rgba(15, 32, 34, 0.36), inset 0 2px 0 rgba(255,255,255,0.75);
    }
    .cui-conveyor {
      background: linear-gradient(180deg, #32494d, #233639);
      border-radius: 16px; padding: 12px; border: 3px solid #172729;
      display: flex; gap: 8px; flex-wrap: wrap; align-items: center;
      box-shadow: inset 0 4px 10px rgba(0,0,0,0.35);
    }
    .cui-item-btn {
      min-width: 72px; border-radius: 14px; padding: 8px 10px;
      font-family: inherit; cursor: pointer;
      display: flex; flex-direction: column; align-items: center; gap: 2px;
      border: 2px solid transparent; transition: transform .1s ease;
    }
    .cui-item-btn.next {
      background: #FFF9EE; border-color: #F07A5B;
      box-shadow: 0 0 0 3px rgba(240, 122, 91, 0.28); transform: scale(1.04);
    }
    .cui-item-btn.pending { background: #FFF9EE; opacity: 0.72; }
    .cui-item-btn.scanned { background: #7FBFB0; color: #0F2E30; border-color: #1F4B4F; }
    .cui-split { display: grid; grid-template-columns: 1.25fr 0.95fr; gap: 12px; margin-top: 12px; }
    @media (max-width: 640px) { .cui-split { grid-template-columns: 1fr; } }
    .cui-receipt {
      background: #FFFFFF; border-radius: 16px; padding: 12px;
      border: 2px dashed rgba(31, 75, 79, 0.22);
      font-size: 12px; max-height: 220px; overflow-y: auto;
    }
    .cui-drawer {
      background: #FFF9EE; border-radius: 18px; padding: 14px;
      border: 2px solid #E8B04B; margin-top: 12px;
    }
    .cui-bill-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 10px; }
    .cui-bill {
      border: 2px solid rgba(31,75,79,0.2); border-radius: 12px;
      padding: 8px 6px; font-family: inherit; font-weight: 900; font-size: 13px;
      cursor: pointer; background: linear-gradient(180deg, #dff5ec, #b8e4d4); color: #1F4B4F;
      box-shadow: 0 4px 0 rgba(31,75,79,0.16);
    }
    .cui-bill:active { transform: translateY(2px); }
    .cui-keypad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; max-width: 240px; margin: 0 auto 10px; }
    .cui-pos-screen {
      background: #172f32; color: #95f2db; font-weight: 900; font-size: 22px;
      border-radius: 12px; padding: 8px 12px; text-align: center;
      letter-spacing: 1px; margin-bottom: 10px; border: 2px solid #2b4c50;
    }
  `;
  document.head.appendChild(style);
}

export interface CashierUIProps {
  customer: CustomerSimSnapshot;
  queueCount: number;
  scannedCount: number;
  cashChangeSum: number;
  cardKeypadStr: string;
}

export function renderCashierUI(opts: CashierUIProps): string {
  ensureCashierStyles();
  const c = opts.customer;

  const flatUnits: Array<{ productId: string; labelAr: string; emoji: string; unitPrice: number }> = [];
  for (const line of c.cartItems) {
    const def = MARKET_PRODUCT_MAP[line.productId];
    for (let i = 0; i < line.qty; i++) {
      flatUnits.push({
        productId: line.productId,
        labelAr: def?.labelAr || line.productId,
        emoji: def?.emoji || "📦",
        unitPrice: line.unitPrice,
      });
    }
  }

  const allScanned = opts.scannedCount >= flatUnits.length;
  const scannedTotal = flatUnits.slice(0, opts.scannedCount).reduce((s, u) => s + u.unitPrice, 0);
  const dueChange = Math.max(0, c.cashTendered - c.totalPrice);
  const bills = [1, 5, 10, 20, 50, 100];

  return `
    <div class="cui-backdrop" id="cashier-backdrop">
      <div class="cui-card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
          <div>
            <h2 style="margin:0; font-size:18px; font-weight:900; color:#1F4B4F;">
              🧾 محطة الكاشير — ${c.avatarEmoji} ${c.nameAr} ${c.isVip ? "👑" : ""}
            </h2>
            <div style="font-size:12px; color:#5a7577; font-weight:800;">
              المرحلة: ${allScanned ? "2️⃣ التحصيل والدفع" : "1️⃣ مسح الباركود على السير"} · منتظرين في الطابور: ${opts.queueCount}
            </div>
          </div>
          <button class="clay-btn btn-ghost" id="btn-cashier-close" style="padding:6px 12px;">✕</button>
        </div>

        <div class="cui-split">
          <div>
            <div style="font-weight:900; font-size:13px; margin-bottom:6px;">
              🔍 السير الكهربائي (${opts.scannedCount}/${flatUnits.length} ممسوح):
            </div>
            <div class="cui-conveyor">
              ${flatUnits
                .map((u, idx) => {
                  const done = idx < opts.scannedCount;
                  const isNext = idx === opts.scannedCount;
                  const stateCls = done ? "scanned" : isNext ? "next" : "pending";
                  return `
                    <button class="cui-item-btn ${stateCls}" data-scan-unit="${idx}" ${done ? "disabled" : ""}>
                      <span style="font-size:22px;">${u.emoji}</span>
                      <span style="font-size:11px; font-weight:900;">${u.unitPrice} ج.م</span>
                      <span style="font-size:10px; font-weight:800;">${done ? "✅ تم" : isNext ? "📍 امسح" : "⏳"}</span>
                    </button>
                  `;
                })
                .join("")}
            </div>
          </div>

          <div class="cui-receipt">
            <div style="font-weight:900; text-align:center; border-bottom:1px dashed #9cb3b5; padding-bottom:4px; margin-bottom:6px;">
              🧾 فاتورة العميل (الحي)
            </div>
            ${
              opts.scannedCount === 0
                ? `<div style="text-align:center; color:#7c9496; padding:16px 0;">اضغط على الصنف المحدد على السير لمسحه...</div>`
                : flatUnits
                    .slice(0, opts.scannedCount)
                    .map(
                      (u, idx) => `
                        <div style="display:flex; justify-content:space-between; font-weight:700; padding:2px 0;">
                          <span>#${idx + 1} ${u.emoji} ${u.labelAr}</span>
                          <span>${u.unitPrice} ج.م</span>
                        </div>
                      `,
                    )
                    .join("")
            }
            <div style="border-top:2px solid #1F4B4F; margin-top:8px; padding-top:6px; display:flex; justify-content:space-between; font-weight:900; font-size:13.5px;">
              <span>الممسوح: ${scannedTotal} ج.م</span>
              <span>الإجمالي: ${c.totalPrice} ج.م</span>
            </div>
          </div>
        </div>

        ${
          !allScanned
            ? `<div style="margin-top:12px; text-align:center; padding:12px; border-radius:14px; background:#FFF9EE; border:2px dashed #E8B04B; font-weight:900; font-size:13px;">
                 👆 امسح باقي المنتجات على السير لفتح درج الفلوس أو جهاز الكارت!
               </div>`
            : c.paymentMethod === "cash"
              ? `
                <div class="cui-drawer">
                  <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; font-weight:900; font-size:13.5px; margin-bottom:10px;">
                    <span>💵 المدفوع (Tendered): <b>${c.cashTendered} ج.م</b></span>
                    <span>🧾 الإجمالي (Total): <b>${c.totalPrice} ج.م</b></span>
                    <span style="color:#C4623F;">🪙 الباقي للعميل: <b>${dueChange} ج.م</b></span>
                  </div>
                  <div style="font-size:11.5px; color:#5a7577; font-weight:700; margin-bottom:8px;">
                    اضغط على الفئات لإرجاع الباقي (${opts.cashChangeSum} ج.م) — كليك يمين أو تصفير للمسح:
                  </div>
                  <div class="cui-bill-grid">
                    ${bills
                      .map((b) => `<button class="cui-bill" data-add-bill="${b}">💵 ${b} ج.م</button>`)
                      .join("")}
                  </div>
                  <div style="display:flex; gap:8px;">
                    <button class="clay-btn btn-ghost" id="btn-clear-cash">🔄 تصفير (${opts.cashChangeSum})</button>
                    <button class="clay-btn btn-mint" style="flex:1; font-size:14px;" id="btn-confirm-cash">
                      ✅ تأكيد العملية (${opts.cashChangeSum} / ${dueChange} ج.م)
                    </button>
                  </div>
                </div>
              `
              : `
                <div class="cui-drawer">
                  <div style="display:flex; justify-content:space-between; font-weight:900; font-size:13.5px; margin-bottom:8px;">
                    <span>💳 الدفع بالفيزا (POS)</span>
                    <span>اكتب الإجمالي المطلوب: <b style="color:#C4623F;">${c.totalPrice} ج.م</b></span>
                  </div>
                  <div class="cui-pos-screen">${opts.cardKeypadStr || "0"} ج.م</div>
                  <div class="cui-keypad">
                    ${["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"]
                      .map((k) => `<button class="clay-btn btn-ghost" style="font-weight:900; font-size:15px;" data-pos-key="${k}">${k}</button>`)
                      .join("")}
                  </div>
                  <button class="clay-btn btn-coral" style="width:100%; font-size:14px;" id="btn-confirm-card">
                    ✅ تأكيد العملية (Enter)
                  </button>
                </div>
              `
        }
      </div>
    </div>
  `;
}

export class CashierUI {
  static render(opts: CashierUIProps): string {
    return renderCashierUI(opts);
  }
}

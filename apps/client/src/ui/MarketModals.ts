import {
  MAX_UNITS_PER_FURNITURE_SLOT,
  SHOP_EXPANSIONS,
  SHOP_FURNITURE_CATALOG,
  calcWholesaleBoxCost,
  checkProductRestockCompatibility,
  evaluatePriceSentiment,
  getFurnitureTierSlotCount,
} from "@mashro3/shared";
import type {
  CustomerCartItem,
  CustomerSimSnapshot,
  PlacedFurnitureRecord,
} from "@mashro3/shared/types";
import { FURNITURE_TO_SPRITE_KEY, renderSpriteThumb, shelfSpriteForRatio, spriteUrl } from "../assets/supermarketSprites";
import { renderInlineShelfUpgradeBanner } from "../engine/FurnitureUpgradeSystem";

export interface ProductStateView {
  id: string;
  labelAr: string;
  emoji: string;
  category: string;
  department?: string;
  wholesaleCost: number;
  marketPrice: number;
  retailPrice: number;
  boxCapacity: number;
  shelfStock: number;
  storageBoxes: number;
  isTrending: boolean;
}

export interface DeliveryView {
  id: string;
  productId: string;
  labelAr: string;
  emoji: string;
  units: number;
  secondsLeft: number;
  totalSeconds?: number;
}

export interface SidewalkBoxView {
  id: string;
  productId: string;
  labelAr: string;
  emoji: string;
  units: number;
  maxUnits: number;
}

export interface HeldBoxView {
  productId: string;
  labelAr: string;
  emoji: string;
  units: number;
  maxUnits: number;
  boxCount?: number;
  extraBoxes?: Array<{ productId: string; labelAr: string; emoji: string; units: number }>;
}

export function formatDayClock(minutes: number): string {
  const m = Math.max(540, Math.min(1260, Math.round(minutes)));
  const h24 = Math.floor(m / 60);
  const min = m % 60;
  const suffix = h24 >= 12 ? "م" : "ص";
  const h12 = h24 > 12 ? h24 - 12 : h24 === 0 ? 12 : h24;
  return `${h12}:${String(min).padStart(2, "0")} ${suffix}`;
}

export function renderMarketOsModal(opts: {
  tab: "orders" | "pricing" | "furniture";
  cash: number;
  gridTier: number;
  gridSize: number;
  cameraInstalled: boolean;
  aiCashierHired: boolean;
  products: ProductStateView[];
  cart: Record<string, number>;
  deliveries: DeliveryView[];
  sidewalkBoxes: SidewalkBoxView[];
}): string {
  let cartCost = 0;
  let cartBoxes = 0;
  for (const [pid, boxes] of Object.entries(opts.cart)) {
    if (boxes > 0) {
      cartBoxes += boxes;
      cartCost += calcWholesaleBoxCost(pid, boxes);
    }
  }

  const nextExp = SHOP_EXPANSIONS.find((e) => e.tier === opts.gridTier + 1);

  const ordersTab = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
      <div style="font-size:12px; color:#5a6d6e; font-weight:700;">
        اطلب كراتين البضاعة بالجملة — توصل خلال 12 ثانية على الرصيف بره المحل 🚚
      </div>
      ${
        opts.deliveries.length > 0
          ? `<span class="badge" style="background:#fff0d4; color:#8d5510;">🚚 في الطريق: ${opts.deliveries.length} كرتونة (${opts.deliveries[0].secondsLeft}ث)</span>`
          : ""
      }
      ${
        opts.sidewalkBoxes.length > 0
          ? `<span class="badge" style="background:#e2f6ef; color:#1f6c4a;">📦 على الرصيف: ${opts.sidewalkBoxes.length} كرتونة جاهزة للاستلام</span>`
          : ""
      }
    </div>

    <div class="marketos-grid">
      ${opts.products
        .map((p) => {
          const qty = opts.cart[p.id] || 0;
          const boxCost = p.wholesaleCost * p.boxCapacity;
          return `
            <div class="marketos-item-card">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <div style="font-weight:900; font-size:14px; color:var(--teal);">
                  ${p.emoji} ${p.labelAr}
                  ${p.isTrending ? `<span class="badge" style="background:#ffe4dc; color:#c4452b;">🔥 ترند</span>` : ""}
                </div>
                <span class="badge">${p.category === "fridge" ? "🧊 ثلاجة" : "🗄️ رف"}</span>
              </div>
              <div style="font-size:11.5px; color:var(--muted); margin:4px 0;">
                سعر الكرتونة (${p.boxCapacity} قطعة): <b>${boxCost} ج.م</b> · رفوف: <b>${p.shelfStock}</b> · مخزن: <b>${p.storageBoxes}</b>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-top:6px;">
                <div style="display:flex; align-items:center; gap:6px;">
                  <button class="clay-btn btn-ghost" style="padding:4px 10px;" data-cart-delta="${p.id}:-1">-</button>
                  <b style="min-width:20px; text-align:center;">${qty}</b>
                  <button class="clay-btn btn-mint" style="padding:4px 10px;" data-cart-delta="${p.id}:1">+</button>
                </div>
                <span style="font-size:12px; font-weight:800; color:#8d5510;">
                  ${qty > 0 ? `${qty * boxCost} ج.م` : `سوق: ${p.marketPrice} ج.م/قطعة`}
                </span>
              </div>
            </div>
          `;
        })
        .join("")}
    </div>

    <div style="display:flex; justify-content:space-between; align-items:center; margin-top:12px; padding-top:10px; border-top:2px dashed rgba(31,75,79,0.16); gap:10px;">
      <div style="font-weight:900; color:var(--teal);">
        إجمالي السلة (${cartBoxes} كرتونة): <span style="color:var(--terracotta);">${cartCost.toLocaleString("en-US")} ج.م</span>
      </div>
      <button class="clay-btn btn-primary" id="btn-pc-place-order" ${cartBoxes === 0 ? "disabled" : ""}>
        تأكيد وطلب التوصيل 🚚
      </button>
    </div>
  `;

  const pricingTab = `
    <div style="font-size:12px; color:var(--muted); font-weight:700; margin-bottom:10px;">
      👔 تحكّم المدير في أسعار البيع — السعر العادل يزود الزباين، والغالي يطلع فقاعات غضب ويقلل السمعة!
    </div>
    <div class="marketos-grid">
      ${opts.products
        .map((p) => {
          const sent = evaluatePriceSentiment(p.retailPrice, p.marketPrice);
          const badge =
            sent.sentiment === "cheap"
              ? `<span class="badge" style="background:#dff5e9; color:#23754a;">عرض مغري 💚</span>`
              : sent.sentiment === "fair"
                ? `<span class="badge" style="background:#fff4d9; color:#8a6110;">سعر عادل 🟡</span>`
                : `<span class="badge" style="background:#ffe2dc; color:#a82e20;">غالي 🔴</span>`;
          return `
            <div class="marketos-item-card">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <b style="color:var(--teal);">${p.emoji} ${p.labelAr}</b>
                ${badge}
              </div>
              <div style="font-size:11.5px; color:var(--muted); margin:4px 0;">
                سعر السوق: <b>${p.marketPrice} ج.م</b> · ربح القطعة: <b>${p.retailPrice - p.wholesaleCost} ج.م</b>
              </div>
              <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; margin-top:6px;">
                <button class="clay-btn btn-ghost" style="padding:4px 10px;" data-price-step="${p.id}:-2">-2</button>
                <button class="clay-btn btn-ghost" style="padding:4px 10px;" data-price-step="${p.id}:-1">-1</button>
                <b style="font-size:15px; color:var(--terracotta);">${p.retailPrice} ج.م</b>
                <button class="clay-btn btn-mint" style="padding:4px 10px;" data-price-step="${p.id}:1">+1</button>
                <button class="clay-btn btn-mint" style="padding:4px 10px;" data-price-step="${p.id}:2">+2</button>
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;

  const furnitureTab = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
      <div style="font-size:12px; color:var(--muted); font-weight:700;">
        📐 مساحة المحل الحالية: <b>${opts.gridSize}×${opts.gridSize}</b> · اشتري أثاث وحطه على الشبكة!
      </div>
      ${
        nextExp
          ? `<button class="clay-btn btn-mustard" id="btn-pc-expand">🏗️ ${nextExp.labelAr} (${nextExp.cost} ج.م)</button>`
          : `<span class="badge" style="background:#dff5e9; color:#23754a;">🏆 أقصى توسعة هايبر ماركت!</span>`
      }
    </div>

    <div class="marketos-grid">
      ${SHOP_FURNITURE_CATALOG.map((item) => {
        const ownedUnique =
          (item.id === "security_camera" && opts.cameraInstalled) ||
          (item.id === "ai_cashier" && opts.aiCashierHired);
        const isGridPlaceable =
          item.id === "shelf_mint" ||
          item.id === "fridge_double" ||
          item.id === "counter_coral" ||
          item.id === "storage_rack";
        return `
          <div class="marketos-item-card">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <b style="color:var(--teal);">${item.emoji} ${item.titleAr}</b>
              <span class="badge">${item.cost} ج.م</span>
            </div>
            <div style="font-size:11.5px; color:var(--muted); margin:6px 0; min-height:30px;">${item.descAr}</div>
            ${
              ownedUnique
                ? `<button class="clay-btn btn-ghost" style="width:100%;" disabled>تم التركيب ✅</button>`
                : isGridPlaceable
                  ? `<button class="clay-btn btn-primary" style="width:100%;" data-buy-place="${item.id}">📐 شراء ووضع بالماوس</button>`
                  : `<button class="clay-btn btn-mint" style="width:100%;" data-buy-instant="${item.id}">شراء وتفعيل ✨</button>`
            }
          </div>
        `;
      }).join("")}
    </div>
  `;

  return `
    <div class="modal-backdrop" id="marketos-backdrop">
      <div class="clay-card marketos-modal">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:10px;">
          <div style="display:flex; align-items:center; gap:10px;">
            <span style="font-size:24px;">🖥️</span>
            <div>
              <h2 style="font-size:18px; font-weight:900; color:var(--teal);">كمبيوتر الإدارة — MarketOS</h2>
              <div style="font-size:11.5px; color:var(--muted); font-weight:700;">خزينة المشروع: <b>${opts.cash.toLocaleString("en-US")} ج.م</b></div>
            </div>
          </div>
          <button class="clay-btn btn-ghost" id="btn-pc-close">إغلاق ✕</button>
        </div>

        <div class="role-tabs" style="grid-template-columns: repeat(3, 1fr); margin-bottom:12px;">
          <button class="role-tab ${opts.tab === "orders" ? "active" : ""}" data-pc-tab="orders">📦 طلبات الجملة</button>
          <button class="role-tab ${opts.tab === "pricing" ? "active" : ""}" data-pc-tab="pricing">🏷️ التسعير الديناميكي</button>
          <button class="role-tab ${opts.tab === "furniture" ? "active" : ""}" data-pc-tab="furniture">🪑 الأثاث والتوسعة</button>
        </div>

        ${opts.tab === "orders" ? ordersTab : opts.tab === "pricing" ? pricingTab : furnitureTab}
      </div>
    </div>
  `;
}

export function renderCashierModal(opts: {
  customer: CustomerSimSnapshot;
  scannedCount: number;
  cashChangeSum: number;
  cardKeypadStr: string;
}): string {
  const c = opts.customer;
  const items: CustomerCartItem[] = c.cartItems;
  const totalUnits = items.reduce((s, it) => s + it.qty, 0);
  const allScanned = opts.scannedCount >= totalUnits;
  const dueChange = Math.max(0, c.cashTendered - c.totalPrice);
  const patiencePct = Math.round((c.patience / Math.max(1, c.maxPatience)) * 100);

  // Flatten individual scannable units for conveyor belt
  const flatUnits: Array<{ labelAr: string; emoji: string; price: number; idx: number }> = [];
  let seq = 0;
  for (const it of items) {
    for (let k = 0; k < it.qty; k++) {
      flatUnits.push({ labelAr: it.labelAr, emoji: it.emoji, price: it.unitPrice, idx: seq++ });
    }
  }

  return `
    <div class="modal-backdrop" id="cashier-backdrop">
      <div class="clay-card cashier-modal">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <div>
            <h2 style="font-size:18px; font-weight:900; color:var(--teal);">
              🧾 محطة الكاشير — ${c.avatarEmoji} ${c.nameAr} ${c.isVip ? "⭐ VIP" : ""}
            </h2>
            <div class="patience-bar" style="width:220px;"><div class="patience-fill ${patiencePct < 35 ? "low" : ""}" style="width:${patiencePct}%;"></div></div>
          </div>
          <button class="clay-btn btn-ghost" id="btn-cashier-close">إغلاق ✕</button>
        </div>

        <div class="cashier-split">
          <!-- Conveyor Belt Scanner -->
          <div style="background:#fff; border-radius:16px; padding:12px; border:2px solid rgba(31,75,79,0.12);">
            <div style="font-weight:900; font-size:13px; color:var(--teal); margin-bottom:8px;">
              1️⃣ امسح المنتجات على السير (${opts.scannedCount}/${totalUnits})
            </div>
            <div class="conveyor-belt">
              ${flatUnits
                .map((u) => {
                  const done = u.idx < opts.scannedCount;
                  const isNext = u.idx === opts.scannedCount;
                  return `
                    <button class="belt-item-btn ${done ? "scanned" : isNext ? "next" : ""}" data-scan-unit="${u.idx}" ${done ? "disabled" : ""}>
                      <span style="font-size:24px;">${u.emoji}</span>
                      <span style="font-size:11px; font-weight:800;">${u.labelAr}</span>
                      <span style="font-size:11px; color:var(--terracotta); font-weight:900;">${done ? "✅ اتسحب" : `${u.price} ج.م`}</span>
                    </button>
                  `;
                })
                .join("")}
            </div>

            <div style="margin-top:10px; background:#f8f3e8; border-radius:12px; padding:8px 10px; font-size:12px;">
              <div style="font-weight:900; margin-bottom:4px;">🧾 الفاتورة:</div>
              ${items
                .map(
                  (it) =>
                    `<div style="display:flex; justify-content:space-between;"><span>${it.emoji} ${it.labelAr} × ${it.qty}</span><b>${it.unitPrice * it.qty} ج.م</b></div>`,
                )
                .join("")}
              <div style="border-top:1.5px dashed #c8b69a; margin-top:6px; padding-top:4px; display:flex; justify-content:space-between; font-size:14px; font-weight:900; color:var(--teal);">
                <span>الإجمالي:</span>
                <span>${c.totalPrice} ج.م</span>
              </div>
            </div>
          </div>

          <!-- Payment Phase -->
          <div style="background:#fff; border-radius:16px; padding:12px; border:2px solid rgba(31,75,79,0.12); opacity:${allScanned ? 1 : 0.55};">
            <div style="font-weight:900; font-size:13px; color:var(--teal); margin-bottom:8px;">
              2️⃣ مرحلة الدفع (${c.paymentMethod === "cash" ? "💵 كاش" : "💳 بطاقة فيزا"})
            </div>

            ${
              c.paymentMethod === "cash"
                ? `
                  <div style="background:#fff7e2; border-radius:12px; padding:9px; font-size:12.5px; margin-bottom:10px;">
                    <div>العميل دفعلك: <b style="font-size:15px;">${c.cashTendered} ج.م</b></div>
                    <div>الباقي المفروض ترجعه: <b style="font-size:15px; color:var(--terracotta);">${dueChange} ج.م</b></div>
                    <div style="margin-top:4px;">اللي جمّعته في إيدك: <b style="font-size:16px; color:${opts.cashChangeSum === dueChange ? "#23754a" : "#1f4b4f"};">${opts.cashChangeSum} ج.م</b></div>
                  </div>
                  <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; margin-bottom:10px;">
                    ${[50, 20, 10, 5, 1]
                      .map((bill) => `<button class="clay-btn btn-mustard" data-add-bill="${bill}" ${!allScanned ? "disabled" : ""}>+${bill} ج.م</button>`)
                      .join("")}
                    <button class="clay-btn btn-ghost" id="btn-clear-cash" ${!allScanned ? "disabled" : ""}>مسح ↺</button>
                  </div>
                  <button class="clay-btn btn-primary" style="width:100%;" id="btn-confirm-cash" ${!allScanned ? "disabled" : ""}>
                    تسليم الباقي وإتمام البيع ✅
                  </button>
                `
                : `
                  <div style="background:#eef7f5; border-radius:12px; padding:9px; font-size:12.5px; margin-bottom:8px;">
                    <div>اكتب المبلغ المطلوب (<b>${c.totalPrice} ج.م</b>) على ماكينة الفيزا:</div>
                    <div style="margin-top:6px; background:#0e2426; color:#95f5da; font-family:monospace; font-size:20px; font-weight:900; padding:8px 12px; border-radius:10px; text-align:center;">
                      ${opts.cardKeypadStr || "0"} ج.م
                    </div>
                  </div>
                  <div class="pos-keypad" style="margin-bottom:8px;">
                    ${["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"]
                      .map((k) => `<button class="clay-btn btn-ghost" data-pos-key="${k}" ${!allScanned ? "disabled" : ""}>${k}</button>`)
                      .join("")}
                  </div>
                  <button class="clay-btn btn-primary" style="width:100%;" id="btn-confirm-card" ${!allScanned ? "disabled" : ""}>
                    سحب البطاقة وإتمام البيع 💳
                  </button>
                `
            }
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderShelfInspectModal(opts: {
  furniture: PlacedFurnitureRecord;
  products: ProductStateView[];
  heldBox: HeldBoxView | null;
  sidewalkBoxes?: SidewalkBoxView[];
  readOnly?: boolean;
  cash?: number;
  shopLevel?: number;
}): string {
  const f = opts.furniture;

  if (f.kind === "storage_rack") {
    const stored = opts.products.filter((p) => p.storageBoxes > 0);
    return `
      <div class="modal-backdrop" id="shelf-backdrop">
        <div class="clay-card clay-modal-shell" style="width:min(760px, 96vw);">
          <div class="clay-modal-head" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <h3 style="font-weight:900; color:var(--teal); margin:0;">📦 غرفة المخزن الخلفي (${stored.length} أصناف)</h3>
            <button class="clay-btn btn-ghost" id="btn-shelf-close" style="padding:5px 12px;">إغلاق ✕</button>
          </div>
          <div class="clay-modal-scroll">
          ${
            opts.heldBox && opts.heldBox.units > 0
              ? `<button class="clay-btn btn-primary" style="width:100%; margin-bottom:10px;" id="btn-store-held-box">
                   تخزين كرتونة ${opts.heldBox.emoji} ${opts.heldBox.labelAr} هنا 📥
                 </button>`
              : `<div style="font-size:12px; color:var(--muted); margin-bottom:8px;">اسحب كرتونة جاهزة من المخزن عشان ترصّها على الرفوف:</div>`
          }
          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:7px;">
            ${
              stored.length === 0
                ? `<div class="log-line" style="grid-column:1/-1;">المخزن فاضي حاليًا — اطلب بضاعة من MarketOS!</div>`
                : stored
                    .map(
                      (p) => `
                      <div style="display:flex; justify-content:space-between; align-items:center; background:#fff; padding:6px 10px; border-radius:12px; border:1.5px solid rgba(31,75,79,0.12); gap:6px;">
                        <b style="font-size:12px;">${p.emoji} ${p.labelAr} (${p.storageBoxes})</b>
                        <button class="clay-btn btn-mint" style="padding:4px 9px; font-size:11px;" data-take-rack="${p.id}" ${opts.heldBox ? "disabled" : ""}>حمل 📦</button>
                      </div>
                    `,
                    )
                    .join("")
            }
          </div>
          </div>
        </div>
      </div>
    `;
  }

  const targetSlotCount = Math.max(2, getFurnitureTierSlotCount(f.kind, f.tier) || 4);
  const rawSlots =
    Array.isArray(f.slots) && f.slots.length > 0
      ? f.slots
      : Array.from({ length: targetSlotCount }, (_, idx) => {
          if (idx === 0 && (f.productA || f.countA > 0)) {
            return { productId: f.productA, count: f.countA, maxCount: MAX_UNITS_PER_FURNITURE_SLOT };
          }
          if (idx === Math.floor(targetSlotCount / 2) && (f.productB || f.countB > 0)) {
            return { productId: f.productB, count: f.countB, maxCount: MAX_UNITS_PER_FURNITURE_SLOT };
          }
          return { productId: "", count: 0, maxCount: MAX_UNITS_PER_FURNITURE_SLOT };
        });
  const slots = rawSlots.map((sl) => ({
    ...sl,
    maxCount: sl.maxCount || MAX_UNITS_PER_FURNITURE_SLOT,
  }));
  const gridCols = slots.length <= 2 ? 2 : slots.length === 9 ? 3 : 4;
  const canStock = Boolean(opts.heldBox && opts.heldBox.units > 0);
  const heldProdDef = opts.heldBox ? opts.products.find((p) => p.id === opts.heldBox!.productId) : undefined;
  const heldRestockCheck = opts.heldBox
    ? checkProductRestockCompatibility(opts.heldBox.productId, f.kind, heldProdDef?.labelAr || opts.heldBox.labelAr)
    : undefined;
  const heldCompatible = heldRestockCheck ? heldRestockCheck.allowed : true;
  const storageReady = opts.products.filter(
    (p) => p.storageBoxes > 0 && checkProductRestockCompatibility(p.id, f.kind, p.labelAr).allowed,
  );
  const sidewalkReady = (opts.sidewalkBoxes ?? []).filter((b) =>
    checkProductRestockCompatibility(b.productId, f.kind, b.labelAr).allowed,
  );

  const totalCount = slots.reduce((s, x) => s + (x.count || 0), 0);
  const totalCap = slots.reduce((s, x) => s + (x.maxCount || 12), 0);
  const fillRatio = totalCap > 0 ? totalCount / totalCap : 0;
  const headerSpriteUrl =
    f.kind === "fridge_double"
      ? spriteUrl(fillRatio <= 0.01 ? "fridge_single_empty" : fillRatio < 0.6 ? "fridge_single_full" : "fridge_double_full")
      : f.kind === "shelf_mint"
        ? spriteUrl(shelfSpriteForRatio(fillRatio))
        : spriteUrl(FURNITURE_TO_SPRITE_KEY[f.kind] || "stand_produce");
  const titleMap: Record<string, string> = {
    fridge_double: "🧊 الثلاجة",
    stand_produce: "🥬 ستاند الخضار",
    shelf_mint: "🗄️ الرف",
    ice_cream_freezer: "🍨 ثلاجة الآيس كريم",
    bakery_rack: "🥐 رف المخبوزات والعيش",
    coffee_station: "☕ ركن القهوة والمشروبات",
    dept_produce_scale: "⚖️ قسم الفاكهة والميزان",
    dept_bakery_oven: "🥖 قسم المخبز والفرن البلدي",
    dept_deli_cheese: "🧀 ركن الأجبان والزيتون (ديلي)",
    dept_butcher_fish: "🥩 ثلاجة اللحوم والدواجن والأسماك",
    dept_coffee_slushie: "🥤 ركن القهوة والسلاش",
  };
  const modalTitle = titleMap[f.kind] || "🗄️ الرف";

  return `
    <div class="modal-backdrop" id="shelf-backdrop">
      <div class="clay-card clay-modal-shell" style="width:min(1020px, 97vw); background:#F2E4CB; border:3px solid #7FBFB0; padding:12px 16px;">
        <div class="clay-modal-head" style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:8px; background:#FFF9EE; padding:8px 12px; border-radius:14px; border:2px solid #C4623F;">
          <div style="display:flex; align-items:center; gap:10px;">
            <img src="${headerSpriteUrl}" alt="Shelf" style="width:44px; height:44px; object-fit:contain; filter:drop-shadow(0 3px 5px rgba(0,0,0,0.2));" />
            <div>
              <h3 style="font-weight:900; color:#1F4B4F; margin:0; font-size:16px;">${modalTitle}</h3>
              <div style="font-size:11px; color:#5a7577; font-weight:800;">
                ${totalCount}/${totalCap} · ${f.kind === "fridge_double" ? "ألبان ومشروبات" : f.kind === "stand_produce" ? "خضار وفواكه" : f.kind === "dept_butcher_fish" ? "لحوم ودواجن وأسماك" : f.kind === "dept_deli_cheese" ? "أجبان وزيتون" : "بقالة وسناكس"}
              </div>
            </div>
          </div>
          <button class="clay-btn btn-ghost" id="btn-shelf-close" style="padding:5px 12px;">✕ إغلاق</button>
        </div>
        <div class="clay-modal-scroll">

        ${
          !opts.readOnly
            ? renderInlineShelfUpgradeBanner({
                furniture: f,
                cash: opts.cash ?? 0,
                shopLevel: opts.shopLevel ?? 1,
              })
            : ""
        }

        ${
          opts.readOnly
            ? `<div class="saber-tip" style="margin-bottom:8px; padding:7px 10px; background:#e7f6f3; border-color:#1F4B4F; color:#1F4B4F; font-size:12px;">
                 👀 <b>وضع الزيارة (للمشاهدة فقط)</b> — بتتفرج على أسعار ومنتجات المحل بدون تعديل.
               </div>`
            : canStock
            ? `<div class="saber-tip" style="margin-bottom:8px; padding:7px 10px; display:flex; align-items:center; gap:8px; ${!heldCompatible ? "border-color:#d63c2f; background:#ffe7e4;" : ""}">
                 ${renderSpriteThumb(opts.heldBox!.productId, opts.heldBox!.emoji, 30, "product")}
                 <span style="font-size:12px;">
                   ${
                     heldCompatible
                       ? `📦 في إيدك كرتونة <b>${opts.heldBox!.labelAr}</b> (${opts.heldBox!.units} قطعة) — اضغط <b>+1</b> أو <b>املأ الكل</b> على أي خانة!`
                       : heldRestockCheck?.reasonAr || `❌ لا يمكن وضع ${opts.heldBox!.labelAr} هنا!`
                   }
                 </span>
               </div>`
            : sidewalkReady.length > 0
              ? `<div class="saber-tip" style="margin-bottom:8px; padding:7px 10px;">
                   <div style="font-weight:900; font-size:11.5px; margin-bottom:4px;">📦 كراتين وصلت على الرصيف — التقط واحدة للرص:</div>
                   <div style="display:flex; gap:5px; flex-wrap:wrap;">
                     ${sidewalkReady
                       .map(
                         (sb) =>
                           `<button class="clay-btn btn-mint" style="padding:3px 9px; font-size:11px;" data-quick-pickup="${sb.id}">
                              ${sb.emoji} ${sb.labelAr} (${sb.units}) ✋
                            </button>`,
                       )
                       .join("")}
                   </div>
                 </div>`
              : storageReady.length === 0
                ? `<div class="saber-tip" style="margin-bottom:8px; padding:6px 10px; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                     <span style="font-size:12px;">💡 لرص منتجات على الرفوف، اطلب كراتين الأول من MarketOS أو احمل كرتونة!</span>
                     <button class="clay-btn btn-teal" style="padding:4px 11px; font-size:11px;" id="btn-shelf-open-pc">🖥️ اطلب من MarketOS</button>
                   </div>`
                : `<div class="saber-tip" style="margin-bottom:8px; padding:6px 10px; font-size:12px;">
                     📦 المخزن فيه <b>${storageReady.reduce((s, p) => s + p.storageBoxes, 0)} كرتونة</b> متوافقة — اضغط للرص الفوري بالأسفل!
                   </div>`
        }

        <div style="display:grid; grid-template-columns:repeat(${gridCols}, minmax(0, 1fr)); gap:8px; background:linear-gradient(180deg, #9ad4c6 0%, #7bbcb0 88%, #C4623F 88%); padding:9px; border-radius:16px; border:2px solid #1F4B4F;">
          ${slots
            .map((sl, idx) => {
              const prod = sl.productId ? opts.products.find((p) => p.id === sl.productId) : undefined;
              const tierRows = Math.max(1, Math.ceil(slots.length / gridCols));
              const tier = tierRows - Math.floor(idx / gridCols);
              const cap = sl.maxCount || MAX_UNITS_PER_FURNITURE_SLOT;
              const sameOrEmpty = !sl.productId || sl.count === 0 || (opts.heldBox && sl.productId === opts.heldBox.productId);
              const canPlaceHere = canStock && heldCompatible && sameOrEmpty && sl.count < cap;
              const quickStorageMatch =
                !canStock && storageReady.length > 0
                  ? storageReady.find((sp) => !sl.productId || sl.productId === sp.id || sl.count === 0)
                  : undefined;

              const unitBars = Array.from({ length: cap }, (_, uIdx) => {
                const filled = uIdx < sl.count;
                return `<span style="flex:1; height:7px; border-radius:2px; background:${filled ? "#1F4B4F" : "rgba(31,75,79,0.14)"};"></span>`;
              }).join("");

              return `
              <div style="background:#FFF9EE; border-radius:12px; padding:7px 8px; border:2px solid ${canPlaceHere ? "#2f8a74" : "rgba(31,75,79,0.16)"}; display:flex; flex-direction:column; gap:5px;" data-slot-card="${idx}">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
                  <div style="display:flex; align-items:center; gap:5px; font-weight:900; font-size:11.5px; color:var(--teal); min-width:0;">
                    ${prod ? `${renderSpriteThumb(prod.id, prod.emoji, 24, "product")} <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${prod.labelAr}</span>` : `⬜ خانة #${idx + 1} (دور ${tier})`}
                  </div>
                  <span class="badge" style="background:#f1e4cb; color:#7c4324; font-size:10px; padding:1px 6px;">${sl.count}/${cap}</span>
                </div>
                <div style="display:flex; gap:2px; align-items:center; background:#f8f1e4; padding:3px 4px; border-radius:6px;">
                  ${unitBars}
                </div>
                ${
                  opts.readOnly
                    ? prod
                      ? `<div style="display:flex; align-items:center; justify-content:center;">
                           <b style="font-size:11px; color:#1F4B4F; background:#eef8f5; padding:2px 8px; border-radius:999px;">💰 السعر: ${prod.retailPrice} ج.م</b>
                         </div>`
                      : `<div style="font-size:10px; color:#8ba1a3; text-align:center;">خانة فاضية — اضغط أو احمل كرتونة للرص</div>`
                    : canStock
                    ? canPlaceHere
                      ? `<div style="display:flex; gap:3px;">
                           <button class="clay-btn btn-primary" style="flex:1; font-size:10.5px; padding:3px 4px;" data-stock-slot="${idx}:1">+1</button>
                           <button class="clay-btn btn-mustard" style="font-size:10.5px; padding:3px 6px;" data-stock-slot="${idx}:3">+3</button>
                           <button class="clay-btn btn-mint" style="flex:1; font-size:10.5px; padding:3px 4px;" data-stock-slot="${idx}:${cap}">الكل</button>
                         </div>`
                      : `<div style="font-size:10px; color:#9c3a2a; font-weight:800; text-align:center;">
                           ${!heldCompatible ? "⛔ غير مناسب" : sl.count >= cap ? "✅ ممتلئة" : "⚠️ صنف آخر"}
                         </div>`
                    : quickStorageMatch && sl.count < cap
                      ? `<div style="display:flex; gap:3px;">
                           <button class="clay-btn btn-mint" style="flex:1; font-size:10.5px; padding:3px 5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" data-quick-stock="${idx}:${quickStorageMatch.id}">📥 +${Math.min(cap - sl.count, quickStorageMatch.boxCapacity)} ${quickStorageMatch.labelAr}</button>
                           ${prod ? `<button class="clay-btn btn-coral" style="padding:3px 6px; font-size:10.5px;" data-take-slot="${idx}">-1</button>` : ""}
                         </div>`
                      : prod
                        ? `<div style="display:flex; gap:3px; align-items:center; justify-content:space-between;">
                             <button class="clay-btn btn-ghost" style="padding:2px 6px; font-size:10.5px;" data-price-step="${prod.id}:-1">-1ج</button>
                             <b style="font-size:10.5px; color:#1F4B4F;">${prod.retailPrice}ج</b>
                             <button class="clay-btn btn-coral" style="padding:2px 6px; font-size:10.5px;" data-take-slot="${idx}">-1 ↩️</button>
                             <button class="clay-btn btn-mint" style="padding:2px 6px; font-size:10.5px;" data-price-step="${prod.id}:1">+1ج</button>
                           </div>`
                        : `<div style="font-size:10px; color:#6b8385; font-weight:700; text-align:center;">خانة فاضية — اضغط أو احمل كرتونة للرص</div>`
                }
              </div>
            `;
            })
            .join("")}
        </div>
        </div>
      </div>
    </div>
  `;
}

import {
  CATEGORY_REQUIREMENTS,
  CATEGORY_REQUIREMENTS_LIST,
  DEFAULT_UNLOCKED_CATEGORIES,
  DECOR_PROPS_CATALOG,
  FLOOR_THEMES,
  HIDDEN_LEGACY_ORDER_IDS,
  MARKET_PRODUCTS,
  MARKET_PRODUCT_MAP,
  SHOP_EXPANSIONS,
  SHOP_FURNITURE_CATALOG,
  WALL_THEMES,
  calcWholesaleBoxCost,
  checkProductOrderAccess,
  evaluatePriceSentiment,
  getProductCategoryId,
  getProductSubGroupTitleAr,
  hasRequiredEquipmentOnFloor,
  type ElectricityBreakdown,
} from "@mashro3/shared";
import type {
  DepartmentId,
  LedgerEntry,
  MissingCommentRecord,
  PlacedFurnitureRecord,
  ProductMarketInsight,
  ShiftSummary,
} from "@mashro3/shared/types";
import type { DeliveryView, ProductStateView, SidewalkBoxView } from "./MarketModals";
import {
  CATEGORY_ACCENT_HEX,
  CATEGORY_ICON_EMOJI,
  FURNITURE_ACCENT_HEX,
  PRODUCT_EMOJI_FALLBACK,
  renderCurrencyThumb,
  renderSpriteThumb,
} from "../assets/supermarketSprites";
import { countMarketInsightAlerts, renderMarketOSInsightsTab } from "./MarketOSInsightsTab";

let marketOsStylesInjected = false;

export function ensureMarketOsStyles() {
  if (marketOsStylesInjected || typeof document === "undefined") return;
  marketOsStylesInjected = true;
  const style = document.createElement("style");
  style.id = "marketos-clay-styles";
  style.textContent = `
    .mos-backdrop {
      position: fixed; inset: 0; z-index: 10500;
      background: rgba(20, 38, 40, 0.54);
      backdrop-filter: blur(5px);
      display: flex; align-items: center; justify-content: center;
      padding: 10px 14px; direction: rtl; font-family: "Cairo", sans-serif;
      pointer-events: auto;
    }
    .mos-window {
      width: min(1160px, 97vw);
      max-height: min(86vh, 720px);
      display: flex; flex-direction: column;
      overflow: hidden; background: #F2E4CB; color: #1F4B4F;
      border-radius: 24px; border: 3px solid #C4623F;
      padding: 12px 16px;
      box-shadow: 0 22px 48px rgba(15, 32, 34, 0.36), inset 0 2px 0 rgba(255,255,255,0.75);
    }
    .mos-header {
      flex-shrink: 0;
      display: flex; justify-content: space-between; align-items: center;
      gap: 8px; flex-wrap: wrap; padding-bottom: 8px;
      border-bottom: 2px dashed rgba(31, 75, 79, 0.16);
    }
    .mos-open-switch {
      display: inline-flex; align-items: center; gap: 6px;
      border-radius: 999px; border: 2px solid rgba(31,75,79,0.2);
      padding: 5px 12px; font-family: inherit; font-weight: 900; font-size: 12.5px;
      cursor: pointer; transition: transform .12s ease;
      box-shadow: 0 3px 0 rgba(0,0,0,0.12);
    }
    .mos-open-switch:active { transform: translateY(2px); }
    .mos-open-switch.is-open { background: #7FBFB0; color: #0F2E30; }
    .mos-open-switch.is-closed { background: #F07A5B; color: #FFFFFF; }
    .mos-tabs { flex-shrink: 0; display: flex; gap: 6px; margin: 8px 0; flex-wrap: wrap; }
    .mos-scroll-body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior: contain;
      scrollbar-width: thin;
      scrollbar-color: #1F4B4F #F2E4CB;
      scrollbar-gutter: stable;
      padding: 2px 2px 18px 8px;
    }
    .mos-scroll-body::-webkit-scrollbar {
      width: 9px;
    }
    .mos-scroll-body::-webkit-scrollbar-track {
      background: #E8D5B4;
      border-radius: 999px;
    }
    .mos-scroll-body::-webkit-scrollbar-thumb {
      background: #1F4B4F;
      border-radius: 999px;
      border: 2px solid #E8D5B4;
    }
    .mos-scroll-body::-webkit-scrollbar-thumb:hover {
      background: #7FBFB0;
    }
    .mos-footer {
      flex-shrink: 0;
      padding-top: 8px;
      border-top: 2px dashed rgba(31, 75, 79, 0.16);
    }
    .mos-tab-btn {
      border: 2px solid rgba(31, 75, 79, 0.14); border-radius: 12px;
      padding: 6px 12px; font-family: inherit; font-weight: 900; font-size: 12.5px;
      cursor: pointer; background: #FFF8EB; color: #1F4B4F;
    }
    .mos-tab-btn.active { background: #1F4B4F; color: #FFF8EB; border-color: #1F4B4F; }
    .mos-section-block {
      margin-bottom: 12px;
      background: rgba(255, 249, 238, 0.55);
      border: 2px solid rgba(31, 75, 79, 0.12);
      border-radius: 16px;
      padding: 8px 10px 10px;
    }
    .mos-section-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      padding-bottom: 6px;
      margin-bottom: 7px;
      border-bottom: 2px dashed rgba(31, 75, 79, 0.14);
    }
    .mos-subgroup-label {
      font-size: 11.5px;
      font-weight: 900;
      color: #1F4B4F;
      background: #E8D5B4;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 10px;
      border-radius: 999px;
      margin: 7px 0 5px;
    }
    .mos-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
    .mos-grid-5 { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 7px; }
    .mos-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
    @media (max-width: 1024px) {
      .mos-grid-5 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .mos-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .mos-grid-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 720px) {
      .mos-grid-5, .mos-grid, .mos-grid-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    .mos-card {
      background: #FFF9EE; border: 2px solid rgba(31, 75, 79, 0.12);
      border-radius: 14px; padding: 8px 9px;
      box-shadow: 0 4px 10px rgba(31,75,79,0.06), inset 0 1px 0 rgba(255,255,255,0.85);
    }
    .mos-badge {
      display: inline-flex; align-items: center; gap: 3px;
      border-radius: 999px; padding: 2px 7px; font-size: 10.5px; font-weight: 900;
      white-space: nowrap;
    }
    .mos-deal-green { background: #dff7eb; color: #1d7a4a; }
    .mos-deal-yellow { background: #fff4d6; color: #9c660c; }
    .mos-deal-red { background: #ffe5e1; color: #b52d20; }
    .mos-price-input {
      width: 52px; border-radius: 9px; border: 2px solid rgba(31,75,79,0.2);
      padding: 3px 4px; font-family: inherit; font-weight: 900; font-size: 12px;
      text-align: center; background: #FFFFFF; color: #1F4B4F;
    }
    .mos-card.is-short { opacity: 0.78; border-style: dashed; }
    .mos-build-banner {
      background: linear-gradient(135deg, #1F4B4F, #2B676D); color: #FFF8EB;
      border-radius: 14px; padding: 7px 12px; margin-bottom: 8px;
      display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;
    }
    .mos-cart-footer {
      margin-top: 8px; background: #FFF8EB; border: 2px solid #C4623F; border-radius: 14px;
      padding: 8px 12px; display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;
    }
  `;
  document.head.appendChild(style);
}

export interface MarketOSProps {
  tab: "orders" | "pricing" | "insights" | "furniture" | "decor" | "finance";
  cash: number;
  shopName?: string;
  shopLevel?: number;
  shopOpen: boolean;
  gridTier: number;
  gridSize: number;
  cameraInstalled: boolean;
  antiTheftGatesInstalled?: boolean;
  acUnitInstalled?: boolean;
  aiCashierHired: boolean;
  warehousePorterHired?: boolean;
  storeCleanerHired?: boolean;
  departments?: Record<string, number>;
  unlockedCategories?: string[];
  furniture?: PlacedFurnitureRecord[];
  activeDeptFilter?: DepartmentId;
  activeCategoryFilter?: string;
  highlightFurnitureKind?: string | null;
  floorTheme: string;
  wallTheme: string;
  decorProps: string[];
  ambienceScore: number;
  products: ProductStateView[];
  cart: Record<string, number>;
  deliveries: DeliveryView[];
  sidewalkBoxes: SidewalkBoxView[];
  ledger?: LedgerEntry[];
  shiftHistory?: ShiftSummary[];
  marketInsights?: Record<string, ProductMarketInsight>;
  missingComments?: MissingCommentRecord[];
  orderBanShiftsLeft?: number;
  currentElectricityBill?: number;
  unpaidElectricityBill?: number;
  electricityShiftRate?: number;
  electricityGraceWarning?: boolean;
  electricityCutOff?: boolean;
  nonEssentialPowerOn?: boolean;
  electricityBreakdown?: ElectricityBreakdown | null;
}

export function renderMarketOS(opts: MarketOSProps): string {
  ensureMarketOsStyles();

  const list: ProductStateView[] = (
    opts.products.length > 0
      ? opts.products
      : MARKET_PRODUCTS.map((p) => ({
          id: p.id,
          labelAr: p.labelAr,
          emoji: p.emoji,
          category: p.category,
          department: p.department,
          wholesaleCost: p.wholesaleCost,
          marketPrice: p.recommendedPrice,
          retailPrice: p.recommendedPrice,
          boxCapacity: p.boxCapacity,
          shelfStock: 0,
          storageBoxes: 0,
          isTrending: false,
        }))
  ).filter((p) => !HIDDEN_LEGACY_ORDER_IDS.has(p.id));

  const depts: Record<string, number> = { essentials: 1, ...(opts.departments || {}) };
  const unlockedCats: string[] =
    Array.isArray(opts.unlockedCategories) && opts.unlockedCategories.length > 0
      ? opts.unlockedCategories
      : [...DEFAULT_UNLOCKED_CATEGORIES];
  const floorFurniture = Array.isArray(opts.furniture) ? opts.furniture : [];
  const activeCatFilter = opts.activeCategoryFilter || "all";
  const activeCatReq = activeCatFilter !== "all" ? CATEGORY_REQUIREMENTS[activeCatFilter] : undefined;
  const shopLevel = Math.max(1, opts.shopLevel || 1);

  let cartBoxes = 0;
  let cartCost = 0;
  for (const [pid, qty] of Object.entries(opts.cart)) {
    if (qty > 0) {
      const mp = MARKET_PRODUCT_MAP[pid];
      const dLvl = mp ? Math.max(1, depts[mp.department] || 1) : 1;
      cartBoxes += qty;
      cartCost += calcWholesaleBoxCost(pid, qty, dLvl);
    }
  }

  const catCountMap = new Map<string, number>();
  for (const p of list) {
    const cid = getProductCategoryId(p.id);
    catCountMap.set(cid, (catCountMap.get(cid) || 0) + 1);
  }

  const categoryFilterPillsHtml = `
    <div style="display:flex; gap:5px; flex-wrap:wrap; margin-bottom:7px;">
      <button class="clay-btn ${activeCatFilter === "all" ? "btn-teal" : "btn-ghost"}" style="padding:4px 10px; font-size:11px;" data-cat-filter="all">
        🛒 كل الأقسام (${list.length})
      </button>
      ${CATEGORY_REQUIREMENTS_LIST.map((cat) => {
        const isAct = activeCatFilter === cat.id;
        const hasLic = unlockedCats.includes(cat.id);
        const hasEq = hasRequiredEquipmentOnFloor(floorFurniture, cat.id);
        const icon = !hasLic ? "🔒" : !hasEq ? "🪑" : "✅";
        const catIcon = CATEGORY_ICON_EMOJI[cat.id] || "🛒";
        const accent = CATEGORY_ACCENT_HEX[cat.id];
        const cnt = catCountMap.get(cat.id) || cat.products.length;
        const accentStyle = accent && cat.id === "meat_poultry_fish"
          ? `border-color:${accent}; ${hasLic ? `color:${accent};` : ""}`
          : "";
        return `<button class="clay-btn ${isAct ? "btn-teal" : hasLic && hasEq ? "btn-ghost" : "btn-mustard"}" style="padding:4px 9px; font-size:11px; opacity:${hasLic || isAct ? 1 : 0.88}; ${accentStyle}" data-cat-filter="${cat.id}">
          ${catIcon} ${icon} ${cat.nameAr} (${cnt})
        </button>`;
      }).join("")}
    </div>
  `;

  const groupProductsBySubGroup = (items: ProductStateView[], catId: string): Array<{ title: string; items: ProductStateView[] }> => {
    const buckets = new Map<string, ProductStateView[]>();
    for (const item of items) {
      const sg = getProductSubGroupTitleAr(item.id, catId) || "";
      const arr = buckets.get(sg);
      if (arr) arr.push(item);
      else buckets.set(sg, [item]);
    }
    const order = [
      "🍟 شيبسي ومقرمشات",
      "🍫 شوكولاتة وبسكويت",
      "🍚 بقالة جافة وصوصات",
      "🧼 منظفات وعناية منزلية",
      "🥤 مشروبات وعصائر باردة",
      "⚡ طاقة ومياه معدنية",
      "🥛 ألبان وزبادي",
      "",
    ];
    return Array.from(buckets.entries())
      .sort((a, b) => {
        const ia = order.indexOf(a[0]);
        const ib = order.indexOf(b[0]);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      })
      .map(([title, arr]) => ({ title, items: arr }));
  };

  let ordersFooterHtml = "";
  let bodyHtml = "";
  if (opts.tab === "orders") {
    const renderOrderCard = (p: ProductStateView): string => {
      const dLvl = Math.max(1, depts[p.department || "essentials"] || 1);
      const boxPrice = calcWholesaleBoxCost(p.id, 1, dLvl);
      const qty = opts.cart[p.id] || 0;
      const access = checkProductOrderAccess(p.id, unlockedCats, floorFurniture);
      const storTag =
        access.req.id === "ice_cream"
          ? "🍨"
          : access.req.id === "bakery"
            ? "🥐"
            : access.req.id === "coffee"
              ? "☕"
              : access.req.id === "deli_cheese"
                ? "🧀"
                : access.req.id === "meat_poultry_fish"
                  ? "🥩"
                  : p.category === "fridge"
                    ? "🧊"
                    : p.category === "produce"
                      ? "🥬"
                      : "🗄️";
      const prodEmoji = PRODUCT_EMOJI_FALLBACK[p.id] || p.emoji;

      if (!access.allowed) {
        const levelLocked = shopLevel < access.req.minShopLevel;
        const cashLocked = opts.cash < access.req.unlockCost;
        const lockMsg =
          access.lockReason === "license"
            ? levelLocked
              ? `🔒 ترخيص ${access.req.nameAr} يتطلب مستوى محل ${access.req.minShopLevel} (مستواك ${shopLevel})`
              : cashLocked
                ? `🔒 ترخيص ${access.req.nameAr} (${access.req.unlockCost} ج.م) — الكاش الحالي ${Math.floor(opts.cash)} ج.م`
                : `🔒 يتطلب ترخيص ${access.req.nameAr} (${access.req.unlockCost} ج.م)`
            : `🔒 غير متاح: يتطلب شراء وتركيب ${access.req.furnitureNameAr} أولاً!`;
        const actionBtn =
          access.lockReason === "license"
            ? `<button class="clay-btn ${levelLocked || cashLocked ? "btn-ghost" : "btn-mustard"}" style="width:100%; font-size:10px; padding:4px 6px;" data-unlock-category="${access.req.id}">
                 ${levelLocked ? `🔒 يتطلب مستوى ${access.req.minShopLevel}` : cashLocked ? `💸 محتاج ${access.req.unlockCost} ج.م` : `🔓 فتح الترخيص (${access.req.unlockCost}ج)`}
               </button>`
            : `<button class="clay-btn btn-teal" style="width:100%; font-size:10px; padding:4px 6px;" data-goto-furniture="${access.req.requiredFurnitureType}">
                 🛒 شراء ${access.req.furnitureNameAr}
               </button>`;
        return `
          <div class="mos-card is-short" style="position:relative; background:#efe4cf; border:2px dashed #C4623F;">
            <div style="filter:blur(0.7px); opacity:0.6; pointer-events:none;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:5px; margin-bottom:4px;">
                <div style="display:flex; align-items:center; gap:6px; min-width:0;">
                  ${renderSpriteThumb(p.id, prodEmoji, 28, "product")}
                  <b style="font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${p.labelAr}</b>
                </div>
                <span class="mos-badge" style="background:#F2E4CB; color:#1F4B4F;">${storTag}${p.boxCapacity}</span>
              </div>
            </div>
            <div style="font-size:10px; font-weight:900; color:#9c3a2a; line-height:1.35; margin:4px 0 6px;">
              ${lockMsg}
            </div>
            ${actionBtn}
          </div>
        `;
      }

      return `
        <div class="mos-card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:5px; margin-bottom:4px;">
            <div style="display:flex; align-items:center; gap:6px; min-width:0;">
              ${renderSpriteThumb(p.id, prodEmoji, 30, "product")}
              <b style="font-size:11.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${p.labelAr}</b>
            </div>
            ${p.isTrending ? `<span class="mos-badge" style="background:#ffe2d8; color:#c4623f;">🔥</span>` : `<span class="mos-badge" style="background:#F2E4CB; color:#1F4B4F;">${storTag}${p.boxCapacity}</span>`}
          </div>
          <div style="font-size:10.5px; color:#5a7577; font-weight:700; margin-bottom:6px; display:flex; justify-content:space-between;">
            <span>جملة: <b>${boxPrice}ج</b></span>
            <span>رف:<b>${p.shelfStock}</b> · مخزن:<b>${p.storageBoxes}</b></span>
          </div>
          <div style="display:flex; align-items:center; justify-content:space-between; gap:4px;">
            <button class="clay-btn btn-ghost" style="padding:3px 9px; font-size:12px;" data-cart-delta="${p.id}:-1">-</button>
            <b style="font-size:12px;">${qty} كرتونة</b>
            <button class="clay-btn btn-mint" style="padding:3px 9px; font-size:12px;" data-cart-delta="${p.id}:1">+</button>
          </div>
        </div>
      `;
    };

    const categoriesToRender = (
      activeCatFilter === "all"
        ? [...CATEGORY_REQUIREMENTS_LIST].sort((a, b) => {
            const aReady = unlockedCats.includes(a.id) && hasRequiredEquipmentOnFloor(floorFurniture, a.id) ? 0 : unlockedCats.includes(a.id) ? 1 : 2;
            const bReady = unlockedCats.includes(b.id) && hasRequiredEquipmentOnFloor(floorFurniture, b.id) ? 0 : unlockedCats.includes(b.id) ? 1 : 2;
            return aReady - bReady;
          })
        : CATEGORY_REQUIREMENTS_LIST.filter((c) => c.id === activeCatFilter)
    );

    const sectionsHtml = categoriesToRender
      .map((cat) => {
        const catItems = list.filter((p) => getProductCategoryId(p.id) === cat.id);
        if (catItems.length === 0) return "";
        const hasLic = unlockedCats.includes(cat.id);
        const hasEq = hasRequiredEquipmentOnFloor(floorFurniture, cat.id);
        const licLevelLocked = shopLevel < cat.minShopLevel;
        const licCashLocked = opts.cash < cat.unlockCost;
        const headerAction = !hasLic
          ? `<button class="clay-btn ${licLevelLocked || licCashLocked ? "btn-ghost" : "btn-mustard"}" style="padding:4px 11px; font-size:11px;" data-unlock-category="${cat.id}">
               ${licLevelLocked ? `🔒 مستوى محل ${cat.minShopLevel} مطلوب (${cat.unlockCost}ج)` : licCashLocked ? `💸 محتاج ${cat.unlockCost}ج · معاك ${Math.floor(opts.cash)}ج` : `🔓 فتح الترخيص (${cat.unlockCost} ج.م · Lv.${cat.minShopLevel})`}
             </button>`
          : !hasEq
            ? `<button class="clay-btn btn-teal" style="padding:4px 11px; font-size:11px;" data-goto-furniture="${cat.requiredFurnitureType}">
                 🛒 شراء ${cat.furnitureNameAr}
               </button>`
            : `<span class="mos-badge mos-deal-green">✅ متاح (${cat.furnitureNameAr})</span>`;

        const subGroups = groupProductsBySubGroup(catItems, cat.id);
        const innerHtml = subGroups
          .map(
            (sg) => `
              ${sg.title ? `<div class="mos-subgroup-label">${sg.title} (${sg.items.length})</div>` : ""}
              <div class="mos-grid-5">
                ${sg.items.map(renderOrderCard).join("")}
              </div>
            `,
          )
          .join("");

        const catAccent = CATEGORY_ACCENT_HEX[cat.id];
        const catIcon = CATEGORY_ICON_EMOJI[cat.id] || "🛒";
        return `
          <div class="mos-section-block" style="${!hasLic || !hasEq ? "border-color:rgba(196,98,63,0.38); background:rgba(242,228,203,0.55);" : catAccent ? `border-inline-start:4px solid ${catAccent};` : ""}">
            <div class="mos-section-head">
              <div>
                <b style="font-size:13px; color:${catAccent || "#1F4B4F"};">${catIcon} ${cat.nameAr}</b>
                <span style="font-size:11px; color:#5a7577; font-weight:800;"> · ${catItems.length} منتجات · ${cat.furnitureNameAr}</span>
              </div>
              ${headerAction}
            </div>
            ${innerHtml}
          </div>
        `;
      })
      .join("");

    const orderBanShifts = Math.max(0, Math.round(Number(opts.orderBanShiftsLeft || 0)));
    const banBannerHtml =
      orderBanShifts > 0
        ? `<div style="margin-bottom:8px; background:#ffe4e0; border:2px solid #d94c3d; color:#8f1f14; border-radius:12px; padding:8px 12px; font-size:12.5px; font-weight:900;">
             🚫 محلك محظور من طلب بضاعة جديدة لمدة ${orderBanShifts} شيفت بسبب تكرار السرقة!
           </div>`
        : "";

    bodyHtml = `
      ${banBannerHtml}
      ${categoryFilterPillsHtml}
      ${sectionsHtml}
    `;

    ordersFooterHtml = `
      <div class="mos-footer">
        ${
          opts.deliveries.length > 0 || opts.sidewalkBoxes.length > 0
            ? `<div style="margin-bottom:6px; display:flex; gap:8px; flex-wrap:wrap;">
                 ${
                   opts.deliveries.length > 0
                     ? `<div style="flex:1; background:#e7f6f2; border:1.5px solid #7FBFB0; border-radius:10px; padding:4px 10px; font-size:11.5px; font-weight:800;">
                          🚚 في الطريق: ${opts.deliveries.map((d) => `${d.emoji} ${d.labelAr} (${d.secondsLeft}ث)`).join(" · ")}
                        </div>`
                     : ""
                 }
                 ${
                   opts.sidewalkBoxes.length > 0
                     ? `<div style="flex:1; background:#fff3dc; border:1.5px solid #E8B04B; border-radius:10px; padding:4px 10px; font-size:11.5px; font-weight:800;">
                          📦 على الرصيف: ${opts.sidewalkBoxes.length} كرتونة مستنية الاستلام
                        </div>`
                     : ""
                 }
               </div>`
            : ""
        }
        <div class="mos-cart-footer" style="margin-top:0;">
          <div style="font-weight:900; font-size:13px;">🛒 ${cartBoxes} كرتونة · الإجمالي: <span style="color:#C4623F;">${cartCost} ج.م</span></div>
          <button class="clay-btn btn-coral" id="btn-pc-place-order" style="font-size:12.5px; padding:6px 16px;" ${cartBoxes <= 0 || opts.cash < cartCost || orderBanShifts > 0 ? "disabled" : ""}>
            ${orderBanShifts > 0 ? `🚫 محظور (${orderBanShifts} شيفت)` : "اطلب الآن 🚚"}
          </button>
        </div>
      </div>
    `;
  } else if (opts.tab === "pricing") {
    const renderPriceCard = (p: ProductStateView): string => {
      const evalRes = evaluatePriceSentiment(p.retailPrice, p.marketPrice);
      const cls =
        evalRes.sentiment === "cheap"
          ? "mos-deal-green"
          : evalRes.sentiment === "fair"
            ? "mos-deal-yellow"
            : "mos-deal-red";
      const sentimentText =
        evalRes.sentiment === "cheap"
          ? "🟢 مغري"
          : evalRes.sentiment === "fair"
            ? "🟡 عادل"
            : "🔴 غالي";
      const minP = Math.max(2, Math.floor(p.marketPrice * 0.5));
      const maxP = Math.ceil(p.marketPrice * 2.1);
      return `
        <div class="mos-card" style="display:flex; flex-direction:column; gap:5px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <div style="display:flex; align-items:center; gap:6px; min-width:0;">
              ${renderSpriteThumb(p.id, p.emoji, 28, "product")}
              <div style="min-width:0;">
                <div style="font-weight:900; font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${p.labelAr}</div>
                <div style="font-size:10px; color:#5a7577; font-weight:700;">سوق: ${p.marketPrice}ج · رف: ${p.shelfStock}</div>
              </div>
            </div>
            <span class="mos-badge ${cls}">${sentimentText}</span>
          </div>
          <div style="display:flex; align-items:center; gap:4px;">
            <button class="clay-btn btn-ghost" style="padding:3px 6px; font-size:11px;" data-price-step="${p.id}:-2">-2</button>
            <input type="range" min="${minP}" max="${maxP}" step="1" value="${p.retailPrice}" data-price-slider="${p.id}" style="flex:1; min-width:54px; accent-color:#C4623F;" />
            <input type="number" min="2" max="500" value="${p.retailPrice}" class="mos-price-input" id="price-input-${p.id}" />
            <button class="clay-btn btn-ghost" style="padding:3px 6px; font-size:11px;" data-price-step="${p.id}:2">+2</button>
            <button class="clay-btn btn-teal" style="padding:3px 8px; font-size:11px;" data-price-save="${p.id}">💾</button>
          </div>
        </div>
      `;
    };

    const catsToPrice =
      activeCatFilter === "all"
        ? CATEGORY_REQUIREMENTS_LIST.filter((c) => unlockedCats.includes(c.id))
        : CATEGORY_REQUIREMENTS_LIST.filter((c) => c.id === activeCatFilter);

    const catLockedForPrice = Boolean(activeCatReq && !unlockedCats.includes(activeCatReq.id));
    bodyHtml = `
      ${categoryFilterPillsHtml}
      ${
        catLockedForPrice && activeCatReq
          ? `<div class="mos-build-banner" style="background:linear-gradient(135deg,#9C4729,#C4623F);">
               <b>🔒 قسم ${activeCatReq.nameAr} مقفول — افتح ترخيصه من تبويب البضاعة لتسعير منتجاته.</b>
             </div>`
          : catsToPrice
              .map((cat) => {
                const items = list.filter((p) => getProductCategoryId(p.id) === cat.id);
                if (items.length === 0) return "";
                const subGroups = groupProductsBySubGroup(items, cat.id);
                return `
                  <div class="mos-section-block">
                    <div class="mos-section-head">
                      <b style="font-size:13px; color:#1F4B4F;">${cat.nameAr}</b>
                      <span style="font-size:11px; color:#5a7577; font-weight:800;">${items.length} منتجات</span>
                    </div>
                    ${subGroups
                      .map(
                        (sg) => `
                          ${sg.title ? `<div class="mos-subgroup-label">${sg.title}</div>` : ""}
                          <div class="mos-grid-3">${sg.items.map(renderPriceCard).join("")}</div>
                        `,
                      )
                      .join("")}
                  </div>
                `;
              })
              .join("")
      }
    `;
  } else if (opts.tab === "decor") {
    bodyHtml = `
      <div class="mos-card" style="background:#FFF9EE; border:2px solid #C4623F; padding:7px 11px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
        <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:240px;">
          <b style="font-size:12px; white-space:nowrap;">🪧 يافطة المحل:</b>
          <input class="clay-input" id="input-shop-sign-name" value="${opts.shopName || "سوبر ماركت الصحاب"}" maxlength="28" style="max-width:240px; padding:4px 9px; font-size:12px;" placeholder="اكتب اسم السوبر ماركت..." />
          <button class="clay-btn btn-coral" id="btn-save-shop-name" style="padding:4px 11px; font-size:11.5px; white-space:nowrap;">حفظ اليافطة ✨</button>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          <span style="font-size:11px; font-weight:800; color:#5a7577;">✨ الراحة: <b>${opts.ambienceScore}%</b></span>
          <button class="clay-btn btn-mustard" id="btn-pc-build-mode" style="font-size:11.5px; padding:4px 11px;">🏗️ وضع تعديل الأثاث والديكور [B]</button>
        </div>
      </div>

      <div style="font-weight:900; font-size:12px; margin-bottom:4px;">🧱 أرضيات المحل:</div>
      <div class="mos-grid-5" style="margin-bottom:8px;">
        ${FLOOR_THEMES.map((fl) => {
          const active = opts.floorTheme === fl.id;
          const short = opts.cash < fl.cost;
          return `
            <div class="mos-card ${short && !active ? "is-short" : ""}" style="padding:6px 8px; ${active ? "border-color:#7FBFB0; background:#eefaf6;" : ""}">
              <div style="display:flex; align-items:center; gap:6px; margin-bottom:5px;">
                ${renderSpriteThumb(fl.id, fl.emoji, 28, "decor")}
                <div style="min-width:0;">
                  <b style="font-size:11.5px; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${fl.titleAr}</b>
                  <span style="font-size:10px; color:#5a7577; font-weight:700;">+${fl.ambienceBonus} راحة</span>
                </div>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <b style="font-size:11px; color:#C4623F;">${fl.cost === 0 ? "مجاني" : `${fl.cost}ج`}</b>
                ${
                  active
                    ? `<span class="mos-badge mos-deal-green">✅ مُركّب</span>`
                    : `<button class="clay-btn ${short ? "btn-ghost" : "btn-teal"}" style="font-size:10.5px; padding:3px 8px;" data-buy-floor="${fl.id}">${short ? "نقص كاش" : "تطبيق"}</button>`
                }
              </div>
            </div>
          `;
        }).join("")}
      </div>

      <div style="font-weight:900; font-size:12px; margin-bottom:4px;">🖌️ ألوان الحوائط:</div>
      <div class="mos-grid-5" style="margin-bottom:8px;">
        ${WALL_THEMES.map((wl) => {
          const active = opts.wallTheme === wl.id;
          const short = opts.cash < wl.cost;
          return `
            <div class="mos-card ${short && !active ? "is-short" : ""}" style="padding:6px 8px; ${active ? "border-color:#7FBFB0; background:#eefaf6;" : ""}">
              <div style="display:flex; align-items:center; gap:6px; margin-bottom:5px;">
                <span style="width:22px; height:22px; flex-shrink:0; border-radius:7px; border:2px solid ${wl.trimHex}; background:${wl.wallHex}; display:inline-block;"></span>
                <div style="min-width:0;">
                  <b style="font-size:11.5px; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${wl.titleAr}</b>
                  <span style="font-size:10px; color:#5a7577; font-weight:700;">+${wl.ambienceBonus} راحة</span>
                </div>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <b style="font-size:11px; color:#C4623F;">${wl.cost === 0 ? "مجاني" : `${wl.cost}ج`}</b>
                ${
                  active
                    ? `<span class="mos-badge mos-deal-green">✅ مُطلي</span>`
                    : `<button class="clay-btn ${short ? "btn-ghost" : "btn-mustard"}" style="font-size:10.5px; padding:3px 8px;" data-buy-wall="${wl.id}">${short ? "نقص كاش" : "دهان"}</button>`
                }
              </div>
            </div>
          `;
        }).join("")}
      </div>

      <div style="font-weight:900; font-size:12px; margin-bottom:4px;">🪴 ديكورات وإضاءة:</div>
      <div class="mos-grid-3">
        ${DECOR_PROPS_CATALOG.map((dp) => {
          const owned = opts.decorProps.includes(dp.id);
          const short = opts.cash < dp.cost;
          return `
            <div class="mos-card ${short && !owned ? "is-short" : ""}" style="padding:6px 9px; display:flex; justify-content:space-between; align-items:center; gap:6px; ${owned ? "border-color:#7FBFB0; background:#eefaf6;" : ""}">
              <div style="display:flex; align-items:center; gap:7px; min-width:0;">
                ${renderSpriteThumb(dp.id, dp.emoji, 28, "decor")}
                <div style="min-width:0;">
                  <div style="font-weight:900; font-size:11.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${dp.titleAr}</div>
                  <div style="font-size:10px; color:#5a7577; font-weight:700;">+${dp.ambienceBonus} راحة · ${dp.cost}ج</div>
                  <div style="font-size:9.5px; color:#2f6c60; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${dp.descAr}">${dp.descAr}</div>
                </div>
              </div>
              ${
                owned
                  ? `<button class="clay-btn ${short ? "btn-ghost" : "btn-mint"}" style="font-size:10.5px; padding:4px 9px;" data-buy-place-decor="${dp.id}">${short ? "نقص كاش" : "➕ ضع بالماوس"}</button>`
                  : `<button class="clay-btn ${short ? "btn-ghost" : "btn-coral"}" style="font-size:10.5px; padding:4px 9px;" data-buy-place-decor="${dp.id}">${short ? "نقص كاش" : "📐 ضع بالماوس"}</button>`
              }
            </div>
          `;
        }).join("")}
      </div>
    `;
  } else if (opts.tab === "finance") {
    const ledger = opts.ledger ?? [];
    const shifts = opts.shiftHistory ?? [];
    const totalIncome = ledger.filter((e) => e.kind === "income" && e.category !== "loan").reduce((s, e) => s + e.amount, 0);
    const totalExpense = ledger.filter((e) => e.kind === "expense" && e.category !== "loan").reduce((s, e) => s + e.amount, 0);
    const netLifetime = totalIncome - totalExpense;
    const catTotals = {
      sales: ledger.filter((e) => e.category === "sales" || e.category === "tips").reduce((s, e) => s + e.amount, 0),
      wholesale: ledger.filter((e) => e.category === "wholesale").reduce((s, e) => s + e.amount, 0),
      assets: ledger.filter((e) => e.category === "furniture" || e.category === "decor").reduce((s, e) => s + e.amount, 0),
      ops: ledger.filter((e) => e.category === "rent" || e.category === "wages" || e.category === "electricity").reduce((s, e) => s + e.amount, 0),
    };
    const netCol = netLifetime >= 0 ? "#1F6E5C" : "#b53d2a";

    const pwr = opts.electricityBreakdown;
    const curBill = Math.round(opts.currentElectricityBill ?? 0);
    const unpaidBill = Math.round(opts.unpaidElectricityBill ?? 0);
    const dueTotal = unpaidBill > 0 ? unpaidBill : curBill;
    const powerOn = opts.nonEssentialPowerOn !== false;

    bodyHtml = `
      <div class="mos-card" style="margin-bottom:8px; background:${opts.electricityCutOff ? "#fff0eb" : opts.electricityGraceWarning ? "#fff7df" : "#eef8f6"}; border-color:${opts.electricityCutOff ? "#b52d20" : opts.electricityGraceWarning ? "#E8B04B" : "#7FBFB0"};">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <div>
            <b style="font-size:12.5px; color:#1F4B4F;">
              ⚡ فاتورة الكهرباء الحالية: ${curBill} ج.م
              ${unpaidBill > 0 ? `<span class="mos-badge mos-deal-red">متأخر: ${unpaidBill} ج.م</span>` : ""}
              ${opts.electricityCutOff ? `<span class="mos-badge mos-deal-red">🔌 مفصولة!</span>` : opts.electricityGraceWarning ? `<span class="mos-badge mos-deal-yellow">⚠️ إنذار مهلة شيفت</span>` : `<span class="mos-badge mos-deal-green">معدل ${opts.electricityShiftRate ?? 45}ج/شيفت</span>`}
            </b>
            <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:4px; font-size:10.5px; font-weight:800;">
              <span class="badge">💡 إضاءة: ${pwr?.lightsCost ?? 0}ج</span>
              <span class="badge">❄️ ثلاجات: ${pwr?.fridgesCost ?? 0}ج</span>
              <span class="badge">🌡️ تكييف: ${pwr?.acCost ?? 0}ج</span>
              <span class="badge">🥐 أقسام: ${pwr?.departmentsCost ?? 0}ج</span>
              <span class="badge">🛡️ أمان: ${pwr?.securityCost ?? 0}ج</span>
            </div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button class="clay-btn ${powerOn ? "btn-mustard" : "btn-mint"}" id="btn-pc-toggle-power" style="font-size:11px; padding:5px 10px;">
              ${powerOn ? "🔋 إطفاء الإضاءة والتكييف (توفير)" : "💡 تشغيل الإضاءة والتكييف"}
            </button>
            <button class="clay-btn ${dueTotal > 0 ? "btn-coral" : "btn-ghost"}" id="btn-pc-pay-power" style="font-size:11px; padding:5px 12px;" ${dueTotal <= 0 ? "disabled" : ""}>
              ⚡ سداد (${dueTotal} ج.م)
            </button>
          </div>
        </div>
      </div>

      <div class="mos-grid-3" style="margin-bottom:8px;">
        <div class="mos-card" style="background:#e9f8f2; border-color:#7FBFB0;">
          <div style="font-size:11px; color:#1F6E5C; font-weight:800;">💚 إجمالي الإيرادات</div>
          <div style="font-size:17px; font-weight:900; color:#1F6E5C;">+${totalIncome.toLocaleString("en-US")} ج.م</div>
        </div>
        <div class="mos-card" style="background:#fff0eb; border-color:#F07A5B;">
          <div style="font-size:11px; color:#b53d2a; font-weight:800;">❤️ إجمالي المصروفات</div>
          <div style="font-size:17px; font-weight:900; color:#b53d2a;">-${totalExpense.toLocaleString("en-US")} ج.م</div>
        </div>
        <div class="mos-card" style="background:#FFF9EE; border-color:${netCol};">
          <div style="font-size:11px; color:#5a7577; font-weight:800;">📈 صافي المشروع</div>
          <div style="font-size:17px; font-weight:900; color:${netCol};">${netLifetime >= 0 ? "+" : ""}${netLifetime.toLocaleString("en-US")} ج.م</div>
        </div>
      </div>

      <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
        <span class="mos-badge mos-deal-green">🛒 مبيعات: +${catTotals.sales}ج</span>
        <span class="mos-badge mos-deal-yellow">📦 بضائع: -${catTotals.wholesale}ج</span>
        <span class="mos-badge mos-deal-yellow">🪑 أثاث وديكور: -${catTotals.assets}ج</span>
        <span class="mos-badge mos-deal-red">🏠 إيجار وكهرباء: -${catTotals.ops}ج</span>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1.2fr; gap:10px; align-items:start;">
        <div>
          <div style="font-weight:900; font-size:12px; margin-bottom:5px;">🗓️ آخر الشيفتات:</div>
          <div style="display:grid; gap:5px;">
            ${
              shifts.length === 0
                ? `<div class="mos-card" style="text-align:center; padding:14px; font-size:11.5px; color:#5a7577;">لم ينتهِ أي شيفت بعد</div>`
                : shifts
                    .slice(0, 6)
                    .map(
                      (sh) => `<div class="mos-card" style="padding:5px 9px; display:flex; justify-content:space-between; align-items:center; gap:6px; font-size:11.5px;">
                        <b>#${sh.shiftNumber} (${sh.customersServed}زبون)</b>
                        <span style="color:#1F6E5C; font-weight:800;">+${sh.revenue}ج</span>
                        <span style="color:#b53d2a; font-weight:800;">-${(sh.cogsCost ?? sh.stockCost) + sh.rentCost + sh.wagesCost}ج</span>
                        <b style="color:${sh.netProfit >= 0 ? "#1F6E5C" : "#b53d2a"};">${sh.netProfit >= 0 ? "+" : ""}${sh.netProfit}ج</b>
                      </div>`,
                    )
                    .join("")
            }
          </div>
        </div>

        <div>
          <div style="font-weight:900; font-size:12px; margin-bottom:5px;">📒 آخر العمليات المالية:</div>
          <div style="display:flex; flex-direction:column; gap:4px; background:#FFF9EE; padding:7px; border-radius:12px; border:2px solid rgba(31,75,79,0.12);">
            ${
              ledger.length === 0
                ? `<div style="text-align:center; padding:14px; font-size:11.5px; color:#5a7577;">لا توجد عمليات مالية مسجلة بعد</div>`
                : ledger
                    .slice(0, 7)
                    .map(
                      (e) => `<div style="display:flex; justify-content:space-between; align-items:center; font-size:11.5px; font-weight:800; padding:3px 7px; background:#fff; border-radius:8px;">
                        <span>${e.kind === "income" ? "💚" : "❤️"} ${e.labelAr}</span>
                        <b style="color:${e.kind === "income" ? "#1F6E5C" : "#b53d2a"};">${e.kind === "income" ? "+" : "-"}${e.amount}ج</b>
                      </div>`,
                    )
                    .join("")
            }
          </div>
        </div>
      </div>
    `;
  } else if (opts.tab === "insights") {
    bodyHtml = renderMarketOSInsightsTab({
      cash: opts.cash,
      products: list,
      departments: depts,
      unlockedCategories: unlockedCats,
      insights: opts.marketInsights || {},
      missingComments: opts.missingComments || [],
    });
  } else {
    const nextExp = SHOP_EXPANSIONS.find((e) => e.tier === opts.gridTier + 1);
    const stdAndUtils = SHOP_FURNITURE_CATALOG.filter(
      (it) => !it.deprecatedHidden && it.catalogGroup !== "specialty",
    );
    const specialties = SHOP_FURNITURE_CATALOG.filter(
      (it) => !it.deprecatedHidden && it.catalogGroup === "specialty",
    );
    const renderCard = (item: (typeof SHOP_FURNITURE_CATALOG)[number]) => {
      const isUpgrade = item.catalogGroup === "utility";
      const owned =
        (item.id === "security_camera" && opts.cameraInstalled) ||
        (item.id === "anti_theft_gates" && Boolean(opts.antiTheftGatesInstalled)) ||
        (item.id === "ac_unit" && Boolean(opts.acUnitInstalled)) ||
        (item.id === "ai_cashier" && opts.aiCashierHired) ||
        (item.id === "warehouse_porter" && Boolean(opts.warehousePorterHired)) ||
        (item.id === "store_cleaner" && Boolean(opts.storeCleanerHired));
      const lvlLocked = Boolean(item.requiredLevel && shopLevel < item.requiredLevel);
      const short = opts.cash < item.cost;
      const isHighlighted = Boolean(
        opts.highlightFurnitureKind &&
          (item.id === opts.highlightFurnitureKind ||
            (opts.highlightFurnitureKind === "produce_stand" && item.id === "stand_produce") ||
            (opts.highlightFurnitureKind === "deli_cheese_fridge" && item.id === "dept_deli_cheese") ||
            (opts.highlightFurnitureKind === "butcher_fish_fridge" && item.id === "dept_butcher_fish")),
      );
      const furnAccent = FURNITURE_ACCENT_HEX[item.id];
      const furnFallbackEmoji = PRODUCT_EMOJI_FALLBACK[item.id] || item.emoji;
      return `
        <div class="mos-card ${(short && !owned) || lvlLocked ? "is-short" : ""}" style="padding:7px 8px; ${isHighlighted ? "border:2.5px solid #E8B04B; background:#FFF6DF; box-shadow:0 0 0 3px rgba(232,176,75,0.28);" : furnAccent ? `border:2px solid ${furnAccent}; background:#FFF5F1;` : ""}">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:5px;">
            <div style="display:flex; align-items:center; gap:6px; min-width:0;">
              ${renderSpriteThumb(item.id, furnFallbackEmoji, 30, "furniture")}
              <div style="font-weight:900; font-size:11.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${item.titleAr}</div>
            </div>
            ${item.requiredLevel ? `<span class="mos-badge ${lvlLocked ? "mos-deal-red" : "mos-deal-green"}">Lv.${item.requiredLevel}</span>` : ""}
          </div>
          <div style="font-size:10px; color:#5a7577; font-weight:700; margin:3px 0 6px; min-height:24px;">${item.descAr}</div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
            <b style="color:#C4623F; font-size:11.5px;">🪙 ${item.cost}ج</b>
            ${
              owned
                ? `<span class="mos-badge mos-deal-green">✅ مُفعّل</span>`
                : lvlLocked
                  ? `<span class="mos-badge mos-deal-yellow">🔒 مستوى ${item.requiredLevel}</span>`
                  : isUpgrade
                    ? `<button class="clay-btn ${short ? "btn-ghost" : "btn-teal"}" style="font-size:10.5px; padding:3px 8px;" data-buy-instant="${item.id}">تفعيل</button>`
                    : `<button class="clay-btn ${short ? "btn-ghost" : "btn-mustard"}" style="font-size:10.5px; padding:3px 8px;" data-buy-place="${item.id}">📐 وضع بالشبكة</button>`
            }
          </div>
        </div>
      `;
    };

    bodyHtml = `
      <div class="mos-build-banner">
        <div>
          <b style="font-size:12.5px;">مساحة المحل الحالية: ${opts.gridSize}×${opts.gridSize} · مستوى ${shopLevel}</b>
          <span style="font-size:11px; opacity:0.86;"> · اشترِ رفوف أو أجهزة أمان وتكييف وأقسام جديدة!</span>
        </div>
        <button class="clay-btn btn-mustard" id="btn-pc-build-mode" style="font-size:11.5px; padding:4px 11px;">🏗️ تحريك الأثاث [B]</button>
      </div>
      <div class="mos-grid-5" style="margin-bottom:8px;">
        ${stdAndUtils.map(renderCard).join("")}
      </div>

      <div style="font-weight:900; font-size:12px; color:#1F4B4F; margin-bottom:5px;">✨ أقسام السوبر ماركت المتخصصة (توسيع الدخل والشهرة):</div>
      <div class="mos-grid">
        ${specialties.map(renderCard).join("")}
      </div>

      ${
        nextExp
          ? `<div class="mos-cart-footer" style="border-color:#7FBFB0; margin-top:8px;">
               <div>
                 <b style="font-size:13px;">📐 توسيع المحل: ${nextExp.labelAr}</b>
                 <span style="font-size:11px; color:#5a7577; font-weight:700;"> · يزود شبكة المربعات لـ ${nextExp.gridSize}×${nextExp.gridSize}</span>
               </div>
               <button class="clay-btn btn-coral" id="btn-pc-expand" style="font-size:12px; padding:5px 14px;" ${opts.cash < nextExp.cost ? "disabled" : ""}>
                 توسعة (${nextExp.cost} ج.م) 🚀
               </button>
             </div>`
          : `<div style="margin-top:8px; text-align:center; font-weight:900; color:#1F4B4F; font-size:12.5px;">🏆 المحل واصل لأكبر مساحة (24×24)!</div>`
      }
    `;
  }

  return `
    <div class="mos-backdrop" id="marketos-backdrop">
      <div class="mos-window">
        <div class="mos-header">
          <div>
            <h2 style="margin:0; font-size:17px; font-weight:900; color:#1F4B4F;">💻 MarketOS</h2>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="stat-pill cash" style="display:inline-flex; align-items:center; gap:5px;">
              ${renderCurrencyThumb(1, 18)}
              ${renderCurrencyThumb(opts.cash >= 200 ? 200 : opts.cash >= 100 ? 100 : 20, 15)}
              <span>${opts.cash.toLocaleString("en-US")} ج.م</span>
            </span>
            <button class="mos-open-switch ${opts.shopOpen ? "is-open" : "is-closed"}" id="btn-pc-toggle-open">
              ${opts.shopOpen ? "🟢 مفتوح" : "🔴 مغلق"}
            </button>
            <button class="clay-btn btn-ghost" id="btn-pc-close" style="padding:6px 12px;">✕</button>
          </div>
        </div>

        <div class="mos-tabs">
          <button class="mos-tab-btn ${opts.tab === "orders" ? "active" : ""}" data-pc-tab="orders">📦 البضاعة</button>
          <button class="mos-tab-btn ${opts.tab === "pricing" ? "active" : ""}" data-pc-tab="pricing">🏷️ الأسعار</button>
          <button class="mos-tab-btn ${opts.tab === "insights" ? "active" : ""}" data-pc-tab="insights">📊 تحليل السوق والطلب${(() => {
            const c =
              countMarketInsightAlerts(list, depts, opts.marketInsights || {}, unlockedCats) +
              (Array.isArray(opts.missingComments) ? opts.missingComments.length : 0);
            return c > 0 ? ` <span class="mos-badge mos-deal-red">${c}</span>` : "";
          })()}</button>
          <button class="mos-tab-btn ${opts.tab === "furniture" ? "active" : ""}" data-pc-tab="furniture">🏗️ الأثاث</button>
          <button class="mos-tab-btn ${opts.tab === "decor" ? "active" : ""}" data-pc-tab="decor">🎨 الديكور</button>
          <button class="mos-tab-btn ${opts.tab === "finance" ? "active" : ""}" data-pc-tab="finance">📊 التحليلات</button>
        </div>

        <div class="mos-scroll-body">
          ${bodyHtml}
        </div>
        ${ordersFooterHtml}
      </div>
    </div>
  `;
}

export class MarketOS {
  static render(opts: MarketOSProps): string {
    return renderMarketOS(opts);
  }
}

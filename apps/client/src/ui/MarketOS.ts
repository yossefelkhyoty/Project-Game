import {
  DECOR_PROPS_CATALOG,
  FLOOR_THEMES,
  MARKET_PRODUCTS,
  SHOP_EXPANSIONS,
  SHOP_FURNITURE_CATALOG,
  WALL_THEMES,
  calcWholesaleBoxCost,
  evaluatePriceSentiment,
} from "@mashro3/shared";
import type { DeliveryView, ProductStateView, SidewalkBoxView } from "./MarketModals";
import { renderSpriteThumb } from "../assets/supermarketSprites";

let marketOsStylesInjected = false;

export function ensureMarketOsStyles() {
  if (marketOsStylesInjected || typeof document === "undefined") return;
  marketOsStylesInjected = true;
  const style = document.createElement("style");
  style.id = "marketos-clay-styles";
  style.textContent = `
    .mos-backdrop {
      position: fixed; inset: 0; z-index: 90;
      background: rgba(20, 38, 40, 0.54);
      backdrop-filter: blur(5px);
      display: flex; align-items: center; justify-content: center;
      padding: 16px; direction: rtl; font-family: "Cairo", sans-serif;
      pointer-events: auto;
    }
    .mos-window {
      width: 100%; max-width: 820px; max-height: 90vh;
      overflow-y: auto; background: #F2E4CB; color: #1F4B4F;
      border-radius: 26px; border: 3px solid #C4623F;
      padding: 18px 20px;
      box-shadow: 0 22px 48px rgba(15, 32, 34, 0.36), inset 0 2px 0 rgba(255,255,255,0.75);
    }
    .mos-header {
      display: flex; justify-content: space-between; align-items: center;
      gap: 10px; flex-wrap: wrap; padding-bottom: 12px;
      border-bottom: 2px dashed rgba(31, 75, 79, 0.16);
    }
    .mos-open-switch {
      display: inline-flex; align-items: center; gap: 8px;
      border-radius: 999px; border: 2px solid rgba(31,75,79,0.2);
      padding: 7px 14px; font-family: inherit; font-weight: 900; font-size: 13px;
      cursor: pointer; transition: transform .12s ease;
      box-shadow: 0 4px 0 rgba(0,0,0,0.12);
    }
    .mos-open-switch:active { transform: translateY(2px); }
    .mos-open-switch.is-open { background: #7FBFB0; color: #0F2E30; }
    .mos-open-switch.is-closed { background: #F07A5B; color: #FFFFFF; }
    .mos-tabs { display: flex; gap: 8px; margin: 12px 0; flex-wrap: wrap; }
    .mos-tab-btn {
      border: 2px solid rgba(31, 75, 79, 0.14); border-radius: 14px;
      padding: 8px 14px; font-family: inherit; font-weight: 900; font-size: 13px;
      cursor: pointer; background: #FFF8EB; color: #1F4B4F;
    }
    .mos-tab-btn.active { background: #1F4B4F; color: #FFF8EB; border-color: #1F4B4F; }
    .mos-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(228px, 1fr)); gap: 10px; }
    .mos-card {
      background: #FFF9EE; border: 2px solid rgba(31, 75, 79, 0.12);
      border-radius: 18px; padding: 12px;
      box-shadow: 0 6px 14px rgba(31,75,79,0.06), inset 0 1px 0 rgba(255,255,255,0.85);
    }
    .mos-badge {
      display: inline-flex; align-items: center; gap: 4px;
      border-radius: 999px; padding: 3px 9px; font-size: 11px; font-weight: 900;
    }
    .mos-deal-green { background: #dff7eb; color: #1d7a4a; }
    .mos-deal-yellow { background: #fff4d6; color: #9c660c; }
    .mos-deal-red { background: #ffe5e1; color: #b52d20; }
    .mos-price-input {
      width: 68px; border-radius: 10px; border: 2px solid rgba(31,75,79,0.2);
      padding: 4px 6px; font-family: inherit; font-weight: 900; font-size: 13px;
      text-align: center; background: #FFFFFF; color: #1F4B4F;
    }
    .mos-card.is-short { opacity: 0.78; border-style: dashed; }
    .mos-build-banner {
      background: linear-gradient(135deg, #1F4B4F, #2B676D); color: #FFF8EB;
      border-radius: 16px; padding: 10px 14px; margin-bottom: 12px;
      display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;
    }
  `;
  document.head.appendChild(style);
}

export interface MarketOSProps {
  tab: "orders" | "pricing" | "furniture" | "decor";
  cash: number;
  shopOpen: boolean;
  gridTier: number;
  gridSize: number;
  cameraInstalled: boolean;
  aiCashierHired: boolean;
  floorTheme: string;
  wallTheme: string;
  decorProps: string[];
  ambienceScore: number;
  products: ProductStateView[];
  cart: Record<string, number>;
  deliveries: DeliveryView[];
  sidewalkBoxes: SidewalkBoxView[];
}

export function renderMarketOS(opts: MarketOSProps): string {
  ensureMarketOsStyles();

  const list: ProductStateView[] =
    opts.products.length > 0
      ? opts.products
      : MARKET_PRODUCTS.map((p) => ({
          id: p.id,
          labelAr: p.labelAr,
          emoji: p.emoji,
          category: p.category,
          wholesaleCost: p.wholesaleCost,
          marketPrice: p.recommendedPrice,
          retailPrice: p.recommendedPrice,
          boxCapacity: p.boxCapacity,
          shelfStock: 0,
          storageBoxes: 0,
          isTrending: false,
        }));

  let cartBoxes = 0;
  let cartCost = 0;
  for (const [pid, qty] of Object.entries(opts.cart)) {
    if (qty > 0) {
      cartBoxes += qty;
      cartCost += calcWholesaleBoxCost(pid, qty);
    }
  }

  let bodyHtml = "";
  if (opts.tab === "orders") {
    bodyHtml = `
      <div class="mos-grid">
        ${list
          .map((p) => {
            const boxPrice = calcWholesaleBoxCost(p.id, 1);
            const qty = opts.cart[p.id] || 0;
            return `
              <div class="mos-card">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
                  <div style="display:flex; align-items:center; gap:8px;">
                    ${renderSpriteThumb(p.id, p.emoji, 38, "product")}
                    <b style="font-size:14px;">${p.labelAr}</b>
                  </div>
                  ${p.isTrending ? `<span class="mos-badge" style="background:#ffe2d8; color:#c4623f;">🔥 ترند</span>` : `<span class="mos-badge" style="background:#F2E4CB; color:#1F4B4F;">${p.boxCapacity} وحدة/كرتونة</span>`}
                </div>
                <div style="font-size:11.5px; color:#5a7577; font-weight:700; margin-bottom:8px;">
                  جملة الكرتونة: <b>${boxPrice} ج.م</b> · السوق: ${p.marketPrice} ج.م<br/>
                  على الرف: <b>${p.shelfStock}</b> · بالمخزن: <b>${p.storageBoxes} كرتونة</b>
                </div>
                <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
                  <button class="clay-btn btn-ghost" style="padding:4px 12px;" data-cart-delta="${p.id}:-1">-</button>
                  <b style="font-size:14px;">${qty} كرتونة</b>
                  <button class="clay-btn btn-mint" style="padding:4px 12px;" data-cart-delta="${p.id}:1">+</button>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>

      ${
        opts.deliveries.length > 0
          ? `<div style="margin-top:10px; background:#e7f6f2; border:2px solid #7FBFB0; border-radius:14px; padding:8px 12px; font-size:12.5px; font-weight:800;">
               🚚 شحنات في الطريق: ${opts.deliveries.map((d) => `${d.emoji} ${d.labelAr} (${d.secondsLeft}ث)`).join(" · ")}
             </div>`
          : ""
      }

      ${
        opts.sidewalkBoxes.length > 0
          ? `<div style="margin-top:8px; background:#fff3dc; border:2px solid #E8B04B; border-radius:14px; padding:8px 12px; font-size:12px; font-weight:800;">
               📦 كراتين على الرصيف مستنية الاستلام: ${opts.sidewalkBoxes.length} كرتونة — اخرج للرصيف واضغط عليها أو [E]!
             </div>`
          : ""
      }

      <div class="mos-cart-footer">
        <div>
          <div style="font-weight:900; font-size:14px;">🛒 إجمالي الطلب: ${cartBoxes} كرتونة (${cartCost} ج.م)</div>
          <div style="font-size:11.5px; color:#5a7577; font-weight:700;">بتوصل على الرصيف برة المحل خلال 12 ثانية</div>
        </div>
        <button class="clay-btn btn-coral" id="btn-pc-place-order" style="font-size:13.5px; padding:9px 18px;" ${cartBoxes <= 0 || opts.cash < cartCost ? "disabled" : ""}>
          اطلب الآن 🚚 (${cartCost} ج.م)
        </button>
      </div>
    `;
  } else if (opts.tab === "pricing") {
    bodyHtml = `
      <div style="font-size:12px; font-weight:800; color:#5a7577; margin-bottom:10px;">
        💡 السعر العادل أو الأرخص يزود زحمة الزباين والسمعة · السعر المبالغ فيه (الأحمر) يخلي الزباين تمشي غاضبة!
      </div>
      <div style="display:flex; flex-direction:column; gap:8px;">
        ${list
          .map((p) => {
            const evalRes = evaluatePriceSentiment(p.retailPrice, p.marketPrice);
            const cls =
              evalRes.sentiment === "cheap"
                ? "mos-deal-green"
                : evalRes.sentiment === "fair"
                  ? "mos-deal-yellow"
                  : "mos-deal-red";
            const sentimentText =
              evalRes.sentiment === "cheap"
                ? "🟢 صفقة ممتازة"
                : evalRes.sentiment === "fair"
                  ? "🟡 سعر عادل"
                  : "🔴 غالي جداً!";
            const minP = Math.max(2, Math.floor(p.marketPrice * 0.5));
            const maxP = Math.ceil(p.marketPrice * 2.1);
            return `
              <div class="mos-card" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                <div style="min-width:170px; display:flex; align-items:center; gap:9px;">
                  ${renderSpriteThumb(p.id, p.emoji, 34, "product")}
                  <div>
                    <div style="font-weight:900; font-size:13.5px;">${p.labelAr}</div>
                    <div style="font-size:11.5px; color:#5a7577; font-weight:700;">
                      متوسط السوق: <b>${p.marketPrice} ج.م</b> · مخزون الرف: <b>${p.shelfStock}</b>
                    </div>
                  </div>
                </div>
                <span class="mos-badge ${cls}">${sentimentText}</span>
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <button class="clay-btn btn-ghost" style="padding:4px 9px;" data-price-step="${p.id}:-2">-2</button>
                  <input type="range" min="${minP}" max="${maxP}" step="1" value="${p.retailPrice}" data-price-slider="${p.id}" style="width:92px; accent-color:#C4623F;" />
                  <input type="number" min="2" max="500" value="${p.retailPrice}" class="mos-price-input" id="price-input-${p.id}" />
                  <button class="clay-btn btn-ghost" style="padding:4px 9px;" data-price-step="${p.id}:2">+2</button>
                  <button class="clay-btn btn-teal" style="padding:5px 11px; font-size:12px;" data-price-save="${p.id}">💾 حفظ السعر</button>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    `;
  } else if (opts.tab === "decor") {
    bodyHtml = `
      <div class="mos-build-banner">
        <div>
          <b style="font-size:13.5px;">🏗️ تحريك وتدوير الأثاث والرفوف بحرية (Build Mode)</b>
          <div style="font-size:11px; opacity:0.86;">انقل أي رف أو ثلاجة أو كاشير واضغط [R] للتدوير مع فحص الممرات تلقائياً</div>
        </div>
        <button class="clay-btn btn-mustard" id="btn-pc-build-mode" style="font-size:12px;">تفعيل وضع التعديل الآن [B]</button>
      </div>

      <div style="background:#FFF9EE; border:2px solid #7FBFB0; border-radius:16px; padding:10px 14px; margin-bottom:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:6px;">
          <b style="font-size:14px;">✨ مؤشر أناقة وراحة المحل: ${opts.ambienceScore}%</b>
          <span class="mos-badge mos-deal-green">🌟 تقييم الديكور ${opts.ambienceScore}/100</span>
        </div>
        <div style="height:8px; background:#e7decb; border-radius:99px; overflow:hidden;">
          <div style="width:${opts.ambienceScore}%; height:100%; background:linear-gradient(90deg,#7FBFB0,#2f8a74);"></div>
        </div>
        <div style="font-size:11px; color:#5a7577; font-weight:700; margin-top:4px;">الديكور الأعلى يزود عدد الزبائن وصبرهم وسمعة المحل!</div>
      </div>

      <div style="font-weight:900; font-size:13.5px; margin-bottom:6px;">🧱 أرضيات المحل:</div>
      <div class="mos-grid" style="margin-bottom:12px;">
        ${FLOOR_THEMES.map((fl) => {
          const active = opts.floorTheme === fl.id;
          const short = opts.cash < fl.cost;
          return `
            <div class="mos-card ${short && !active ? "is-short" : ""}" style="${active ? "border-color:#7FBFB0; background:#eefaf6;" : ""}">
              <div style="display:flex; align-items:center; gap:8px; margin-bottom:6px;">
                ${renderSpriteThumb(fl.id, fl.emoji, 34, "decor")}
                <div>
                  <b style="font-size:13px;">${fl.titleAr}</b>
                  <div style="font-size:11px; color:#5a7577; font-weight:700;">+${fl.ambienceBonus} راحة</div>
                </div>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <b style="color:#C4623F;">${fl.cost === 0 ? "مجاني" : `${fl.cost} ج.م`}</b>
                ${
                  active
                    ? `<span class="mos-badge mos-deal-green">✅ مُركّب</span>`
                    : `<button class="clay-btn ${short ? "btn-ghost" : "btn-teal"}" style="font-size:11.5px; padding:5px 10px;" data-buy-floor="${fl.id}">${short ? `نقص كاش (${fl.cost})` : "تطبيق"}</button>`
                }
              </div>
            </div>
          `;
        }).join("")}
      </div>

      <div style="font-weight:900; font-size:13.5px; margin-bottom:6px;">🖌️ ألوان الحوائط:</div>
      <div class="mos-grid" style="margin-bottom:12px;">
        ${WALL_THEMES.map((wl) => {
          const active = opts.wallTheme === wl.id;
          const short = opts.cash < wl.cost;
          return `
            <div class="mos-card ${short && !active ? "is-short" : ""}" style="${active ? "border-color:#7FBFB0; background:#eefaf6;" : ""}">
              <div style="display:flex; align-items:center; gap:8px; margin-bottom:6px;">
                <span style="width:26px; height:26px; border-radius:8px; border:2px solid ${wl.trimHex}; background:${wl.wallHex}; display:inline-block;"></span>
                <div>
                  <b style="font-size:13px;">${wl.emoji} ${wl.titleAr}</b>
                  <div style="font-size:11px; color:#5a7577; font-weight:700;">+${wl.ambienceBonus} راحة</div>
                </div>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <b style="color:#C4623F;">${wl.cost === 0 ? "مجاني" : `${wl.cost} ج.م`}</b>
                ${
                  active
                    ? `<span class="mos-badge mos-deal-green">✅ مُطلي</span>`
                    : `<button class="clay-btn ${short ? "btn-ghost" : "btn-mustard"}" style="font-size:11.5px; padding:5px 10px;" data-buy-wall="${wl.id}">${short ? `نقص كاش (${wl.cost})` : "دهان"}</button>`
                }
              </div>
            </div>
          `;
        }).join("")}
      </div>

      <div style="font-weight:900; font-size:13.5px; margin-bottom:6px;">🪴 ديكورات وإضاءة:</div>
      <div class="mos-grid">
        ${DECOR_PROPS_CATALOG.map((dp) => {
          const owned = opts.decorProps.includes(dp.id);
          const short = opts.cash < dp.cost;
          return `
            <div class="mos-card ${short && !owned ? "is-short" : ""}" style="${owned ? "border-color:#7FBFB0; background:#eefaf6;" : ""}">
              <div style="display:flex; align-items:center; gap:8px;">
                ${renderSpriteThumb(dp.id, dp.emoji, 34, "decor")}
                <div style="font-weight:900; font-size:13.5px;">${dp.titleAr}</div>
              </div>
              <div style="font-size:11px; color:#5a7577; font-weight:700; margin:3px 0 8px;">${dp.descAr} (+${dp.ambienceBonus} راحة)</div>
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <b style="color:#C4623F;">🪙 ${dp.cost} ج.م</b>
                ${
                  owned
                    ? `<span class="mos-badge mos-deal-green">✅ مُفعّل</span>`
                    : `<button class="clay-btn ${short ? "btn-ghost" : "btn-coral"}" style="font-size:11.5px; padding:5px 10px;" data-buy-decor="${dp.id}">${short ? `نقص كاش (${dp.cost})` : "تركيب"}</button>`
                }
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  } else {
    const nextExp = SHOP_EXPANSIONS.find((e) => e.tier === opts.gridTier + 1);
    bodyHtml = `
      <div class="mos-build-banner">
        <div>
          <b style="font-size:13px;">مساحة المحل الحالية: ${opts.gridSize}×${opts.gridSize}</b>
          <div style="font-size:11px; opacity:0.86;">لتحريك الأثاث الموجود فعّل وضع التعديل، أو اشترِ وحدات جديدة بالأسفل</div>
        </div>
        <button class="clay-btn btn-mustard" id="btn-pc-build-mode" style="font-size:12px;">🏗️ تحريك الأثاث [B]</button>
      </div>
      <div class="mos-grid">
        ${SHOP_FURNITURE_CATALOG.map((item) => {
          const isUpgrade = item.id === "security_camera" || item.id === "ai_cashier";
          const owned =
            (item.id === "security_camera" && opts.cameraInstalled) ||
            (item.id === "ai_cashier" && opts.aiCashierHired);
          const short = opts.cash < item.cost;
          return `
            <div class="mos-card ${short && !owned ? "is-short" : ""}">
              <div style="display:flex; align-items:center; gap:8px;">
                ${renderSpriteThumb(item.id, item.emoji, 38, "furniture")}
                <div style="font-weight:900; font-size:14px;">${item.titleAr}</div>
              </div>
              <div style="font-size:11.5px; color:#5a7577; font-weight:700; margin:4px 0 8px;">${item.descAr}</div>
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                <b style="color:#C4623F;">🪙 ${item.cost} ج.م</b>
                ${
                  owned
                    ? `<span class="mos-badge mos-deal-green">✅ مُفعّل</span>`
                    : isUpgrade
                      ? `<button class="clay-btn ${short ? "btn-ghost" : "btn-teal"}" style="font-size:11.5px;" data-buy-instant="${item.id}">شراء وتفعيل</button>`
                      : `<button class="clay-btn ${short ? "btn-ghost" : "btn-mustard"}" style="font-size:11.5px;" data-buy-place="${item.id}">📐 وضع على الشبكة</button>`
                }
              </div>
            </div>
          `;
        }).join("")}
      </div>

      ${
        nextExp
          ? `<div class="mos-cart-footer" style="border-color:#7FBFB0; margin-top:12px; background:#FFF8EB; border:2px solid #7FBFB0; border-radius:16px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
               <div>
                 <b style="font-size:14px;">📐 توسيع المحل: ${nextExp.labelAr}</b>
                 <div style="font-size:11.5px; color:#5a7577; font-weight:700;">يزود مساحة الشبكة لـ ${nextExp.gridSize}×${nextExp.gridSize}</div>
               </div>
               <button class="clay-btn btn-coral" id="btn-pc-expand" ${opts.cash < nextExp.cost ? "disabled" : ""}>
                 توسعة (${nextExp.cost} ج.م) 🚀
               </button>
             </div>`
          : `<div style="margin-top:10px; text-align:center; font-weight:900; color:#1F4B4F;">🏆 المحل واصل لأكبر مساحة (24×24)!</div>`
      }
    `;
  }

  return `
    <div class="mos-backdrop" id="marketos-backdrop">
      <div class="mos-window">
        <div class="mos-header">
          <div>
            <h2 style="margin:0; font-size:18px; font-weight:900; color:#1F4B4F;">💻 MarketOS — نظام إدارة السوبر ماركت</h2>
            <div style="font-size:11.5px; color:#5a7577; font-weight:800;">الطلبات بالجملة · التسعير الديناميكي · الأثاث والتوسعة</div>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="stat-pill cash">💰 ${opts.cash.toLocaleString("en-US")} ج.م</span>
            <button class="mos-open-switch ${opts.shopOpen ? "is-open" : "is-closed"}" id="btn-pc-toggle-open">
              ${opts.shopOpen ? "🟢 المحل مفتوح (OPEN)" : "🔴 المحل مغلق (CLOSED)"}
            </button>
            <button class="clay-btn btn-ghost" id="btn-pc-close" style="padding:6px 12px;">✕</button>
          </div>
        </div>

        <div class="mos-tabs">
          <button class="mos-tab-btn ${opts.tab === "orders" ? "active" : ""}" data-pc-tab="orders">📦 طلب بضاعة</button>
          <button class="mos-tab-btn ${opts.tab === "pricing" ? "active" : ""}" data-pc-tab="pricing">🏷️ الأسعار</button>
          <button class="mos-tab-btn ${opts.tab === "furniture" ? "active" : ""}" data-pc-tab="furniture">🏗️ الأثاث والتوسعة</button>
          <button class="mos-tab-btn ${opts.tab === "decor" ? "active" : ""}" data-pc-tab="decor">🎨 الديكور والتشطيبات</button>
        </div>

        ${bodyHtml}
      </div>
    </div>
  `;
}

export class MarketOS {
  static render(opts: MarketOSProps): string {
    return renderMarketOS(opts);
  }
}

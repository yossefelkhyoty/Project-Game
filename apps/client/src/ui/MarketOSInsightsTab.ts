import {
  DEFAULT_UNLOCKED_CATEGORIES,
  HIDDEN_LEGACY_ORDER_IDS,
  MARKET_PRODUCT_MAP,
  calcWholesaleBoxCost,
  evaluatePriceSentiment,
  getProductCategoryId,
} from "@mashro3/shared";
import type { MissingCommentRecord, ProductMarketInsight } from "@mashro3/shared/types";
import type { ProductStateView } from "./MarketModals";
import { renderSpriteThumb } from "../assets/supermarketSprites";

export interface MarketInsightsTabOpts {
  cash: number;
  products: ProductStateView[];
  departments: Record<string, number>;
  unlockedCategories?: string[];
  insights: Record<string, ProductMarketInsight>;
  missingComments?: MissingCommentRecord[];
}

export function countMarketInsightAlerts(
  products: ProductStateView[],
  _departments: Record<string, number>,
  insights: Record<string, ProductMarketInsight>,
  unlockedCategories?: string[],
): number {
  const unlockedSet = new Set(unlockedCategories || DEFAULT_UNLOCKED_CATEGORIES);
  let alerts = 0;
  for (const p of products) {
    if (HIDDEN_LEGACY_ORDER_IDS.has(p.id)) continue;
    if (!unlockedSet.has(getProductCategoryId(p.id))) continue;
    const ins = insights[p.id];
    const overpriced =
      p.retailPrice > Math.round(p.marketPrice * 1.15) ||
      evaluatePriceSentiment(p.retailPrice, p.marketPrice).sentiment === "overpriced" ||
      (ins?.overpricedWalks ?? 0) > 0;
    if (p.shelfStock <= 3 || overpriced) alerts += 1;
  }
  return alerts;
}

/**
 * Renders the "📊 تحليل السوق والطلب" MarketOS tab powered by live store stock,
 * current shelf pricing vs. fair market averages, and real customer demand/missed-sale metrics.
 */
export function renderMarketOSInsightsTab(opts: MarketInsightsTabOpts): string {
  const unlockedSet = new Set(opts.unlockedCategories || DEFAULT_UNLOCKED_CATEGORIES);
  const unlocked = opts.products.filter(
    (p) => !HIDDEN_LEGACY_ORDER_IDS.has(p.id) && unlockedSet.has(getProductCategoryId(p.id)),
  );

  // 1. 🔥 High Demand products
  const rankedDemand = [...unlocked]
    .map((p) => {
      const ins = opts.insights[p.id];
      const requests = ins?.requests ?? 0;
      const sold = ins?.sold ?? 0;
      const missed = ins?.missedStock ?? 0;
      const score = requests * 2 + sold * 1.5 + missed * 3 + (p.isTrending ? 8 : 0);
      return { prod: p, requests, sold, missed, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  const maxScore = Math.max(1, ...rankedDemand.map((r) => r.score));

  // 2. ⚠️ Out of Stock / Low Stock (<= 3 on shelf)
  const lowOrEmpty = [...unlocked]
    .filter((p) => p.shelfStock <= 3)
    .sort((a, b) => {
      const aMiss = opts.insights[a.id]?.missedStock ?? 0;
      const bMiss = opts.insights[b.id]?.missedStock ?? 0;
      if (a.shelfStock !== b.shelfStock) return a.shelfStock - b.shelfStock;
      return bMiss - aMiss;
    })
    .slice(0, 8);

  // 3. 💸 Overpriced / Slow Moving (> +15% market price or customer complaints)
  const overpricedList = [...unlocked]
    .map((p) => {
      const ins = opts.insights[p.id];
      const walks = ins?.overpricedWalks ?? 0;
      const overPct = p.marketPrice > 0 ? Math.round(((p.retailPrice - p.marketPrice) / p.marketPrice) * 100) : 0;
      const isOver =
        p.retailPrice > Math.round(p.marketPrice * 1.15) ||
        evaluatePriceSentiment(p.retailPrice, p.marketPrice).sentiment === "overpriced" ||
        walks > 0;
      const suggestedPrice = Math.max(
        2,
        walks > 0 ? Math.round(p.marketPrice * 0.96) : Math.round(p.marketPrice),
      );
      return { prod: p, walks, overPct, isOver, suggestedPrice };
    })
    .filter((x) => x.isOver && x.prod.retailPrice > x.suggestedPrice)
    .sort((a, b) => b.walks * 25 + b.overPct - (a.walks * 25 + a.overPct))
    .slice(0, 8);

  const boxPriceFor = (p: ProductStateView) => {
    const dept = p.department || MARKET_PRODUCT_MAP[p.id]?.department || "essentials";
    const lvl = Math.max(1, opts.departments[dept] || 1);
    return calcWholesaleBoxCost(p.id, 1, lvl);
  };

  // 4. 🗣️ Customer missing-product comments + aggregated top requests
  const escapeHtml = (raw: string): string =>
    String(raw ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const missingCommentsRaw = Array.isArray(opts.missingComments) ? opts.missingComments : [];
  const topMissingMap = new Map<
    string,
    { productId: string; productNameAr: string; count: number; lastTimestamp: number; customers: Set<string> }
  >();
  for (const rec of missingCommentsRaw) {
    const key = rec.productId || rec.productNameAr || rec.id;
    const existing = topMissingMap.get(key);
    const cnt = Math.max(1, Number(rec.count) || 1);
    if (existing) {
      existing.count += cnt;
      existing.lastTimestamp = Math.max(existing.lastTimestamp, Number(rec.timestamp) || 0);
      if (rec.customerName) existing.customers.add(rec.customerName);
    } else {
      topMissingMap.set(key, {
        productId: rec.productId || "",
        productNameAr: rec.productNameAr || rec.productId || "منتج غير معروف",
        count: cnt,
        lastTimestamp: Number(rec.timestamp) || 0,
        customers: new Set(rec.customerName ? [rec.customerName] : []),
      });
    }
  }
  const topMissing = Array.from(topMissingMap.values())
    .sort((a, b) => b.count - a.count || b.lastTimestamp - a.lastTimestamp)
    .slice(0, 8);
  const maxMissingCount = Math.max(1, ...topMissing.map((t) => t.count));
  const recentComments = [...missingCommentsRaw]
    .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))
    .slice(0, 10);
  const formatCommentAge = (ts: number): string => {
    const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (!Number.isFinite(diffSec) || diffSec < 60) return "الآن";
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `منذ ${mins} د`;
    const hrs = Math.floor(mins / 60);
    return `منذ ${hrs} س`;
  };
  const productLookup = new Map(unlocked.map((p) => [p.id, p]));
  const missingProductFor = (productId: string): ProductStateView | undefined =>
    productLookup.get(productId) ||
    (MARKET_PRODUCT_MAP[productId]
      ? {
          id: productId,
          labelAr: MARKET_PRODUCT_MAP[productId].labelAr,
          emoji: MARKET_PRODUCT_MAP[productId].emoji,
          category: MARKET_PRODUCT_MAP[productId].category,
          department: MARKET_PRODUCT_MAP[productId].department,
          wholesaleCost: MARKET_PRODUCT_MAP[productId].wholesaleCost,
          marketPrice: MARKET_PRODUCT_MAP[productId].recommendedPrice,
          retailPrice: MARKET_PRODUCT_MAP[productId].recommendedPrice,
          boxCapacity: MARKET_PRODUCT_MAP[productId].boxCapacity,
          shelfStock: 0,
          storageBoxes: 0,
          isTrending: false,
        }
      : undefined);

  return `
    <div style="display:flex; flex-direction:column; gap:10px;">
    <div class="mos-insights-top-grid" style="display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:10px; align-items:start;">
      <!-- Column 1: High Demand -->
      <div class="mos-card" style="padding:10px; display:flex; flex-direction:column; gap:7px; background:#FFFDF8; border-color:rgba(240,122,91,0.45);">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1.5px dashed rgba(31,75,79,0.14); padding-bottom:5px;">
          <b style="font-size:13px; color:#C4623F;">🔥 منتجات عليها طلب عالي</b>
          <span class="mos-badge" style="background:#ffe2d8; color:#b53d2a;">${rankedDemand.length}</span>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px; max-height:345px; overflow-y:auto;">
          ${rankedDemand
            .map(({ prod, requests, sold, missed, score }) => {
              const pct = Math.min(100, Math.max(14, Math.round((score / maxScore) * 100)));
              const boxCost = boxPriceFor(prod);
              return `
                <div style="background:#FFF8EB; border:1.5px solid rgba(31,75,79,0.12); border-radius:12px; padding:6px 8px;">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                    <div style="display:flex; align-items:center; gap:6px; min-width:0;">
                      ${renderSpriteThumb(prod.id, prod.emoji, 26, "product")}
                      <div style="min-width:0;">
                        <div style="font-weight:900; font-size:11.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                          ${prod.labelAr} ${prod.isTrending ? "🌟" : ""}
                        </div>
                        <div style="font-size:10px; color:#5a7577; font-weight:800;">
                          طلب: ${requests} · بيع: ${sold}${missed > 0 ? ` · فائت: ${missed}` : ""} · رف: ${prod.shelfStock}
                        </div>
                      </div>
                    </div>
                    <button type="button" class="clay-btn ${opts.cash >= boxCost ? "btn-mint" : "btn-ghost"}" style="padding:3px 8px; font-size:10.5px; white-space:nowrap;" data-insight-order="${prod.id}" ${opts.cash < boxCost ? "disabled" : ""}>
                      🛒 اطلب كرتونة (${boxCost}ج)
                    </button>
                  </div>
                  <div style="margin-top:5px; width:100%; height:5px; border-radius:99px; background:rgba(31,75,79,0.1); overflow:hidden;">
                    <div style="width:${pct}%; height:100%; background:linear-gradient(90deg, #E8B04B, #F07A5B); border-radius:99px;"></div>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>

      <!-- Column 2: Out of Stock / Low Stock -->
      <div class="mos-card" style="padding:10px; display:flex; flex-direction:column; gap:7px; background:#FFFDF8; border-color:rgba(232,176,75,0.65);">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1.5px dashed rgba(31,75,79,0.14); padding-bottom:5px;">
          <b style="font-size:13px; color:#9c660c;">⚠️ منتجات ناقصة / خلصت</b>
          <span class="mos-badge ${lowOrEmpty.length > 0 ? "mos-deal-red" : "mos-deal-green"}">${lowOrEmpty.length}</span>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px; max-height:345px; overflow-y:auto;">
          ${
            lowOrEmpty.length === 0
              ? `<div style="padding:20px 10px; text-align:center; font-size:12px; font-weight:800; color:#1d7a4a;">✅ ممتاز! كل الرفوف المفتوحة بها مخزون كافٍ حالياً.</div>`
              : lowOrEmpty
                  .map((p) => {
                    const boxCost = boxPriceFor(p);
                    const missed = opts.insights[p.id]?.missedStock ?? 0;
                    const isEmpty = p.shelfStock <= 0;
                    return `
                      <div style="background:${isEmpty ? "#FFF1EE" : "#FFF8E3"}; border:1.5px solid ${isEmpty ? "rgba(217,75,56,0.35)" : "rgba(232,176,75,0.45)"}; border-radius:12px; padding:6px 8px; display:flex; justify-content:space-between; align-items:center; gap:6px;">
                        <div style="display:flex; align-items:center; gap:6px; min-width:0;">
                          ${renderSpriteThumb(p.id, p.emoji, 26, "product")}
                          <div style="min-width:0;">
                            <div style="font-weight:900; font-size:11.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${p.labelAr}</div>
                            <div style="display:flex; gap:4px; align-items:center; flex-wrap:wrap; margin-top:2px;">
                              <span class="mos-badge ${isEmpty ? "mos-deal-red" : "mos-deal-yellow"}">${isEmpty ? "خلص من الرف (0)" : `متبقي: ${p.shelfStock}`}</span>
                              ${p.storageBoxes > 0 ? `<span style="font-size:9.5px; font-weight:800; color:#1F4B4F;">مخزن: ${p.storageBoxes} كرتونة</span>` : ""}
                              ${missed > 0 ? `<span style="font-size:9.5px; font-weight:800; color:#b52d20;">ضياع طلب: ${missed}</span>` : ""}
                            </div>
                          </div>
                        </div>
                        <button type="button" class="clay-btn ${opts.cash >= boxCost ? "btn-coral" : "btn-ghost"}" style="padding:4px 9px; font-size:10.5px; white-space:nowrap;" data-insight-order="${p.id}" ${opts.cash < boxCost ? "disabled" : ""}>
                          اطلب الآن (${boxCost}ج)
                        </button>
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>
      </div>

      <!-- Column 3: Overpriced / Slow Moving -->
      <div class="mos-card" style="padding:10px; display:flex; flex-direction:column; gap:7px; background:#FFFDF8; border-color:rgba(127,191,176,0.65);">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1.5px dashed rgba(31,75,79,0.14); padding-bottom:5px;">
          <b style="font-size:13px; color:#1F4B4F;">💸 منتجات محتاجة تخفيض سعر</b>
          <span class="mos-badge ${overpricedList.length > 0 ? "mos-deal-red" : "mos-deal-green"}">${overpricedList.length}</span>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px; max-height:345px; overflow-y:auto;">
          ${
            overpricedList.length === 0
              ? `<div style="padding:20px 10px; text-align:center; font-size:12px; font-weight:800; color:#1d7a4a;">👍 جميع أسعارك حالياً عادلة ومنافسة للسوق!</div>`
              : overpricedList
                  .map(({ prod, walks, overPct, suggestedPrice }) => {
                    return `
                      <div style="background:#FFF8EB; border:1.5px solid rgba(196,98,63,0.32); border-radius:12px; padding:7px 8px; display:flex; flex-direction:column; gap:5px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                          <div style="display:flex; align-items:center; gap:6px; min-width:0;">
                            ${renderSpriteThumb(prod.id, prod.emoji, 26, "product")}
                            <div style="min-width:0;">
                              <div style="font-weight:900; font-size:11.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${prod.labelAr}</div>
                              <div style="font-size:10px; font-weight:800; color:#b52d20;">
                                ${prod.retailPrice} ج.م ⬅ المقترح: <b style="color:#1d7a4a;">${suggestedPrice} ج.م</b>
                              </div>
                            </div>
                          </div>
                          <span class="mos-badge mos-deal-red">+${Math.max(0, overPct)}%${walks > 0 ? ` · 😡 ${walks}` : ""}</span>
                        </div>
                        <button type="button" class="clay-btn btn-teal" style="width:100%; padding:4px 8px; font-size:11px; justify-content:center;" data-insight-apply-price="${prod.id}:${suggestedPrice}">
                          ✅ تطبيق السعر المقترح (${suggestedPrice} ج.م)
                        </button>
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>
      </div>
    </div>

    <!-- Bottom Row: Customer Missing-Product Comments + Top Requests -->
    <div class="mos-insights-bottom-grid" style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:10px; align-items:start;">
      <!-- Customer comments about missing items -->
      <div class="mos-card" style="padding:10px; display:flex; flex-direction:column; gap:7px; background:#FFFDF8; border-color:rgba(196,98,63,0.45);">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1.5px dashed rgba(31,75,79,0.14); padding-bottom:5px;">
          <b style="font-size:13px; color:#C4623F;">🗣️ تعليقات الزباين على النواقص</b>
          <span class="mos-badge" style="background:#ffe2d8; color:#b53d2a;">${recentComments.length}</span>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px; max-height:260px; overflow-y:auto;">
          ${
            recentComments.length === 0
              ? `<div style="padding:18px 10px; text-align:center; font-size:12px; font-weight:800; color:#1d7a4a;">✅ مفيش تعليقات نواقص من الزباين حالياً — كل المنتجات المطلوبة موجودة!</div>`
              : recentComments
                  .map((rec) => {
                    const count = Math.max(1, Number(rec.count) || 1);
                    return `
                      <div style="background:#FFF8EB; border:1.5px solid rgba(196,98,63,0.25); border-radius:12px; padding:6px 8px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                        <div style="display:flex; flex-direction:column; gap:2px; min-width:0;">
                          <div style="font-size:11.5px; font-weight:900; color:#1F4B4F; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                            👤 ${escapeHtml(rec.customerName || "زبون")} سأل على <span style="color:#C4623F;">${escapeHtml(rec.productNameAr || rec.productId)}</span> ومالقاهوش
                          </div>
                          <div style="font-size:10px; font-weight:800; color:#5a7577;">
                            🕒 ${formatCommentAge(Number(rec.timestamp) || 0)}${count > 1 ? ` · تكرر ${count} مرة` : ""}
                          </div>
                        </div>
                        <span class="mos-badge mos-deal-red" style="flex-shrink:0;">×${count}</span>
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>
      </div>

      <!-- Aggregated top requested missing products -->
      <div class="mos-card" style="padding:10px; display:flex; flex-direction:column; gap:7px; background:#FFFDF8; border-color:rgba(232,176,75,0.65);">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1.5px dashed rgba(31,75,79,0.14); padding-bottom:5px;">
          <b style="font-size:13px; color:#9c660c;">📈 الأكثر طلباً (نواقص مطلوبة)</b>
          <span class="mos-badge ${topMissing.length > 0 ? "mos-deal-yellow" : "mos-deal-green"}">${topMissing.length}</span>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px; max-height:260px; overflow-y:auto;">
          ${
            topMissing.length === 0
              ? `<div style="padding:18px 10px; text-align:center; font-size:12px; font-weight:800; color:#1d7a4a;">👍 مفيش نواقص متكررة — استمر في تغطية الرفوف!</div>`
              : topMissing
                  .map((item) => {
                    const pct = Math.min(100, Math.max(12, Math.round((item.count / maxMissingCount) * 100)));
                    const prod = missingProductFor(item.productId);
                    const label = item.productNameAr || prod?.labelAr || item.productId || "منتج";
                    const emoji = prod?.emoji || "🛒";
                    return `
                      <div style="background:#FFF8E3; border:1.5px solid rgba(232,176,75,0.45); border-radius:12px; padding:6px 8px; display:flex; flex-direction:column; gap:5px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                          <div style="display:flex; align-items:center; gap:6px; min-width:0;">
                            ${prod ? renderSpriteThumb(prod.id, emoji, 24, "product") : `<span style="font-size:17px; line-height:1;">${emoji}</span>`}
                            <div style="min-width:0;">
                              <div style="font-weight:900; font-size:11.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(label)}</div>
                              <div style="font-size:10px; font-weight:800; color:#5a7577;">
                                👥 ${item.customers.size} زبون · 🗣️ ${item.count} طلب
                              </div>
                            </div>
                          </div>
                          <span class="mos-badge mos-deal-yellow" style="flex-shrink:0;">${item.count}</span>
                        </div>
                        <div style="width:100%; height:5px; border-radius:99px; background:rgba(31,75,79,0.1); overflow:hidden;">
                          <div style="width:${pct}%; height:100%; background:linear-gradient(90deg, #E8B04B, #F07A5B); border-radius:99px;"></div>
                        </div>
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>
      </div>
    </div>
    </div>
  `;
}

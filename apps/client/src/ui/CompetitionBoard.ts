import { resolveLotDef, type CityStoreLeaderboardEntry } from "@mashro3/shared";

export function renderCompetitionPill(
  entries: CityStoreLeaderboardEntry[],
  myStoreId: string,
): string {
  if (entries.length === 0) return "";
  const me = entries.find((e) => e.storeId === myStoreId) ?? entries[0];
  const leader = entries[0];
  return `
    <button type="button" id="btn-toggle-competition" class="clay-btn interactive" style="background:linear-gradient(135deg,#1F4B4F,#296166); color:#FFF6DF; border:2px solid #E8B04B; border-radius:999px; padding:5px 12px; font-size:12px; font-weight:900; display:inline-flex; align-items:center; gap:7px; box-shadow:0 4px 12px rgba(24,42,44,0.22); white-space:nowrap;">
      <span>🏆 ترتيب المدينة</span>
      <span style="background:#E8B04B; color:#231807; border-radius:999px; padding:1px 7px; font-size:11px;">#${me.rank}/${entries.length}</span>
      <span style="font-size:11px; opacity:0.9;">👑 ${leader.shopName.slice(0, 14)}</span>
    </button>
  `;
}

export function renderCompetitionLeaderboardModal(
  entries: CityStoreLeaderboardEntry[],
  myStoreId: string,
): string {
  const rankMedal = (r: number) => (r === 1 ? "🥇" : r === 2 ? "🥈" : r === 3 ? "🥉" : `#${r}`);

  return `
    <div id="competition-board-modal" class="competition-backdrop">
      <div class="competition-modal" role="dialog" aria-modal="true">
        <div class="competition-modal-head">
          <div style="display:flex; align-items:center; gap:10px; min-width:0;">
            <span style="font-size:24px; flex-shrink:0;">🏆</span>
            <div style="min-width:0;">
              <h2 style="margin:0; font-size:18px; font-weight:900; white-space:nowrap;">ترتيب المدينة — المنافسة المباشرة</h2>
              <div style="font-size:11.5px; opacity:0.86; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                مقارنة حية لكل السوبر ماركت المفتوحة في السيرفر (الأرباح، التقييم، المستوى، والزباين)
              </div>
            </div>
          </div>
          <button type="button" id="btn-close-competition" class="clay-btn btn-ghost" style="background:rgba(255,255,255,0.16); color:#FFF8EB; border-color:rgba(255,255,255,0.34); padding:6px 14px; white-space:nowrap; flex-shrink:0;">إغلاق ✕</button>
        </div>

        <div class="competition-list">
          ${entries
            .map((e) => {
              const isMe = e.storeId === myStoreId;
              const lot = resolveLotDef(e.lotId);
              return `
                <div class="competition-row ${isMe ? "is-me" : ""}">
                  <div class="competition-rank">${rankMedal(e.rank)}</div>
                  <div class="competition-store-cell">
                    <div class="competition-store-title-line">
                      <b class="competition-store-name" title="${e.shopName}">${e.shopName}</b>
                      ${isMe ? `<span class="badge competition-badge" style="background:#E8B04B; color:#2b1c04;">محلك</span>` : ""}
                      <span class="badge competition-badge" style="background:${e.shopOpen ? "#dcf5e6" : "#fde3df"}; color:${e.shopOpen ? "#15633a" : "#9c2820"};">${e.shopOpen ? "🟢 مفتوح" : "🔴 مغلق"}</span>
                    </div>
                    <div class="competition-store-sub">👤 ${e.ownerName} · 📍 ${lot.shortLabelAr}</div>
                  </div>
                  <div class="competition-metric">
                    <span>الإيراد / الكاش</span>
                    <b style="color:#1d7a4a;">${e.shiftRevenue.toLocaleString()} ج</b>
                    <small>💰 ${e.cash.toLocaleString()}</small>
                  </div>
                  <div class="competition-metric">
                    <span>التقييم</span>
                    <b style="color:#c87a10;">⭐ ${e.starRating.toFixed(1)}</b>
                  </div>
                  <div class="competition-metric">
                    <span>المستوى</span>
                    <b style="color:#1F4B4F;">Lv.${e.shopLevel}</b>
                    <small>${e.shopXP} XP</small>
                  </div>
                  <div class="competition-metric">
                    <span>الزباين</span>
                    <b style="color:#1F4B4F;">🛒 ${e.customersServed}</b>
                  </div>
                  <div style="display:flex; justify-content:flex-end;">
                    <button type="button" class="clay-btn ${isMe ? "btn-mustard" : "btn-mint"}" data-visit-store="${e.storeId}" style="padding:6px 12px; font-size:12px; white-space:nowrap;">
                      ${isMe ? "دخول 🏠" : "زيارة 👀"}
                    </button>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    </div>
  `;
}

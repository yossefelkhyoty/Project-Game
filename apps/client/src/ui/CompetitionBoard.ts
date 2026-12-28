import { resolveLotDef, type CityStoreLeaderboardEntry } from "@mashro3/shared";
import type { WeeklyQuestRecord } from "@mashro3/shared/types";

function escapeHtml(raw: string): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface CompetitionBoardOpts {
  weeklyQuests?: WeeklyQuestRecord[];
  marketingBoostSecondsLeft?: number;
}

export function renderCompetitionPill(
  entries: CityStoreLeaderboardEntry[],
  myStoreId: string,
  marketingBoostSecondsLeft = 0,
): string {
  const boostSec = Math.max(0, Math.min(60, Math.round(Number(marketingBoostSecondsLeft) || 0)));
  if (entries.length === 0 && boostSec <= 0) return "";
  const me = entries.find((e) => e.storeId === myStoreId) ?? entries[0];
  const leader = entries[0];
  const boostBadge =
    boostSec > 0
      ? `<span style="background:#F07A5B; color:#FFF8EB; border-radius:999px; padding:1px 7px; font-size:10.5px;">🔥 ${boostSec}ث</span>`
      : "";
  return `
    <button type="button" id="btn-toggle-competition" class="clay-btn interactive" style="background:linear-gradient(135deg,#1F4B4F,#296166); color:#FFF6DF; border:2px solid #E8B04B; border-radius:999px; padding:5px 12px; font-size:12px; font-weight:900; display:inline-flex; align-items:center; gap:7px; box-shadow:0 4px 12px rgba(24,42,44,0.22); white-space:nowrap;">
      <span>🏆 ترتيب المدينة</span>
      ${me ? `<span style="background:#E8B04B; color:#231807; border-radius:999px; padding:1px 7px; font-size:11px;">#${me.rank}/${entries.length}</span>` : ""}
      ${leader ? `<span style="font-size:11px; opacity:0.9;">👑 ${escapeHtml(leader.shopName.slice(0, 14))}</span>` : ""}
      ${boostBadge}
    </button>
  `;
}

export function renderCompetitionLeaderboardModal(
  entries: CityStoreLeaderboardEntry[],
  myStoreId: string,
  opts: CompetitionBoardOpts = {},
): string {
  const rankMedal = (r: number) => (r === 1 ? "🥇" : r === 2 ? "🥈" : r === 3 ? "🥉" : `#${r}`);
  const boostSec = Math.max(0, Math.min(60, Math.round(Number(opts.marketingBoostSecondsLeft) || 0)));
  const boostPct = Math.round((boostSec / 60) * 100);
  const quests = Array.isArray(opts.weeklyQuests) ? opts.weeklyQuests : [];

  const boostHtml = `
    <div style="border-radius:16px; padding:10px 12px; border:2px solid ${boostSec > 0 ? "#F07A5B" : "rgba(31,75,79,0.14)"}; background:${boostSec > 0 ? "linear-gradient(135deg,#FFF1EE,#FFE4DC)" : "#FFFDF8"}; display:flex; flex-direction:column; gap:6px;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
        <b style="font-size:13px; color:${boostSec > 0 ? "#b53d2a" : "#5a7577"};">
          ${boostSec > 0 ? "🔥 حملة التسويق نشطة الآن!" : "🔥 حملة التسويق"}
        </b>
        <span class="badge" style="background:${boostSec > 0 ? "#F07A5B" : "#E8D5B4"}; color:${boostSec > 0 ? "#FFF8EB" : "#5a7577"};">
          ${boostSec > 0 ? `متبقي ${boostSec} ثانية` : "غير نشطة حالياً"}
        </span>
      </div>
      <div style="width:100%; height:8px; border-radius:99px; background:rgba(31,75,79,0.12); overflow:hidden;">
        <div style="width:${boostPct}%; height:100%; background:linear-gradient(90deg,#F07A5B,#E8B04B); border-radius:99px; transition:width .4s ease;"></div>
      </div>
      <div style="font-size:11px; font-weight:800; color:#6a4b32;">
        حملة التسويق بتجذب زباين أكتر لمدة 60 ثانية من لحظة إطلاق البوست.
      </div>
    </div>
  `;

  const questsHtml = `
    <div style="border-radius:16px; padding:10px 12px; border:2px solid rgba(127,191,176,0.65); background:#F3FBF8; display:flex; flex-direction:column; gap:8px;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
        <b style="font-size:13px; color:#1F4B4F;">📅 المهام الأسبوعية</b>
        <span class="badge" style="background:#dff7eb; color:#1d7a4a;">${quests.filter((q) => q.claimed).length}/${quests.length} مستلمة</span>
      </div>
      ${
        quests.length === 0
          ? `<div style="text-align:center; padding:10px; font-size:11.5px; font-weight:800; color:#5a7577;">لا توجد مهام أسبوعية متاحة حالياً</div>`
          : `<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:7px;">
              ${quests
                .map((q) => {
                  const target = Math.max(1, Number(q.target) || 1);
                  const progress = Math.max(0, Math.min(target, Number(q.progress) || 0));
                  const completed = progress >= target;
                  const pct = Math.min(100, Math.round((progress / target) * 100));
                  const reward = Math.max(0, Math.round(Number(q.rewardCash) || 0));
                  const actionHtml = q.claimed
                    ? `<span class="mos-badge" style="background:#dff7eb; color:#1d7a4a; justify-content:center;">✅ تم استلام المكافأة</span>`
                    : completed
                      ? `<button type="button" class="clay-btn btn-mustard" data-claim-weekly-quest="${escapeHtml(q.id)}" style="width:100%; padding:5px 10px; font-size:11.5px; justify-content:center;">🎁 استلم ${reward} ج.م</button>`
                      : `<span class="mos-badge" style="background:#FFF1D6; color:#8a5209; justify-content:center;">⏳ ${progress}/${target}</span>`;
                  return `
                    <div style="background:#FFFDF8; border:1.5px solid ${completed ? "#E8B04B" : "rgba(31,75,79,0.14)"}; border-radius:12px; padding:7px 9px; display:flex; flex-direction:column; gap:5px;">
                      <div style="font-weight:900; font-size:12px; color:#1F4B4F;">${escapeHtml(q.titleAr || "مهمة أسبوعية")}</div>
                      ${q.descAr ? `<div style="font-size:10.5px; font-weight:700; color:#5a7577; line-height:1.4;">${escapeHtml(q.descAr)}</div>` : ""}
                      <div style="width:100%; height:6px; border-radius:99px; background:rgba(31,75,79,0.1); overflow:hidden;">
                        <div style="width:${pct}%; height:100%; background:${completed ? "linear-gradient(90deg,#7FBFB0,#E8B04B)" : "#7FBFB0"}; border-radius:99px;"></div>
                      </div>
                      <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:10.5px; font-weight:900; color:#C4623F;">
                        <span>🪙 ${reward} ج.م</span>
                        <span>${progress}/${target}</span>
                      </div>
                      ${actionHtml}
                    </div>
                  `;
                })
                .join("")}
            </div>`
      }
    </div>
  `;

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
          ${boostHtml}
          ${questsHtml}
          ${
            entries.length === 0
              ? `<div style="text-align:center; padding:18px 10px; font-size:12px; font-weight:800; color:#5a7577;">لا توجد محلات مسجلة في المدينة بعد</div>`
              : entries
                  .map((e) => {
                    const isMe = e.storeId === myStoreId;
                    const lot = resolveLotDef(e.lotId);
                    return `
                      <div class="competition-row ${isMe ? "is-me" : ""}">
                        <div class="competition-rank">${rankMedal(e.rank)}</div>
                        <div class="competition-store-cell">
                          <div class="competition-store-title-line">
                            <b class="competition-store-name" title="${escapeHtml(e.shopName)}">${escapeHtml(e.shopName)}</b>
                            ${isMe ? `<span class="badge competition-badge" style="background:#E8B04B; color:#2b1c04;">محلك</span>` : ""}
                            <span class="badge competition-badge" style="background:${e.shopOpen ? "#dcf5e6" : "#fde3df"}; color:${e.shopOpen ? "#15633a" : "#9c2820"};">${e.shopOpen ? "🟢 مفتوح" : "🔴 مغلق"}</span>
                          </div>
                          <div class="competition-store-sub">👤 ${escapeHtml(e.ownerName)} · 📍 ${lot.shortLabelAr}</div>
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
                  .join("")
          }
        </div>
      </div>
    </div>
  `;
}

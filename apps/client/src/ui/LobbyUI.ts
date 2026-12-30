import {
  CITY_SUPERMARKET_LOTS,
  OWNER_LOT_ID,
  ROLES,
  isRivalLotId,
  resolveLotDef,
  type CityStoreSummary,
  type MultiplayerJoinMode,
  type ProjectJoinAlternative,
  type ProjectSummary,
  type SupermarketLotId,
} from "@mashro3/shared";
import type { RoleId } from "@mashro3/shared/types";
import { ensureProjectHubStyles } from "./ProjectHubUI";

export interface LobbyModeSelectorOpts {
  inviteCode: string;
  cityName: string;
  stores: CityStoreSummary[];
  availableLots: SupermarketLotId[];
  savedProjects: ProjectSummary[];
  joinMode: MultiplayerJoinMode;
  selectedRole: RoleId;
  targetStoreId: string;
  selectedLotId: SupermarketLotId;
  lockedRivalLotId?: SupermarketLotId;
  competitiveProjectId: string;
  competitiveShopName: string;
  thiefModeEnabled?: boolean;
  loading?: boolean;
  errorMsg?: string;
  joinAlternatives?: ProjectJoinAlternative[];
}

export function renderJoinModeSelectorModal(opts: LobbyModeSelectorOpts): string {
  ensureProjectHubStyles();
  const roleOrder: RoleId[] = ["manager", "marketing", "ops", "finance"];
  const isCompetitive = opts.joinMode === "competitive";
  const hasLockedLot = Boolean(opts.lockedRivalLotId && isRivalLotId(opts.lockedRivalLotId));
  const hasFreeLots = opts.availableLots.some((id) => isRivalLotId(id)) || hasLockedLot;
  const maxRoomPlayers = 4;
  // Capacity is per team/store (one shop = one team of 4). The city may hold several teams.
  const selectedStore = (opts.stores || []).find((st) => st.storeId === opts.targetStoreId);
  const roomPlayers = Math.min(
    maxRoomPlayers,
    Math.max(0, Number(selectedStore?.playerCount) || 0),
  );
  const roomFull = roomPlayers >= maxRoomPlayers;

  return `
    <div class="hub-canvas" id="lobby-mode-modal" style="z-index: 10500;">
      <div class="hub-shell" style="max-width: 880px; border-color: #1F4B4F;">
        <div class="hub-header" style="background: linear-gradient(135deg, #1F4B4F, #2A6369); color: #FFF8EB;">
          <div>
            <div style="font-size: 12px; opacity: 0.85; font-weight: 800; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span>🏙️ ${opts.cityName} · كود المدينة: <b style="color:#E8B04B; letter-spacing:1.5px;">${opts.inviteCode}</b></span>
              ${
                opts.thiefModeEnabled
                  ? `<span class="badge" style="background:#D94B43; color:#FFF9F2; font-size:10.5px;">🕵️ مود الحرامي مفعّل</span>`
                  : ""
              }
            </div>
            <h2 style="margin: 2px 0 0; font-size: 19px; font-weight: 900;">اختار طريقة دخولك للمدينة</h2>
          </div>
          <button type="button" class="clay-btn btn-ghost" id="btn-mode-cancel" style="background:rgba(255,255,255,0.14); color:#FFF8EB; border-color:rgba(255,255,255,0.3); padding: 7px 14px;">رجوع ✕</button>
        </div>
        <div class="clay-modal-scroll" style="display:flex; flex-direction:column; gap:12px;">

        ${
          opts.errorMsg
            ? `<div style="background:#ffe4e0; border:2px solid #d94c3d; color:#8f1f14; border-radius:12px; padding:8px 12px; font-size:12.5px; font-weight:900;">⚠️ ${opts.errorMsg}</div>`
            : ""
        }
        ${
          opts.joinAlternatives && opts.joinAlternatives.length > 0
            ? `<div style="background:#FFF8E3; border:2px solid #E8B04B; border-radius:14px; padding:9px 12px; display:flex; flex-direction:column; gap:6px;">
                 <div style="font-size:12px; font-weight:900; color:#8a5209;">🚪 الفريق ده ممتلئ (4/4) — فيه فرق تانية في نفس المدينة فيها أماكن فاضية:</div>
                 <div style="display:flex; gap:6px; flex-wrap:wrap;">
                   ${opts.joinAlternatives
                     .map(
                       (alt) =>
                         `<button type="button" class="clay-btn btn-mint" data-join-alt-code="${alt.inviteCode}" style="padding:6px 10px; font-size:11.5px;">🏪 ${alt.shopName} — ${alt.memberCount}/${alt.maxMembers} · فاضي ${alt.freeSlots}</button>`,
                     )
                     .join("")}
                 </div>
               </div>`
            : ""
        }
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:4px; padding:6px 10px; border-radius:12px; font-size:12px; font-weight:900; background:${roomFull ? "#ffe4e0" : "#FFF8E3"}; color:${roomFull ? "#8f1f14" : "#C4623F"}; border:1.5px solid ${roomFull ? "#d94c3d" : "rgba(232,176,75,0.5)"};">
          <span>👥 اللاعبون في الفريق: <b id="room-player-count">${roomPlayers}/${maxRoomPlayers}</b></span>
          ${roomFull ? `<span>🚫 الفريق ممتلئ ${roomPlayers}/${maxRoomPlayers} — اضغط للانضمام وسنقترح فرقاً بديلة</span>` : `<span style="opacity:0.8;">متاح للانضمام</span>`}
        </div>

        <div style="display:grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;">
          <!-- Option 1: Co-op Shared Project -->
          <div id="card-mode-coop" data-pick-join-mode="coop" style="cursor:pointer; border-radius:20px; padding:14px 16px; background:${!isCompetitive ? "#E8F7F3" : "#FFFDF8"}; border:3px solid ${!isCompetitive ? "#1F4B4F" : "rgba(31,75,79,0.18)"}; box-shadow:0 8px 18px rgba(31,75,79,0.08); display:flex; flex-direction:column; gap:10px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span style="font-size:16px; font-weight:900; color:#1F4B4F;">🤝 تعاون مع صاحبك</span>
              <span class="badge" style="background:${!isCompetitive ? "#1F4B4F" : "#E5ECEB"}; color:${!isCompetitive ? "#FFF8EB" : "#385254"};">${!isCompetitive ? "مختار ✓" : "تعاون"}</span>
            </div>
            <div style="font-size:12px; color:#4b6769; font-weight:700; line-height:1.55;">
              انضم لنفس المحل كشريك فريق — تشاركون الكاش، المستوى، البضاعة، المهام، وأدوار التشغيل والكاشير.
            </div>
            <div style="font-size:11.5px; font-weight:900; color:#1F4B4F;">اختار دورك في الفريق:</div>
            <div style="display:flex; gap:5px; flex-wrap:wrap;">
              ${roleOrder
                .map((r) => {
                  const rl = ROLES[r];
                  return `<button type="button" class="clay-btn ${opts.selectedRole === r ? "btn-mustard" : "btn-ghost"}" style="padding:5px 9px; font-size:11px;" data-mode-role="${r}">${rl.emoji} ${rl.titleAr}</button>`;
                })
                .join("")}
            </div>
            ${
              opts.stores.length > 0
                ? `<div style="display:flex; flex-direction:column; gap:5px;">
                    <span style="font-size:11px; font-weight:900; color:#4b6769;">المحل المطلوب الانضمام إليه:</span>
                    ${opts.stores
                      .map(
                        (st) => `
                        <button type="button" class="clay-btn ${opts.targetStoreId === st.storeId ? "btn-mint" : "btn-ghost"}" data-target-store="${st.storeId}" style="justify-content:space-between; padding:6px 10px; font-size:12px; width:100%;">
                          <span>🏪 ${st.shopName} <small>(${st.ownerName})</small></span>
                          <span>⭐ ${st.starRating.toFixed(1)} · 👥 ${Math.min(maxRoomPlayers, Math.max(0, Number(st.playerCount) || 0))}/${maxRoomPlayers}</span>
                        </button>
                      `,
                      )
                      .join("")}
                  </div>`
                : ""
            }
          </div>

          <!-- Option 2: Competitive Rival Store in Same City -->
          <div id="card-mode-competitive" data-pick-join-mode="competitive" style="cursor:${hasFreeLots ? "pointer" : "not-allowed"}; opacity:${hasFreeLots ? "1" : "0.65"}; border-radius:20px; padding:14px 16px; background:${isCompetitive ? "#FFF3E8" : "#FFFDF8"}; border:3px solid ${isCompetitive ? "#C4623F" : "rgba(31,75,79,0.18)"}; box-shadow:0 8px 18px rgba(31,75,79,0.08); display:flex; flex-direction:column; gap:10px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span style="font-size:16px; font-weight:900; color:#C4623F;">🏆 منافسة في نفس المدينة</span>
              <span class="badge" style="background:${isCompetitive ? "#C4623F" : "#F2E4CB"}; color:${isCompetitive ? "#FFF8EB" : "#6b4728"};">${isCompetitive ? "مختار ✓" : `${opts.availableLots.length} مواقع متاحة`}</span>
            </div>
            <div style="font-size:12px; color:#5e4637; font-weight:700; line-height:1.55;">
              احجز قطعة أرض منفصلة في نفس المدينة وافتح سوبر ماركت خاص بيك — كاش ومستوى ورفوف مستقلة ومنافسة مباشرة على الزباين!
            </div>

            <div style="font-size:11.5px; font-weight:900; color:#8b4024;">
              ${
                hasLockedLot && opts.lockedRivalLotId
                  ? `📍 موقعك المحفوظ: <b>${resolveLotDef(opts.lockedRivalLotId).shortLabelAr}</b> (ثابت لا يتغير عند الخروج والعودة)`
                  : "اختار موقع محلك في المدينة (موقع أ للمضيف في المنتصف):"
              }
            </div>
            <div style="display:grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap:6px;">
              ${CITY_SUPERMARKET_LOTS.map((lot) => {
                const isOwnerSlot = lot.id === OWNER_LOT_ID;
                const isMyLocked = opts.lockedRivalLotId === lot.id;
                const free = !isOwnerSlot && !hasLockedLot && opts.availableLots.includes(lot.id);
                const clickable = isMyLocked || free;
                const selected = (isMyLocked || (opts.selectedLotId === lot.id && free)) && !isOwnerSlot;
                const occupant = opts.stores.find((st) => st.lotId === lot.id);
                const icon = isOwnerSlot ? "👑" : isMyLocked ? "✅" : free ? "🟢" : "🔒";
                const statusLabel = isOwnerSlot
                  ? "في النص (المضيف)"
                  : isMyLocked
                    ? "محلك الثابت"
                    : free
                      ? "متاح"
                      : occupant?.ownerName
                        ? `محجوز (${occupant.ownerName.slice(0, 8)})`
                        : "مشغول";
                return `
                  <button type="button" class="clay-btn ${selected ? "btn-coral" : "btn-ghost"}" data-pick-lot="${lot.id}" ${clickable ? "" : "disabled"} style="padding:6px 8px; font-size:11px; justify-content:space-between;">
                    <span>${icon} ${lot.shortLabelAr}</span>
                    <span>${statusLabel}</span>
                  </button>
                `;
              }).join("")}
            </div>

            <div style="display:flex; flex-direction:column; gap:6px;">
              <label style="font-size:11.5px; font-weight:900; color:#8b4024;">مشروعك المستقل:</label>
              ${
                opts.savedProjects.length > 0
                  ? `<select id="select-competitive-project" class="clay-input" style="padding:6px 10px; font-size:12px; font-weight:800;">
                      <option value="__new__" ${opts.competitiveProjectId === "__new__" ? "selected" : ""}>✨ إنشاء سوبر ماركت منافس جديد</option>
                      ${opts.savedProjects
                        .map(
                          (p) => `<option value="${p.id}" ${opts.competitiveProjectId === p.id ? "selected" : ""}>🏪 ${p.shopName} (Lv.${p.shopLevel} · ${Math.round(p.groupCash)} ج.م)</option>`,
                        )
                        .join("")}
                    </select>`
                  : ""
              }
              ${
                opts.competitiveProjectId === "__new__" || opts.savedProjects.length === 0
                  ? `<input id="input-competitive-shop-name" class="clay-input" value="${opts.competitiveShopName}" maxlength="28" placeholder="اسم السوبر ماركت المنافس (مثال: هايبر التوفير)" style="padding:7px 10px; font-size:12.5px; font-weight:800;" />`
                  : ""
              }
            </div>
          </div>
        </div>
        </div>

        <div class="clay-modal-footer" style="display:flex; justify-content:flex-end; gap:10px; align-items:center; border-top:2px solid rgba(31,75,79,0.1); padding-top:10px;">
          <button type="button" class="clay-btn btn-coral" id="btn-confirm-join-city" ${opts.loading ? "disabled" : ""} style="padding:10px 24px; font-size:14.5px; ${opts.loading ? "opacity:0.6; cursor:not-allowed;" : ""}">
            ${opts.loading ? "جاري دخول المدينة..." : isCompetitive ? "🏆 افتح محلك المنافس الآن" : roomFull ? "🤝 انضم للفريق الآن (هيقترح بدائل لو ممتلئ)" : "🤝 انضم للفريق الآن"}
          </button>
        </div>
      </div>
    </div>
  `;
}

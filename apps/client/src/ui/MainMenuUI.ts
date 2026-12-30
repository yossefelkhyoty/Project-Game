import {
  MAX_PROJECTS_PER_USER,
  ROLES,
  resolveLotDef,
  type CharacterSkinId,
  type FriendSummary,
  type GlobalLeaderboardSort,
  type GlobalProjectLeaderboardEntry,
  type ProjectSummary,
} from "@mashro3/shared";
import type { RoleId } from "@mashro3/shared/types";
import { characterSpriteUrl } from "../assets/supermarketSprites";

let mainMenuStylesInjected = false;

export function ensureMainMenuStyles() {
  if (mainMenuStylesInjected || typeof document === "undefined") return;
  mainMenuStylesInjected = true;
  const style = document.createElement("style");
  style.id = "mashro3-launch-main-menu-styles";
  style.textContent = `
    .mm-shell {
      position: fixed;
      inset: 0;
      z-index: 42;
      display: flex;
      flex-direction: column;
      padding: 12px 16px 14px;
      gap: 10px;
      direction: rtl;
      font-family: "Cairo", sans-serif;
      color: #1F4B4F;
      background: linear-gradient(180deg, rgba(242,228,203,0.16) 0%, rgba(28,50,52,0.22) 100%);
      pointer-events: none;
    }
    .mm-topbar {
      pointer-events: auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      background: rgba(255, 248, 235, 0.96);
      backdrop-filter: blur(10px);
      border: 2.5px solid rgba(196, 98, 63, 0.36);
      border-radius: 22px;
      padding: 9px 15px;
      box-shadow: 0 10px 26px rgba(24, 42, 44, 0.16), inset 0 2px 0 rgba(255,255,255,0.92);
    }
    .mm-guest-banner {
      pointer-events: auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      background: linear-gradient(135deg, #FFF3D8, #FFE6BD);
      border: 2px solid #E8B04B;
      border-radius: 16px;
      padding: 8px 14px;
      font-size: 12.5px;
      font-weight: 900;
      color: #6b3f07;
      box-shadow: 0 6px 16px rgba(232, 176, 75, 0.22);
    }
    .mm-mobile-tabs {
      pointer-events: auto;
      display: none;
      gap: 6px;
      background: rgba(255, 248, 235, 0.94);
      border: 2px solid rgba(31,75,79,0.16);
      border-radius: 16px;
      padding: 6px;
    }
    .mm-main-grid {
      pointer-events: none;
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(420px, 1.55fr) minmax(300px, 0.95fr);
      gap: 14px;
      align-items: stretch;
    }
    .mm-col {
      pointer-events: auto;
      background: rgba(255, 249, 238, 0.95);
      backdrop-filter: blur(10px);
      border: 2.5px solid rgba(31, 75, 79, 0.16);
      border-radius: 24px;
      padding: 14px 16px;
      box-shadow: 0 18px 40px rgba(20, 38, 40, 0.18), inset 0 2px 0 rgba(255,255,255,0.92);
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-height: 0;
      overflow: hidden;
    }
    .mm-col.center-hub {
      border-color: rgba(196, 98, 63, 0.44);
      background: rgba(253, 247, 236, 0.97);
    }
    .mm-col-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 8px;
      border-bottom: 2px dashed rgba(31, 75, 79, 0.12);
    }
    .mm-side-tabs {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
      background: #F4E7CF;
      border-radius: 15px;
      padding: 4px;
      border: 1.5px solid rgba(31, 75, 79, 0.12);
    }
    .mm-scroll-body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior: contain;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-left: 4px;
      padding-bottom: 24px;
    }
    .mm-slots-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    .mm-slot-card {
      background: #FFFDF8;
      border: 2px solid #7FBFB0;
      border-radius: 18px;
      padding: 11px 12px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
      box-shadow: 0 6px 14px rgba(31, 75, 79, 0.08);
      min-height: 188px;
    }
    .mm-slot-card.empty {
      background: #F7ECDA;
      border: 2px dashed rgba(196, 98, 63, 0.45);
      align-items: center;
      justify-content: center;
      text-align: center;
    }
    .mm-join-bar {
      background: linear-gradient(135deg, #1F4B4F, #275E64);
      color: #FFF8EB;
      border-radius: 18px;
      padding: 11px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      box-shadow: 0 8px 18px rgba(31, 75, 79, 0.22);
    }
    .mm-friend-card {
      background: #FFFDF8;
      border: 2px solid rgba(31, 75, 79, 0.13);
      border-radius: 16px;
      padding: 9px 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .mm-friend-card.online {
      border-color: #7FBFB0;
      background: #F2FBF8;
    }
    .mm-lb-row {
      background: #FFFDF8;
      border: 2px solid rgba(31, 75, 79, 0.12);
      border-radius: 15px;
      padding: 8px 10px;
      display: grid;
      grid-template-columns: 36px minmax(0, 1fr) auto;
      gap: 8px;
      align-items: center;
    }
    .mm-lb-row.is-mine {
      background: #FFF7DF;
      border-color: #E8B04B;
      box-shadow: 0 4px 12px rgba(232, 176, 75, 0.2);
    }
    .mm-rank-pill {
      width: 34px;
      height: 34px;
      border-radius: 11px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-weight: 900;
      font-size: 13px;
      background: #F2E4CB;
      color: #1F4B4F;
    }
    .mm-rank-pill.r1 { background: #E8B04B; color: #2b1c04; }
    .mm-rank-pill.r2 { background: #CFD8DC; color: #263238; }
    .mm-rank-pill.r3 { background: #DDA177; color: #3c1f0b; }

    @media (max-width: 1020px) {
      .mm-mobile-tabs { display: flex; }
      .mm-main-grid { grid-template-columns: 1fr; }
      .mm-col[data-mm-visible="false"] { display: none; }
      .mm-slots-grid { grid-template-columns: 1fr; }
    }
  `;
  document.head.appendChild(style);
}

function formatLastPlayed(iso: string): string {
  const diffMs = Math.max(0, Date.now() - Date.parse(iso || ""));
  if (Number.isNaN(diffMs)) return "الآن";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "الآن";
  if (mins < 60) return `منذ ${mins} د`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `منذ ${hrs} س`;
  return `منذ ${Math.floor(hrs / 24)} ي`;
}

function estimateStarRating(proj: ProjectSummary): string {
  const star = Math.max(1, Math.min(5, 2.6 + (proj.reputation || 20) / 40));
  return star.toFixed(1);
}

export interface MainMenuUIOpts {
  currentUserId?: string;
  playerName: string;
  selectedSkin: CharacterSkinId;
  friendCode: string;
  isGuest: boolean;
  projects: ProjectSummary[];
  friends: FriendSummary[];
  leaderboard: GlobalProjectLeaderboardEntry[];
  leaderboardSort: GlobalLeaderboardSort;
  sideTab: "friends" | "leaderboard";
  activeMobileTab: "projects" | "friends" | "leaderboard";
  creatingNew: boolean;
  newShopNameDraft: string;
  selectedRole: RoleId;
  joinCodeDraft?: string;
  friendSearchDraft: string;
  confirmDeleteId: string | null;
  sfxMuted: boolean;
  thiefModeEnabled?: boolean;
  autoRestoredName?: string | null;
  errorMsg?: string;
  friendMsg?: string;
}

export function renderMainMenuUI(opts: MainMenuUIOpts): string {
  ensureMainMenuStyles();
  const slots = Array.from({ length: MAX_PROJECTS_PER_USER }, (_, idx) => opts.projects[idx] ?? null);
  const roleOrder: RoleId[] = ["manager", "marketing", "ops", "finance"];
  const friendCodeShown = opts.friendCode || "FR1001";

  const incomingReqs = opts.friends.filter((f) => f.status === "pending_in");
  const acceptedOrPendingOut = opts.friends.filter((f) => f.status !== "pending_in");
  const showSideOnMobile = opts.activeMobileTab === "friends" || opts.activeMobileTab === "leaderboard";

  return `
    <div class="mm-shell" id="launch-main-menu">
      <!-- 1) Clean Top Header Bar -->
      <div class="mm-topbar">
        <div style="display:flex; align-items:center; gap:10px;">
          <img src="/assets/logo-icon.svg" alt="المشروع" style="width:42px; height:42px; object-fit:contain;" />
          <div>
            <div style="display:flex; align-items:center; gap:7px;">
              <h1 style="margin:0; font-size:20px; font-weight:900; color:#1F4B4F;">المشروع — El-Mashro3</h1>
              <span class="badge" style="background:#E8B04B; color:#2b1c04; font-size:10.5px;">لعب جماعي 3D</span>
            </div>
            <div style="font-size:11px; font-weight:800; color:#7a5232;">افتح سوبر ماركت مع صحابك أو نافسهم في نفس المدينة!</div>
          </div>
        </div>

        <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
          <button type="button" class="clay-btn btn-ghost" id="btn-mm-profile" style="padding:5px 11px; font-size:12px;">
            <img src="${characterSpriteUrl(opts.selectedSkin)}" alt="${opts.playerName}" style="width:26px; height:26px; object-fit:contain;" />
            <span>${opts.playerName || "لاعب"}</span>
            <span class="badge" style="background:${opts.isGuest ? "#fff1d0" : "#dff7eb"}; color:${opts.isGuest ? "#8f5d00" : "#1d7a4a"}; font-size:10.5px;">
              ${opts.isGuest ? "زائر (Guest)" : "✓ حساب موثّق"}
            </span>
          </button>
          <button type="button" class="clay-btn btn-mustard" id="btn-mm-edit-profile" style="padding:6px 11px; font-size:11.5px;">✏️ تعديل الحساب / الملف الشخصي</button>
          <button type="button" class="clay-btn btn-mint" id="btn-mm-copy-friend-code" title="انسخ كود الصداقة الخاص بك" style="padding:6px 11px; font-size:11.5px;">
            🪪 كودي: <b style="letter-spacing:1px;">${friendCodeShown}</b> 📋
          </button>
          <button type="button" class="clay-btn btn-ghost" id="btn-menu-explore" style="padding:6px 12px; font-size:12px;">🏙️ استعراض الحي</button>
          <button type="button" class="clay-btn btn-ghost" id="btn-menu-coop" style="padding:6px 11px; font-size:12px; color:#a13422;">🚪 تبديل الحساب</button>
          <button type="button" class="clay-btn btn-ghost" id="btn-menu-mute" style="padding:6px 10px; font-size:14px;" title="كتم/تشغيل الصوت">${opts.sfxMuted ? "🔇" : "🔊"}</button>
        </div>
      </div>

      ${
        opts.autoRestoredName
          ? `<div style="pointer-events:auto; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; background:linear-gradient(135deg,#E7F7EE,#D4EFE3); border:2px solid #7FBFB0; border-radius:14px; padding:6px 13px; font-size:12px; font-weight:900; color:#145A38;">
               <span>✓ تم تسجيل الدخول تلقائياً كـ <b>${opts.autoRestoredName}</b></span>
               <button type="button" class="clay-btn btn-ghost" id="btn-mm-switch-logout" style="padding:3px 10px; font-size:11px; color:#8A2417; border-color:rgba(196,98,63,0.4);">🚪 تبديل الحساب / تسجيل الخروج</button>
             </div>`
          : ""
      }

      <!-- Guest Account Upgrade Warning / Authenticated Saved Status -->
      ${
        opts.isGuest
          ? `<div class="mm-guest-banner">
               <span>⚠️ أنت تلعب كزائر (Guest). اربط حسابك الآن لحفظ مشاريعك وأرباحك للأبد وعدم فقدانها عند تغيير الجهاز!</span>
               <button type="button" class="clay-btn btn-coral" id="btn-mm-link-account" style="padding:6px 14px; font-size:12px; white-space:nowrap;">🔐 ربط الحساب / تسجيل الدخول</button>
             </div>`
          : `<div style="pointer-events:auto; display:flex; align-items:center; justify-content:space-between; background:#E9F8F2; border:1.5px solid #7FBFB0; border-radius:14px; padding:6px 13px; font-size:12px; font-weight:900; color:#186642;">
               <span>✓ جميع المشاريع محفوظة على حسابك ومزامنة لحظياً مع السحابة</span>
               <span style="font-size:11px; opacity:0.85;">${opts.projects.length}/${MAX_PROJECTS_PER_USER} خانات مستخدمة</span>
             </div>`
      }

      <!-- Mobile / Tablet Section Switcher -->
      <div class="mm-mobile-tabs">
        <button type="button" class="clay-btn ${opts.activeMobileTab === "projects" ? "btn-coral" : "btn-ghost"}" data-mm-tab="projects" style="flex:1; padding:7px; font-size:12px;">🏪 المشاريع</button>
        <button type="button" class="clay-btn ${opts.activeMobileTab === "friends" ? "btn-mint" : "btn-ghost"}" data-mm-tab="friends" style="flex:1; padding:7px; font-size:12px;">👥 الأصدقاء (${acceptedOrPendingOut.length})</button>
        <button type="button" class="clay-btn ${opts.activeMobileTab === "leaderboard" ? "btn-mustard" : "btn-ghost"}" data-mm-tab="leaderboard" style="flex:1; padding:7px; font-size:12px;">🏆 التصنيف</button>
      </div>

      <!-- 2) Clean Breathable Layout: Main Projects Hub (Center/Right) + Toggleable Side Panel (Friends | Leaderboard) -->
      <div class="mm-main-grid">
        <!-- Main Center Card: Projects Hub (3 Save Slots + Join by Code) -->
        <section class="mm-col center-hub" data-mm-visible="${opts.activeMobileTab === "projects" ? "true" : "false"}">
          <div class="mm-col-head">
            <div>
              <h2 style="margin:0; font-size:17px; font-weight:900; color:#C4623F;">🏪 مركز المشاريع (${opts.projects.length}/${MAX_PROJECTS_PER_USER})</h2>
              <div style="font-size:11.5px; color:#6a4b32; font-weight:800;">استكمل مشروعك المحفوظ أو ابدأ سوبر ماركت جديد برأس مال 5,000 ج.م</div>
            </div>
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              <button type="button" class="clay-btn ${opts.thiefModeEnabled ? "btn-coral" : "btn-ghost"}" id="btn-toggle-host-thief" title="تفعيل مود الحرامي للينك الدعوة والمدينة" style="padding:6px 11px; font-size:11.5px;">
                🕵️ مود الحرامي: ${opts.thiefModeEnabled ? "شغال ✓" : "مقفول"}
              </button>
              ${
                opts.projects.length < MAX_PROJECTS_PER_USER
                  ? `<button type="button" class="clay-btn btn-mint" id="btn-start-open-new" style="padding:7px 14px; font-size:12.5px;">+ مشروع جديد</button>`
                  : `<span class="badge" style="background:#ffe4e0; color:#8f1f14;">3/3 خانات ممتلئة</span>`
              }
            </div>
          </div>

          ${
            opts.errorMsg
              ? `<div style="background:#ffe4e0; border:2px solid #d94c3d; color:#8f1f14; border-radius:12px; padding:6px 11px; font-size:12px; font-weight:900;">⚠️ ${opts.errorMsg}</div>`
              : ""
          }

          <div class="mm-scroll-body" style="justify-content:space-between;">
            ${
              opts.creatingNew
                ? `
                  <div style="background:#FFF8E8; border:2.5px solid #C4623F; border-radius:18px; padding:14px 16px; display:flex; flex-direction:column; gap:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                      <b style="font-size:15px; color:#C4623F;">✨ إنشاء مشروع سوبر ماركت جديد</b>
                      <button type="button" class="clay-btn btn-ghost" id="btn-start-cancel-new" style="padding:4px 10px; font-size:11.5px;">إلغاء ✕</button>
                    </div>
                    <input class="clay-input" id="start-new-shop-name" value="${opts.newShopNameDraft}" maxlength="32" placeholder="اسم المحل (مثلاً: سوبر ماركت البركة)" style="padding:8px 11px; font-size:13px;" />
                    <div>
                      <div style="font-size:11.5px; font-weight:900; color:#1F4B4F; margin-bottom:5px;">اختار دورك في الإدارة:</div>
                      <div style="display:flex; gap:5px; flex-wrap:wrap;">
                        ${roleOrder
                          .map((r) => {
                            const rl = ROLES[r];
                            return `<button type="button" class="clay-btn ${opts.selectedRole === r ? "btn-mustard" : "btn-ghost"}" style="padding:5px 10px; font-size:11.5px;" data-start-role="${r}">${rl.emoji} ${rl.titleAr}</button>`;
                          })
                          .join("")}
                      </div>
                    </div>
                    <button type="button" class="clay-btn btn-coral" id="btn-start-confirm-new" style="width:100%; padding:10px; font-size:14px;">🚀 ابدأ الافتتاح الرسمي</button>
                  </div>
                `
                : `
                  <div class="mm-slots-grid">
                    ${slots
                      .map((proj, idx) => {
                        if (!proj) {
                          return `
                            <div class="mm-slot-card empty">
                              <div style="font-size:28px; line-height:1;">🏪</div>
                              <div style="font-weight:900; font-size:13px; color:#6a3d20;">خانة فارغة (#${idx + 1})</div>
                              <div style="font-size:10.5px; color:#865736; font-weight:700;">رأس مال 5,000 ج.م وكود دعوة خاص</div>
                              <button type="button" class="clay-btn btn-mint" data-start-new-slot="${idx}" style="padding:6px 12px; font-size:12px;">+ مشروع جديد</button>
                            </div>
                          `;
                        }
                        const confirmDel = opts.confirmDeleteId === proj.id;
                        const isOwner = Boolean(opts.currentUserId && proj.ownerId === opts.currentUserId);
                        return `
                          <div class="mm-slot-card">
                            <div>
                              <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
                                <span style="font-size:10px; font-weight:800; color:#5a7577;">#${idx + 1} · ${formatLastPlayed(proj.lastPlayedAt)}</span>
                                <span class="badge" style="background:#ffeeb0; color:#8f5d00; font-size:10px;">👑 Lv.${proj.shopLevel}</span>
                              </div>
                              <div style="font-weight:900; font-size:14.5px; color:#1F4B4F; margin-top:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${proj.shopName}">🏪 ${proj.shopName}</div>
                              ${
                                proj.lotId && proj.lotId !== "lot_A" && proj.cityRoomKey
                                  ? `<div style="font-size:10px; font-weight:900; color:#C4623F; margin-top:3px;">📍 ${resolveLotDef(proj.lotId).shortLabelAr} · منافسة (${proj.cityRoomKey})</div>`
                                  : ""
                              }
                              <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap; margin-top:6px;">
                                <span class="stat-pill cash" style="font-size:11px; padding:2px 7px;">🪙 ${proj.groupCash.toLocaleString("en-US")} ج.م</span>
                                <span class="stat-pill rep" style="font-size:11px; padding:2px 7px;">⭐ ${estimateStarRating(proj)}</span>
                                <span class="stat-pill" style="font-size:11px; padding:2px 7px; background:#eef8f5; color:#1F4B4F;">👥 ${Math.min(4, Math.max(0, Number(proj.members?.length) || 0))}/4</span>
                              </div>
                              <div style="display:flex; gap:4px; flex-wrap:wrap; align-items:center; margin-top:5px;">
                                ${(proj.members || [])
                                  .map(
                                    (m) => `
                                  <span style="display:inline-flex; align-items:center; gap:3px; background:#eef8f5; color:#1F4B4F; border-radius:999px; padding:2px 6px; font-size:10px; font-weight:800;">
                                    <img src="${characterSpriteUrl(m.selectedSkin)}" alt="${m.displayName}" style="width:14px; height:14px; object-fit:contain;" />
                                    <span>${m.displayName}${m.userId === proj.ownerId ? " 👑" : ""}</span>
                                    ${
                                      isOwner && m.userId !== proj.ownerId
                                        ? `<button type="button" data-kick-member="${proj.id}:${m.userId}" title="طرد العضو" style="border:none; background:transparent; color:#b53d2a; cursor:pointer; font-weight:900; padding:0 2px;">✕</button>`
                                        : ""
                                    }
                                  </span>`,
                                  )
                                  .join("")}
                              </div>
                            </div>

                            <div style="display:flex; flex-direction:column; gap:5px;">
                              <button type="button" class="clay-btn btn-coral" data-start-continue="${proj.id}" style="width:100%; padding:8px 10px; font-size:13px;">▶ استكمال اللعب</button>
                              <div style="display:flex; gap:4px;">
                                <button type="button" class="clay-btn btn-mint" data-copy-invite="${proj.inviteCode}" style="flex:1; padding:4px 6px; font-size:10.5px;">📋 كود: ${proj.inviteCode}</button>
                                ${
                                  !isOwner
                                    ? `<button type="button" class="clay-btn btn-ghost" data-leave-project="${proj.id}" title="مغادرة الفريق" style="padding:4px 7px; font-size:10.5px; color:#b53d2a;">🚪</button>`
                                    : confirmDel
                                      ? `<button type="button" class="clay-btn btn-coral" data-start-confirm-del="${proj.id}" style="padding:4px 7px; font-size:10px;">تأكيد</button>
                                       <button type="button" class="clay-btn btn-ghost" id="btn-start-cancel-del" style="padding:4px 6px; font-size:10px;">✕</button>`
                                      : `<button type="button" class="clay-btn btn-ghost" data-start-ask-del="${proj.id}" style="padding:4px 7px; font-size:10.5px; color:#b53d2a;">🗑️</button>`
                                }
                              </div>
                            </div>
                          </div>
                        `;
                      })
                      .join("")}
                  </div>
                `
            }

            <!-- Join by Friend Invite Code Bar -->
            <div class="mm-join-bar">
              <div>
                <div style="font-weight:900; font-size:13.5px;">🤝🏆 انضم بكود صديق</div>
                <div style="font-size:11px; opacity:0.86; font-weight:700;">اختار تعاون في نفس المحل أو منافسة بمحلك الخاص!</div>
              </div>
              <div style="display:flex; gap:6px; align-items:center;">
                <input class="clay-input" id="start-join-code" value="${opts.joinCodeDraft || ""}" maxlength="6" placeholder="كود من 6 حروف" style="width:152px; text-transform:uppercase; text-align:center; font-weight:900; letter-spacing:2px; padding:6px 9px; font-size:12.5px;" />
                <button type="button" class="clay-btn btn-coral" id="btn-start-join-code" style="padding:7px 14px; font-size:12.5px; white-space:nowrap;">انضمام 🚀</button>
              </div>
            </div>
          </div>
        </section>

        <!-- Toggleable Side Panel: Friends Tab <-> Global Leaderboard Tab -->
        <section class="mm-col" data-mm-visible="${showSideOnMobile ? "true" : "false"}">
          <div class="mm-side-tabs">
            <button type="button" class="clay-btn ${opts.sideTab === "friends" ? "btn-mint" : "btn-ghost"}" data-mm-side-tab="friends" style="padding:7px 8px; font-size:12.5px;">
              👥 الأصدقاء (${acceptedOrPendingOut.length})
            </button>
            <button type="button" class="clay-btn ${opts.sideTab === "leaderboard" ? "btn-mustard" : "btn-ghost"}" data-mm-side-tab="leaderboard" style="padding:7px 8px; font-size:12.5px;">
              🏆 التصنيف العالمي
            </button>
          </div>

          ${
            opts.sideTab === "friends"
              ? `
                <div style="display:flex; gap:5px; align-items:center;">
                  <input class="clay-input" id="mm-friend-input" value="${opts.friendSearchDraft}" maxlength="24" placeholder="كود الصديق (FRxxxx) أو الاسم..." style="padding:6px 10px; font-size:12px;" />
                  <button type="button" class="clay-btn btn-teal" id="btn-mm-add-friend" style="padding:7px 12px; font-size:12px; white-space:nowrap;">+ إضافة</button>
                </div>
                ${
                  opts.friendMsg
                    ? `<div style="background:#eef8f5; border:1.5px solid #7FBFB0; border-radius:11px; padding:5px 9px; font-size:11.5px; font-weight:800; color:#1F4B4F;">${opts.friendMsg}</div>`
                    : ""
                }
                <div class="mm-scroll-body">
                  ${
                    incomingReqs.length > 0
                      ? `<div style="background:#FFF5DC; border:2px solid #E8B04B; border-radius:14px; padding:8px; display:flex; flex-direction:column; gap:6px;">
                           <b style="font-size:11.5px; color:#8a5209;">📩 طلبات صداقة واردة (${incomingReqs.length})</b>
                           ${incomingReqs
                             .map(
                               (req) => `
                               <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; background:#fff; padding:5px 8px; border-radius:10px;">
                                 <div style="display:flex; align-items:center; gap:6px; min-width:0;">
                                   <img src="${characterSpriteUrl(req.selectedSkin)}" alt="${req.displayName}" style="width:24px; height:24px; object-fit:contain;" />
                                   <b style="font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${req.displayName}</b>
                                 </div>
                                 <div style="display:flex; gap:4px;">
                                   <button type="button" class="clay-btn btn-mint" data-friend-respond="accept:${req.userId}" style="padding:3px 8px; font-size:11px;">قبول ✓</button>
                                   <button type="button" class="clay-btn btn-ghost" data-friend-respond="reject:${req.userId}" style="padding:3px 7px; font-size:11px;">✕</button>
                                 </div>
                               </div>
                             `,
                             )
                             .join("")}
                         </div>`
                      : ""
                  }
                  ${
                    acceptedOrPendingOut.length === 0
                      ? `<div style="text-align:center; padding:22px 10px; background:#F7ECDA; border-radius:16px; border:2px dashed rgba(31,75,79,0.16); color:#6a4b32; font-size:12px; font-weight:800;">
                           لسه مفيش أصدقاء مضافين 👋<br/>انسخ كودك <b>${friendCodeShown}</b> وابعته لصاحبك أو أضف كوده!
                         </div>`
                      : acceptedOrPendingOut
                          .map((fr) => {
                            const canJoin = Boolean(fr.cityRoomKey || fr.activeInviteCode);
                            return `
                              <div class="mm-friend-card ${fr.isOnline ? "online" : ""}">
                                <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
                                  <div style="display:flex; align-items:center; gap:7px; min-width:0;">
                                    <img src="${characterSpriteUrl(fr.selectedSkin)}" alt="${fr.displayName}" style="width:30px; height:30px; object-fit:contain;" />
                                    <div style="min-width:0;">
                                      <div style="font-weight:900; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${fr.displayName}</div>
                                      <div style="font-size:10.5px; font-weight:800; color:${fr.isOnline ? "#1b7a53" : "#6c7f82"};">
                                        ${
                                          fr.status === "pending_out"
                                            ? "⏳ طلب معلق"
                                            : fr.isOnline
                                              ? `🟢 متصل الآن${fr.activeShopName ? ` · ${fr.activeShopName}` : ""}`
                                              : "⚪ غير متصل"
                                        }
                                      </div>
                                    </div>
                                  </div>
                                  <span style="font-size:10px; font-weight:800; color:#5a7577;">${fr.friendCode}</span>
                                </div>
                                ${
                                  fr.status === "accepted"
                                    ? `<div style="display:flex; gap:5px;">
                                         <button type="button" class="clay-btn ${canJoin ? "btn-coral" : "btn-ghost"}" data-friend-join="${fr.cityRoomKey || fr.activeInviteCode || ""}" ${canJoin ? "" : "disabled"} style="flex:1; padding:4px 8px; font-size:11px;">
                                           ${canJoin ? "🚀 انضم له" : "لا يوجد مشروع نشط"}
                                         </button>
                                         <button type="button" class="clay-btn btn-mint" data-friend-invite="${fr.displayName}" style="padding:4px 9px; font-size:11px;">
                                           📩 دعوة
                                         </button>
                                       </div>`
                                    : ""
                                }
                              </div>
                            `;
                          })
                          .join("")
                  }
                </div>
              `
              : `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                  <div style="display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:5px; flex:1;">
                    <button type="button" class="clay-btn ${opts.leaderboardSort === "cash" ? "btn-mustard" : "btn-ghost"}" data-lb-sort="cash" style="padding:5px 4px; font-size:10.5px;">💰 الأرباح</button>
                    <button type="button" class="clay-btn ${opts.leaderboardSort === "rating" ? "btn-mustard" : "btn-ghost"}" data-lb-sort="rating" style="padding:5px 4px; font-size:10.5px;">⭐ التقييم</button>
                    <button type="button" class="clay-btn ${opts.leaderboardSort === "level" ? "btn-mustard" : "btn-ghost"}" data-lb-sort="level" style="padding:5px 4px; font-size:10.5px;">👑 المستوى</button>
                  </div>
                  <button type="button" class="clay-btn btn-ghost" id="btn-mm-refresh-lb" style="padding:5px 8px; font-size:11px;" title="تحديث">🔄</button>
                </div>

                <div class="mm-scroll-body">
                  ${
                    opts.leaderboard.length === 0
                      ? `<div style="text-align:center; padding:22px 10px; background:#F7ECDA; border-radius:16px; border:2px dashed rgba(31,75,79,0.16); color:#6a4b32; font-size:12px; font-weight:800;">
                           افتح أول مشروع ليك عشان يظهر اسم محلك في تصنيف المدينة! 🌟
                         </div>`
                      : opts.leaderboard
                          .map((row) => {
                            const rankCls = row.rank === 1 ? "r1" : row.rank === 2 ? "r2" : row.rank === 3 ? "r3" : "";
                            const medal = row.rank === 1 ? "🥇" : row.rank === 2 ? "🥈" : row.rank === 3 ? "🥉" : `#${row.rank}`;
                            return `
                              <div class="mm-lb-row ${row.isMine ? "is-mine" : ""}">
                                <div class="mm-rank-pill ${rankCls}">${medal}</div>
                                <div style="min-width:0;">
                                  <div style="display:flex; align-items:center; gap:5px;">
                                    <b style="font-size:12.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${row.shopName}</b>
                                    ${row.isMine ? `<span class="badge" style="background:#E8B04B; color:#2b1c04; font-size:9.5px; padding:1px 5px;">مشروعك</span>` : ""}
                                  </div>
                                  <div style="font-size:10.5px; color:#5a7577; font-weight:800; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                                    👤 ${row.ownerName} · 👥 ${row.teamSize} · Lv.${row.shopLevel}
                                  </div>
                                </div>
                                <div style="text-align:left; line-height:1.2;">
                                  <div style="font-size:12px; font-weight:900; color:#1d7a4a;">${row.groupCash.toLocaleString("en-US")} ج</div>
                                  <div style="font-size:10.5px; font-weight:900; color:#c87a10;">⭐ ${row.starRating.toFixed(1)}</div>
                                </div>
                              </div>
                            `;
                          })
                          .join("")
                  }
                </div>
              `
          }
        </section>
      </div>
    </div>
  `;
}

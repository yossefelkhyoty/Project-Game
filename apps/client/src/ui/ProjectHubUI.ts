import {
  MAX_PROJECTS_PER_USER,
  ROLES,
  type PlayerProfile,
  type ProjectSummary,
} from "@mashro3/shared";
import type { RoleId } from "@mashro3/shared/types";
import { characterSpriteUrl } from "../assets/supermarketSprites";

let hubStylesInjected = false;

export function ensureProjectHubStyles() {
  if (hubStylesInjected || typeof document === "undefined") return;
  hubStylesInjected = true;
  const style = document.createElement("style");
  style.id = "mashro3-hub-clay-styles";
  style.textContent = `
    .hub-canvas {
      position: fixed; inset: 0; z-index: 10500;
      background: radial-gradient(circle at 50% 15%, rgba(242,228,203,0.93), rgba(226,200,165,0.95));
      backdrop-filter: blur(8px);
      display: flex; align-items: center; justify-content: center;
      padding: 14px; direction: rtl; font-family: "Cairo", sans-serif;
      pointer-events: auto;
    }
    .hub-shell {
      width: min(1080px, 97vw);
      max-height: min(88vh, 740px);
      overflow: hidden;
      background: #FFF8EB; border: 3px solid #C4623F; border-radius: 26px;
      padding: 16px 20px; color: #1F4B4F;
      box-shadow: 0 24px 54px rgba(24, 42, 44, 0.28), inset 0 2px 0 rgba(255,255,255,0.9);
      display: flex; flex-direction: column; gap: 12px;
    }
    .hub-header {
      flex-shrink: 0;
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;
      background: #F4E7CF; border-radius: 18px; padding: 10px 14px;
      border: 2px solid rgba(31,75,79,0.14);
    }
    .hub-join-bar {
      background: linear-gradient(135deg, #1F4B4F, #2B676D); color: #FFF8EB;
      border-radius: 18px; padding: 10px 14px;
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;
      box-shadow: 0 8px 18px rgba(31,75,79,0.2);
    }
    .hub-slots-grid {
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px;
    }
    @media (max-width: 860px) { .hub-slots-grid { grid-template-columns: 1fr; } }
    .hub-slot-card {
      background: #FFFDF8; border: 2.5px solid #7FBFB0; border-radius: 20px;
      padding: 12px 14px; display: flex; flex-direction: column; justify-content: space-between; gap: 8px;
      box-shadow: 0 8px 18px rgba(31,75,79,0.08);
      min-height: 235px;
    }
    .hub-slot-card.empty {
      background: #F6EAD5; border: 2.5px dashed rgba(196,98,63,0.48);
      align-items: center; justify-content: center; text-align: center;
    }
    .hub-member-chips {
      display: flex; gap: 4px; flex-wrap: wrap; align-items: center;
    }
    .hub-member-chip {
      display: inline-flex; align-items: center; gap: 4px;
      background: #eef8f5; border: 1.5px solid #7FBFB0; border-radius: 999px;
      padding: 2px 7px; font-size: 10.5px; font-weight: 800; color: #1F4B4F;
    }
  `;
  document.head.appendChild(style);
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.round((Date.now() - Date.parse(iso || "")) / 1000));
  if (Number.isNaN(diffSec) || diffSec < 60) return "الآن";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `منذ ${mins} د`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `منذ ${hrs} س`;
  return `منذ ${Math.floor(hrs / 24)} ي`;
}

export interface ProjectHubOpts {
  profile: PlayerProfile;
  projects: ProjectSummary[];
  joinCodeDraft?: string;
  selectedRole: RoleId;
  creatingSlotIdx: number | null;
  newShopNameDraft: string;
  confirmDeleteId: string | null;
  thiefModeEnabled?: boolean;
  errorMsg?: string;
}

export function renderProjectHub(opts: ProjectHubOpts): string {
  ensureProjectHubStyles();
  const slots = Array.from({ length: MAX_PROJECTS_PER_USER }, (_, idx) => opts.projects[idx] ?? null);
  const roleOrder: RoleId[] = ["manager", "marketing", "ops", "finance"];

  return `
    <div class="hub-canvas" id="project-hub-screen">
      <div class="hub-shell">
        <!-- Profile Header -->
        <div class="hub-header">
          <div style="display:flex; align-items:center; gap:10px;">
            <img src="${characterSpriteUrl(opts.profile.selectedSkin)}" alt="${opts.profile.displayName}" style="width:52px; height:52px; object-fit:contain; background:#FFF9EE; border-radius:15px; border:2px solid #7FBFB0; padding:3px;" />
            <div>
              <div style="display:flex; align-items:center; gap:8px;">
                <b style="font-size:17px;">أهلاً يا ${opts.profile.displayName} 👋</b>
                <span class="badge" style="background:${opts.profile.isGuest ? "#fff4d6" : "#dff7eb"}; color:${opts.profile.isGuest ? "#8f5d00" : "#1d7a4a"};">
                  ${opts.profile.isGuest ? "ضيف (سريع)" : "حساب مؤمّن ✓"}
                </span>
              </div>
              <div style="font-size:11.5px; color:#5a7577; font-weight:800;">
                مشاريعي النشطة: <b>${opts.projects.length}/${MAX_PROJECTS_PER_USER}</b> · كل مشروع محفوظ بشكل مستقل
              </div>
            </div>
          </div>

          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="clay-btn ${opts.thiefModeEnabled ? "btn-coral" : "btn-ghost"}" id="btn-hub-toggle-thief" style="padding:7px 12px; font-size:12px;">
              🕵️ مود الحرامي: ${opts.thiefModeEnabled ? "شغال ✓" : "مقفول"}
            </button>
            <button class="clay-btn btn-mustard" id="btn-hub-edit-profile" style="padding:7px 12px; font-size:12px;">🎨 تعديل الاسم والسكين</button>
            <button class="clay-btn btn-ghost" id="btn-hub-logout" style="padding:7px 12px; font-size:12px; color:#b53d2a;">تسجيل الخروج 🚪</button>
          </div>
        </div>
        <div class="clay-modal-scroll" style="display:flex; flex-direction:column; gap:12px;">

        ${
          opts.errorMsg
            ? `<div style="background:#ffe4e0; border:2px solid #d94c3d; color:#8f1f14; border-radius:12px; padding:7px 12px; font-size:12.5px; font-weight:900;">⚠️ ${opts.errorMsg}</div>`
            : ""
        }

        <!-- Join Friend's Project Bar -->
        <div class="hub-join-bar">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span style="font-weight:900; font-size:14px;">🤝 انضم لمشروع صاحبك:</span>
            <div style="display:flex; gap:4px; flex-wrap:wrap;">
              ${roleOrder
                .map((r) => {
                  const rl = ROLES[r];
                  return `<button type="button" class="clay-btn ${opts.selectedRole === r ? "btn-mustard" : "btn-ghost"}" style="padding:4px 9px; font-size:11px;" data-hub-role="${r}">${rl.emoji} ${rl.titleAr}</button>`;
                })
                .join("")}
            </div>
          </div>
          <div style="display:flex; gap:7px; align-items:center;">
            <input class="clay-input" id="hub-join-code" value="${opts.joinCodeDraft || ""}" maxlength="6" placeholder="كود من 6 حروف (MSH492)" style="width:185px; text-transform:uppercase; text-align:center; font-weight:900; letter-spacing:2px; padding:6px 10px;" />
            <button class="clay-btn btn-coral" id="btn-hub-join-code" style="padding:7px 15px; font-size:13px;">دخول المشروع 🚀</button>

          </div>
        </div>

        <!-- 3 Independent Save Slots -->
        <div class="hub-slots-grid">
          ${slots
            .map((proj, slotIdx) => {
              if (proj) {
                const isConfirmingDel = opts.confirmDeleteId === proj.id;
                const isOwner = proj.ownerId === opts.profile.userId;
                return `
                  <div class="hub-slot-card">
                    <div>
                      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
                        <div>
                          <span style="font-size:10.5px; font-weight:800; color:#7FBFB0;">خانة حفظ #${slotIdx + 1}</span>
                          <h3 style="margin:0; font-size:16px; font-weight:900; color:#1F4B4F;">🏪 ${proj.shopName}</h3>
                        </div>
                        <span class="badge" style="background:#ffeeb0; color:#8f5d00;">👑 مستوى ${proj.shopLevel}</span>
                      </div>

                      <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:7px;">
                        <span class="stat-pill cash" style="font-size:11.5px; padding:2px 8px;">🪙 ${proj.groupCash.toLocaleString("en-US")} ج.م</span>
                        <span class="stat-pill rep" style="font-size:11.5px; padding:2px 8px;">⭐ ${proj.reputation}</span>
                        <span style="font-size:10.5px; color:#5a7577; font-weight:800; align-self:center;">🕒 ${formatRelativeTime(proj.lastPlayedAt)}</span>
                      </div>

                      <div style="margin-top:8px;">
                        <div style="font-size:10.5px; font-weight:800; color:#5a7577; margin-bottom:4px;">👥 الفريق (${Math.min(4, Math.max(0, proj.members.length))}/4):</div>
                        <div class="hub-member-chips">
                          ${proj.members
                            .map(
                              (m) => `
                            <span class="hub-member-chip">
                              <img src="${characterSpriteUrl(m.selectedSkin)}" alt="${m.displayName}" style="width:16px; height:16px; object-fit:contain;" />
                              <span>${m.displayName}${m.userId === proj.ownerId ? " 👑" : ""}</span>
                              <small style="opacity:0.7;">${ROLES[m.role]?.emoji || ""}</small>
                              ${
                                isOwner && m.userId !== proj.ownerId
                                  ? `<button type="button" data-kick-member="${proj.id}:${m.userId}" title="طرد العضو" style="border:none; background:transparent; color:#b53d2a; cursor:pointer; font-weight:900; padding:0 2px;">✕</button>`
                                  : ""
                              }
                            </span>
                          `,
                            )
                            .join("")}
                        </div>
                      </div>
                    </div>

                    <div style="display:flex; flex-direction:column; gap:6px;">
                      <button class="clay-btn btn-coral" data-continue-project="${proj.id}" style="width:100%; padding:8px; font-size:13.5px;">▶️ استكمال اللعب</button>
                      <div style="display:flex; gap:6px;">
                        <button class="clay-btn btn-mint" data-copy-invite="${proj.inviteCode}" style="flex:1; padding:5px 8px; font-size:11.5px;">📋 كود: ${proj.inviteCode}</button>
                        ${
                          !isOwner
                            ? `<button class="clay-btn btn-ghost" data-leave-project="${proj.id}" style="padding:5px 9px; font-size:11px; color:#b53d2a; white-space:nowrap;">🚪 مغادرة الفريق</button>`
                            : isConfirmingDel
                              ? `<button class="clay-btn btn-coral" data-confirm-delete="${proj.id}" style="padding:5px 10px; font-size:11px;">تأكيد الحذف!</button>
                               <button class="clay-btn btn-ghost" id="btn-cancel-delete" style="padding:5px 8px; font-size:11px;">إلغاء</button>`
                              : `<button class="clay-btn btn-ghost" data-ask-delete="${proj.id}" style="padding:5px 9px; font-size:11.5px; color:#b53d2a;">🗑️</button>`
                        }
                      </div>
                    </div>
                  </div>
                `;
              }

              const isCreatingHere = opts.creatingSlotIdx === slotIdx;
              if (isCreatingHere) {
                return `
                  <div class="hub-slot-card" style="border-color:#C4623F;">
                    <div>
                      <div style="font-weight:900; font-size:14.5px; color:#C4623F; margin-bottom:6px;">✨ مشروع جديد (خانة #${slotIdx + 1})</div>
                      <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:4px;">اسم السوبر ماركت</label>
                      <input class="clay-input" id="hub-new-shop-name" value="${opts.newShopNameDraft}" maxlength="32" placeholder="مثلاً: ماركت البركة" style="margin-bottom:8px; padding:6px 10px; font-size:12.5px;" />
                      <div style="font-size:11px; font-weight:800; color:#5a7577;">
                        الدور المختار: <b style="color:#1F4B4F;">${ROLES[opts.selectedRole].emoji} ${ROLES[opts.selectedRole].titleAr}</b>
                      </div>
                    </div>
                    <div style="display:flex; gap:6px;">
                      <button class="clay-btn btn-coral" id="btn-hub-create-confirm" style="flex:1; padding:8px; font-size:13px;">ابدأ المشروع 🚀</button>
                      <button class="clay-btn btn-ghost" id="btn-hub-create-cancel" style="padding:8px 10px; font-size:12px;">إلغاء</button>
                    </div>
                  </div>
                `;
              }

              return `
                <div class="hub-slot-card empty">
                  <div style="font-size:34px; line-height:1;">➕</div>
                  <div style="font-weight:900; font-size:14.5px; color:#6a3d20;">خانة حفظ فارغة (#${slotIdx + 1})</div>
                  <div style="font-size:11.5px; color:#865736; font-weight:700;">ابدأ سوبر ماركت جديد برأس مال 5,000 ج.م وكود دعوة خاص</div>
                  <button class="clay-btn btn-mint" data-open-create-slot="${slotIdx}" style="padding:8px 16px; font-size:13px;">+ ابدأ مشروع جديد</button>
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

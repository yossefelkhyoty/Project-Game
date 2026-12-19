import { MAX_PROJECTS_PER_USER, ROLES, type ProjectSummary } from "@mashro3/shared";
import type { RoleId } from "@mashro3/shared/types";

let startMenuStylesInjected = false;

export function ensureStartMenuStyles() {
  if (startMenuStylesInjected || typeof document === "undefined") return;
  startMenuStylesInjected = true;
  const style = document.createElement("style");
  style.id = "start-menu-launcher-styles";
  style.textContent = `
    .start-launcher-card {
      width: min(880px, 95vw);
      background: rgba(251, 244, 229, 0.94);
      backdrop-filter: blur(10px);
      border-radius: 26px;
      padding: 16px 20px;
      border: 3px solid rgba(196, 98, 63, 0.34);
      box-shadow: 0 24px 52px rgba(20, 38, 40, 0.34), inset 0 2px 0 rgba(255,255,255,0.88);
      direction: rtl;
      color: #1F4B4F;
      font-family: "Cairo", sans-serif;
      display: flex;
      flex-direction: column;
      gap: 12px;
      pointer-events: auto;
    }
    .start-launcher-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      border-bottom: 2px dashed rgba(31, 75, 79, 0.14);
      padding-bottom: 8px;
    }
    .start-slots-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    @media (max-width: 780px) {
      .start-slots-row { grid-template-columns: 1fr; }
    }
    .start-slot {
      background: #FFF9EE;
      border-radius: 18px;
      padding: 12px;
      border: 2.5px solid rgba(31, 75, 79, 0.16);
      box-shadow: 0 5px 14px rgba(31,75,79,0.08), inset 0 1px 0 rgba(255,255,255,0.9);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
      min-height: 158px;
    }
    .start-slot.empty {
      border-style: dashed;
      border-color: rgba(196, 98, 63, 0.42);
      background: rgba(255, 249, 238, 0.72);
      align-items: center;
      justify-content: center;
      text-align: center;
    }
    .start-join-strip {
      background: rgba(255, 248, 235, 0.9);
      border: 2px solid rgba(127, 191, 176, 0.45);
      border-radius: 16px;
      padding: 9px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
  `;
  document.head.appendChild(style);
}

function formatLastPlayed(iso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "الآن";
  if (mins < 60) return `منذ ${mins} د`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `منذ ${hrs} س`;
  return `منذ ${Math.floor(hrs / 24)} ي`;
}

export interface StartMenuLauncherOpts {
  projects: ProjectSummary[];
  creatingNew: boolean;
  newShopNameDraft: string;
  selectedRole: RoleId;
  joinCodeDraft: string;
  confirmDeleteId: string | null;
  errorMsg?: string;
}

export function renderStartMenuLauncher(opts: StartMenuLauncherOpts): string {
  ensureStartMenuStyles();
  const slots = Array.from({ length: MAX_PROJECTS_PER_USER }, (_, idx) => opts.projects[idx] ?? null);
  const roleOrder: RoleId[] = ["manager", "marketing", "ops", "finance"];

  return `
    <div class="start-launcher-card" id="start-menu-launcher">
      <div class="start-launcher-head">
        <div>
          <h2 style="margin:0; font-size:18.5px; font-weight:900; color:#1F4B4F;">🎮 اختر طريقة اللعب</h2>
          <div style="font-size:11.5px; font-weight:800; color:#6a4b32;">
            مشاريعك المحفوظة (${opts.projects.length}/${MAX_PROJECTS_PER_USER}) — الحفظ تلقائي كل 30 ثانية وعند كل تعديل
          </div>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          ${
            opts.projects.length < MAX_PROJECTS_PER_USER
              ? `<button class="clay-btn btn-mint" id="btn-start-open-new" style="padding:6px 14px; font-size:12.5px;">➕ ابدأ مشروع جديد</button>`
              : `<span class="badge" style="background:#ffe4e0; color:#8f1f14;">الحد الأقصى 3 مشاريع</span>`
          }
          <button class="clay-btn btn-mustard" id="btn-menu-explore" style="padding:6px 12px; font-size:12px;">🏙️ استعراض الحي 3D</button>
          <button class="clay-btn btn-ghost" id="btn-menu-coop" style="padding:6px 12px; font-size:12px;">📂 إدارة الحساب والغرف</button>
        </div>
      </div>

      ${
        opts.errorMsg
          ? `<div style="background:#ffe4e0; border:2px solid #d94c3d; color:#8f1f14; border-radius:12px; padding:6px 12px; font-size:12px; font-weight:900;">⚠️ ${opts.errorMsg}</div>`
          : ""
      }

      ${
        opts.creatingNew
          ? `
            <div style="background:#FFF8E8; border:2.5px solid #C4623F; border-radius:18px; padding:12px 14px; display:flex; flex-direction:column; gap:9px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <b style="font-size:14.5px; color:#C4623F;">✨ مشروع سوبر ماركت جديد</b>
                <button class="clay-btn btn-ghost" id="btn-start-cancel-new" style="padding:3px 10px; font-size:11.5px;">إلغاء ✕</button>
              </div>
              <div style="display:grid; grid-template-columns:1.2fr 1.6fr auto; gap:8px; align-items:center;">
                <input class="clay-input" id="start-new-shop-name" value="${opts.newShopNameDraft}" maxlength="32" placeholder="اسم المحل (مثلاً: ماركت السعادة)" style="padding:7px 11px; font-size:13px;" />
                <div style="display:flex; gap:5px; flex-wrap:wrap;">
                  ${roleOrder
                    .map((r) => {
                      const rl = ROLES[r];
                      return `<button type="button" class="clay-btn ${opts.selectedRole === r ? "btn-mustard" : "btn-ghost"}" style="padding:5px 9px; font-size:11.5px;" data-start-role="${r}">${rl.emoji} ${rl.titleAr}</button>`;
                    })
                    .join("")}
                </div>
                <button class="clay-btn btn-coral" id="btn-start-confirm-new" style="padding:8px 18px; font-size:13px;">ابدأ الافتتاح 🎉</button>
              </div>
            </div>
          `
          : `
            <div class="start-slots-row">
              ${slots
                .map((proj, idx) => {
                  if (!proj) {
                    return `
                      <div class="start-slot empty">
                        <div style="font-size:26px; line-height:1;">🏪</div>
                        <div style="font-weight:900; font-size:13.5px; color:#6a3d20;">خانة حفظ فارغة (#${idx + 1})</div>
                        <div style="font-size:11px; color:#865736; font-weight:700;">سوبر ماركت جديد برأس مال 5,000 ج.م</div>
                        <button class="clay-btn btn-mint" data-start-new-slot="${idx}" style="padding:6px 14px; font-size:12px;">+ ابدأ مشروع جديد</button>
                      </div>
                    `;
                  }
                  const confirmDel = opts.confirmDeleteId === proj.id;
                  return `
                    <div class="start-slot">
                      <div>
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:5px;">
                          <span style="font-size:10.5px; font-weight:800; color:#7FBFB0;">حفظ #${idx + 1} · ${formatLastPlayed(proj.lastPlayedAt)}</span>
                          <span class="badge" style="background:#ffeeb0; color:#8f5d00;">👑 مستوى ${proj.shopLevel}</span>
                        </div>
                        <div style="font-weight:900; font-size:15px; color:#1F4B4F; margin-top:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">🏪 ${proj.shopName}</div>
                        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-top:6px;">
                          <span class="stat-pill cash" style="font-size:11.5px; padding:1px 7px;">🪙 ${proj.groupCash.toLocaleString("en-US")} ج.م</span>
                          <span class="stat-pill rep" style="font-size:11.5px; padding:1px 7px;">⭐ ${proj.reputation}</span>
                        </div>
                      </div>
                      <div style="display:flex; flex-direction:column; gap:5px;">
                        <button class="clay-btn btn-coral" data-start-continue="${proj.id}" style="width:100%; padding:7px 10px; font-size:13px;">▶️ استكمال اللعب</button>
                        <div style="display:flex; gap:5px;">
                          <button class="clay-btn btn-mint" data-copy-invite="${proj.inviteCode}" style="flex:1; padding:4px 7px; font-size:11px;">📋 كود: ${proj.inviteCode}</button>
                          ${
                            confirmDel
                              ? `<button class="clay-btn btn-coral" data-start-confirm-del="${proj.id}" style="padding:4px 8px; font-size:10.5px;">تأكيد</button>
                                 <button class="clay-btn btn-ghost" id="btn-start-cancel-del" style="padding:4px 7px; font-size:10.5px;">إلغاء</button>`
                              : `<button class="clay-btn btn-ghost" data-start-ask-del="${proj.id}" style="padding:4px 8px; font-size:11px; color:#b53d2a;">🗑️</button>`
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

      <div class="start-join-strip">
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <b style="font-size:13px;">🤝 انضم لمشروع صاحبك بكود الدعوة:</b>
          <span style="font-size:11px; color:#5a7577; font-weight:700;">العبوا مع بعض في نفس السوبر ماركت لحظياً</span>
        </div>
        <div style="display:flex; gap:7px; align-items:center;">
          <input class="clay-input" id="start-join-code" value="${opts.joinCodeDraft}" maxlength="6" placeholder="كود من 6 حروف" style="width:165px; text-transform:uppercase; text-align:center; font-weight:900; letter-spacing:2px; padding:5px 10px; font-size:12.5px;" />
          <button class="clay-btn btn-teal" id="btn-start-join-code" style="padding:6px 14px; font-size:12.5px;">دخول المشروع 🚀</button>
        </div>
      </div>
    </div>
  `;
}

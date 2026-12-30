import { CHARACTER_SKINS, type CharacterSkinId, type PlayerProfile } from "@mashro3/shared";
import { characterSpriteUrl } from "../assets/supermarketSprites";

let authStylesInjected = false;

export function ensureAuthStyles() {
  if (authStylesInjected || typeof document === "undefined") return;
  authStylesInjected = true;
  const style = document.createElement("style");
  style.id = "mashro3-auth-clay-styles";
  style.textContent = `
    .auth-canvas {
      position: fixed; inset: 0; z-index: 10500;
      background: radial-gradient(circle at 50% 25%, rgba(242,228,203,0.92), rgba(226,202,167,0.94));
      backdrop-filter: blur(8px);
      display: flex; align-items: center; justify-content: center;
      padding: 16px; direction: rtl; font-family: "Cairo", sans-serif;
      pointer-events: auto;
    }
    .auth-card {
      width: min(760px, 96vw);
      max-height: min(88vh, 740px);
      display: flex; flex-direction: column;
      overflow: hidden;
      background: #FFF8EB; border: 3px solid #C4623F; border-radius: 26px;
      padding: 18px 22px; color: #1F4B4F;
      box-shadow: 0 24px 52px rgba(24, 42, 44, 0.28), inset 0 2px 0 rgba(255,255,255,0.9);
    }
    .auth-split {
      display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 12px;
    }
    @media (max-width: 720px) { .auth-split { grid-template-columns: 1fr; } }
    .auth-box {
      background: #F4E7CF; border: 2px solid rgba(31,75,79,0.14);
      border-radius: 18px; padding: 14px; display: flex; flex-direction: column; gap: 9px;
    }
    .skin-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(76px, 1fr)); gap: 6px;
    }
    @media (max-width: 720px) { .skin-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
    .skin-card {
      background: #FFF9EE; border: 2px solid rgba(31,75,79,0.14); border-radius: 14px;
      padding: 6px 4px; cursor: pointer; font-family: inherit; color: #1F4B4F;
      display: flex; flex-direction: column; align-items: center; gap: 3px;
      transition: transform .12s ease, border-color .12s ease;
    }
    .skin-card:hover { transform: translateY(-2px); border-color: #E8B04B; }
    .skin-card.active {
      background: #e6f7f2; border-color: #1F4B4F;
      box-shadow: 0 0 0 3px rgba(127,191,176,0.45);
    }
  `;
  document.head.appendChild(style);
}

export interface AuthScreenOpts {
  displayName: string;
  selectedSkin: CharacterSkinId;
  emailMode: "login" | "register";
  pendingJoinCode?: string;
  loading?: boolean;
  errorMsg?: string;
}

export function renderAuthScreen(opts: AuthScreenOpts): string {
  ensureAuthStyles();
  const activeSkin = CHARACTER_SKINS.find((s) => s.id === opts.selectedSkin) ?? CHARACTER_SKINS[0];

  return `
    <div class="auth-canvas" id="auth-screen">
      <div class="auth-card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; border-bottom:2px dashed rgba(31,75,79,0.14); padding-bottom:10px;">
          <div style="display:flex; align-items:center; gap:10px;">
            <img src="${characterSpriteUrl(activeSkin.id)}" alt="${activeSkin.nameAr}" style="width:52px; height:52px; object-fit:contain; filter:drop-shadow(0 4px 8px rgba(0,0,0,0.2));" />
            <div>
              <h2 style="margin:0; font-size:20px; font-weight:900; color:#1F4B4F;">🏪 المشروع — الدخول السريع</h2>
              <div style="font-size:12px; color:#5a7577; font-weight:800;">
                ${opts.pendingJoinCode ? `🎟️ جاهز للانضمام لكود الدعوة: <b style="color:#C4623F;">${opts.pendingJoinCode}</b>` : "اختر شخصيتك وادخل في ثانيتين أو سجّل بحسابك لحفظ مشاريعك"}
              </div>
            </div>
          </div>
          <button class="clay-btn btn-ghost" id="btn-auth-back-menu" style="padding:6px 12px; font-size:12px;">◀ رجوع للقائمة</button>
        </div>

        ${
          opts.errorMsg
            ? `<div style="margin-top:10px; background:#ffe4e0; border:2px solid #d94c3d; color:#8f1f14; border-radius:12px; padding:7px 12px; font-size:12.5px; font-weight:900;">⚠️ ${opts.errorMsg}</div>`
            : ""
        }

        <div style="margin-top:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:6px;">
            <label style="font-size:12.5px; font-weight:900; color:#6a3d20;">👤 اسم اللاعب والسكين (الشخصية ثلاثية الأبعاد):</label>
            <input class="clay-input" id="auth-display-name" value="${opts.displayName}" maxlength="24" placeholder="اكتب اسمك (مثلاً: يوسف)" style="max-width:220px; padding:6px 10px; font-size:12.5px;" />
          </div>
          <div class="skin-grid">
            ${CHARACTER_SKINS.map(
              (skin) => `
              <button type="button" class="skin-card ${skin.id === opts.selectedSkin ? "active" : ""}" data-auth-skin="${skin.id}">
                <img src="${characterSpriteUrl(skin.id)}" alt="${skin.nameAr}" style="width:46px; height:46px; object-fit:contain;" />
                <b style="font-size:10.5px; text-align:center;">${skin.badgeEmoji} ${skin.nameAr}</b>
              </button>
            `,
            ).join("")}
          </div>
        </div>

        <div class="auth-split">
          <div class="auth-box" style="background:linear-gradient(155deg,#e9f8f3,#d8f0e8); border-color:#7FBFB0;">
            <div style="font-weight:900; font-size:15px; color:#1F4B4F;">⚡ 1) الدخول السريع (بدون تسجيل)</div>
            <p style="margin:0; font-size:12px; color:#3b5d60; font-weight:700; line-height:1.5;">
              ادخل فوراً باسمك وشخصيتك في ثانية واحدة، وتقدر تربط بريدك الإلكتروني أو جوجل في أي وقت لاحقاً لحفظ تقدمك على كل أجهزتك.
            </p>
            <button class="clay-btn btn-coral" id="btn-auth-guest" style="margin-top:auto; width:100%; padding:10px; font-size:14px;" ${opts.loading ? "disabled" : ""}>
              ${opts.loading ? "⏳ جاري الدخول..." : "🚀 ادخل العب فوراً (ضيف)"}
            </button>
          </div>

          <div class="auth-box">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span style="font-weight:900; font-size:14.5px; color:#1F4B4F;">🔐 2) حساب محفوظ (Email / Google)</span>
              <div style="display:flex; gap:4px;">
                <button type="button" class="clay-btn ${opts.emailMode === "login" ? "btn-teal" : "btn-ghost"}" data-auth-mode="login" style="padding:3px 8px; font-size:11px;">دخول</button>
                <button type="button" class="clay-btn ${opts.emailMode === "register" ? "btn-teal" : "btn-ghost"}" data-auth-mode="register" style="padding:3px 8px; font-size:11px;">حساب جديد</button>
              </div>
            </div>
            <input class="clay-input" id="auth-email" type="email" placeholder="البريد الإلكتروني (name@email.com)" style="padding:7px 10px; font-size:12px;" />
            <input class="clay-input" id="auth-password" type="password" placeholder="كلمة المرور (4 حروف+)" style="padding:7px 10px; font-size:12px;" />
            <button type="button" class="clay-btn btn-ghost" id="btn-auth-forgot" style="align-self:flex-start; padding:4px 9px; font-size:11px; color:#8f371b;">
              🔑 نسيت كلمة المرور؟
            </button>
            <div style="display:flex; gap:6px; margin-top:2px;">
              <button class="clay-btn btn-teal" id="btn-auth-email-submit" style="flex:1; padding:8px; font-size:12.5px;" ${opts.loading ? "disabled" : ""}>
                ${opts.emailMode === "login" ? "تسجيل الدخول ✓" : "إنشاء حساب ✨"}
              </button>
              <button class="clay-btn btn-mustard" id="btn-auth-google" style="padding:8px 12px; font-size:12px;" ${opts.loading ? "disabled" : ""}>
                Google 🌐
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderProfileSetupModal(opts: {
  profile: PlayerProfile;
  draftName: string;
  draftSkin: CharacterSkinId;
  linkMode?: boolean;
  errorMsg?: string;
}): string {
  ensureAuthStyles();
  return `
    <div class="auth-canvas" id="profile-modal-backdrop" style="z-index:10500;">
      <div class="auth-card" style="width:min(660px, 95vw);">
        <div class="clay-modal-head" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <h3 style="margin:0; font-size:18px; font-weight:900;">🎨 تعديل البروفايل والسكين</h3>
          <button class="clay-btn btn-ghost" id="btn-profile-modal-close">إغلاق ✕</button>
        </div>
        <div class="clay-modal-scroll">

        ${
          opts.errorMsg
            ? `<div style="margin-bottom:8px; background:#ffe4e0; border:2px solid #d94c3d; color:#8f1f14; border-radius:10px; padding:6px 10px; font-size:12px; font-weight:800;">⚠️ ${opts.errorMsg}</div>`
            : ""
        }

        <div style="display:flex; gap:10px; align-items:center; margin-bottom:10px;">
          <img src="${characterSpriteUrl(opts.draftSkin)}" alt="Preview" style="width:68px; height:68px; object-fit:contain; background:#F4E7CF; border-radius:16px; padding:6px; border:2px solid #7FBFB0;" />
          <div style="flex:1;">
            <label style="font-size:12px; font-weight:900; display:block; margin-bottom:4px;">اسم اللاعب</label>
            <input class="clay-input" id="profile-edit-name" value="${opts.draftName}" maxlength="24" />
          </div>
        </div>

        <div class="skin-grid" style="margin-bottom:12px;">
          ${CHARACTER_SKINS.map(
            (skin) => `
            <button type="button" class="skin-card ${skin.id === opts.draftSkin ? "active" : ""}" data-profile-skin="${skin.id}">
              <img src="${characterSpriteUrl(skin.id)}" alt="${skin.nameAr}" style="width:44px; height:44px; object-fit:contain;" />
              <b style="font-size:10px; text-align:center;">${skin.badgeEmoji} ${skin.nameAr}</b>
            </button>
          `,
          ).join("")}
        </div>

        ${
          opts.profile.isGuest
            ? `<div style="background:#f5ead6; border:2px dashed #C4623F; border-radius:14px; padding:10px; margin-bottom:12px;">
                 <div style="font-weight:900; font-size:12.5px; color:#8f371b; margin-bottom:6px;">🔗 اربط حساب الضيف ببريد إلكتروني لحفظ مشاريعك للأبد:</div>
                 <div style="display:grid; grid-template-columns:1fr 1fr auto; gap:6px;">
                   <input class="clay-input" id="link-guest-email" type="email" placeholder="البريد الإلكتروني" style="padding:6px 8px; font-size:12px;" />
                   <input class="clay-input" id="link-guest-pass" type="password" placeholder="كلمة المرور" style="padding:6px 8px; font-size:12px;" />
                   <button class="clay-btn btn-mustard" id="btn-link-guest-submit" style="padding:6px 12px; font-size:12px;">ربط الحساب 🔒</button>
                 </div>
               </div>`
            : `<div style="font-size:12px; font-weight:800; color:#1d7a4a; margin-bottom:10px;">✅ حساب مربوط ومؤمّن: ${opts.profile.email || ""}</div>`
        }

        <div class="clay-modal-footer" style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; padding-top:8px;">
          <button class="clay-btn btn-ghost" id="btn-profile-logout" style="padding:7px 14px; font-size:12px; color:#b53d2a;">🚪 تسجيل الخروج / تبديل الحساب</button>
          <button class="clay-btn btn-mint" id="btn-profile-save" style="padding:8px 18px; font-size:13.5px;">حفظ التعديلات ✓</button>
        </div>
        </div>
      </div>
    </div>
  `;
}

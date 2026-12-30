import { CHARACTER_SKINS, type CharacterSkinId } from "@mashro3/shared";
import { characterSpriteUrl } from "../assets/supermarketSprites";

let gateStylesInjected = false;

export function ensureOnboardingGateStyles() {
  if (gateStylesInjected || typeof document === "undefined") return;
  gateStylesInjected = true;
  const style = document.createElement("style");
  style.id = "mashro3-onboarding-gate-styles";
  style.textContent = `
    .gate-backdrop {
      position: fixed;
      inset: 0;
      z-index: 10500;
      background: radial-gradient(circle at 50% 22%, rgba(242, 228, 203, 0.94), rgba(214, 186, 148, 0.96));
      backdrop-filter: blur(10px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 14px;
      direction: rtl;
      font-family: "Cairo", sans-serif;
      overflow: hidden;
      pointer-events: auto;
    }
    .gate-card {
      width: min(780px, 96vw);
      max-height: min(88vh, 720px);
      overflow-y: auto;
      overscroll-behavior: contain;
      -webkit-overflow-scrolling: touch;
      background: #FFF8EB;
      border: 3px solid #1F4B4F;
      border-radius: 28px;
      padding: 20px 24px 28px;
      color: #1F4B4F;
      box-shadow: 0 26px 60px rgba(20, 42, 44, 0.34), inset 0 2px 0 rgba(255, 255, 255, 0.92);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .gate-hero {
      display: flex;
      align-items: center;
      gap: 14px;
      border-bottom: 2px dashed rgba(31, 75, 79, 0.16);
      padding-bottom: 12px;
    }
    .gate-choices {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 11px;
    }
    .gate-choice-card {
      background: #FFFDF8;
      border: 2.5px solid rgba(31, 75, 79, 0.16);
      border-radius: 20px;
      padding: 14px 13px;
      cursor: pointer;
      text-align: right;
      font-family: inherit;
      color: #1F4B4F;
      display: flex;
      flex-direction: column;
      gap: 7px;
      transition: transform 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
      box-shadow: 0 8px 18px rgba(31, 75, 79, 0.08);
    }
    .gate-choice-card:hover {
      transform: translateY(-2px);
      border-color: #E8B04B;
    }
    .gate-choice-card.is-new {
      background: linear-gradient(160deg, #EAF9F4, #D9F2EA);
      border-color: #7FBFB0;
    }
    .gate-choice-card.is-returning {
      background: linear-gradient(160deg, #FFF8E6, #FBEBC9);
      border-color: #E8B04B;
    }
    .gate-choice-card.is-guest {
      background: linear-gradient(160deg, #FFF2EE, #FBE0D7);
      border-color: #F07A5B;
    }
    .gate-form-box {
      background: #F4E7CF;
      border: 2px solid rgba(31, 75, 79, 0.18);
      border-radius: 20px;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .gate-skin-strip {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(78px, 1fr));
      gap: 6px;
    }
    .gate-skin-btn {
      background: #FFF9EE;
      border: 2px solid rgba(31, 75, 79, 0.14);
      border-radius: 13px;
      padding: 5px 4px;
      cursor: pointer;
      font-family: inherit;
      color: #1F4B4F;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
    }
    .gate-skin-btn.active {
      background: #E2F6EF;
      border-color: #1F4B4F;
      box-shadow: 0 0 0 2.5px rgba(127, 191, 176, 0.5);
    }
    @media (max-width: 720px) {
      .gate-choices { grid-template-columns: 1fr; }
      .gate-card { padding: 14px 15px; border-radius: 20px; }
    }
  `;
  document.head.appendChild(style);
}

export type OnboardingGateMode = "choose" | "register" | "login" | "forgot" | "reset";

export interface OnboardingGateOpts {
  mode: OnboardingGateMode;
  displayName: string;
  selectedSkin: CharacterSkinId;
  emailDraft?: string;
  pendingJoinCode?: string;
  loading?: boolean;
  errorMsg?: string;
  infoMsg?: string;
}

export function renderOnboardingGateUI(opts: OnboardingGateOpts): string {
  ensureOnboardingGateStyles();
  const quickSkins = CHARACTER_SKINS.slice(0, 7);

  return `
    <div class="gate-backdrop" id="onboarding-gate-screen">
      <div class="gate-card">
        <div class="gate-hero">
          <img src="/assets/logo-icon.svg" alt="المشروع" style="width:56px; height:56px; object-fit:contain; flex-shrink:0;" />
          <div style="flex:1;">
            <h1 style="margin:0; font-size:22px; font-weight:900; color:#1F4B4F;">أهلاً بك في المشروع (El-Mashro3)!</h1>
            <div style="font-size:12.5px; font-weight:800; color:#6a4b32; margin-top:2px;">
              ${
                opts.pendingJoinCode
                  ? `🎟️ جاهز للدخول بكود المدينة / الدعوة: <b style="color:#C4623F; letter-spacing:1.5px;">${opts.pendingJoinCode}</b> — سجّل دخولك أولاً`
                  : "افتح السوبر ماركت مع صحابك أو نافسهم في نفس المدينة — احفظ مشاريعك وأرباحك على حسابك"
              }
            </div>
          </div>
          ${
            opts.mode !== "choose"
              ? `<button type="button" class="clay-btn btn-ghost" id="btn-gate-back" style="padding:6px 12px; font-size:12px;">◀ رجوع</button>`
              : ""
          }
        </div>

        ${
          opts.errorMsg
            ? `<div style="background:#ffe4e0; border:2px solid #d94c3d; color:#8f1f14; border-radius:12px; padding:8px 12px; font-size:12.5px; font-weight:900;">⚠️ ${opts.errorMsg}</div>`
            : ""
        }
        ${
          opts.infoMsg
            ? `<div style="background:#e7f7ee; border:2px solid #1d9a5b; color:#145c38; border-radius:12px; padding:8px 12px; font-size:12.5px; font-weight:900;">✅ ${opts.infoMsg}</div>`
            : ""
        }

        ${
          opts.mode === "choose"
            ? `
              <div class="gate-choices">
                <button type="button" class="gate-choice-card is-new" id="btn-gate-pick-new" ${opts.loading ? "disabled" : ""}>
                  <div style="font-size:28px; line-height:1;">✨</div>
                  <b style="font-size:15px;">أول مرة ألعب (حساب جديد)</b>
                  <span style="font-size:11.5px; font-weight:700; color:#375e56; line-height:1.5;">
                    أنشئ حساب دائم باسمك وبريدك الإلكتروني عشان مشاريعك وكاشك وصحابك يفضلوا محفوظين.
                  </span>
                  <span class="clay-btn btn-mint" style="margin-top:auto; width:100%; padding:7px; font-size:12.5px; justify-content:center;">إنشاء حساب جديد ▶</span>
                </button>

                <button type="button" class="gate-choice-card is-returning" id="btn-gate-pick-login" ${opts.loading ? "disabled" : ""}>
                  <div style="font-size:28px; line-height:1;">🔑</div>
                  <b style="font-size:15px;">عندي حساب بالفعل (تسجيل الدخول)</b>
                  <span style="font-size:11.5px; font-weight:700; color:#6d4b18; line-height:1.5;">
                    سجّل دخولك واسترجع فوراً كل محلاتك المحفوظة وتقدمك على كل الأجهزة.
                  </span>
                  <span class="clay-btn btn-mustard" style="margin-top:auto; width:100%; padding:7px; font-size:12.5px; justify-content:center;">تسجيل الدخول ▶</span>
                </button>

                <button type="button" class="gate-choice-card is-guest" id="btn-gate-guest-instant" ${opts.loading ? "disabled" : ""}>
                  <div style="font-size:28px; line-height:1;">🚀</div>
                  <b style="font-size:15px;">الدخول كزائر (Guest)</b>
                  <span style="font-size:11.5px; font-weight:700; color:#7c3823; line-height:1.5;">
                    ادخل فوراً باسم تلقائي (مثل Guest 1) محفوظ محلياً وفي السحابة، وتقدر تعدّله أو تربطه لاحقاً.
                  </span>
                  <span class="clay-btn btn-coral" style="margin-top:auto; width:100%; padding:7px; font-size:12.5px; justify-content:center;">
                    ${opts.loading ? "⏳ جاري الدخول..." : "دخول سريع كزائر ⚡"}
                  </span>
                </button>
              </div>
            `
            : opts.mode === "register"
              ? `
                <div class="gate-form-box">
                  <div style="font-size:15px; font-weight:900; color:#1F4B4F;">✨ إنشاء حساب جديد</div>
                  <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:8px;">
                    <div>
                      <label style="font-size:11.5px; font-weight:900; display:block; margin-bottom:3px;">اسم اللاعب</label>
                      <input class="clay-input" id="gate-reg-name" value="${opts.displayName}" maxlength="24" placeholder="مثلاً: يوسف" />
                    </div>
                    <div>
                      <label style="font-size:11.5px; font-weight:900; display:block; margin-bottom:3px;">البريد الإلكتروني</label>
                      <input class="clay-input" id="gate-reg-email" type="email" value="${opts.emailDraft || ""}" placeholder="name@email.com" />
                    </div>
                    <div>
                      <label style="font-size:11.5px; font-weight:900; display:block; margin-bottom:3px;">كلمة المرور (4 حروف+)</label>
                      <input class="clay-input" id="gate-reg-pass" type="password" placeholder="••••••" />
                    </div>
                  </div>
                  <div>
                    <label style="font-size:11.5px; font-weight:900; display:block; margin-bottom:5px;">اختار شخصيتك:</label>
                    <div class="gate-skin-strip">
                      ${quickSkins
                        .map(
                          (s) => `
                          <button type="button" class="gate-skin-btn ${s.id === opts.selectedSkin ? "active" : ""}" data-gate-skin="${s.id}">
                            <img src="${characterSpriteUrl(s.id)}" alt="${s.nameAr}" style="width:40px; height:40px; object-fit:contain;" />
                            <b style="font-size:10px; text-align:center;">${s.badgeEmoji} ${s.nameAr}</b>
                          </button>
                        `,
                        )
                        .join("")}
                    </div>
                  </div>
                  <div style="display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap;">
                    <button type="button" class="clay-btn btn-coral" id="btn-gate-reg-submit" ${opts.loading ? "disabled" : ""} style="padding:9px 22px; font-size:13.5px;">
                      ${opts.loading ? "⏳ جاري الإنشاء..." : "إنشاء الحساب وبدء اللعب 🚀"}
                    </button>
                  </div>
                </div>
              `
              : opts.mode === "forgot"
                ? `
                <div class="gate-form-box">
                  <div style="font-size:15px; font-weight:900; color:#1F4B4F;">🔑 نسيت كلمة المرور؟</div>
                  <div style="font-size:12px; font-weight:800; color:#5a7577; line-height:1.6;">
                    اكتب البريد الإلكتروني المسجل في حسابك وهنبعتلك رابط لإعادة تعيين كلمة المرور (صالح 30 دقيقة ولمرة واحدة).
                  </div>
                  <div>
                    <label style="font-size:11.5px; font-weight:900; display:block; margin-bottom:3px;">البريد الإلكتروني</label>
                    <input class="clay-input" id="gate-forgot-email" type="email" value="${opts.emailDraft || ""}" placeholder="name@email.com" />
                  </div>
                  <div style="display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap;">
                    <button type="button" class="clay-btn btn-coral" id="btn-gate-forgot-submit" ${opts.loading ? "disabled" : ""} style="padding:9px 22px; font-size:13.5px;">
                      ${opts.loading ? "⏳ جاري الإرسال..." : "ابعت رابط إعادة التعيين 📧"}
                    </button>
                  </div>
                </div>
              `
                : opts.mode === "reset"
                  ? `
                <div class="gate-form-box">
                  <div style="font-size:15px; font-weight:900; color:#1F4B4F;">🔒 تعيين كلمة مرور جديدة</div>
                  <div style="font-size:12px; font-weight:800; color:#5a7577; line-height:1.6;">
                    اكتب كلمة المرور الجديدة لحسابك (4 حروف على الأقل).
                  </div>
                  <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:8px;">
                    <div>
                      <label style="font-size:11.5px; font-weight:900; display:block; margin-bottom:3px;">كلمة المرور الجديدة</label>
                      <input class="clay-input" id="gate-reset-pass" type="password" placeholder="••••••" />
                    </div>
                    <div>
                      <label style="font-size:11.5px; font-weight:900; display:block; margin-bottom:3px;">تأكيد كلمة المرور</label>
                      <input class="clay-input" id="gate-reset-pass2" type="password" placeholder="••••••" />
                    </div>
                  </div>
                  <div style="display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap;">
                    <button type="button" class="clay-btn btn-teal" id="btn-gate-reset-submit" ${opts.loading ? "disabled" : ""} style="padding:9px 22px; font-size:13.5px;">
                      ${opts.loading ? "⏳ جاري الحفظ..." : "حفظ كلمة المرور الجديدة ✓"}
                    </button>
                  </div>
                </div>
              `
                  : `
                <div class="gate-form-box">
                  <div style="font-size:15px; font-weight:900; color:#1F4B4F;">🔑 تسجيل الدخول لحسابك</div>
                  <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:8px;">
                    <div>
                      <label style="font-size:11.5px; font-weight:900; display:block; margin-bottom:3px;">البريد الإلكتروني</label>
                      <input class="clay-input" id="gate-login-email" type="email" value="${opts.emailDraft || ""}" placeholder="name@email.com" />
                    </div>
                    <div>
                      <label style="font-size:11.5px; font-weight:900; display:block; margin-bottom:3px;">كلمة المرور</label>
                      <input class="clay-input" id="gate-login-pass" type="password" placeholder="••••••" />
                    </div>
                  </div>
                  <div style="display:flex; gap:8px; justify-content:space-between; align-items:center; flex-wrap:wrap;">
                    <button type="button" class="clay-btn btn-ghost" id="btn-gate-forgot" style="padding:6px 12px; font-size:12px; color:#8f371b;">
                      🔑 نسيت كلمة المرور؟
                    </button>
                    <button type="button" class="clay-btn btn-teal" id="btn-gate-login-submit" ${opts.loading ? "disabled" : ""} style="padding:9px 22px; font-size:13.5px;">
                      ${opts.loading ? "⏳ جاري التحقق..." : "دخول واستعادة المشاريع ✓"}
                    </button>
                  </div>
                </div>
              `
        }
      </div>
    </div>
  `;
}

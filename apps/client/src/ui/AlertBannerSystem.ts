import { audioManager } from "../audio/AudioManager";

let alertStylesInjected = false;

export function ensureAlertBannerStyles(): void {
  if (alertStylesInjected || typeof document === "undefined") return;
  alertStylesInjected = true;
  const style = document.createElement("style");
  style.id = "mashro3-critical-alerts-styles";
  style.textContent = `
    #critical-vignette-layer {
      position: fixed;
      inset: 0;
      z-index: 9997;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.25s ease;
    }
    #critical-vignette-layer.active-thief {
      opacity: 1;
      box-shadow: inset 0 0 85px rgba(217, 75, 67, 0.42);
      animation: vignettePulseRed 1.15s ease-in-out infinite;
    }
    @keyframes vignettePulseRed {
      0%, 100% { box-shadow: inset 0 0 60px rgba(217, 75, 67, 0.26); }
      50% { box-shadow: inset 0 0 100px rgba(217, 75, 67, 0.52); }
    }
    #critical-alerts-layer {
      position: fixed;
      top: 72px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 9998;
      pointer-events: none;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      width: min(94vw, 620px);
      direction: rtl;
      font-family: "Cairo", sans-serif;
    }
    .crit-alert-pill {
      pointer-events: auto;
      width: 100%;
      border-radius: 18px;
      padding: 9px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      box-shadow: 0 14px 34px rgba(15, 32, 34, 0.32), inset 0 1.5px 0 rgba(255, 255, 255, 0.35);
      animation: critSlideDown 0.22s ease-out;
    }
    @keyframes critSlideDown {
      from { opacity: 0; transform: translateY(-10px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .crit-alert-pill.is-thief {
      background: linear-gradient(135deg, #D94B43, #B2302A);
      color: #FFF9F2;
      border: 2.5px solid #FFE2DC;
      animation: critSlideDown 0.22s ease-out, alertPulseCoral 1.1s ease-in-out infinite;
    }
    @keyframes alertPulseCoral {
      0%, 100% { box-shadow: 0 10px 26px rgba(217, 75, 67, 0.38), 0 0 0 0 rgba(217, 75, 67, 0.5); }
      50% { box-shadow: 0 14px 34px rgba(217, 75, 67, 0.58), 0 0 0 6px rgba(217, 75, 67, 0); }
    }
    .crit-alert-pill.is-power {
      background: linear-gradient(135deg, #FFF5DB, #F9DF9F);
      color: #5C3604;
      border: 2.5px solid #E8B04B;
      animation: critSlideDown 0.22s ease-out, alertFlashAmber 1.35s ease-in-out infinite;
    }
    @keyframes alertFlashAmber {
      0%, 100% { box-shadow: 0 10px 24px rgba(232, 176, 75, 0.3), 0 0 0 0 rgba(232, 176, 75, 0.45); }
      50% { box-shadow: 0 14px 30px rgba(232, 176, 75, 0.55), 0 0 0 6px rgba(232, 176, 75, 0); }
    }
    .crit-alert-pill.is-power-cut {
      background: linear-gradient(135deg, #7A4B07, #B66A12);
      color: #FFF9EE;
      border: 2.5px solid #FFE49E;
      animation: critSlideDown 0.22s ease-out, alertFlashAmber 1.05s ease-in-out infinite;
    }
    .crit-dir-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 9px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.22);
      border: 1.5px solid rgba(255, 255, 255, 0.45);
      font-size: 11.5px;
      font-weight: 900;
      white-space: nowrap;
    }
    @media (max-width: 720px) {
      #critical-alerts-layer { top: 58px; width: min(96vw, 480px); }
      .crit-alert-pill { padding: 7px 11px; font-size: 12px; }
    }
  `;
  document.head.appendChild(style);
}

export interface CriticalAlertInput {
  visible: boolean;
  thief: {
    active: boolean;
    customerId?: string;
    playerThiefSessionId?: string;
    customMessageAr?: string;
    sectionNameAr?: string;
    directionArrow?: string;
    directionLabelAr?: string;
    offScreen?: boolean;
  };
  fakka?: {
    active: boolean;
    requesterName?: string;
    amount?: number;
    rewardCash?: number;
    requestId?: string;
    canExitToStreet?: boolean;
  };
  electricity: {
    powerCut: boolean;
    isOutageEvent: boolean;
    billDueAmount: number;
    graceWarning: boolean;
  };
}

export interface AlertBannerCallbacks {
  onCatchThief: (customerId?: string, playerThiefSessionId?: string) => void;
  onFixBreaker: () => void;
  onOpenMarketFinance: () => void;
  onGoOutFakka?: (requestId?: string) => void;
}

/**
 * Dedicated top-center critical alert overlay (`#critical-alerts-layer`)
 * rendering high-visibility pulsing warnings for Shoplifters and Electricity issues.
 */
export class AlertBannerSystem {
  private layerEl: HTMLDivElement;
  private vignetteEl: HTMLDivElement;
  private lastThiefKey = "";
  private lastPowerKey = "";
  private dismissedBillAmount: number | null = null;
  private lastRenderedHtml = "";

  constructor(private readonly callbacks: AlertBannerCallbacks) {
    ensureAlertBannerStyles();

    this.vignetteEl = document.createElement("div");
    this.vignetteEl.id = "critical-vignette-layer";
    document.body.appendChild(this.vignetteEl);

    this.layerEl = document.createElement("div");
    this.layerEl.id = "critical-alerts-layer";
    document.body.appendChild(this.layerEl);
  }

  public update(input: CriticalAlertInput): void {
    if (!input.visible) {
      this.clear();
      return;
    }

    const blocks: string[] = [];

    // 1) Thief / Shoplifter Alert
    if (input.thief.active) {
      this.vignetteEl.classList.add("active-thief");
      const thiefKey = input.thief.playerThiefSessionId || input.thief.customerId || "event_shoplifter";
      if (this.lastThiefKey !== thiefKey) {
        this.lastThiefKey = thiefKey;
        if (input.thief.playerThiefSessionId) {
          audioManager.playThiefAlarm();
        } else {
          audioManager.playSirenBlip();
        }
      }
      const section = input.thief.sectionNameAr || "البضاعة";
      const dirHtml = input.thief.directionArrow
        ? `<span class="crit-dir-badge">${input.thief.directionArrow} ${input.thief.offScreen ? `اتجه ${input.thief.directionLabelAr || ""}` : input.thief.directionLabelAr || "قريب"}</span>`
        : "";
      const alertText =
        input.thief.customMessageAr ||
        `🚨 تحذير! حرامي يحاول سرقة ${section} — اقبض عليه [E]!`;
      blocks.push(`
        <div class="crit-alert-pill is-thief" role="alert">
          <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:0; flex-wrap:wrap;">
            <span style="font-weight:900; font-size:13px;">${alertText}</span>
            ${dirHtml}
          </div>
          <button type="button" class="clay-btn btn-mustard" id="btn-crit-catch-thief" style="padding:4px 12px; font-size:11.5px; white-space:nowrap;">
            ⚡ اقبض عليه
          </button>
        </div>
      `);
    } else {
      this.vignetteEl.classList.remove("active-thief");
      this.lastThiefKey = "";
    }

    // 1b) Fakka (Change) Request Alert
    if (input.fakka?.active) {
      blocks.push(`
        <div class="crit-alert-pill is-power" role="status">
          <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:0;">
            <span style="font-weight:900; font-size:12.5px;">🪙 ${input.fakka.requesterName || "لاعب"} محتاج فكة ${input.fakka.amount || 100} ج.م! (عمولة +${input.fakka.rewardCash || 35} ج.م)</span>
          </div>
          <button type="button" class="clay-btn btn-mint" id="btn-crit-fakka-go" style="padding:4px 12px; font-size:11.5px; white-space:nowrap;">
            ${input.fakka.canExitToStreet ? "🏃 اطلع الشارع أفكّ له" : "🪙 فكّ الآن [E]"}
          </button>
        </div>
      `);
    }

    // 2) Electricity Outage / Unpaid Bill Alert
    const { powerCut, isOutageEvent, billDueAmount, graceWarning } = input.electricity;
    if (powerCut) {
      this.dismissedBillAmount = null;
      const pKey = isOutageEvent ? "outage_event" : `cut_${billDueAmount}`;
      if (this.lastPowerKey !== pKey) {
        this.lastPowerKey = pKey;
        audioManager.playPowerZap();
      }
      blocks.push(`
        <div class="crit-alert-pill is-power-cut" role="alert">
          <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:0;">
            <span style="font-weight:900; font-size:13px;">⚡ انقطعت الكهرباء! اضغط على لوحة القواطع لإعادتها!</span>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            ${
              isOutageEvent
                ? `<button type="button" class="clay-btn btn-mint" id="btn-crit-fix-power" style="padding:4px 12px; font-size:11.5px; white-space:nowrap;">🔌 اذهب للوحة الكهرباء</button>`
                : `<button type="button" class="clay-btn btn-mint" id="btn-crit-open-bill" style="padding:4px 12px; font-size:11.5px; white-space:nowrap;">💳 دفع الفاتورة (${billDueAmount} ج.م)</button>`
            }
          </div>
        </div>
      `);
    } else if (billDueAmount > 0 && (graceWarning || billDueAmount >= 90)) {
      if (this.dismissedBillAmount !== billDueAmount) {
        const pKey = `bill_${billDueAmount}`;
        if (this.lastPowerKey !== pKey) {
          this.lastPowerKey = pKey;
          audioManager.playPowerZap();
        }
        blocks.push(`
          <div class="crit-alert-pill is-power" role="alert">
            <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:0;">
              <span style="font-weight:900; font-size:12.5px;">⚡ تنبيه! فاتورة الكهرباء مستحقة (${billDueAmount.toLocaleString("en-US")} ج.م) — ادفعها من MarketOS قبل القطع!</span>
            </div>
            <div style="display:flex; gap:5px; align-items:center;">
              <button type="button" class="clay-btn btn-coral" id="btn-crit-open-bill" style="padding:4px 11px; font-size:11.5px; white-space:nowrap;">عرض الفاتورة 💳</button>
              <button type="button" class="clay-btn btn-ghost" id="btn-crit-dismiss-bill" style="padding:3px 8px; font-size:11px;" title="إخفاء مؤقت">✕</button>
            </div>
          </div>
        `);
      }
    } else {
      this.dismissedBillAmount = null;
      this.lastPowerKey = "";
    }

    const html = blocks.join("");
    const renderSig = `${html}||${input.thief.customerId || ""}|${input.thief.playerThiefSessionId || ""}|${input.fakka?.requestId || ""}`;
    if (renderSig === this.lastRenderedHtml) return;
    this.lastRenderedHtml = renderSig;
    this.layerEl.innerHTML = html;

    document.getElementById("btn-crit-catch-thief")?.addEventListener("click", () => {
      this.callbacks.onCatchThief(input.thief.customerId, input.thief.playerThiefSessionId);
    });
    document.getElementById("btn-crit-fakka-go")?.addEventListener("click", () => {
      this.callbacks.onGoOutFakka?.(input.fakka?.requestId);
    });
    document.getElementById("btn-crit-fix-power")?.addEventListener("click", () => {
      this.callbacks.onFixBreaker();
    });
    document.getElementById("btn-crit-open-bill")?.addEventListener("click", () => {
      this.callbacks.onOpenMarketFinance();
    });
    document.getElementById("btn-crit-dismiss-bill")?.addEventListener("click", () => {
      this.dismissedBillAmount = billDueAmount;
      this.update(input);
    });
  }

  public clear(): void {
    this.vignetteEl.classList.remove("active-thief");
    this.lastThiefKey = "";
    this.lastPowerKey = "";
    if (this.lastRenderedHtml !== "") {
      this.lastRenderedHtml = "";
      this.layerEl.innerHTML = "";
    }
  }
}

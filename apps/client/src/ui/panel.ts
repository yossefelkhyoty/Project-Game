import {
  BUSINESSES,
  CHAOS_EVENTS,
  MANAGER_DISPUTES,
  MARKETING_POST_PARTS,
  ROLES,
  SABER_QUOTES,
  SUPPLIERS,
  calcNeighborModifier,
  calcSafePurchaseCost,
  getChapterForXp,
} from "@mashro3/shared";
import districtJson from "@mashro3/shared/district";
import type {
  BusinessType,
  CustomerOrder,
  DistrictDefinition,
  PlotSnapshot,
  RoleId,
  ShiftSummary,
} from "@mashro3/shared/types";
import { net, type GroupInfo } from "../net";
import { sfx } from "../audio/sfx";

const district = districtJson as DistrictDefinition;

export interface UiHandlers {
  onJoinGame: (opts: {
    playerName: string;
    role: RoleId;
    inviteCode?: string;
    createGroupName?: string;
  }) => Promise<void>;
  onEnterShop: (plot: PlotSnapshot) => void;
  onExitShop: () => void;
  onSendShopMsg: (type: string, data?: unknown) => void;
  onCameraPreset?: (preset: "checkout" | "shelves" | "fps" | "toggle_cam") => void;
  onSpawnDeliveryBox?: () => void;
}

export class GameUiController {
  private root: HTMLElement;
  private toastContainer: HTMLElement;
  private hoverEl: HTMLElement;
  private handlers: UiHandlers;

  private joined = false;
  private mode: "street" | "shop" = "street";
  private panelCollapsed = false;
  private helpOpen = false;
  private activeTab: RoleId = "manager";
  private selectedPlot: PlotSnapshot | null = null;
  private plots: Record<string, PlotSnapshot> = {};
  private group: GroupInfo | null = null;
  private saberIdx = 0;

  // Shop live state mirror
  private shopState: Record<string, unknown> = {};
  private orders: CustomerOrder[] = [];
  private logs: string[] = [];
  private votes: Array<{ playerName: string; role: string; choice: string }> = [];
  private shiftSummary: ShiftSummary | null = null;
  private dmReply = "";
  private postFeedback = "";

  // Ops haggling state
  private selectedSupplierId = SUPPLIERS[0].id;
  private haggleTries = 0;
  private haggleDiscount = 0;
  private haggleWalkedOut = false;

  // Marketing draft
  private mktPlatform = MARKETING_POST_PARTS.platforms[0].id;
  private mktContent = MARKETING_POST_PARTS.contents[0].id;
  private mktHashtag = MARKETING_POST_PARTS.hashtags[0].id;

  // Rent draft
  private rentBizType: Exclude<BusinessType, "empty"> = "cafe";
  private rentShopName = "";

  constructor(handlers: UiHandlers) {
    this.handlers = handlers;
    this.root = document.getElementById("ui-root")!;
    this.toastContainer = document.createElement("div");
    this.toastContainer.className = "toast-container";
    document.body.appendChild(this.toastContainer);
    this.hoverEl = document.createElement("div");
    this.hoverEl.className = "hover-prompt";
    this.hoverEl.style.display = "none";
    document.body.appendChild(this.hoverEl);
    window.addEventListener("keydown", (e) => {
      if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "SELECT") return;
      if (e.code === "KeyH" && this.joined) {
        this.panelCollapsed = !this.panelCollapsed;
        this.render();
      }
      if (e.code === "F1" && this.joined) {
        e.preventDefault();
        this.helpOpen = !this.helpOpen;
        this.render();
      }
      if (e.code === "Escape" && this.helpOpen) {
        this.helpOpen = false;
        this.render();
      }
    });
    this.render();
  }

  public setHoverPrompt(text: string) {
    if (!text) {
      this.hoverEl.style.display = "none";
      return;
    }
    this.hoverEl.textContent = text;
    this.hoverEl.style.display = "block";
  }

  public showToast(text: string, type: "info" | "success" | "error" = "info") {
    const el = document.createElement("div");
    el.className = `toast-item ${type}`;
    el.textContent = text;
    this.toastContainer.appendChild(el);
    if (type === "error") sfx.playAlert();
    else if (type === "success") sfx.playSuccess();
    setTimeout(() => el.remove(), 3500);
  }

  public setJoined(joined: boolean) {
    this.joined = joined;
    this.activeTab = net.role;
    this.render();
  }

  public setMode(mode: "street" | "shop") {
    this.mode = mode;
    this.shiftSummary = null;
    this.render();
  }

  public setGroup(g: GroupInfo) {
    this.group = g;
    this.render();
  }

  public setPlots(plots: Record<string, PlotSnapshot>) {
    this.plots = plots;
    if (this.selectedPlot && plots[this.selectedPlot.id]) {
      this.selectedPlot = plots[this.selectedPlot.id];
    }
    this.render();
  }

  public setSelectedPlot(plot: PlotSnapshot | null) {
    this.selectedPlot = plot;
    if (plot) sfx.playPop();
    this.render();
  }

  public updateShopSnapshot(
    snapshot: Record<string, unknown>,
    orders: CustomerOrder[],
    logs: string[],
    votes: Array<{ playerName: string; role: string; choice: string }>,
  ) {
    this.shopState = snapshot;
    this.orders = orders;
    this.logs = logs;
    this.votes = votes;
    this.render();
  }

  public showShiftSummary(summary: ShiftSummary) {
    this.shiftSummary = summary;
    sfx.playSuccess();
    this.render();
  }

  public setMarketingFeedback(postMsg: string, dmMsg: string) {
    if (postMsg) this.postFeedback = postMsg;
    if (dmMsg) this.dmReply = dmMsg;
    this.render();
  }

  private render() {
    if (!this.joined) {
      this.renderLobby();
      return;
    }

    const cash = Number(this.mode === "shop" ? this.shopState.cash ?? this.group?.cash ?? 5000 : this.group?.cash ?? 5000);
    const rep = Number(this.mode === "shop" ? this.shopState.reputation ?? this.group?.reputation ?? 25 : this.group?.reputation ?? 25);
    const hype = Number(this.mode === "shop" ? this.shopState.hype ?? this.group?.hype ?? 15 : this.group?.hype ?? 15);
    const xp = Number(this.mode === "shop" ? this.shopState.xp ?? this.group?.xp ?? 0 : this.group?.xp ?? 0);
    const chapter = getChapterForXp(xp);

    const myOwnedPlot = Object.values(this.plots).find((p) => p.groupId === this.group?.id);

    this.root.innerHTML = `
      <div class="top-hud">
        <div class="clay-card interactive hud-brand" style="padding: 8px 14px;">
          <img src="/assets/logo-icon.svg" alt="المشروع" />
          <div>
            <div style="font-weight:900; font-size:15px; color:var(--teal);">
              ${this.group?.name || "المشروع"}
              <span class="badge" title="كود دعوة الصحاب" id="btn-copy-code" style="cursor:pointer;">
                🔑 كود: ${this.group?.inviteCode || "MASH33"}
              </span>
            </div>
            <div style="font-size:11px; color:var(--muted); font-weight:700;">
              ${chapter.titleAr} (${xp}/${chapter.nextXp} XP) · دورك: ${ROLES[net.role].emoji} ${ROLES[net.role].titleAr}
            </div>
          </div>
        </div>

        <div class="hud-stats interactive">
          <div class="stat-pill cash">💰 ${cash.toLocaleString("en-US")} ج.م</div>
          <div class="stat-pill rep">⭐ سمعة ${rep}</div>
          <div class="stat-pill hype">⚡ هايب ${hype}</div>
          ${
            this.mode === "street"
              ? `<button class="clay-btn btn-primary" id="btn-quick-enter">🛒 ادخل السوبر ماركت</button>`
              : ""
          }
          ${
            this.mode === "shop"
              ? `<button class="clay-btn btn-mustard" id="btn-cam-checkout">🎯 الكاشير</button>
                 <button class="clay-btn btn-mint" id="btn-cam-shelves">🛒 الرفوف</button>
                 <button class="clay-btn btn-teal" id="btn-back-street">🗺️ اخرج للشارع</button>`
              : ""
          }
          <button class="clay-btn btn-ghost" id="btn-toggle-cam" title="تبديل المنظور (V)">📷 منظور</button>
          <button class="clay-btn btn-ghost" id="btn-toggle-panel" title="إخفاء/إظهار القائمة (H)">${this.panelCollapsed ? "📋 القائمة" : "👁️ إخفاء"}</button>
          <button class="clay-btn btn-ghost" id="btn-mute" title="الصوت">${sfx.muted ? "🔇" : "🔊"}</button>
          <button class="clay-btn btn-ghost" id="btn-help" title="مساعدة (F1)">❔ مساعدة</button>
        </div>
      </div>

      ${this.mode === "shop" ? this.renderShopBanners() : ""}

      <div class="hud-body" style="${this.panelCollapsed ? "display:none;" : ""}">
        <div class="clay-card side-panel" id="side-panel">
          ${this.mode === "street" ? this.renderStreetPanel(myOwnedPlot) : this.renderShopPanel()}
        </div>

        <div class="right-stack">
          ${this.mode === "street" ? this.renderStreetRightWidgets() : this.renderShopLogWidget()}
        </div>
      </div>

      ${this.shiftSummary ? this.renderShiftSummaryModal(this.shiftSummary) : ""}
      ${this.helpOpen ? this.renderHelpModal() : ""}
    `;

    this.bindEvents(myOwnedPlot);
  }

  private renderLobby() {
    this.root.innerHTML = `
      <div class="modal-backdrop">
        <div class="clay-card lobby-modal">
          <div style="display:flex; flex-direction:column; gap:10px; justify-content:space-between;">
            <div>
              <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
                <img src="/assets/logo-icon.svg" style="width:44px; height:44px; border-radius:12px;" />
                <div>
                  <h1 style="font-size:22px; font-weight:900; color:var(--teal); line-height:1.1;">المشروع (EL-MASHRO3)</h1>
                  <div style="font-size:12px; color:var(--terracotta); font-weight:800;">حي المشاريع — نسخة الكو-أوب</div>
                </div>
              </div>
              <img class="hero-preview" src="/assets/hero-art.svg" alt="حي المشاريع" />
            </div>
            <div class="saber-tip">
              ☕ "مشاريع؟ على القهوة — افتح مشروعك مع صحابك وشوف مين فيكم هيخرب المشروع الأول!"
            </div>
          </div>

          <div style="display:flex; flex-direction:column; gap:10px;">
            <div>
              <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">اسمك في الحي</label>
              <input class="clay-input" id="lobby-name" value="${net.playerName}" placeholder="مثلاً: يوسف" />
            </div>

            <div>
              <label style="font-size:12px; font-weight:800; display:block; margin-bottom:6px;">اختار دورك في المشروع</label>
              <div class="role-grid">
                ${(Object.keys(ROLES) as RoleId[])
                  .map((r) => {
                    const role = ROLES[r];
                    return `
                      <button class="role-card ${net.role === r ? "active" : ""}" data-pick-role="${r}">
                        <div class="title">${role.emoji} ${role.titleAr}</div>
                        <div class="desc">${role.shortDescAr}</div>
                      </button>
                    `;
                  })
                  .join("")}
              </div>
            </div>

            <div style="border-top:1.5px dashed rgba(31,75,79,0.18); padding-top:10px; display:flex; flex-direction:column; gap:8px;">
              <div style="display:grid; grid-template-columns:1fr auto; gap:8px;">
                <input class="clay-input" id="lobby-code" value="MASH33" placeholder="كود الدعوة (6 حروف)" style="text-transform:uppercase; text-align:center;" />
                <button class="clay-btn btn-primary" id="btn-join-code">ادخل بالكود 🚀</button>
              </div>
              <div style="display:grid; grid-template-columns:1fr auto; gap:8px;">
                <input class="clay-input" id="lobby-new-group" placeholder="أو اعمل مشروع جديد (مثلاً: كافيه السعادة)" />
                <button class="clay-btn btn-mint" id="btn-create-group">افتح جديد ✨</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll<HTMLElement>("[data-pick-role]").forEach((btn) => {
      btn.onclick = () => {
        net.role = btn.dataset.pickRole as RoleId;
        sfx.playPop();
        this.renderLobby();
      };
    });

    const getName = () => (document.getElementById("lobby-name") as HTMLInputElement)?.value.trim() || "يوسف";

    const joinBtn = document.getElementById("btn-join-code");
    if (joinBtn) {
      joinBtn.onclick = async () => {
        const code = (document.getElementById("lobby-code") as HTMLInputElement).value.trim().toUpperCase();
        sfx.playPop();
        await this.handlers.onJoinGame({ playerName: getName(), role: net.role, inviteCode: code || "MASH33" });
      };
    }

    const createBtn = document.getElementById("btn-create-group");
    if (createBtn) {
      createBtn.onclick = async () => {
        const gName = (document.getElementById("lobby-new-group") as HTMLInputElement).value.trim() || "مشروع الصحاب";
        sfx.playPop();
        await this.handlers.onJoinGame({ playerName: getName(), role: net.role, createGroupName: gName });
      };
    }
  }

  private renderStreetPanel(myOwnedPlot?: PlotSnapshot): string {
    if (!this.selectedPlot) {
      return `
        <h3 style="font-size:16px; font-weight:900; color:var(--teal); margin-bottom:6px;">🗺️ مرحبًا في حي المشاريع!</h3>
        <p style="font-size:13px; color:var(--muted); line-height:1.6; margin-bottom:10px;">
          اسحب الخريطة، واضغط على أي <b>أرض فاضية (للإيجار)</b> عشان تبدأ مشروعك، أو اضغط على <b>محل جارك</b> تزوره وتقيّمه!
        </p>
        ${
          myOwnedPlot
            ? `<div style="background:#e9f6f3; border-radius:12px; padding:10px; margin-bottom:10px;">
                 <div style="font-weight:900; color:var(--teal);">🏪 محلكم: ${myOwnedPlot.shopName}</div>
                 <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">${myOwnedPlot.nameAr} · مستوى ${myOwnedPlot.level}</div>
                 <button class="clay-btn btn-primary" style="width:100%;" id="btn-enter-own">🚪 ادخل المحل وابدأ الشيفت</button>
               </div>`
            : `<div class="saber-tip">💡 نصيحة: اختار قطعة "حارة" رخيصة في البداية، أو راهن على "الناصية" عشان زحمة ×1.30!</div>`
        }
        <div style="margin-top:10px; display:flex; gap:6px;">
          <input class="clay-input" id="street-chat-input" placeholder="ابعت كلمة في الشارع..." />
          <button class="clay-btn btn-teal" id="btn-street-chat">قول 💬</button>
        </div>
      `;
    }

    const p = this.selectedPlot;
    const def = district.plots.find((d) => d.id === p.id);
    const neighbors = (def?.neighbors ?? []).map((nid) => this.plots[nid]).filter(Boolean);
    const posLabel =
      p.position === "corner" ? "ناصية (×1.30 زحمة)" : p.position === "mid" ? "نص الشارع (×1.00)" : p.position === "end" ? "آخر الشارع (×0.85)" : "داخل الحارة (×0.70)";

    if (p.businessType === "empty") {
      const selectedBiz = BUSINESSES[this.rentBizType];
      const synergyPreview = calcNeighborModifier(
        this.rentBizType,
        neighbors.map((n) => ({ businessType: n.businessType, reputation: n.reputation })),
        district.synergy,
      );
      const totalNeeded = selectedBiz.setupCost + p.rentPerDay;

      return `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <h3 style="font-size:16px; font-weight:900; color:var(--teal);">🏷️ ${p.nameAr}</h3>
          <span class="badge">${posLabel}</span>
        </div>
        <div style="font-size:12px; color:var(--muted); margin-bottom:10px;">
          زحمة أساسية: <b>${p.baseTraffic}</b> · إيجار اليوم: <b>${p.rentPerDay} ج.م</b>
        </div>

        <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">اختار نوع المشروع:</label>
        <select class="clay-select" id="rent-biz-select" style="margin-bottom:8px;">
          ${Object.values(BUSINESSES)
            .map(
              (b) =>
                `<option value="${b.id}" ${this.rentBizType === b.id ? "selected" : ""}>${b.emoji} ${b.titleAr} (تجهيز ${b.setupCost} ج.م)</option>`,
            )
            .join("")}
        </select>

        <div style="background:#fff; border-radius:12px; padding:8px 10px; font-size:12px; margin-bottom:8px; border:1.5px solid rgba(31,75,79,0.1);">
          <div>${selectedBiz.descAr}</div>
          <div style="margin-top:4px; font-weight:800; color:${synergyPreview >= 1 ? "#2f7a68" : "#b53d2a"};">
            🤝 معامل توافق الجيران: ×${synergyPreview} ${synergyPreview > 1 ? "(مكمّل ممتاز!)" : synergyPreview < 0.9 ? "(منافسة نفس النشاط!)" : ""}
          </div>
        </div>

        <input class="clay-input" id="rent-shop-name" value="${this.rentShopName}" placeholder="اسم المحل (مثلاً: قهوة النصر)" style="margin-bottom:8px;" />
        <button class="clay-btn btn-primary" style="width:100%;" id="btn-rent-plot">
          استئجر وافتح المحل (${totalNeeded} ج.م) 🚀
        </button>
      `;
    }

    const isMine = p.groupId === this.group?.id;
    const biz = BUSINESSES[p.businessType as Exclude<BusinessType, "empty">];
    return `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <h3 style="font-size:16px; font-weight:900; color:var(--teal);">${p.isRival ? "😈" : biz?.emoji || "🏪"} ${p.shopName}</h3>
        <span class="badge">مستوى ${p.level}</span>
      </div>
      <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">
        ${p.nameAr} · ${posLabel}<br/>
        المالك: <b>${p.groupName}</b> · التقييم: ⭐ ${p.avgRating || "-"} (${p.reviewsCount} ريفيو)
      </div>
      <div style="display:flex; gap:8px; margin-bottom:10px;">
        <span class="stat-pill rep">⭐ ${p.reputation}</span>
        <span class="stat-pill hype">⚡ ${p.hype}</span>
      </div>

      ${
        isMine
          ? `<button class="clay-btn btn-primary" style="width:100%; margin-bottom:8px;" id="btn-enter-selected">🚪 ادخل المحل وابدأ الشيفت</button>`
          : `<div style="background:#fff; border-radius:12px; padding:10px; border:1.5px solid rgba(31,75,79,0.1);">
               <div style="font-size:12px; font-weight:800; margin-bottom:6px;">زور المحل واشتري بـ 30 ج.م (+15 XP) وسيب ريفيو:</div>
               <div style="display:flex; gap:6px; justify-content:space-between;">
                 <button class="clay-btn btn-mint" style="flex:1;" data-rate="5">😍 5★</button>
                 <button class="clay-btn btn-mustard" style="flex:1;" data-rate="4">👍 4★</button>
                 <button class="clay-btn btn-coral" style="flex:1;" data-rate="2">😒 2★</button>
               </div>
             </div>`
      }
    `;
  }

  private renderStreetRightWidgets(): string {
    const activeShops = Object.values(this.plots)
      .filter((p) => p.businessType !== "empty")
      .sort((a, b) => b.reputation + b.hype * 0.5 - (a.reputation + a.hype * 0.5))
      .slice(0, 5);

    return `
      <div class="clay-card">
        <div style="font-weight:900; font-size:14px; color:var(--teal); margin-bottom:8px;">🏆 أشهر محلات حي المشاريع</div>
        <div style="display:flex; flex-direction:column; gap:5px;">
          ${activeShops
            .map(
              (s, idx) => `
              <button class="clay-btn btn-ghost" style="justify-content:space-between; width:100%; padding:6px 10px; font-size:12px;" data-focus-plot="${s.id}">
                <span>#${idx + 1} ${s.isRival ? "😈" : "🏪"} ${s.shopName}</span>
                <span>⭐${s.reputation} ⚡${s.hype}</span>
              </button>
            `,
            )
            .join("")}
        </div>
      </div>

      <div class="clay-card saber-tip" id="saber-box" style="cursor:pointer;">
        ${SABER_QUOTES[this.saberIdx % SABER_QUOTES.length]}
      </div>
    `;
  }

  private renderShopBanners(): string {
    const banners: string[] = [];
    const activeEventId = String(this.shopState.activeEventId || "");
    const eventResolved = Boolean(this.shopState.eventResolved);
    if (activeEventId && !eventResolved) {
      const evt = CHAOS_EVENTS.find((e) => e.id === activeEventId);
      if (evt) {
        banners.push(`
          <div class="chaos-banner" style="margin-top:8px;">
            <div>
              <div style="font-weight:900; font-size:15px;">${evt.titleAr} (${Number(this.shopState.eventTimer || 0)}ث)</div>
              <div style="font-size:12px; opacity:0.95;">${evt.descAr}</div>
            </div>
            <button class="clay-btn btn-mustard" id="btn-resolve-event">${evt.actionLabelAr} ⚡</button>
          </div>
        `);
      }
    }

    const voteId = String(this.shopState.voteId || "");
    if (voteId) {
      const secs = Math.max(0, Math.ceil((Number(this.shopState.voteEndsAt || 0) - Date.now()) / 1000));
      banners.push(`
        <div class="vote-banner" style="margin-top:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
            <div>
              <div style="font-weight:900; font-size:14px;">🗳️ تصويت جماعي (${secs}ث): ${this.shopState.voteTitleAr}</div>
              <div style="font-size:11.5px; opacity:0.85;">
                الأصوات: ${this.votes.map((v) => `${v.playerName}: ${v.choice === "yes" ? "👍" : "👎"}`).join(" · ") || "في الانتظار"}
              </div>
            </div>
            <div style="display:flex; gap:6px;">
              <button class="clay-btn btn-mint" id="btn-vote-yes">موافق 👍</button>
              <button class="clay-btn btn-coral" id="btn-vote-no">رافض 👎</button>
            </div>
          </div>
        </div>
      `);
    }

    return banners.join("");
  }

  private renderShopPanel(): string {
    const shiftActive = Boolean(this.shopState.shiftActive);
    const timeLeft = Number(this.shopState.shiftTimeLeft || 0);
    const stock = Number(this.shopState.stock || 0);
    const clean = Number(this.shopState.cleanliness || 80);
    const quality = Number(this.shopState.stockQuality || 75);
    const served = Number(this.shopState.customersServed || 0);
    const lost = Number(this.shopState.customersLost || 0);

    return `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <div>
          <div style="font-weight:900; font-size:15px; color:var(--teal);">
            ${this.shopState.shopName || "المحل"} (مستوى ${this.shopState.level || 1})
          </div>
          <div style="font-size:11.5px; color:var(--muted);">
            📦 مخزون: <b style="color:${stock < 8 ? "#b53d2a" : "inherit"}">${stock}</b> · ✨ جودة: ${quality}% · 🧹 نظافة: ${clean}%
          </div>
        </div>
        ${
          shiftActive
            ? `<span class="badge" style="background:var(--coral); color:#fff; font-size:13px;">⏱️ ${timeLeft}ث</span>`
            : `<button class="clay-btn btn-primary" id="btn-start-shift">▶️ ابدأ الشيفت #${this.shopState.shiftNumber || 1}</button>`
        }
      </div>

      ${
        shiftActive
          ? `<div style="display:flex; justify-content:space-between; font-size:12px; background:#fff; padding:6px 10px; border-radius:10px; margin-bottom:8px;">
               <span>✅ اتخدموا: <b>${served}</b></span>
               <span>😠 مشيوا: <b>${lost}</b></span>
               <span>💵 إيراد: <b>${this.shopState.shiftRevenue || 0} ج.م</b></span>
             </div>`
          : ""
      }

      <div class="role-tabs">
        ${(Object.keys(ROLES) as RoleId[])
          .map(
            (r) => `<button class="role-tab ${this.activeTab === r ? "active" : ""}" data-tab="${r}">
              ${ROLES[r].emoji} ${ROLES[r].titleAr.split(" ")[0]}
            </button>`,
          )
          .join("")}
      </div>

      ${this.renderRoleTabContent()}
    `;
  }

  private renderRoleTabContent(): string {
    if (this.activeTab === "finance") {
      const bizId = (this.shopState.businessType || "cafe") as Exclude<BusinessType, "empty">;
      const biz = BUSINESSES[bizId] ?? BUSINESSES.cafe;
      const debt = Number(this.shopState.debt || 0);
      const cam = Boolean(this.shopState.cameraInstalled);

      return `
        <div style="font-weight:800; font-size:13px; margin-bottom:6px;">⚡ ميني-جيم الكاشير (دوس على طلب الزبون بسرعة!):</div>
        ${
          this.orders.length === 0
            ? `<div style="text-align:center; padding:16px; color:var(--muted); font-size:12.5px; background:#fff; border-radius:12px;">
                 ${this.shopState.shiftActive ? "في انتظار الزباين الجايين..." : "ابدأ الشيفت عشان الزباين تدخل الطابور!"}
               </div>`
            : this.orders
                .map((o) => {
                  const pct = Math.max(0, Math.min(100, Math.round((o.patience / Math.max(1, o.maxPatience)) * 100)));
                  return `
                    <div class="order-card">
                      <div style="display:flex; justify-content:space-between; font-size:12.5px; font-weight:800;">
                        <span>${o.avatarEmoji} ${o.nameAr} ${o.isVip ? "🌟VIP" : ""}</span>
                        <span>طلب: ${o.itemEmoji} ${o.itemLabelAr}</span>
                      </div>
                      <div class="patience-bar"><div class="patience-fill ${pct < 35 ? "low" : ""}" style="width:${pct}%"></div></div>
                      <div style="display:flex; gap:5px; flex-wrap:wrap;">
                        ${biz.items
                          .map(
                            (it) => `<button class="clay-btn ${it.id === o.itemId ? "btn-mustard" : "btn-ghost"}" style="flex:1; padding:6px 8px; font-size:11.5px;" data-serve-order="${o.id}" data-item-id="${it.id}">
                              ${it.emoji} ${it.labelAr}
                            </button>`,
                          )
                          .join("")}
                      </div>
                    </div>
                  `;
                })
                .join("")
        }

        <div style="border-top:1.5px dashed rgba(31,75,79,0.15); margin-top:10px; padding-top:8px; display:flex; flex-direction:column; gap:6px;">
          <div style="font-size:12px; font-weight:800;">🏦 إدارة المالية (الديون: ${debt} ج.م):</div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button class="clay-btn btn-teal" style="flex:1; font-size:12px;" id="btn-cam" ${cam ? "disabled" : ""}>
              ${cam ? "📹 الكاميرا شغالة ✅" : "📹 كاميرا مراقبة (400 ج.م)"}
            </button>
            <button class="clay-btn btn-mustard" style="font-size:12px;" id="btn-loan">قرض +1500</button>
            ${debt > 0 ? `<button class="clay-btn btn-mint" style="font-size:12px;" id="btn-repay">سداد 600</button>` : ""}
          </div>
        </div>
      `;
    }

    if (this.activeTab === "marketing") {
      return `
        <div style="font-weight:800; font-size:13px; margin-bottom:6px;">📱 ميني-جيم البوست الفيروسي:</div>
        <div style="display:flex; flex-direction:column; gap:6px; margin-bottom:8px;">
          <select class="clay-select" id="mkt-platform">
            ${MARKETING_POST_PARTS.platforms
              .map((p) => `<option value="${p.id}" ${this.mktPlatform === p.id ? "selected" : ""}>${p.labelAr} (${p.cost} ج.م)</option>`)
              .join("")}
          </select>
          <select class="clay-select" id="mkt-content">
            ${MARKETING_POST_PARTS.contents
              .map((c) => `<option value="${c.id}" ${this.mktContent === c.id ? "selected" : ""}>${c.labelAr}</option>`)
              .join("")}
          </select>
          <select class="clay-select" id="mkt-hashtag">
            ${MARKETING_POST_PARTS.hashtags
              .map((h) => `<option value="${h.id}" ${this.mktHashtag === h.id ? "selected" : ""}>${h.labelAr}</option>`)
              .join("")}
          </select>
          <button class="clay-btn btn-coral" id="btn-run-post">🚀 انشر البوست وارفع الهايب</button>
          ${this.postFeedback ? `<div class="saber-tip">${this.postFeedback}</div>` : ""}
        </div>

        <div style="border-top:1.5px dashed rgba(31,75,79,0.15); padding-top:8px;">
          <div style="font-weight:800; font-size:13px; margin-bottom:6px;">🎥 ميني-جيم DM ملك المؤثرة:</div>
          <div style="display:flex; gap:5px;">
            <button class="clay-btn btn-ghost" style="flex:1; font-size:11.5px;" data-dm="formal">رسمي 📩</button>
            <button class="clay-btn btn-mint" style="flex:1; font-size:11.5px;" data-dm="funny">هزار 😂 (مجاني)</button>
            <button class="clay-btn btn-mustard" style="flex:1; font-size:11.5px;" data-dm="cash">عرض 250 ج.م 💰</button>
          </div>
          ${this.dmReply ? `<div class="log-line" style="margin-top:6px; font-weight:700;">${this.dmReply}</div>` : ""}
        </div>
      `;
    }

    if (this.activeTab === "ops") {
      const sup = SUPPLIERS.find((s) => s.id === this.selectedSupplierId) ?? SUPPLIERS[0];
      const previewCost = calcSafePurchaseCost(sup.unitPrice, 20, this.haggleDiscount);
      return `
        <div style="font-weight:800; font-size:13px; margin-bottom:6px;">🤝 ميني-جيم المفاوضة مع المورد (+20 قطعة):</div>
        <select class="clay-select" id="ops-supplier" style="margin-bottom:6px;">
          ${SUPPLIERS.map(
            (s) =>
              `<option value="${s.id}" ${s.id === this.selectedSupplierId ? "selected" : ""}>${s.nameAr} (${s.unitPrice} ج.م/قطعة · جودة ${s.quality}%)</option>`,
          ).join("")}
        </select>
        <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">${sup.descAr}</div>

        <div style="background:#fff; padding:10px; border-radius:12px; margin-bottom:8px; border:1.5px solid rgba(31,75,79,0.12);">
          <div style="font-size:13px; font-weight:800;">
            السعر الحالي: <span style="color:var(--terracotta);">${previewCost} ج.م</span>
            ${this.haggleDiscount > 0 ? `<span class="badge">خصم ${Math.round(this.haggleDiscount * 100)}%</span>` : ""}
          </div>
          <div style="font-size:11.5px; color:var(--muted); margin-top:2px;">
            محاولات الفصال: ${this.haggleTries}/${sup.patience} ${this.haggleWalkedOut ? "— المورد زعل ومشي! 😅" : ""}
          </div>
        </div>

        <div style="display:flex; gap:6px; margin-bottom:10px;">
          <button class="clay-btn btn-mustard" style="flex:1;" id="btn-haggle" ${this.haggleWalkedOut || this.haggleTries >= sup.patience ? "disabled" : ""}>
            💬 فاصل (-12% سعر)
          </button>
          <button class="clay-btn btn-mint" style="flex:1;" id="btn-buy-stock" ${this.haggleWalkedOut ? "disabled" : ""}>
            📦 اشتري الآن
          </button>
        </div>

        <button class="clay-btn btn-ghost" style="width:100%;" id="btn-clean-shop">🧹 نضّف المحل (+20% نظافة)</button>
      `;
    }

    // Manager tab
    const mult = Number(this.shopState.priceMultiplier || 1.0);
    const activeDispute = MANAGER_DISPUTES.find((d) => d.id === this.shopState.activeDisputeId);

    return `
      <div style="font-weight:800; font-size:13px; margin-bottom:6px;">🎚️ تسعير المنتجات (×${mult}):</div>
      <input type="range" min="0.6" max="1.8" step="0.1" value="${mult}" id="mgr-price-slider" style="width:100%; accent-color:var(--terracotta); margin-bottom:4px;" />
      <div style="font-size:11.5px; color:${mult > 1.35 ? "#b53d2a" : "var(--muted)"}; margin-bottom:10px;">
        ${mult > 1.35 ? "⚠️ السعر غالي جدًا! الزباين هتتضايق والسمعة ممكن تنزل." : mult < 0.85 ? "💸 سعر رخيص بيزود الزحمة بس الربح أقل." : "✅ سعر متوازن ومناسب للحي."}
      </div>

      ${
        activeDispute
          ? `<div style="background:#fff0eb; border:2px solid var(--coral); border-radius:12px; padding:10px; margin-bottom:10px;">
               <div style="font-weight:900; font-size:13px; color:#b53d2a;">⚡ ${activeDispute.titleAr}</div>
               <div style="font-size:12px; margin:4px 0 8px;">${activeDispute.descAr}</div>
               <div style="display:flex; flex-direction:column; gap:5px;">
                 ${activeDispute.choices
                   .map(
                     (ch, idx) =>
                       `<button class="clay-btn btn-ghost" style="font-size:11.5px; justify-content:flex-start;" data-dispute-choice="${idx}">${ch.labelAr}</button>`,
                   )
                   .join("")}
               </div>
             </div>`
          : ""
      }

      <div style="font-weight:800; font-size:13px; margin-bottom:6px;">🗳️ اطرح قرار للتصويت مع الصحاب (15ث):</div>
      <div style="display:flex; flex-direction:column; gap:6px;">
        <button class="clay-btn btn-teal" data-start-vote="upgrade_shop" data-vote-title="ترقية المحل لمستوى أعلى (900 ج.م)">🏗️ تصويت: ترقية المحل (900 ج.م)</button>
        <button class="clay-btn btn-coral" data-start-vote="marketing_blitz" data-vote-title="حملة تسويق ضخمة (+40 هايب بـ 350 ج.م)">📣 تصويت: حملة تسويق (350 ج.م)</button>
        <button class="clay-btn btn-mint" data-start-vote="hire_staff" data-vote-title="تعيين موظف جديد (500 ج.م)">👥 تصويت: تعيين موظف (500 ج.م)</button>
      </div>
    `;
  }

  private renderShopLogWidget(): string {
    return `
      <div class="clay-card">
        <div style="font-weight:900; font-size:13.5px; color:var(--teal); margin-bottom:6px;">📜 أخبار الشيفت المباشرة</div>
        <div class="log-feed">
          ${this.logs.length ? this.logs.map((l) => `<div class="log-line">${l}</div>`).join("") : `<div class="log-line">ابدأ الشيفت عشان تشوف حركة الزباين!</div>`}
        </div>
      </div>
    `;
  }

  private renderHelpModal(): string {
    const shopRows =
      this.mode === "shop"
        ? `
          <div class="help-row"><kbd>E</kbd><span>التفاعل مع الأقرب: الرفوف، الكاشير، الأضواء، البقع، الصناديق...</span></div>
          <div class="help-row"><kbd>F</kbd><span>إتمام الكاشير للزبون الجالس دلوقتي</span></div>
          <div class="help-row"><kbd>كاشير</kbd><span>وصّل طلب الزبون للكاشير وامسح/اضغط عشان تدفع</span></div>
          <div class="help-row"><kbd>خروج</kbd><span>امشِ لباب المحل الأمامي للخروج للشارع</span></div>
        `
        : `
          <div class="help-row"><kbd>E</kbd><span>التفاعل: ادخل محلك، اختار قطعة للإيجار، زور جيرانك، خذ صناديق...</span></div>
          <div class="help-row"><kbd>باب المحل</kbd><span>امشِ لباب السوبر ماركت (الأمامي) — أو الزر «ادخل السوبر ماركت»</span></div>
          <div class="help-row"><kbd>الخريطة</kbd><span>المحلات الفاضية للإيجار، محلك الذهبي، محلات جيرانك، أنت وزمايلك</span></div>
        `;

    return `
      <div class="modal-backdrop" id="help-backdrop">
        <div class="clay-card help-modal" style="max-width:560px; width:100%;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <h2 style="font-weight:900; color:var(--teal);">❔ دليل التحكم</h2>
            <button class="clay-btn btn-ghost" id="btn-help-close">إغلاق ✕</button>
          </div>

          <h4 style="color:var(--terracotta); margin:6px 0 6px;">🚶 الحركة والكاميرا</h4>
          <div class="help-row"><kbd>W A S D</kbd><span>مشي · أو مفاتيح الأسهم</span></div>
          <div class="help-row"><kbd>Shift</kbd><span>جري</span></div>
          <div class="help-row"><kbd>سحب بالماوس</kbd><span>تدوير الكاميرا حواليك</span></div>
          <div class="help-row"><kbd>عجلة الماوس</kbd><span>قرّب / البعد</span></div>
          <div class="help-row"><kbd>V</kbd><span>تبديل منظور أول شخص / شخص ثالث</span></div>
          <div class="help-row"><kbd>مؤشر الماوس</kbd><span>ركّز بالسحب؛ أو كليك يمين على الأشياء</span></div>

          <h4 style="color:var(--terracotta); margin:12px 0 6px;">💬 التفاعل والواجهة</h4>
          ${shopRows}
          <div class="help-row"><kbd>H</kbd><span>إخفاء / إظهار القائمة الجانبية</span></div>
          <div class="help-row"><kbd>Tab</kbd><span>خريطة حي المشاريع الكاملة</span></div>
          <div class="help-row"><kbd>F1</kbd><span>هذه المساعدة · Esc للإغلاق</span></div>

          <h4 style="color:var(--terracotta); margin:12px 0 6px;">👤 ماذا تعرف؟</h4>
          <p style="font-size:12.5px; color:var(--muted); line-height:1.7;">
            شخصيتك مكتوب عليها <b>«أنت»</b> وحلقة بلون دورك، واسمك ظاهر فوق رؤوس اللاعبين التانيين.
            <b>محلك</b> الذهبي في الشارع، و<b>القطع الفاضية</b> المكتوب عليها «للإيجار» مقصورة،
            والمحلات الخضرا/الحمرا دي محلات الجيران. الهيدر العلوي فيه كاشك وسمعتك ودورك،
            واللوحة الجانبية فيها أدوات دورك.
          </p>
        </div>
      </div>
    `;
  }

  private renderShiftSummaryModal(s: ShiftSummary): string {
    const netColor = s.netProfit >= 0 ? "#2f7a68" : "#b53d2a";
    return `
      <div class="modal-backdrop">
        <div class="clay-card" style="max-width:460px; width:100%;">
          <h2 style="font-weight:900; color:var(--teal); margin-bottom:8px;">📊 نتيجة الشيفت #${s.shiftNumber}</h2>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:13px; margin-bottom:10px;">
            <div class="log-line">✅ زباين اتخدموا: <b>${s.customersServed}</b></div>
            <div class="log-line">😠 زباين مشيوا: <b>${s.customersLost}</b></div>
            <div class="log-line">💵 الإيرادات: <b>${s.revenue} ج.م</b></div>
            <div class="log-line">🏠 إيجار + مرتبات: <b>-${s.rentCost + s.wagesCost} ج.م</b></div>
            <div class="log-line">⭐ السمعة: <b>${s.reputationBefore} ← ${s.reputationAfter}</b></div>
            <div class="log-line">⚡ الهايب: <b>${s.hypeBefore} ← ${s.hypeAfter}</b></div>
          </div>
          <div style="text-align:center; padding:10px; border-radius:12px; background:#fff; border:2px solid ${netColor}; margin-bottom:10px;">
            <div style="font-size:12px; color:var(--muted);">صافي الشيفت</div>
            <div style="font-size:22px; font-weight:900; color:${netColor};">${s.netProfit >= 0 ? "+" : ""}${s.netProfit} ج.م</div>
            <div style="font-size:12px; font-weight:800; color:var(--terracotta);">+${s.xpEarned} XP</div>
          </div>
          <div class="saber-tip" style="margin-bottom:12px;">${s.sabersNoteAr}</div>
          <div style="display:flex; gap:8px;">
            <button class="clay-btn btn-primary" style="flex:1;" id="btn-summary-close">كمل لعب 🚀</button>
            <button class="clay-btn btn-teal" style="flex:1;" id="btn-summary-street">اخرج الشارع 🗺️</button>
          </div>
        </div>
      </div>
    `;
  }

  private bindEvents(myOwnedPlot?: PlotSnapshot) {
    document.getElementById("btn-help")?.addEventListener("click", () => {
      this.helpOpen = !this.helpOpen;
      sfx.playPop();
      this.render();
    });
    document.getElementById("btn-help-close")?.addEventListener("click", () => {
      this.helpOpen = false;
      this.render();
    });
    document.getElementById("help-backdrop")?.addEventListener("click", (ev) => {
      if (ev.target === ev.currentTarget) {
        this.helpOpen = false;
        this.render();
      }
    });
    document.getElementById("btn-copy-code")?.addEventListener("click", () => {
      const code = this.group?.inviteCode || "MASH33";
      navigator.clipboard?.writeText(code).catch(() => {});
      this.showToast(`تم نسخ كود الدعوة: ${code}`, "success");
    });

    document.getElementById("btn-toggle-cam")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onCameraPreset?.("toggle_cam");
    });
    document.getElementById("btn-toggle-panel")?.addEventListener("click", () => {
      sfx.playPop();
      this.panelCollapsed = !this.panelCollapsed;
      this.render();
    });
    document.getElementById("btn-mute")?.addEventListener("click", () => {
      sfx.muted = !sfx.muted;
      this.render();
    });

    document.getElementById("btn-quick-enter")?.addEventListener("click", () => {
      const targetPlot = myOwnedPlot || this.plots["p_006"] || Object.values(this.plots)[0];
      if (targetPlot) this.handlers.onEnterShop(targetPlot);
    });
    document.getElementById("btn-cam-checkout")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onCameraPreset?.("checkout");
    });
    document.getElementById("btn-cam-shelves")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onCameraPreset?.("shelves");
    });
    document.getElementById("btn-fps-lock")?.addEventListener("click", () => {
      this.handlers.onCameraPreset?.("fps");
    });
    document.getElementById("btn-enter-own")?.addEventListener("click", () => {
      if (myOwnedPlot) this.handlers.onEnterShop(myOwnedPlot);
    });
    document.getElementById("btn-enter-selected")?.addEventListener("click", () => {
      if (this.selectedPlot) this.handlers.onEnterShop(this.selectedPlot);
    });
    document.getElementById("btn-back-street")?.addEventListener("click", () => {
      this.handlers.onExitShop();
    });

    // Street chat
    document.getElementById("btn-street-chat")?.addEventListener("click", () => {
      const input = document.getElementById("street-chat-input") as HTMLInputElement;
      if (input?.value.trim()) {
        net.sendChat(input.value.trim());
        input.value = "";
        sfx.playPop();
      }
    });

    // Rent plot controls
    document.getElementById("rent-biz-select")?.addEventListener("change", (e) => {
      this.rentBizType = (e.target as HTMLSelectElement).value as Exclude<BusinessType, "empty">;
      this.render();
    });
    document.getElementById("rent-shop-name")?.addEventListener("input", (e) => {
      this.rentShopName = (e.target as HTMLInputElement).value;
    });
    document.getElementById("btn-rent-plot")?.addEventListener("click", () => {
      if (!this.selectedPlot) return;
      sfx.playCash();
      net.rentPlot(this.selectedPlot.id, this.rentBizType, this.rentShopName || undefined);
      this.rentShopName = "";
    });

    // Review neighbor
    this.root.querySelectorAll<HTMLElement>("[data-rate]").forEach((btn) => {
      btn.onclick = () => {
        if (!this.selectedPlot) return;
        sfx.playCash();
        net.visitReview(this.selectedPlot.id, Number(btn.dataset.rate || 5));
      };
    });

    // Leaderboard focus
    this.root.querySelectorAll<HTMLElement>("[data-focus-plot]").forEach((btn) => {
      btn.onclick = () => {
        window.dispatchEvent(new CustomEvent("mashro3:focus-plot", { detail: btn.dataset.focusPlot }));
      };
    });

    // Saber quote cycle
    document.getElementById("saber-box")?.addEventListener("click", () => {
      this.saberIdx += 1;
      sfx.playPop();
      this.render();
    });

    // Shop controls
    document.getElementById("btn-start-shift")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSendShopMsg("start_shift");
    });

    this.root.querySelectorAll<HTMLElement>("[data-tab]").forEach((btn) => {
      btn.onclick = () => {
        this.activeTab = btn.dataset.tab as RoleId;
        sfx.playPop();
        this.render();
      };
    });

    // Finance Cashier
    this.root.querySelectorAll<HTMLElement>("[data-serve-order]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playCash();
        this.handlers.onSendShopMsg("serve_order", {
          orderId: btn.dataset.serveOrder,
          itemId: btn.dataset.itemId,
        });
      };
    });
    document.getElementById("btn-cam")?.addEventListener("click", () => {
      sfx.playCash();
      this.handlers.onSendShopMsg("finance_action", { action: "camera" });
    });
    document.getElementById("btn-loan")?.addEventListener("click", () => {
      sfx.playCash();
      this.handlers.onSendShopMsg("finance_action", { action: "loan" });
    });
    document.getElementById("btn-repay")?.addEventListener("click", () => {
      sfx.playCash();
      this.handlers.onSendShopMsg("finance_action", { action: "repay" });
    });

    // Marketing
    document.getElementById("mkt-platform")?.addEventListener("change", (e) => {
      this.mktPlatform = (e.target as HTMLSelectElement).value;
    });
    document.getElementById("mkt-content")?.addEventListener("change", (e) => {
      this.mktContent = (e.target as HTMLSelectElement).value;
    });
    document.getElementById("mkt-hashtag")?.addEventListener("change", (e) => {
      this.mktHashtag = (e.target as HTMLSelectElement).value;
    });
    document.getElementById("btn-run-post")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSendShopMsg("run_post", {
        platformId: this.mktPlatform,
        contentId: this.mktContent,
        hashtagId: this.mktHashtag,
      });
    });
    this.root.querySelectorAll<HTMLElement>("[data-dm]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playPop();
        this.handlers.onSendShopMsg("dm_influencer", { style: btn.dataset.dm });
      };
    });

    // Ops haggle & restock
    document.getElementById("ops-supplier")?.addEventListener("change", (e) => {
      this.selectedSupplierId = (e.target as HTMLSelectElement).value;
      this.haggleTries = 0;
      this.haggleDiscount = 0;
      this.haggleWalkedOut = false;
      this.render();
    });
    document.getElementById("btn-haggle")?.addEventListener("click", () => {
      this.haggleTries += 1;
      if (Math.random() < 0.25 * this.haggleTries) {
        this.haggleWalkedOut = true;
        this.showToast("المورد زعل ومشي من الفصال! اختار مورد تاني.", "error");
      } else {
        this.haggleDiscount = Math.min(0.36, this.haggleDiscount + 0.12);
        sfx.playSuccess();
      }
      this.render();
    });
    document.getElementById("btn-buy-stock")?.addEventListener("click", () => {
      sfx.playRestock();
      this.handlers.onSendShopMsg("buy_stock", {
        supplierId: this.selectedSupplierId,
        quantity: 20,
        discountRatio: this.haggleDiscount,
      });
      this.handlers.onSpawnDeliveryBox?.();
      this.haggleTries = 0;
      this.haggleDiscount = 0;
      this.haggleWalkedOut = false;
      this.render();
    });
    document.getElementById("btn-clean-shop")?.addEventListener("click", () => {
      sfx.playSuccess();
      this.handlers.onSendShopMsg("clean_shop");
    });

    // Manager
    document.getElementById("mgr-price-slider")?.addEventListener("change", (e) => {
      sfx.playPop();
      this.handlers.onSendShopMsg("set_price", { multiplier: Number((e.target as HTMLInputElement).value) });
    });
    this.root.querySelectorAll<HTMLElement>("[data-dispute-choice]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playGavel();
        this.handlers.onSendShopMsg("resolve_dispute", { choiceIndex: Number(btn.dataset.disputeChoice) });
      };
    });
    this.root.querySelectorAll<HTMLElement>("[data-start-vote]").forEach((btn) => {
      btn.onclick = () => {
        sfx.playGavel();
        this.handlers.onSendShopMsg("start_vote", {
          actionType: btn.dataset.startVote,
          titleAr: btn.dataset.voteTitle,
          playerName: net.playerName,
          role: net.role,
        });
      };
    });

    // Chaos & Vote banners
    document.getElementById("btn-resolve-event")?.addEventListener("click", () => {
      sfx.playSuccess();
      this.handlers.onSendShopMsg("resolve_event");
    });
    document.getElementById("btn-vote-yes")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSendShopMsg("cast_vote", { choice: "yes", playerName: net.playerName, role: net.role });
    });
    document.getElementById("btn-vote-no")?.addEventListener("click", () => {
      sfx.playPop();
      this.handlers.onSendShopMsg("cast_vote", { choice: "no", playerName: net.playerName, role: net.role });
    });

    // Summary modal
    document.getElementById("btn-summary-close")?.addEventListener("click", () => {
      this.shiftSummary = null;
      this.render();
    });
    document.getElementById("btn-summary-street")?.addEventListener("click", () => {
      this.shiftSummary = null;
      this.handlers.onExitShop();
    });
  }
}

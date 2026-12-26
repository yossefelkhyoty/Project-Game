import type { CityStoreSummary } from "@mashro3/shared";
import type { PlotSnapshot } from "@mashro3/shared/types";
import type { HudState } from "../engine/World3D";
import type { DeliveryView } from "./MarketModals";
import { renderMinimapCanvas } from "./MinimapRenderer";
import { hudModalManager } from "./HUDModalManager";

const MINIMAP_DEFAULT_COLORS = {
  hero: "#E8B04B",
  empty: "#D9C5A5",
  owned: "#62A999",
  rival: "#C85241",
  player: "#E65F45",
};

export class HudLayer {
  private root: HTMLDivElement;
  private mini: HTMLCanvasElement;
  private big: HTMLCanvasElement;
  private bigWrap: HTMLDivElement;
  private placeLabel: HTMLSpanElement;
  private orderPill: HTMLDivElement;
  private orderTimerEl: HTMLSpanElement;
  private orderCountEl: HTMLSpanElement;
  private orderFillEl: HTMLDivElement;
  private deliveries: DeliveryView[] = [];
  private deliverySyncedAt = 0;
  private arrivalFlashUntil = 0;
  private lastArrivedBoxes = 0;
  private plots: Record<string, PlotSnapshot> = {};
  private myGroupId: string | undefined;
  private cityStores: CityStoreSummary[] = [];
  private myStoreId = "store_lot_A";
  private viewingStoreName = "سوبر ماركت الصحاب";
  private lastDraw = 0;
  private lastState: HudState | null = null;
  private bigOpen = false;

  constructor() {
    this.root = document.createElement("div");
    this.root.id = "hud3d";
    this.root.className = "hidden";
    this.root.innerHTML = `
      <div class="xhair"></div>
      <div id="mini-wrap" class="clay-card">
        <div class="mini-head">
          <span>🗺️</span>
          <span id="mini-place">شارع النصر</span>
          <kbd>TAB</kbd>
        </div>
        <canvas id="mini-canvas" width="188" height="128"></canvas>
      </div>
      <div id="order-tracker-pill" class="order-tracker-pill hidden">
        <div class="otp-row">
          <span id="otp-title">🚚 الطلب في الطريق...</span>
          <b id="otp-timer" dir="ltr">00:12</b>
        </div>
        <div class="otp-track"><div id="otp-fill" class="otp-fill"></div></div>
        <div id="otp-count" class="otp-count">📦 1 كرتونة</div>
      </div>
      <div class="keycap-row">
        <span class="kc"><b>WASD</b> مشي</span>
        <span class="kc"><b>E</b> تفاعل</span>
        <span class="kc"><b>B</b> تعديل</span>
        <span class="kc"><b>Tab</b> خريطة</span>
      </div>
      <div id="bigmap" class="bigmap hidden">
        <div class="bigmap-card">
          <div class="bigmap-head">
            <span>🗺️ خريطة حي المشاريع</span>
            <button class="clay-btn btn-ghost interactive" id="bigmap-close">إغلاق ✕</button>
          </div>
          <canvas id="bigmap-canvas" width="960" height="620"></canvas>
          <div class="bigmap-legend">
            <span><i style="background:${MINIMAP_DEFAULT_COLORS.hero}"></i> محلك</span>
            <span><i style="background:${MINIMAP_DEFAULT_COLORS.empty}"></i> للإيجار</span>
            <span><i style="background:${MINIMAP_DEFAULT_COLORS.owned}"></i> محل لاعب</span>
            <span><i style="background:${MINIMAP_DEFAULT_COLORS.rival}"></i> منافس</span>
            <span><i style="background:${MINIMAP_DEFAULT_COLORS.player}"></i> أنت</span>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(this.root);

    this.mini = this.root.querySelector<HTMLCanvasElement>("#mini-canvas")!;
    this.big = this.root.querySelector<HTMLCanvasElement>("#bigmap-canvas")!;
    this.bigWrap = this.root.querySelector<HTMLDivElement>("#bigmap")!;
    this.placeLabel = this.root.querySelector<HTMLSpanElement>("#mini-place")!;
    this.orderPill = this.root.querySelector<HTMLDivElement>("#order-tracker-pill")!;
    this.orderTimerEl = this.root.querySelector<HTMLSpanElement>("#otp-timer")!;
    this.orderCountEl = this.root.querySelector<HTMLDivElement>("#otp-count")!;
    this.orderFillEl = this.root.querySelector<HTMLDivElement>("#otp-fill")!;

    this.root.querySelector("#bigmap-close")?.addEventListener("click", () => this.toggleBigMap(false));
    window.addEventListener("keydown", (e) => {
      if (e.code !== "Tab") return;
      if ((document.activeElement?.tagName ?? "") === "INPUT") return;
      e.preventDefault();
      this.toggleBigMap();
    });
  }

  public setVisible(visible: boolean) {
    this.root.classList.toggle("hidden", !visible);
  }

  public setPlots(plots: Record<string, PlotSnapshot>, myGroupId?: string) {
    this.plots = plots;
    this.myGroupId = myGroupId;
  }

  public setCityStores(stores: CityStoreSummary[], myStoreId: string, viewingStoreName?: string) {
    this.cityStores = stores;
    this.myStoreId = myStoreId;
    if (viewingStoreName) this.viewingStoreName = viewingStoreName;
  }

  public setDeliveries(deliveries: DeliveryView[]) {
    if (this.deliveries.length > 0 && deliveries.length === 0) {
      this.lastArrivedBoxes = this.deliveries.length;
      this.arrivalFlashUntil = performance.now() + 3600;
    }
    this.deliveries = deliveries;
    this.deliverySyncedAt = performance.now();
    this.updateOrderTracker();
  }

  private updateOrderTracker() {
    const now = performance.now();
    const titleEl = this.orderPill.querySelector<HTMLElement>("#otp-title");

    if (this.deliveries.length === 0) {
      if (now < this.arrivalFlashUntil) {
        this.orderPill.classList.remove("hidden");
        this.orderPill.classList.add("arrived");
        if (titleEl) titleEl.textContent = "✅ وصلت الطلبية على الرصيف!";
        this.orderTimerEl.textContent = "00:00";
        this.orderFillEl.style.width = "100%";
        this.orderCountEl.textContent = `📦 ${this.lastArrivedBoxes} ${this.lastArrivedBoxes === 1 ? "كرتونة" : "كراتين"} جاهزة للاستلام`;
      } else {
        this.orderPill.classList.add("hidden");
        this.orderPill.classList.remove("arrived");
      }
      return;
    }

    this.orderPill.classList.remove("hidden", "arrived");
    const elapsedSec = (now - this.deliverySyncedAt) / 1000;
    const minLeft = Math.max(
      0,
      Math.min(...this.deliveries.map((d) => Math.max(0, d.secondsLeft - elapsedSec))),
    );
    const maxLeft = Math.max(
      0,
      Math.max(...this.deliveries.map((d) => Math.max(0, d.secondsLeft - elapsedSec))),
    );
    const maxTotal = Math.max(12, ...this.deliveries.map((d) => d.totalSeconds || d.secondsLeft || 12));
    const pct = Math.max(5, Math.min(100, ((maxTotal - maxLeft) / maxTotal) * 100));
    const secs = Math.ceil(minLeft);
    const mm = String(Math.floor(secs / 60)).padStart(2, "0");
    const ss = String(secs % 60).padStart(2, "0");

    if (titleEl) titleEl.textContent = "🚚 الطلب في الطريق...";
    this.orderTimerEl.textContent = `${mm}:${ss}`;
    this.orderFillEl.style.width = `${pct.toFixed(1)}%`;
    const count = this.deliveries.length;
    this.orderCountEl.textContent = `📦 ${count} ${count === 1 ? "كرتونة" : count <= 10 ? "كراتين" : "كرتونة"}`;
  }

  public toggleBigMap(force?: boolean) {
    this.bigOpen = force ?? !this.bigOpen;
    this.bigWrap.classList.toggle("hidden", !this.bigOpen);
    hudModalManager.setOpen("bigmap", this.bigOpen);
    if (this.bigOpen && this.lastState) this.paint(this.big, this.lastState, true);
  }

  public update(state: HudState) {
    this.lastState = state;
    this.updateOrderTracker();
    const now = performance.now();
    if (now - this.lastDraw < 80) return;
    this.lastDraw = now;

    this.placeLabel.textContent =
      state.mode === "shop" ? `داخل «${this.viewingStoreName}»` : "المدينة الموسّعة — حي المشاريع";
    this.paint(this.mini, state, false);
    if (this.bigOpen) this.paint(this.big, state, true);
  }

  private paint(canvas: HTMLCanvasElement, state: HudState, big: boolean) {
    renderMinimapCanvas(canvas, state, {
      big,
      plots: this.plots,
      myGroupId: this.myGroupId,
      cityStores: this.cityStores,
      myStoreId: this.myStoreId,
    });
  }
}

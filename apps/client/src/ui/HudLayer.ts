import type { CityStoreSummary } from "@mashro3/shared";
import type { PlotSnapshot } from "@mashro3/shared/types";
import type { HudState } from "../engine/World3D";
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

  public toggleBigMap(force?: boolean) {
    this.bigOpen = force ?? !this.bigOpen;
    this.bigWrap.classList.toggle("hidden", !this.bigOpen);
    hudModalManager.setOpen("bigmap", this.bigOpen);
    if (this.bigOpen && this.lastState) this.paint(this.big, this.lastState, true);
  }

  public update(state: HudState) {
    this.lastState = state;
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

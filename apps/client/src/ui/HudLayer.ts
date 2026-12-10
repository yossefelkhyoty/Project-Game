import type { PlotSnapshot } from "@mashro3/shared/types";
import type { HudState } from "../engine/World3D";

interface Rect2D {
  x: number;
  z: number;
  w: number;
  d: number;
}

const STREET_BOUNDS = { minX: -43, maxX: 43, minZ: -25, maxZ: 51 };
const SHOP_BOUNDS = { minX: -7.6, maxX: 7.6, minZ: -18.6, maxZ: -5.4 };

/** Mirrors StreetBuilder DISTRICT_SLOTS so the minimap matches the full 3x3 city. */
const STREET_SLOTS: Array<Rect2D & { plotId: string }> = [
  { plotId: "p_002", x: -24.5, z: -8.5, w: 8.2, d: 7.2 },
  { plotId: "p_001", x: 24.5, z: -8.5, w: 8.2, d: 7.2 },
  { plotId: "p_015", x: 24.5, z: -17.5, w: 8.2, d: 7.2 },
  { plotId: "p_005", x: -25.0, z: 9.2, w: 8.2, d: 7.2 },
  { plotId: "p_013", x: -25.0, z: 18.2, w: 8.2, d: 7.2 },
  { plotId: "p_014", x: -34.5, z: 13.5, w: 8.2, d: 7.2 },
  { plotId: "p_003", x: 25.0, z: 9.2, w: 8.2, d: 7.2 },
  { plotId: "p_004", x: 25.0, z: 18.2, w: 8.2, d: 7.2 },
  { plotId: "p_016", x: 34.5, z: 13.5, w: 8.2, d: 7.2 },
  { plotId: "p_009", x: -25.0, z: 35.2, w: 8.2, d: 7.2 },
  { plotId: "p_010", x: -34.2, z: 35.2, w: 8.2, d: 7.2 },
  { plotId: "p_006", x: -8.6, z: 35.2, w: 8.2, d: 7.2 },
  { plotId: "p_007", x: 0.0, z: 35.2, w: 8.2, d: 7.2 },
  { plotId: "p_011", x: 8.6, z: 35.2, w: 8.2, d: 7.2 },
  { plotId: "p_008", x: 25.0, z: 35.2, w: 8.2, d: 7.2 },
  { plotId: "p_012", x: 34.2, z: 35.2, w: 8.2, d: 7.2 },
];

const SHOP_FIXTURES: Rect2D[] = [
  { x: 1.8, z: -12.2, w: 2.2, d: 1.4 },
  { x: 1.8, z: -14.8, w: 2.2, d: 1.4 },
  { x: 4.8, z: -12.2, w: 2.2, d: 1.4 },
  { x: 4.8, z: -15.0, w: 2.2, d: 1.4 },
  { x: 4.8, z: -9.3, w: 2.2, d: 1.4 },
  { x: -3.2, z: -16.8, w: 2.2, d: 1.2 },
  { x: 0.2, z: -16.8, w: 2.2, d: 1.2 },
  { x: -4.2, z: -9.2, w: 3.2, d: 1.15 },
];

const C = {
  panel: "#12292B",
  panelEdge: "rgba(232,176,75,0.35)",
  road: "#333A42",
  sidewalk: "#3E4A4B",
  hero: "#E8B04B",
  heroEdge: "#FFF6DF",
  empty: "#6E6350",
  rival: "#A63A2B",
  owned: "#4E9484",
  npc: "rgba(242,228,203,0.55)",
  other: "#7FBFB0",
  player: "#F07A5B",
  text: "#F2E4CB",
};

export class HudLayer {
  private root: HTMLDivElement;
  private mini: HTMLCanvasElement;
  private big: HTMLCanvasElement;
  private bigWrap: HTMLDivElement;
  private placeLabel: HTMLSpanElement;
  private plots: Record<string, PlotSnapshot> = {};
  private myGroupId: string | undefined;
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
        <canvas id="mini-canvas" width="220" height="158"></canvas>
      </div>
      <div class="keycap-row">
        <span class="kc"><b>W A S D</b> مشي</span>
        <span class="kc"><b>Shift</b> جري</span>
        <span class="kc"><b>سحب / L</b> كاميرا ماوس</span>
        <span class="kc"><b>E</b> تفاعل</span>
        <span class="kc"><b>V</b> منظور</span>
        <span class="kc"><b>I</b> نظرة الحي</span>
        <span class="kc"><b>Tab</b> خريطة</span>
        <span class="kc"><b>H</b> قائمة</span>
      </div>
      <div id="bigmap" class="bigmap hidden">
        <div class="bigmap-card">
          <div class="bigmap-head">
            <span>🗺️ خريطة حي المشاريع</span>
            <button class="clay-btn btn-ghost interactive" id="bigmap-close">إغلاق ✕</button>
          </div>
          <canvas id="bigmap-canvas" width="960" height="620"></canvas>
          <div class="bigmap-legend">
            <span><i style="background:${C.hero}"></i> محلك</span>
            <span><i style="background:${C.empty}"></i> للإيجار</span>
            <span><i style="background:${C.owned}"></i> محل لاعب</span>
            <span><i style="background:${C.rival}"></i> منافس</span>
            <span><i style="background:${C.player}"></i> أنت</span>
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

  public toggleBigMap(force?: boolean) {
    this.bigOpen = force ?? !this.bigOpen;
    this.bigWrap.classList.toggle("hidden", !this.bigOpen);
    if (this.bigOpen && this.lastState) this.paint(this.big, this.lastState, true);
  }

  public update(state: HudState) {
    this.lastState = state;
    const now = performance.now();
    if (now - this.lastDraw < 80) return;
    this.lastDraw = now;

    this.placeLabel.textContent = state.mode === "shop" ? "داخل «سوبر ماركت الصحاب»" : "شارع النصر — حي المشاريع";
    this.paint(this.mini, state, false);
    if (this.bigOpen) this.paint(this.big, state, true);
  }

  private paint(canvas: HTMLCanvasElement, state: HudState, big: boolean) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;

    ctx.clearRect(0, 0, W, H);
    const r = big ? 22 : 16;
    roundRect(ctx, 0, 0, W, H, r);
    ctx.fillStyle = C.panel;
    ctx.fill();

    const b = state.mode === "shop" ? SHOP_BOUNDS : STREET_BOUNDS;
    const pad = big ? 40 : 12;
    const scale = Math.min((W - pad * 2) / (b.maxX - b.minX), (H - pad * 2) / (b.maxZ - b.minZ));
    const ox = (W - (b.maxX - b.minX) * scale) / 2;
    const oy = (H - (b.maxZ - b.minZ) * scale) / 2;
    const tx = (x: number) => ox + (x - b.minX) * scale;
    const tz = (z: number) => oy + (z - b.minZ) * scale;

    const rect = (x: number, z: number, w: number, d: number, fill: string, stroke?: string, lw = 1) => {
      const px = tx(x - w / 2);
      const py = tz(z - d / 2);
      ctx.fillStyle = fill;
      ctx.fillRect(px, py, w * scale, d * scale);
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.strokeRect(px, py, w * scale, d * scale);
      }
    };

    if (state.mode === "street") {
      // Island base & 4 intersecting avenues (3x3 district grid)
      rect(0, 13, 84, 74, C.sidewalk);
      rect(0, 0.5, 81, 6.4, C.road);
      rect(0, 26.5, 81, 6.4, C.road);
      rect(-17.5, 13, 6.4, 71, C.road);
      rect(17.5, 13, 6.4, 71, C.road);

      // Central Fountain Plaza at (0, 13.5)
      rect(0, 13.5, 25.8, 17.2, "#465b58");
      ctx.beginPath();
      ctx.arc(tx(0), tz(13.5), 4.1 * scale, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(86,185,200,0.68)";
      ctx.fill();
      ctx.strokeStyle = "rgba(242,228,203,0.65)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Grand Emerald landmark
      rect(33.2, -10.5, 11.4, 8.4, "#185c5e", C.heroEdge, 1.5);

      // Your shop
      rect(0, -12.2, 14.8, 12.4, C.hero, C.heroEdge, big ? 3 : 2);
      if (big) {
        ctx.fillStyle = "#3B2A06";
        ctx.font = "800 22px Cairo, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("محلك", tx(0), tz(-12.2) + 7);
      }

      // Neighbour plots
      for (const slot of STREET_SLOTS) {
        const p = this.plots[slot.plotId];
        const isEmpty = !p || p.businessType === "empty";
        const isRival = Boolean(p?.isRival);
        const isMine = Boolean(p && this.myGroupId && p.groupId === this.myGroupId);
        const fill = isEmpty ? C.empty : isRival ? C.rival : isMine ? C.hero : C.owned;
        rect(slot.x, slot.z, slot.w, slot.d, fill, isMine ? C.heroEdge : "rgba(0,0,0,0.25)", isMine ? 2 : 1);
        if (big && p) {
          ctx.fillStyle = "#F2E4CB";
          ctx.font = "700 16px Cairo, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(
            isEmpty ? p.nameAr : p.shopName,
            tx(slot.x),
            tz(slot.z) + 5,
          );
        }
      }

      // NPCs
      for (const n of state.npcs) {
        ctx.beginPath();
        ctx.arc(tx(n.x), tz(n.z), big ? 4 : 2.2, 0, Math.PI * 2);
        ctx.fillStyle = C.npc;
        ctx.fill();
      }
    } else {
      // Shop floor plan
      rect(0, -12.2, 14.2, 11.8, "#26383A", "rgba(242,228,203,0.35)", 2);

      // Door gap at the front wall
      ctx.fillStyle = C.hero;
      ctx.fillRect(tx(-2), tz(-6.3) - 2, 4 * scale, Math.max(3, 0.6 * scale));

      for (const f of SHOP_FIXTURES) {
        rect(f.x, f.z, f.w, f.d, "#8FA9A2");
      }

      ctx.fillStyle = "rgba(242,228,203,0.85)";
      ctx.font = `800 ${big ? 18 : 9}px Cairo, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("🚪 المدخل", tx(0), tz(-6.0) + (big ? 22 : 10));
      if (big) {
        ctx.fillStyle = "rgba(242,228,203,0.6)";
        ctx.font = "700 14px Cairo, sans-serif";
        ctx.fillText("الرفوف", tx(3.3), tz(-13.4));
        ctx.fillText("الكاشير", tx(-4.2), tz(-9.2) - 8);
      }
    }

    // Other players
    for (const o of state.others) {
      ctx.beginPath();
      ctx.arc(tx(o.x), tz(o.z), big ? 7 : 3.4, 0, Math.PI * 2);
      ctx.fillStyle = C.other;
      ctx.fill();
      ctx.strokeStyle = C.panel;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Player arrow
    const px = tx(state.player.x);
    const py = tz(state.player.z);
    const a = state.player.yaw;
    const size = big ? 15 : 7.5;
    ctx.save();
    ctx.translate(px, py);
    // World forward is (-sin yaw, -cos yaw); canvas y follows z.
    ctx.rotate(Math.atan2(-Math.sin(a), -Math.cos(a)) + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size * 0.72, size * 0.72);
    ctx.lineTo(0, size * 0.34);
    ctx.lineTo(-size * 0.72, size * 0.72);
    ctx.closePath();
    ctx.fillStyle = C.player;
    ctx.fill();
    ctx.strokeStyle = "#FFF6DF";
    ctx.lineWidth = big ? 2.5 : 1.6;
    ctx.stroke();
    ctx.restore();

    // Edge
    roundRect(ctx, 0.5, 0.5, W - 1, H - 1, r);
    ctx.strokeStyle = C.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

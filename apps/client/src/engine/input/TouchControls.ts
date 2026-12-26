import { TOUCH } from "../config";

export interface TouchInputSource {
  readonly moveX: number;
  readonly moveY: number;
  readonly magnitude: number;
  readonly sprint: boolean;
  consumeLook(): { x: number; y: number };
}

export interface TouchControlsOptions {
  onInteract(): void;
  onToggleCamera(): void;
  onToggleMap(): void;
  onToggleFullscreen?: () => void;
  /** Force the overlay even on desktop (used by ?touch=1 for QA). */
  force?: boolean;
}

/**
 * Mobile control overlay: left virtual joystick, full look-drag area, sprint,
 * context-sensitive interact and quick camera/map buttons.
 *
 * Layout is split in two fixed layers on purpose:
 *  - `#touch-look` sits *under* the game HUD (z-index 9) so panel buttons keep
 *    working and a drag that starts on a button never rotates the camera.
 *  - `#touch-pad` (joystick + buttons) sits above everything (z-index 13).
 *
 * The class is dependency free and writes into its own state object, so the
 * engine can read it without knowing anything about the DOM.
 */
export class TouchControls implements TouchInputSource {
  public moveX = 0;
  public moveY = 0;
  public magnitude = 0;
  public sprint = false;
  public readonly enabled: boolean;

  private lookLayer: HTMLDivElement;
  private pad: HTMLDivElement;
  private joyBase: HTMLDivElement;
  private joyKnob: HTMLDivElement;
  private interactBtn: HTMLButtonElement;
  private sprintBtn: HTMLButtonElement;
  private lookX = 0;
  private lookY = 0;
  private lookOut = { x: 0, y: 0 };
  private joyPointer: number | null = null;
  private lookPointer: number | null = null;
  private sprintHeld = false;
  private autoSprint = false;
  private visible = false;
  private options: TouchControlsOptions;

  constructor(options: TouchControlsOptions) {
    this.options = options;
    this.enabled = Boolean(options.force);
    if (!this.enabled) {
      // Keeps the fields initialized for type-safety; methods become no-ops.
      this.lookLayer = document.createElement("div");
      this.pad = document.createElement("div");
      this.joyBase = document.createElement("div");
      this.joyKnob = document.createElement("div");
      this.interactBtn = document.createElement("button");
      this.sprintBtn = document.createElement("button");
      return;
    }

    document.body.classList.add("touch-ui-on");

    this.lookLayer = document.createElement("div");
    this.lookLayer.id = "touch-look";
    this.lookLayer.className = "off";

    this.pad = document.createElement("div");
    this.pad.id = "touch-pad";
    this.pad.className = "off";
    this.pad.innerHTML = `
      <div id="tc-joy" class="tc-joy" role="group" aria-label="عصا الحركة">
        <div class="tc-joy-ring"></div>
        <div class="tc-joy-knob"></div>
        <span class="tc-joy-hint">مشي</span>
      </div>
      <div class="tc-actions">
        <button id="tc-interact" class="tc-btn tc-interact" type="button" aria-label="تفاعل"></button>
        <button id="tc-sprint" class="tc-btn tc-sprint" type="button" aria-label="جري">🏃</button>
        <button id="tc-cam" class="tc-btn tc-mini" type="button" aria-label="تبديل المنظور">📷</button>
        <button id="tc-map" class="tc-btn tc-mini" type="button" aria-label="الخريطة">🗺️</button>
        <button id="tc-fs" class="tc-btn tc-mini" type="button" aria-label="ملء الشاشة">⛶</button>
      </div>
    `;

    document.body.append(this.lookLayer, this.pad);

    this.joyBase = this.pad.querySelector<HTMLDivElement>("#tc-joy")!;
    this.joyKnob = this.pad.querySelector<HTMLDivElement>(".tc-joy-knob")!;
    this.interactBtn = this.pad.querySelector<HTMLButtonElement>("#tc-interact")!;
    this.sprintBtn = this.pad.querySelector<HTMLButtonElement>("#tc-sprint")!;

    this.bindLook();
    this.bindJoystick();
    this.bindButtons();

    // Never leave a stuck stick/look when the app loses focus.
    window.addEventListener("blur", () => this.reset());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.reset();
    });
  }

  public setVisible(visible: boolean) {
    if (!this.enabled) return;
    this.visible = visible;
    this.lookLayer.classList.toggle("off", !visible);
    this.pad.classList.toggle("off", !visible);
    if (!visible) this.reset();
  }

  public isVisible(): boolean {
    return this.visible;
  }

  /** Shows the interact button with the current world prompt (or hides it). */
  public setInteractPrompt(promptAr: string) {
    if (!this.enabled) return;
    const label = promptAr.replace(/^\[E\]\s*/i, "").trim();
    // Placement hints mention the mouse ("الماوس") and are desktop-only; showing
    // them as a tap button on a phone would be misleading.
    if (!label || label.includes("الماوس")) {
      this.interactBtn.classList.remove("show");
      this.interactBtn.textContent = "";
      return;
    }
    this.interactBtn.textContent = label;
    this.interactBtn.classList.add("show");
  }

  public consumeLook(): { x: number; y: number } {
    this.lookOut.x = this.lookX;
    this.lookOut.y = this.lookY;
    this.lookX = 0;
    this.lookY = 0;
    return this.lookOut;
  }

  public reset() {
    this.joyPointer = null;
    this.lookPointer = null;
    this.sprintHeld = false;
    this.autoSprint = false;
    this.moveX = 0;
    this.moveY = 0;
    this.magnitude = 0;
    this.sprint = false;
    this.lookX = 0;
    this.lookY = 0;
    if (this.joyKnob) this.joyKnob.style.transform = "translate(-50%, -50%)";
    this.sprintBtn?.classList.remove("held");
  }

  private vibrate(ms: number) {
    try {
      navigator.vibrate?.(ms);
    } catch {
      // unsupported: ignore
    }
  }

  private capture(el: HTMLElement, id: number) {
    try {
      el.setPointerCapture?.(id);
    } catch {
      // Synthetic pointers (QA) and some older browsers have no active pointer.
    }
  }

  private release(el: HTMLElement, id: number) {
    try {
      if (el.hasPointerCapture?.(id)) el.releasePointerCapture?.(id);
    } catch {
      // ignore
    }
  }

  private bindLook() {
    const zone = this.lookLayer;
    const onDown = (e: PointerEvent) => {
      if (this.lookPointer !== null) return;
      // Stop the browser from also emitting a synthetic mouse click / scroll.
      e.preventDefault();
      this.lookPointer = e.pointerId;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.capture(zone, e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== this.lookPointer) return;
      e.preventDefault();
      // Derive deltas from client coordinates: `movementX` stays 0 on iOS.
      this.lookX += e.clientX - this.lastLookX;
      this.lookY += e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== this.lookPointer) return;
      this.lookPointer = null;
      this.lastLookX = 0;
      this.lastLookY = 0;
      this.release(this.lookLayer, e.pointerId);
    };
    zone.addEventListener("pointerdown", onDown, { passive: false });
    zone.addEventListener("pointermove", onMove, { passive: false });
    zone.addEventListener("pointerup", onUp);
    zone.addEventListener("pointercancel", onUp);
  }

  private lastLookX = 0;
  private lastLookY = 0;
  private joyRect: DOMRect = new DOMRect(0, 0, 1, 1);

  private bindJoystick() {
    const base = this.joyBase;
    const onDown = (e: PointerEvent) => {
      if (this.joyPointer !== null) return;
      e.preventDefault();
      e.stopPropagation();
      this.joyPointer = e.pointerId;
      this.capture(base, e.pointerId);
      base.classList.add("active");
      this.joyRect = base.getBoundingClientRect();
      this.updateJoystick(e.clientX, e.clientY);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointer) return;
      e.preventDefault();
      e.stopPropagation();
      this.updateJoystick(e.clientX, e.clientY);
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointer) return;
      this.joyPointer = null;
      base.classList.remove("active");
      this.moveX = 0;
      this.moveY = 0;
      this.magnitude = 0;
      this.setAutoSprint(false);
      this.refreshSprint();
      this.joyKnob.style.transform = "translate(-50%, -50%)";
      this.release(base, e.pointerId);
    };
    base.addEventListener("pointerdown", onDown, { passive: false });
    base.addEventListener("pointermove", onMove, { passive: false });
    base.addEventListener("pointerup", onUp);
    base.addEventListener("pointercancel", onUp);
  }

  private updateJoystick(clientX: number, clientY: number) {
    const rect = this.joyRect;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = Math.max(1, rect.width * 0.36);
    let dx = clientX - cx;
    let dy = clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > radius) {
      dx = (dx / len) * radius;
      dy = (dy / len) * radius;
    }
    const norm = Math.min(1, Math.hypot(dx, dy) / radius);
    if (norm < TOUCH.deadzone) {
      this.moveX = 0;
      this.moveY = 0;
      this.magnitude = 0;
      this.joyKnob.style.transform = "translate(-50%, -50%)";
      this.setAutoSprint(false);
      this.refreshSprint();
      return;
    }
    this.moveX = dx / radius;
    this.moveY = -dy / radius;
    this.magnitude = norm;
    this.joyKnob.style.transform = `translate(-50%, -50%) translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;

    if (norm >= TOUCH.sprintEngage) this.setAutoSprint(true);
    else if (norm <= TOUCH.sprintRelease) this.setAutoSprint(false);
    this.refreshSprint();
  }

  private setAutoSprint(value: boolean) {
    if (this.autoSprint === value) return;
    this.autoSprint = value;
    if (value) {
      this.vibrate(14);
      this.sprintBtn.classList.add("auto");
    } else {
      this.sprintBtn.classList.remove("auto");
    }
  }

  private refreshSprint() {
    this.sprint = this.sprintHeld || this.autoSprint;
  }

  private bindButtons() {
    const press = (
      el: HTMLElement,
      onPress: () => void,
      opts: { hold?: boolean } = {},
    ) => {
      el.addEventListener(
        "pointerdown",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          el.classList.add("held");
          this.capture(el, e.pointerId);
          if (opts.hold) {
            this.sprintHeld = true;
            this.refreshSprint();
          } else {
            onPress();
          }
        },
        { passive: false },
      );
      const release = (e: PointerEvent) => {
        e.preventDefault();
        e.stopPropagation();
        el.classList.remove("held");
        if (opts.hold) {
          this.sprintHeld = false;
          this.refreshSprint();
        }
      };
      el.addEventListener("pointerup", release);
      el.addEventListener("pointercancel", release);
      el.addEventListener("pointerleave", (e) => {
        if (opts.hold && e.buttons === 0) {
          this.sprintHeld = false;
          this.refreshSprint();
        }
      });
      el.addEventListener("contextmenu", (e) => e.preventDefault());
    };

    press(this.interactBtn, () => {
      this.vibrate(18);
      this.options.onInteract();
    });
    press(this.sprintBtn, () => undefined, { hold: true });
    press(this.pad.querySelector<HTMLButtonElement>("#tc-cam")!, () => {
      this.vibrate(10);
      this.options.onToggleCamera();
    });
    press(this.pad.querySelector<HTMLButtonElement>("#tc-map")!, () => {
      this.vibrate(10);
      this.options.onToggleMap();
    });
    press(this.pad.querySelector<HTMLButtonElement>("#tc-fs")!, () => {
      this.vibrate(10);
      this.options.onToggleFullscreen?.();
    });
  }
}

export function createTouchControls(options: TouchControlsOptions): TouchControls {
  return new TouchControls(options);
}

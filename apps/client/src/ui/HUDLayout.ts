/**
 * Mobile / Touch Viewport Layout Helpers:
 * - Portrait-to-Landscape orientation warning overlay (`#rotate-device-overlay`)
 * - Cross-browser Fullscreen API toggle with WebKit fallback
 * - Touch viewport detection for decluttered compact mobile HUD
 */

let overlayInitialized = false;
let rotateOverlayEl: HTMLDivElement | null = null;
const fullscreenListeners = new Set<(active: boolean) => void>();

export function isTouchMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  const smallViewport = Math.min(window.innerWidth, window.innerHeight) <= 900;
  const forcedTouch = new URLSearchParams(window.location.search).get("touch") === "1";
  return forcedTouch || (coarse && window.innerWidth <= 1180) || (coarse && smallViewport) || window.innerWidth <= 900;
}

export function isFullscreenActive(): boolean {
  if (typeof document === "undefined") return false;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    msFullscreenElement?: Element | null;
  };
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement);
}

export async function toggleAppFullscreen(): Promise<boolean> {
  if (typeof document === "undefined") return false;
  const doc = document as Document & {
    webkitExitFullscreen?: () => Promise<void> | void;
    msExitFullscreen?: () => Promise<void> | void;
  };
  const root = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
    msRequestFullscreen?: () => Promise<void> | void;
  };

  try {
    if (isFullscreenActive()) {
      if (doc.exitFullscreen) await doc.exitFullscreen();
      else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      else if (doc.msExitFullscreen) await doc.msExitFullscreen();
      return false;
    }
    if (root.requestFullscreen) {
      await root.requestFullscreen();
      return true;
    }
    if (root.webkitRequestFullscreen) {
      await root.webkitRequestFullscreen();
      return true;
    }
    if (root.msRequestFullscreen) {
      await root.msRequestFullscreen();
      return true;
    }
  } catch {
    // Fullscreen may be blocked by browser policy; ignore cleanly
  }
  return isFullscreenActive();
}

export function onFullscreenStateChange(listener: (active: boolean) => void): () => void {
  fullscreenListeners.add(listener);
  return () => fullscreenListeners.delete(listener);
}

export function updateMobileRotateOverlay(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const mobileTouch = isTouchMobileViewport();
  document.body.classList.toggle("is-mobile-touch", mobileTouch);
  if (!rotateOverlayEl) return;

  const isPortrait = window.innerHeight > window.innerWidth;
  const coarseOrSmallPhone =
    (window.matchMedia?.("(pointer: coarse)")?.matches ?? false) || window.innerWidth <= 900;
  rotateOverlayEl.classList.toggle("visible", coarseOrSmallPhone && isPortrait);
}

export function initMobileRotateOverlay(): void {
  if (overlayInitialized || typeof document === "undefined") return;
  overlayInitialized = true;

  const el = document.createElement("div");
  el.id = "rotate-device-overlay";
  el.innerHTML = `
    <div class="rotate-phone-glyph" aria-hidden="true">📱</div>
    <div class="rotate-card">
      <div style="font-size:17px; font-weight:900; line-height:1.55; color:#1F4B4F;">
        🔄 من فضلك قم بتدوير الهاتف بالعرض (Landscape) لتستمتع باللعبة بشكل صحيح!
      </div>
      <div style="font-size:12px; font-weight:700; color:#6a4b32; line-height:1.5;">
        ستختفي هذه الرسالة تلقائياً بمجرد تدوير الشاشة أفقياً.
      </div>
      <button type="button" class="clay-btn btn-coral" id="btn-rotate-fullscreen" style="width:100%; padding:9px 14px; font-size:13px;">
        ⛶ ملء الشاشة
      </button>
    </div>
  `;
  document.body.appendChild(el);
  rotateOverlayEl = el;

  el.querySelector("#btn-rotate-fullscreen")?.addEventListener("click", () => {
    void toggleAppFullscreen();
    try {
      (screen.orientation as { lock?: (o: string) => Promise<void> } | undefined)?.lock?.("landscape").catch(() => {});
    } catch {
      // Orientation lock unsupported in this browser
    }
  });

  const emitFs = () => {
    const active = isFullscreenActive();
    for (const fn of fullscreenListeners) fn(active);
  };

  window.addEventListener("resize", updateMobileRotateOverlay);
  window.addEventListener("orientationchange", updateMobileRotateOverlay);
  document.addEventListener("fullscreenchange", emitFs);
  document.addEventListener("webkitfullscreenchange", emitFs);

  updateMobileRotateOverlay();
}

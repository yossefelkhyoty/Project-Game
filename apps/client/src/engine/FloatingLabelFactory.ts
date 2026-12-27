import * as THREE from "three";

export interface ArabicLabelOptions {
  text: string;
  icon?: string;
  bgHex?: string;
  fgHex?: string;
  borderHex?: string;
  worldHeight?: number;
  alwaysOnTop?: boolean;
  maxDistanceFade?: { fadeStart: number; fadeEnd: number };
  paddingX?: number;
  gap?: number;
}

interface LiveLabelEntry {
  sprite: THREE.Sprite;
  opts: ArabicLabelOptions;
}

const FONT_HEIGHT = 34;
const CANVAS_HEIGHT = 76;
const LABEL_FONT = `800 ${FONT_HEIGHT}px Cairo, Tajawal, Arial, sans-serif`;

const liveLabels: LiveLabelEntry[] = [];
let fontsHookInstalled = false;

const tmpWorldPos = new THREE.Vector3();

function splitLeadingIcon(raw: string): { icon: string; text: string } {
  const trimmed = raw.trim();
  const m = trimmed.match(/^((?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)+)\s+(.+)$/u);
  if (m) {
    return { icon: m[1], text: m[2].trim() };
  }
  return { icon: "", text: trimmed };
}

function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function paintLabelToCanvas(
  canvas: HTMLCanvasElement,
  opts: ArabicLabelOptions,
): { width: number; height: number } {
  const ctx = canvas.getContext("2d")!;
  const bgHex = opts.bgHex ?? "#1F4B4F";
  const fgHex = opts.fgHex ?? "#FFF6DF";
  const borderHex = opts.borderHex ?? fgHex;
  const paddingX = opts.paddingX ?? 36;
  const parsed = opts.icon !== undefined ? { icon: opts.icon, text: opts.text } : splitLeadingIcon(opts.text);
  const icon = parsed.icon;
  const text = parsed.text;
  const gap = icon && text ? (opts.gap ?? 14) : 0;

  // Measure with explicit RTL Arabic font settings before sizing canvas
  ctx.font = LABEL_FONT;
  ctx.direction = "rtl";
  const textWidth = text ? ctx.measureText(text).width : 0;
  const iconWidth = icon ? ctx.measureText(icon).width : 0;

  const canvasWidth = Math.max(96, Math.ceil(textWidth + iconWidth + gap + paddingX * 2));
  const canvasHeight = CANVAS_HEIGHT;
  if (canvas.width !== canvasWidth || canvas.height !== canvasHeight) {
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
  }

  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  ctx.font = LABEL_FONT;
  ctx.direction = "rtl";
  ctx.textBaseline = "middle";

  // Rounded cozy pill background + border stroke
  drawRoundedPill(ctx, 4, 4, canvasWidth - 8, canvasHeight - 8, 34);
  ctx.fillStyle = bgHex;
  ctx.fill();
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 4;
  ctx.stroke();

  const cy = canvasHeight * 0.52;
  ctx.fillStyle = fgHex;

  if (icon && text) {
    // RTL visual order: text on left/center-left, icon cleanly spaced on right
    const totalContent = textWidth + gap + iconWidth;
    const startX = (canvasWidth - totalContent) * 0.5;
    ctx.textAlign = "center";
    ctx.direction = "rtl";
    ctx.fillText(text, startX + textWidth * 0.5, cy);
    ctx.direction = "ltr";
    ctx.fillText(icon, startX + textWidth + gap + iconWidth * 0.5, cy);
  } else {
    ctx.textAlign = "center";
    ctx.fillText(text || icon, canvasWidth * 0.5, cy);
  }

  return { width: canvasWidth, height: canvasHeight };
}

function ensureCairoFontReloadHook(): void {
  if (fontsHookInstalled || typeof document === "undefined" || !("fonts" in document)) return;
  fontsHookInstalled = true;
  void document.fonts.ready.then(() => {
    for (let i = liveLabels.length - 1; i >= 0; i--) {
      const entry = liveLabels[i];
      const mat = entry.sprite.material as THREE.SpriteMaterial;
      const tex = mat.map as THREE.CanvasTexture | null;
      if (!tex || !(tex.image instanceof HTMLCanvasElement)) {
        liveLabels.splice(i, 1);
        continue;
      }
      const dims = paintLabelToCanvas(tex.image, entry.opts);
      tex.needsUpdate = true;
      const worldHeight = entry.opts.worldHeight ?? 0.36;
      entry.sprite.scale.set(worldHeight * (dims.width / dims.height), worldHeight, 1);
    }
  });
}

/**
 * Creates an auto-sized, crisp RTL Arabic billboard sprite whose width scales
 * dynamically with text + icon measurements (never clipping or stretching)
 * and automatically re-bakes once Cairo WebFont finishes loading.
 */
export function createArabicLabelSprite(options: ArabicLabelOptions): THREE.Sprite {
  ensureCairoFontReloadHook();

  const canvas = document.createElement("canvas");
  const dims = paintLabelToCanvas(canvas, options);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const alwaysOnTop = Boolean(options.alwaysOnTop);
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    depthTest: !alwaysOnTop,
  });

  const sprite = new THREE.Sprite(mat);
  const worldHeight = options.worldHeight ?? 0.36;
  sprite.scale.set(worldHeight * (dims.width / dims.height), worldHeight, 1);
  sprite.renderOrder = alwaysOnTop ? 999 : 30;
  sprite.userData.baseWorldHeight = worldHeight;
  sprite.userData.aspectRatio = dims.width / dims.height;
  if (options.maxDistanceFade) {
    sprite.userData.maxDistanceFade = options.maxDistanceFade;
  }

  // Keep registry bounded while allowing font-ready re-bake
  if (liveLabels.length > 350) {
    liveLabels.splice(0, 100);
  }
  liveLabels.push({ sprite, opts: options });

  return sprite;
}

/**
 * Updates distance-faded floating badges (e.g. shelf price tags) smoothly so
 * zoomed-out views stay uncluttered and readable.
 */
export function updateFloatingLabelsForCamera(camera: THREE.Camera): void {
  for (let i = liveLabels.length - 1; i >= 0; i--) {
    const entry = liveLabels[i];
    const sprite = entry.sprite;
    if (!sprite.parent) {
      liveLabels.splice(i, 1);
      continue;
    }
    const fade = sprite.userData.maxDistanceFade as { fadeStart: number; fadeEnd: number } | undefined;
    if (!fade) continue;

    sprite.getWorldPosition(tmpWorldPos);
    const dist = camera.position.distanceTo(tmpWorldPos);
    const mat = sprite.material as THREE.SpriteMaterial;
    if (dist >= fade.fadeEnd) {
      sprite.visible = false;
      continue;
    }
    sprite.visible = true;
    const t = dist <= fade.fadeStart ? 0 : (dist - fade.fadeStart) / Math.max(0.1, fade.fadeEnd - fade.fadeStart);
    mat.opacity = Math.max(0.15, 1.0 - t * 0.85);
    const baseH = Number(sprite.userData.baseWorldHeight || 0.25);
    const aspect = Number(sprite.userData.aspectRatio || 2.5);
    const scaledH = baseH * (1 - t * 0.22);
    sprite.scale.set(scaledH * aspect, scaledH, 1);
  }
}

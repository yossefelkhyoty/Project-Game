import * as THREE from "three";

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  return [c, ctx];
}

export function makeAsphaltTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 512);
  ctx.fillStyle = "#2b2f36";
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 32 + Math.floor(Math.random() * 32);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }
  // Road lane dashes
  ctx.fillStyle = "#e8e3d5";
  for (let y = 24; y < 512; y += 96) {
    ctx.fillRect(250, y, 12, 48);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(1, 6);
  return tex;
}

export function makeSidewalkTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = "#d9cbb4";
  ctx.fillRect(0, 0, 256, 256);
  const tile = 32;
  for (let y = 0; y < 256; y += tile) {
    for (let x = 0; x < 256; x += tile) {
      const shade = 210 + Math.floor(Math.random() * 18);
      ctx.fillStyle = `rgb(${shade}, ${shade - 14}, ${shade - 32})`;
      ctx.fillRect(x + 1.5, y + 1.5, tile - 3, tile - 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(14, 14);
  return tex;
}

export function makeSupermarketFloorTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 512);
  ctx.fillStyle = "#d6d0c4";
  ctx.fillRect(0, 0, 512, 512);
  const size = 64;
  for (let y = 0; y < 512; y += size) {
    for (let x = 0; x < 512; x += size) {
      const alt = ((x / size + y / size) % 2) === 0;
      ctx.fillStyle = alt ? "#f3efe6" : "#e7e0d2";
      ctx.fillRect(x + 2, y + 2, size - 4, size - 4);
      // subtle marble speckle
      ctx.fillStyle = "rgba(180,170,155,0.22)";
      ctx.fillRect(x + 14, y + 18, 8, 3);
      ctx.fillRect(x + 36, y + 40, 6, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(5, 5);
  return tex;
}

export function makeBrickFacadeTexture(baseHex = "#c4623f"): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = "#b5a695";
  ctx.fillRect(0, 0, 256, 256);
  const col = new THREE.Color(baseHex);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);
  const bh = 16;
  const bw = 32;
  for (let row = 0; row < 256 / bh; row++) {
    const offset = (row % 2) * (bw / 2);
    for (let cx = -bw; cx < 256 + bw; cx += bw) {
      const d = Math.floor(Math.random() * 20) - 10;
      ctx.fillStyle = `rgb(${Math.min(255, Math.max(0, r + d))},${Math.min(255, Math.max(0, g + d))},${Math.min(255, Math.max(0, b + d))})`;
      ctx.fillRect(cx + offset + 1, row * bh + 1, bw - 2, bh - 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(3, 2);
  return tex;
}

export function makeSignTexture(
  titleAr: string,
  subtitleAr: string,
  bgHex = "#1F4B4F",
  accentHex = "#E8B04B",
): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 160);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 160);

  // Decorative border
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);

  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 48px Cairo, Tajawal, sans-serif";
  ctx.fillText(titleAr, 256, 66);

  ctx.fillStyle = accentHex;
  ctx.font = "700 24px Cairo, Tajawal, sans-serif";
  ctx.fillText(subtitleAr, 256, 118);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeRegisterScreenTexture(lines: string[]): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 160);
  ctx.fillStyle = "#0e2426";
  ctx.fillRect(0, 0, 256, 160);
  ctx.strokeStyle = "#7FBFB0";
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 152);

  ctx.fillStyle = "#95f5da";
  ctx.font = "bold 20px monospace";
  ctx.textAlign = "right";
  lines.slice(0, 4).forEach((l, i) => {
    ctx.fillText(l, 240, 34 + i * 32);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Floating billboard used for readable 3D labels: "أنت", "للإيجار", "محلك".
 * Sprites always face the camera, so these stay readable from any angle.
 */
export function makeLabelSprite(
  textAr: string,
  bgHex = "#1F4B4F",
  fgHex = "#E8B04B",
  width = 3.4,
): THREE.Sprite {
  const [c, ctx] = createCanvas(256, 96);
  ctx.fillStyle = bgHex;
  const r = 26;
  ctx.beginPath();
  ctx.moveTo(6 + r, 8);
  ctx.lineTo(250 - r, 8);
  ctx.quadraticCurveTo(250, 8, 250, 8 + r);
  ctx.lineTo(250, 88 - r);
  ctx.quadraticCurveTo(250, 88, 250 - r, 88);
  ctx.lineTo(6 + r, 88);
  ctx.quadraticCurveTo(6, 88, 6, 88 - r);
  ctx.lineTo(6, 8 + r);
  ctx.quadraticCurveTo(6, 8, 6 + r, 8);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = fgHex;
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.fillStyle = fgHex;
  ctx.font = "800 40px Cairo, Tajawal, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(textAr, 128, 50);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  sprite.scale.set(width, width * (96 / 256), 1);
  sprite.renderOrder = 20;
  return sprite;
}

export function makeCardboardTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(128, 128);
  ctx.fillStyle = "#b88958";
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = "#d9c29c";
  ctx.fillRect(0, 54, 128, 20); // tape
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(16, 16, 44, 26);
  ctx.fillStyle = "#1e2d2f";
  for (let x = 20; x < 54; x += 4) {
    ctx.fillRect(x, 20, 2, 18);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

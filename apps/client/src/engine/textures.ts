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
  ctx.fillStyle = "#484d56";
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 64 + Math.floor(Math.random() * 20);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    ctx.fillRect(x, y, 2, 2);
  }
  // Subtle cream road lane dashes
  ctx.fillStyle = "rgba(244, 236, 221, 0.72)";
  for (let y = 24; y < 512; y += 96) {
    ctx.fillRect(251, y, 10, 44);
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

export function makeSupermarketFloorTexture(
  colorA = "#f6e7cf",
  colorB = "#cd724b",
  pattern: "checker" | "parquet" | "ceramic" | "marble" | "mosaic" = "checker",
): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 512);
  if (pattern === "parquet") {
    ctx.fillStyle = colorA;
    ctx.fillRect(0, 0, 512, 512);
    const pw = 128;
    const ph = 32;
    for (let y = 0; y < 512; y += ph) {
      const offset = (y / ph) % 2 === 0 ? 0 : 64;
      for (let x = -64; x < 512; x += pw) {
        ctx.fillStyle = ((x + y) / 32) % 2 === 0 ? colorA : colorB;
        ctx.fillRect(x + offset, y, pw - 2, ph - 2);
      }
    }
  } else if (pattern === "marble") {
    ctx.fillStyle = colorA;
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = colorB;
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * 64 + 12);
      ctx.bezierCurveTo(160, i * 64 - 20, 340, i * 64 + 48, 512, i * 64 + 8);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(180,170,155,0.28)";
    ctx.lineWidth = 2;
    for (let y = 0; y < 512; y += 128) {
      for (let x = 0; x < 512; x += 128) ctx.strokeRect(x, y, 128, 128);
    }
  } else if (pattern === "mosaic") {
    const size = 64;
    for (let y = 0; y < 512; y += size) {
      for (let x = 0; x < 512; x += size) {
        const alt = ((x / size + y / size) % 2) === 0;
        ctx.fillStyle = alt ? colorA : colorB;
        ctx.fillRect(x, y, size, size);
        ctx.fillStyle = "#e8b04b";
        ctx.beginPath();
        ctx.moveTo(x + size / 2, y + 10);
        ctx.lineTo(x + size - 10, y + size / 2);
        ctx.lineTo(x + size / 2, y + size - 10);
        ctx.lineTo(x + 10, y + size / 2);
        ctx.closePath();
        ctx.fill();
      }
    }
  } else {
    const size = 64;
    for (let y = 0; y < 512; y += size) {
      for (let x = 0; x < 512; x += size) {
        const alt = ((x / size + y / size) % 2) === 0;
        ctx.fillStyle = alt ? colorA : colorB;
        ctx.fillRect(x, y, size, size);
        ctx.strokeStyle = "rgba(80, 60, 45, 0.14)";
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(4.5, 4);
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

export function makeClayStuccoTexture(baseHex = "#f0d9bc"): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  const col = new THREE.Color(baseHex);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const d = Math.floor(Math.random() * 14) - 7;
    ctx.fillStyle = `rgba(${Math.min(255, Math.max(0, r + d))},${Math.min(255, Math.max(0, g + d))},${Math.min(255, Math.max(0, b + d))},0.35)`;
    ctx.fillRect(x, y, 6 + Math.random() * 10, 4 + Math.random() * 8);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeWarmSidewalkTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = "#d9a98b";
  ctx.fillRect(0, 0, 256, 256);
  const tile = 32;
  for (let y = 0; y < 256; y += tile) {
    for (let x = 0; x < 256; x += tile) {
      const d = Math.floor(Math.random() * 14) - 7;
      ctx.fillStyle = `rgb(${232 + d}, ${194 + d}, ${166 + d})`;
      ctx.fillRect(x + 1.5, y + 1.5, tile - 3, tile - 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(10, 10);
  return tex;
}

export function makeCobbleStreetTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = "#b58f70";
  ctx.fillRect(0, 0, 256, 256);
  const rows = 8;
  const rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 20;
    let x = -offset;
    while (x < 256) {
      const w = 34 + Math.floor(Math.random() * 14);
      const d = Math.floor(Math.random() * 20) - 10;
      ctx.fillStyle = `rgb(${204 + d}, ${172 + d}, ${138 + d})`;
      ctx.beginPath();
      ctx.roundRect(x + 2, r * rowH + 2, w - 4, rowH - 4, 6);
      ctx.fill();
      x += w;
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(3, 8);
  return tex;
}

export function makePlazaMosaicTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 512);
  ctx.fillStyle = "#ead2b5";
  ctx.fillRect(0, 0, 512, 512);

  // Subtle radial courtyard stone rings
  const cx = 256;
  const cy = 256;
  const ringColors = ["#dfbe98", "#d1936f", "#f2dfc3", "#c97d5a"];
  for (let r = 240; r >= 55; r -= 32) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = ringColors[(r / 32) % ringColors.length | 0];
    ctx.fill();
    ctx.strokeStyle = "#b46c4c";
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Geometric spoke inlays
  ctx.strokeStyle = "rgba(180, 108, 76, 0.35)";
  ctx.lineWidth = 4;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60);
    ctx.lineTo(cx + Math.cos(a) * 245, cy + Math.sin(a) * 245);
    ctx.stroke();
  }

  // Corner warm tiles
  ctx.strokeStyle = "rgba(165, 98, 68, 0.2)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 512; i += 32) {
    ctx.strokeRect(i, 0, 32, 32);
    ctx.strokeRect(i, 480, 32, 32);
    ctx.strokeRect(0, i, 32, 32);
    ctx.strokeRect(480, i, 32, 32);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeStripedAwningTexture(
  stripeA = "#e56e52",
  stripeB = "#fbf1df",
  stripes = 8,
): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 128);
  const w = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeA : stripeB;
    ctx.fillRect(i * w, 0, w + 1, 128);
  }
  // Scallop shadow along bottom edge
  ctx.fillStyle = "rgba(60, 28, 16, 0.16)";
  ctx.fillRect(0, 114, 256, 14);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeNeonSignTexture(titleAr: string, accentHex = "#3df2ff"): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 160);
  ctx.fillStyle = "#191c2b";
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 140);
  ctx.shadowColor = accentHex;
  ctx.shadowBlur = 18;
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 44px Cairo, Tajawal, sans-serif";
  ctx.fillText(titleAr, 256, 82);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

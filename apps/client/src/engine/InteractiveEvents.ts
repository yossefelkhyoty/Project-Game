import * as THREE from "three";

export interface QuickEmoteDef {
  id: "bravo" | "laugh" | "hustle" | "box";
  key: string;
  emoji: string;
  textAr: string;
  bgHex: string;
}

export const QUICK_EMOTES: QuickEmoteDef[] = [
  { id: "bravo", key: "1", emoji: "👏", textAr: "برافو", bgHex: "#1F4B4F" },
  { id: "laugh", key: "2", emoji: "😂", textAr: "هههه", bgHex: "#C4623F" },
  { id: "hustle", key: "3", emoji: "🔥", textAr: "شد حيلك", bgHex: "#B66A12" },
  { id: "box", key: "4", emoji: "📦", textAr: "هات الكرتونة!", bgHex: "#2E6D63" },
];

export const BOOMBOX_TRACK_LABELS: string[] = [
  "🎵 لو-فاي كو-أوب",
  "🎶 إيقاع السوق",
  "🌙 سهرة هادية",
  "🔇 صامت",
];

export interface FloatingEmoteInstance {
  sprite: THREE.Sprite;
  baseY: number;
  age: number;
  duration: number;
}

export interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  rotSpeed: number;
}

export function createEmoteBubbleSprite(emoteId: string): THREE.Sprite {
  const def = QUICK_EMOTES.find((e) => e.id === emoteId) || QUICK_EMOTES[0];
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const font = '900 28px "Cairo", "Tajawal", sans-serif';
  let textW = 140;
  if (ctx) {
    ctx.font = font;
    textW = Math.ceil(ctx.measureText(`${def.textAr} ${def.emoji}`).width);
  }
  const padX = 28;
  canvas.width = Math.max(168, textW + padX * 2);
  canvas.height = 72;
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const w = canvas.width - 8;
    const h = canvas.height - 8;
    ctx.fillStyle = def.bgHex;
    ctx.strokeStyle = "#F2E4CB";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(4, 4, w, h, 26);
    ctx.fill();
    ctx.stroke();

    ctx.font = font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#FFF8ED";
    ctx.fillText(`${def.emoji} ${def.textAr}`, canvas.width / 2, canvas.height / 2 + 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  const aspect = canvas.width / canvas.height;
  sprite.scale.set(0.42 * aspect, 0.42, 1);
  sprite.renderOrder = 220;
  return sprite;
}

export function spawnInteractiveBurst(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  kind: "mop" | "vip",
): BurstParticle[] {
  const out: BurstParticle[] = [];
  const count = kind === "vip" ? 14 : 10;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.45;
    const speed = kind === "vip" ? 0.9 + Math.random() * 1.1 : 0.65 + Math.random() * 0.85;
    const geo =
      kind === "vip"
        ? new THREE.CylinderGeometry(0.085, 0.085, 0.025, 12)
        : new THREE.SphereGeometry(0.065 + Math.random() * 0.035, 8, 8);
    const mat = new THREE.MeshStandardMaterial({
      color: kind === "vip" ? (i % 3 === 0 ? 0xf07a5b : 0xffd15c) : i % 2 === 0 ? 0x7fbfb0 : 0xd8f6ee,
      roughness: kind === "vip" ? 0.25 : 0.35,
      metalness: kind === "vip" ? 0.65 : 0.05,
      transparent: true,
      opacity: 0.95,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3);
    if (kind === "vip") mesh.rotation.x = Math.PI * 0.5;
    parent.add(mesh);
    out.push({
      mesh,
      vx: Math.cos(angle) * speed,
      vy: kind === "vip" ? 2.1 + Math.random() * 1.1 : 1.1 + Math.random() * 0.7,
      vz: Math.sin(angle) * speed,
      age: 0,
      maxAge: kind === "vip" ? 1.15 : 0.85,
      rotSpeed: (Math.random() - 0.5) * 8,
    });
  }
  return out;
}

export function stepInteractiveBursts(list: BurstParticle[], dt: number): void {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const p = list[i];
    p.age += dt;
    if (p.age >= p.maxAge) {
      p.mesh.parent?.remove(p.mesh);
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
      list.splice(i, 1);
      continue;
    }
    p.vy -= 4.8 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
    p.mesh.position.z += p.vz * dt;
    p.mesh.rotation.y += p.rotSpeed * dt;
    const fade = Math.max(0, 1 - p.age / p.maxAge);
    (p.mesh.material as THREE.MeshStandardMaterial).opacity = fade;
  }
}

export function stepFloatingEmotes(list: FloatingEmoteInstance[], dt: number): void {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const item = list[i];
    item.age += dt;
    if (item.age >= item.duration) {
      const mat = item.sprite.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.dispose();
      item.sprite.parent?.remove(item.sprite);
      list.splice(i, 1);
      continue;
    }
    const t = item.age / item.duration;
    item.sprite.position.y = item.baseY + Math.sin(Math.min(1, t * 2) * Math.PI * 0.5) * 0.45 + t * 0.35;
    (item.sprite.material as THREE.SpriteMaterial).opacity = t > 0.72 ? Math.max(0, (1 - t) / 0.28) : 1;
  }
}

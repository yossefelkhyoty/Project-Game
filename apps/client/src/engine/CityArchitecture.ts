import * as THREE from "three";
import {
  makeClayStuccoTexture,
  makeNeonSignTexture,
  makeStripedAwningTexture,
} from "./textures";

export type AwningTheme = "coral" | "sage" | "gold" | "burlap";
export type RoofStyle = "dome" | "pergola" | "terrace" | "parapet";

export interface CozyBuildingOptions {
  width?: number;
  depth?: number;
  floors?: 1 | 2 | 3;
  wallHex?: string;
  trimHex?: string;
  awning?: AwningTheme;
  roof?: RoofStyle;
  props?: "cafe" | "market" | "flowers" | "none";
}

// Shared cached materials so dozens of stylized buildings render fast at 60 FPS
const matCache = new Map<string, THREE.Material>();

function stuccoMat(hex: string): THREE.MeshStandardMaterial {
  const key = `stucco_${hex}`;
  if (!matCache.has(key)) {
    matCache.set(
      key,
      new THREE.MeshStandardMaterial({
        map: makeClayStuccoTexture(hex),
        roughness: 0.82,
        metalness: 0.02,
      }),
    );
  }
  return matCache.get(key) as THREE.MeshStandardMaterial;
}

function solidMat(hex: number, roughness = 0.72, metalness = 0.05): THREE.MeshStandardMaterial {
  const key = `solid_${hex}_${roughness}_${metalness}`;
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color: hex, roughness, metalness }));
  }
  return matCache.get(key) as THREE.MeshStandardMaterial;
}

function warmGlowMat(hex = 0xffe4a8, intensity = 0.55): THREE.MeshStandardMaterial {
  const key = `glow_${hex}_${intensity}`;
  if (!matCache.has(key)) {
    matCache.set(
      key,
      new THREE.MeshStandardMaterial({
        color: hex,
        emissive: 0xffba5a,
        emissiveIntensity: intensity,
        roughness: 0.25,
      }),
    );
  }
  return matCache.get(key) as THREE.MeshStandardMaterial;
}

function awningMat(theme: AwningTheme): THREE.MeshStandardMaterial {
  const key = `awning_${theme}`;
  if (!matCache.has(key)) {
    const colors: Record<AwningTheme, [string, string]> = {
      coral: ["#e66b4f", "#fbf0dd"],
      sage: ["#5da28b", "#fbf0dd"],
      gold: ["#e7ad44", "#fbf0dd"],
      burlap: ["#c49768", "#a87c4f"],
    };
    const [a, b] = colors[theme];
    matCache.set(
      key,
      new THREE.MeshStandardMaterial({
        map: makeStripedAwningTexture(a, b, 9),
        roughness: 0.78,
      }),
    );
  }
  return matCache.get(key) as THREE.MeshStandardMaterial;
}

export function addPottedPlant(parent: THREE.Object3D, x: number, y: number, z: number, scale = 1) {
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  grp.scale.setScalar(scale);

  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.17, 0.36, 12),
    solidMat(0xc56b46, 0.75),
  );
  pot.position.y = 0.18;
  pot.castShadow = true;
  grp.add(pot);

  const leafMat = solidMat(0x5b9b56, 0.7);
  for (let i = 0; i < 4; i++) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), leafMat);
    const a = (i / 4) * Math.PI * 2;
    leaf.position.set(Math.cos(a) * 0.1, 0.44 + (i % 2) * 0.07, Math.sin(a) * 0.1);
    leaf.scale.set(1.1, 1.35, 1.1);
    leaf.castShadow = true;
    grp.add(leaf);
  }
  parent.add(grp);
}

export function addCafeTableSet(parent: THREE.Object3D, x: number, y: number, z: number) {
  const grp = new THREE.Group();
  grp.position.set(x, y, z);

  const wood = solidMat(0x8e5d3b, 0.72);
  const rattan = solidMat(0xc89a67, 0.76);

  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 14), rattan);
  top.position.y = 0.68;
  top.castShadow = true;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.66, 8), solidMat(0x3a3734, 0.5));
  stem.position.y = 0.33;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.05, 12), solidMat(0x3a3734, 0.5));
  base.position.y = 0.025;
  grp.add(top, stem, base);

  // Cute cup on table
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.09, 8), solidMat(0xf7efe1, 0.5));
  cup.position.set(0.1, 0.75, 0.06);
  grp.add(cup);

  // Two cozy chairs
  for (const dir of [-1, 1]) {
    const chair = new THREE.Group();
    chair.position.set(dir * 0.66, 0, 0);
    chair.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.38), rattan);
    seat.position.y = 0.42;
    seat.castShadow = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.06), wood);
    back.position.set(0, 0.65, -0.16);
    back.castShadow = true;
    chair.add(seat, back);

    for (const [lx, lz] of [
      [-0.14, -0.14],
      [0.14, -0.14],
      [-0.14, 0.14],
      [0.14, 0.14],
    ]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.4, 6), wood);
      leg.position.set(lx, 0.2, lz);
      chair.add(leg);
    }
    grp.add(chair);
  }

  parent.add(grp);
}

function addProduceCrates(parent: THREE.Object3D, x: number, y: number, z: number) {
  const crateMat = solidMat(0xb8814e, 0.8);
  const fruitColors = [0xe85d44, 0xf2b53c, 0x6ab352, 0xe87b35];
  for (let i = 0; i < 3; i++) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.36, 0.55), crateMat);
    crate.position.set(x + (i - 1) * 0.85, y + 0.18, z);
    crate.rotation.x = 0.12;
    crate.castShadow = true;
    parent.add(crate);

    for (let f = 0; f < 4; f++) {
      const fruit = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 8, 8),
        solidMat(fruitColors[(i + f) % fruitColors.length], 0.6),
      );
      fruit.position.set(
        x + (i - 1) * 0.85 + ((f % 2) - 0.5) * 0.26,
        y + 0.4,
        z + (Math.floor(f / 2) - 0.5) * 0.2,
      );
      parent.add(fruit);
    }
  }
}

export function buildCozyShopBuilding(opts: CozyBuildingOptions = {}): THREE.Group {
  const w = opts.width ?? 7.8;
  const d = opts.depth ?? 6.8;
  const floors = opts.floors ?? 2;
  const wallHex = opts.wallHex ?? "#f2dcc0";
  const trimHex = opts.trimHex ?? "#fff2de";
  const awning = opts.awning ?? "coral";
  const roof = opts.roof ?? "pergola";
  const props = opts.props ?? "cafe";

  const grp = new THREE.Group();
  const wall = stuccoMat(wallHex);
  const trim = stuccoMat(trimHex);
  const wood = solidMat(0x7c4f33, 0.72);
  const iron = solidMat(0x2d3b3e, 0.45, 0.35);
  const glow = warmGlowMat(0xffe7ae, 0.55);

  const floorH = 2.85;
  const totalH = floors * floorH;

  // Raised stone plinth under building
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.4, 0.22, d + 0.4),
    solidMat(0xd9b394, 0.82),
  );
  plinth.position.y = 0.11;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  grp.add(plinth);

  // Main building volume
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, totalH, d), wall);
  body.position.y = 0.22 + totalH / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  grp.add(body);

  // Floor band trims + roof parapet cornice
  for (let f = 1; f <= floors; f++) {
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.26, 0.22, d + 0.26),
      trim,
    );
    band.position.y = 0.22 + f * floorH;
    band.castShadow = true;
    grp.add(band);
  }

  // Parapet walls on roof
  const parapetH = 0.48;
  const roofY = 0.22 + totalH + 0.11;
  const pThick = 0.24;
  for (const pz of [-d / 2 + pThick / 2, d / 2 - pThick / 2]) {
    const pw = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, parapetH, pThick), wall);
    pw.position.set(0, roofY + parapetH / 2, pz);
    pw.castShadow = true;
    grp.add(pw);
  }
  for (const px of [-w / 2 + pThick / 2, w / 2 - pThick / 2]) {
    const pd = new THREE.Mesh(new THREE.BoxGeometry(pThick, parapetH, d), wall);
    pd.position.set(px, roofY + parapetH / 2, 0);
    pd.castShadow = true;
    grp.add(pd);
  }

  // Ground floor storefront: recessed warm glowing display windows + wooden door
  const frontZ = d / 2;
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.05, 0.16), wood);
  door.position.set(-w * 0.22, 1.24, frontZ + 0.02);
  grp.add(door);

  const doorArch = new THREE.Mesh(
    new THREE.CylinderGeometry(0.58, 0.58, 0.16, 14, 1, false, 0, Math.PI),
    glow,
  );
  doorArch.rotation.x = Math.PI / 2;
  doorArch.rotation.z = -Math.PI / 2;
  doorArch.position.set(-w * 0.22, 2.26, frontZ + 0.02);
  grp.add(doorArch);

  const shopWin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, 1.65, 0.14), glow);
  shopWin.position.set(w * 0.18, 1.35, frontZ + 0.02);
  grp.add(shopWin);

  const shopWinFrame = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.46, 1.82, 0.09),
    wood,
  );
  shopWinFrame.position.set(w * 0.18, 1.35, frontZ - 0.01);
  grp.add(shopWinFrame);

  // Striped Awning
  const awningMesh = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.9, 0.14, 1.55),
    awningMat(awning),
  );
  awningMesh.position.set(0, 2.58, frontZ + 0.68);
  awningMesh.rotation.x = 0.26;
  awningMesh.castShadow = true;
  grp.add(awningMesh);

  // Awning support rods
  for (const rx of [-w * 0.38, w * 0.38]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.35, 6), iron);
    rod.rotation.x = Math.PI / 2 - 0.35;
    rod.position.set(rx, 2.42, frontZ + 0.55);
    grp.add(rod);
  }

  // Upper floor arched windows + balconies
  for (let f = 1; f < floors; f++) {
    const wy = 0.22 + f * floorH + 1.45;
    const count = w > 7 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const wx = count === 3 ? (i - 1) * (w * 0.28) : (i - 0.5) * (w * 0.38);
      const wFrame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.4, 0.14), wood);
      wFrame.position.set(wx, wy, frontZ + 0.02);
      grp.add(wFrame);

      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.18, 0.16), glow);
      pane.position.set(wx, wy, frontZ + 0.03);
      grp.add(pane);

      if (i === 1 || count === 2) {
        const balcFloor = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.14, 0.72), trim);
        balcFloor.position.set(wx, wy - 0.76, frontZ + 0.34);
        balcFloor.castShadow = true;
        grp.add(balcFloor);

        const rail = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.45, 0.07), iron);
        rail.position.set(wx, wy - 0.46, frontZ + 0.66);
        grp.add(rail);
      }
    }

    // Side windows for 3D richness from isometric angle
    for (const sx of [-w / 2 - 0.02, w / 2 + 0.02]) {
      for (const sz of [-d * 0.22, d * 0.22]) {
        const sw = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.15, 0.95), wood);
        sw.position.set(sx, wy, sz);
        grp.add(sw);
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.95, 0.74), glow);
        sp.position.set(sx, wy, sz);
        grp.add(sp);
      }
    }
  }

  // Rooftop features
  if (roof === "dome") {
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.55, 0.9, 18),
      trim,
    );
    drum.position.set(0, roofY + 0.45, 0);
    drum.castShadow = true;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1.42, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.54),
      trim,
    );
    dome.position.set(0, roofY + 0.88, 0);
    dome.castShadow = true;
    const finial = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.45, 8),
      solidMat(0xe5b14a, 0.4, 0.6),
    );
    finial.position.set(0, roofY + 2.42, 0);
    grp.add(drum, dome, finial);
  } else if (roof === "pergola") {
    for (const [px, pz] of [
      [-w * 0.26, -d * 0.24],
      [w * 0.26, -d * 0.24],
      [-w * 0.26, d * 0.24],
      [w * 0.26, d * 0.24],
    ]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.65, 0.14), wood);
      post.position.set(px, roofY + 0.82, pz);
      post.castShadow = true;
      grp.add(post);
    }
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.64, 0.1, d * 0.62),
      awningMat(awning === "burlap" ? "burlap" : "sage"),
    );
    canopy.position.set(0, roofY + 1.68, 0);
    canopy.castShadow = true;
    grp.add(canopy);
    addPottedPlant(grp, -w * 0.34, roofY, d * 0.3, 0.85);
    addPottedPlant(grp, w * 0.34, roofY, -d * 0.3, 0.85);
  } else if (roof === "terrace") {
    addCafeTableSet(grp, -0.8, roofY, 0);
    addPottedPlant(grp, w * 0.32, roofY, d * 0.28, 0.9);
    const ac = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.45), solidMat(0xe5dfd3, 0.7));
    ac.position.set(w * 0.32, roofY + 0.25, -d * 0.28);
    grp.add(ac);
  }

  // Sidewalk props
  if (props === "cafe") {
    addCafeTableSet(grp, 1.2, 0.05, frontZ + 1.55);
    addPottedPlant(grp, -w * 0.42, 0.05, frontZ + 0.85, 1.0);
    addPottedPlant(grp, w * 0.44, 0.05, frontZ + 0.85, 0.9);
  } else if (props === "market") {
    addProduceCrates(grp, 0.8, 0.05, frontZ + 0.95);
    addPottedPlant(grp, -w * 0.42, 0.05, frontZ + 0.95, 0.95);
  } else if (props === "flowers") {
    addPottedPlant(grp, -w * 0.3, 0.05, frontZ + 0.9, 1.15);
    addPottedPlant(grp, 0.2, 0.05, frontZ + 0.95, 1.0);
    addPottedPlant(grp, w * 0.35, 0.05, frontZ + 0.85, 1.15);
  }

  return grp;
}

/**
 * The showstopper 3-story Emerald-Teal & Gold Art-Deco Building from Image 1.
 */
export function buildGrandEmeraldBuilding(): THREE.Group {
  const grp = new THREE.Group();
  const w = 11.4;
  const d = 8.4;
  const h = 9.4;

  const emerald = stuccoMat("#185c5e");
  const darkTeal = solidMat(0x114244, 0.65);
  const gold = solidMat(0xe6b44c, 0.32, 0.68);
  const cream = solidMat(0xf4e4c9, 0.75);
  const glow = warmGlowMat(0xffe7ab, 0.72);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.28, d + 0.5), cream);
  plinth.position.y = 0.14;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  grp.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), emerald);
  body.position.y = 0.28 + h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  grp.add(body);

  // Gold horizontal bands + cornice
  for (const by of [3.2, 6.2, 9.6]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.36, 0.26, d + 0.36), gold);
    band.position.y = by;
    band.castShadow = true;
    grp.add(band);
  }

  // Ornate curved Art-Deco gold parapet crest on front roof
  const crestBase = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.15, 0.4), emerald);
  crestBase.position.set(0, 10.2, d / 2 - 0.15);
  const crestArch = new THREE.Mesh(
    new THREE.CylinderGeometry(1.7, 1.7, 0.44, 20, 1, false, 0, Math.PI),
    gold,
  );
  crestArch.rotation.x = Math.PI / 2;
  crestArch.rotation.z = -Math.PI / 2;
  crestArch.position.set(0, 10.55, d / 2 - 0.15);
  grp.add(crestBase, crestArch);

  // Vertical gold pilasters across the front
  for (const px of [-5.2, -2.6, 2.6, 5.2]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.32, h, 0.28), gold);
    pil.position.set(px, 0.28 + h / 2, d / 2 + 0.08);
    grp.add(pil);
  }

  // Grand arched central entrance + glowing windows across all 3 stories
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.7, 0.22), gold);
  doorFrame.position.set(0, 1.6, d / 2 + 0.06);
  const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.35, 0.26), glow);
  doorGlass.position.set(0, 1.5, d / 2 + 0.08);
  grp.add(doorFrame, doorGlass);

  for (const wy of [1.65, 4.7, 7.8]) {
    for (const wx of [-3.9, 0, 3.9]) {
      if (wy < 2 && wx === 0) continue;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.8, 0.16), gold);
      frame.position.set(wx, wy, d / 2 + 0.05);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(1.22, 1.5, 0.2), glow);
      pane.position.set(wx, wy, d / 2 + 0.06);
      grp.add(frame, pane);
    }
    // Side windows
    for (const sx of [-w / 2 - 0.04, w / 2 + 0.04]) {
      for (const sz of [-2.2, 2.2]) {
        const sf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.65, 1.3), gold);
        sf.position.set(sx, wy, sz);
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.38, 1.05), glow);
        sp.position.set(sx, wy, sz);
        grp.add(sf, sp);
      }
    }
  }

  // Flanking gold canopy & potted palms
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 1.5), darkTeal);
  canopy.position.set(0, 3.0, d / 2 + 0.72);
  grp.add(canopy);
  addPottedPlant(grp, -2.0, 0.05, d / 2 + 0.9, 1.2);
  addPottedPlant(grp, 2.0, 0.05, d / 2 + 0.9, 1.2);

  return grp;
}

/**
 * Glowing Neon Gaming / Cyber Storefront from Image 1.
 */
export function buildCyberArcadeBuilding(titleAr = "سايبر وبلايستيشن"): THREE.Group {
  const grp = new THREE.Group();
  const w = 7.4;
  const d = 6.4;
  const h = 4.5;

  const darkShell = solidMat(0x2d3247, 0.52, 0.22);
  const trimSlate = solidMat(0x464d6a, 0.55, 0.2);
  const neonCyan = new THREE.MeshStandardMaterial({
    color: 0x5df7ff,
    emissive: 0x2de2ff,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const neonPurple = new THREE.MeshStandardMaterial({
    color: 0xbe6bff,
    emissive: 0x9b3dff,
    emissiveIntensity: 1.3,
    roughness: 0.2,
  });
  const interiorGlow = new THREE.MeshStandardMaterial({
    color: 0x3f4388,
    emissive: 0x4558d8,
    emissiveIntensity: 0.75,
    roughness: 0.3,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.24, d + 0.4), trimSlate);
  base.position.y = 0.12;
  base.receiveShadow = true;
  grp.add(base);

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), darkShell);
  body.position.y = 0.24 + h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  grp.add(body);

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.3, d + 0.24), trimSlate);
  roofCap.position.y = 0.24 + h + 0.15;
  grp.add(roofCap);

  // Glowing Neon Arch Portal at front
  const frontZ = d / 2;
  const portalBack = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.0, 0.14), interiorGlow);
  portalBack.position.set(0, 1.75, frontZ + 0.04);
  grp.add(portalBack);

  const barTop = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.22, 0.26), neonCyan);
  barTop.position.set(0, 3.3, frontZ + 0.12);
  const barLeft = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.1, 0.26), neonPurple);
  barLeft.position.set(-2.45, 1.75, frontZ + 0.12);
  const barRight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.1, 0.26), neonPurple);
  barRight.position.set(2.45, 1.75, frontZ + 0.12);
  grp.add(barTop, barLeft, barRight);

  // Neon roof sign
  const signTex = makeNeonSignTexture(titleAr, "#3df2ff");
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 1.1),
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 0.75,
    }),
  );
  sign.position.set(0, 4.1, frontZ + 0.18);
  grp.add(sign);

  // Soft neon sidewalk spill light
  const glowLight = new THREE.PointLight(0x52d8ff, 3.2, 10, 1.6);
  glowLight.position.set(0, 2.3, frontZ + 1.8);
  grp.add(glowLight);

  return grp;
}

/**
 * Active Construction Plot with wooden fence, sand mound & cute yellow excavator (Image 1).
 */
export function buildConstructionPlot(): THREE.Group {
  const grp = new THREE.Group();
  const w = 7.4;
  const d = 6.4;

  const dirt = new THREE.Mesh(
    new THREE.BoxGeometry(w, 0.16, d),
    solidMat(0xd6a674, 0.92),
  );
  dirt.position.y = 0.08;
  dirt.receiveShadow = true;
  grp.add(dirt);

  // Sand mound
  const sand = new THREE.Mesh(
    new THREE.ConeGeometry(1.6, 1.15, 14),
    solidMat(0xe2b377, 0.9),
  );
  sand.position.set(-1.3, 0.65, -0.6);
  sand.scale.set(1.2, 0.85, 1.0);
  sand.castShadow = true;
  grp.add(sand);

  // Wooden perimeter fence posts & rails (leave small front opening)
  const wood = solidMat(0xa87144, 0.8);
  const postPositions: Array<[number, number]> = [
    [-w / 2 + 0.2, -d / 2 + 0.2],
    [0, -d / 2 + 0.2],
    [w / 2 - 0.2, -d / 2 + 0.2],
    [-w / 2 + 0.2, 0],
    [w / 2 - 0.2, 0],
    [-w / 2 + 0.2, d / 2 - 0.2],
    [w / 2 - 0.2, d / 2 - 0.2],
  ];
  for (const [px, pz] of postPositions) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.95, 0.18), wood);
    post.position.set(px, 0.55, pz);
    post.castShadow = true;
    grp.add(post);
  }
  const backRail = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, 0.14, 0.1), wood);
  backRail.position.set(0, 0.72, -d / 2 + 0.2);
  const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, d - 0.4), wood);
  leftRail.position.set(-w / 2 + 0.2, 0.72, 0);
  const rightRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, d - 0.4), wood);
  rightRail.position.set(w / 2 - 0.2, 0.72, 0);
  grp.add(backRail, leftRail, rightRail);

  // Cute Yellow Mini Excavator
  const ex = new THREE.Group();
  ex.position.set(1.2, 0.16, 0.4);
  ex.rotation.y = -0.65;
  const yellow = solidMat(0xf0b835, 0.5);
  const dark = solidMat(0x303338, 0.7);

  const treads = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.32, 1.7), dark);
  treads.position.y = 0.16;
  treads.castShadow = true;
  const cabBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 1.25), yellow);
  cabBase.position.y = 0.58;
  cabBase.castShadow = true;
  const cabTop = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.7, 0.85), yellow);
  cabTop.position.set(0, 1.15, -0.1);
  cabTop.castShadow = true;
  const boom = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.3, 0.24), yellow);
  boom.position.set(0.35, 1.1, 0.65);
  boom.rotation.x = 0.65;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.9, 0.2), yellow);
  arm.position.set(0.35, 1.05, 1.25);
  arm.rotation.x = -0.55;
  const bucket = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.36, 0.42), dark);
  bucket.position.set(0.35, 0.55, 1.45);
  ex.add(treads, cabBase, cabTop, boom, arm, bucket);
  grp.add(ex);

  return grp;
}

/**
 * Ornate Tiered Fountain for the Central Plaza (Image 1).
 */
export function buildOrnateFountain(): { group: THREE.Group; waterMesh: THREE.Mesh } {
  const grp = new THREE.Group();
  const stone = solidMat(0xf0dec4, 0.62);
  const trimStone = solidMat(0xd4a482, 0.68);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x5cd0dd,
    emissive: 0x268d9b,
    emissiveIntensity: 0.22,
    roughness: 0.12,
    metalness: 0.18,
    transparent: true,
    opacity: 0.88,
  });

  // Outer octagonal rim
  const outerRim = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 4.35, 0.65, 16), stone);
  outerRim.position.y = 0.325;
  outerRim.castShadow = true;
  outerRim.receiveShadow = true;
  grp.add(outerRim);

  const innerLip = new THREE.Mesh(new THREE.TorusGeometry(3.85, 0.26, 10, 24), trimStone);
  innerLip.rotation.x = Math.PI / 2;
  innerLip.position.y = 0.64;
  grp.add(innerLip);

  const waterMesh = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.7, 0.14, 24), waterMat);
  waterMesh.position.y = 0.54;
  grp.add(waterMesh);

  // Tier 1 pedestal + bowl
  const ped1 = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.88, 1.45, 14), stone);
  ped1.position.y = 1.05;
  ped1.castShadow = true;
  const bowl1 = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.0, 0.45, 16), stone);
  bowl1.position.y = 1.75;
  bowl1.castShadow = true;
  const water1 = new THREE.Mesh(new THREE.CylinderGeometry(1.78, 1.78, 0.08, 16), waterMat);
  water1.position.y = 1.98;
  grp.add(ped1, bowl1, water1);

  // Tier 2 pedestal + upper bowl + finial
  const ped2 = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.48, 1.15, 12), stone);
  ped2.position.y = 2.45;
  ped2.castShadow = true;
  const bowl2 = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.45, 0.35, 14), stone);
  bowl2.position.y = 3.05;
  bowl2.castShadow = true;
  const topSpire = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), trimStone);
  topSpire.position.y = 3.45;
  grp.add(ped2, bowl2, topSpire);

  return { group: grp, waterMesh };
}

/**
 * Stylized clay-cozy Palm or Round Tree (Image 1).
 */
export function buildStylizedTree(kind: "palm" | "round", scale = 1): THREE.Group {
  const grp = new THREE.Group();
  grp.scale.setScalar(scale);
  const trunkMat = solidMat(0x9a6443, 0.85);

  if (kind === "round") {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.6, 10), trunkMat);
    trunk.position.y = 0.8;
    trunk.castShadow = true;
    grp.add(trunk);

    const greens = [0x6fa650, 0x7cb458, 0x629647];
    const puffs: Array<[number, number, number, number]> = [
      [0, 2.35, 0, 1.05],
      [-0.65, 2.0, 0.35, 0.72],
      [0.65, 2.05, -0.3, 0.74],
      [0.15, 2.15, 0.65, 0.68],
      [-0.2, 2.8, -0.15, 0.66],
    ];
    puffs.forEach(([x, y, z, r], idx) => {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(r, 12, 12),
        solidMat(greens[idx % greens.length], 0.76),
      );
      puff.position.set(x, y, z);
      puff.castShadow = true;
      puff.receiveShadow = true;
      grp.add(puff);
    });
  } else {
    // Stylized curved palm trunk segments
    let curX = 0;
    let curY = 0;
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24 - i * 0.02, 0.28 - i * 0.02, 0.7, 10),
        trunkMat,
      );
      curX += i * 0.05;
      curY += 0.62;
      seg.position.set(curX, curY - 0.3, 0);
      seg.rotation.z = -i * 0.04;
      seg.castShadow = true;
      grp.add(seg);
    }

    const frondMat = solidMat(0x69a84f, 0.72);
    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * Math.PI * 2;
      const frondGroup = new THREE.Group();
      frondGroup.position.set(curX, curY + 0.05, 0);
      frondGroup.rotation.y = angle;

      const frond = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), frondMat);
      frond.scale.set(2.3, 0.25, 0.68);
      frond.position.set(0.95, -0.1, 0);
      frond.rotation.z = -0.38;
      frond.castShadow = true;
      frondGroup.add(frond);
      grp.add(frondGroup);
    }
  }

  return grp;
}

export function buildStreetLamp(): THREE.Group {
  const grp = new THREE.Group();
  const dark = solidMat(0x28565b, 0.45, 0.35);
  const gold = solidMat(0xe8b04b, 0.35, 0.5);
  const bulb = new THREE.MeshStandardMaterial({
    color: 0xfff3c9,
    emissive: 0xffca6b,
    emissiveIntensity: 1.15,
    roughness: 0.2,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 0.52, 10), dark);
  base.position.y = 0.26;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.095, 3.2, 8), dark);
  pole.position.y = 1.92;
  pole.castShadow = true;
  const crossArm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.07, 0.07), dark);
  crossArm.position.y = 3.12;
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.38, 6), bulb);
  lantern.position.y = 3.68;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.26, 6), dark);
  cap.position.y = 3.98;
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), gold);
  finial.position.y = 4.14;
  grp.add(base, pole, crossArm, lantern, cap, finial);
  return grp;
}

export function buildUtilityBox(): THREE.Group {
  const grp = new THREE.Group();
  const baseMat = solidMat(0x8e8372, 0.78);
  const bodyMat = solidMat(0xe3cbb0, 0.65);
  const doorMat = solidMat(0x6eb6aa, 0.55);
  const rustMat = solidMat(0xd47154, 0.62);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.16, 0.76), baseMat);
  plinth.position.y = 0.08;
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.24, 0.66), bodyMat);
  box.position.y = 0.76;
  box.castShadow = true;
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.96, 0.05), doorMat);
  door.position.set(0, 0.76, 0.33);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.06), rustMat);
  stripe.position.set(-0.18, 0.56, 0.34);
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.92, 8), solidMat(0x6e7377, 0.45));
  pipe.position.set(-0.5, 0.48, 0.18);
  grp.add(plinth, box, door, stripe, pipe);
  return grp;
}

export function buildStoneBollards(): THREE.Group {
  const grp = new THREE.Group();
  const stoneMat = solidMat(0xc8bfb2, 0.8);
  const chainMat = solidMat(0x4c5358, 0.45, 0.55);
  for (const bx of [-0.62, 0.62]) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.14, 12), stoneMat);
    base.position.set(bx, 0.07, 0);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.68, 12), stoneMat);
    post.position.set(bx, 0.48, 0);
    post.castShadow = true;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), stoneMat);
    cap.position.set(bx, 0.84, 0);
    grp.add(base, post, cap);
  }
  const chain = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.024, 6, 16, Math.PI), chainMat);
  chain.rotation.z = Math.PI;
  chain.position.set(0, 0.76, 0);
  grp.add(chain);
  return grp;
}

export function buildCuteStreetCats(): THREE.Group {
  const grp = new THREE.Group();
  const makeCat = (x: number, z: number, primaryHex: number, bellyHex: number, rotY: number) => {
    const cat = new THREE.Group();
    cat.position.set(x, 0, z);
    cat.rotation.y = rotY;
    const main = solidMat(primaryHex, 0.62);
    const belly = solidMat(bellyHex, 0.68);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), main);
    body.scale.set(0.9, 1.15, 0.95);
    body.position.y = 0.17;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), main);
    head.position.set(0, 0.36, 0.04);
    const bib = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), belly);
    bib.position.set(0, 0.19, 0.09);
    for (const ex of [-0.07, 0.07]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.09, 4), main);
      ear.position.set(ex, 0.46, 0.04);
      cat.add(ear);
    }
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.22, 6), main);
    tail.rotation.x = -0.8;
    tail.position.set(0.04, 0.12, -0.16);
    cat.add(body, head, bib, tail);
    return cat;
  };
  grp.add(makeCat(-0.18, 0, 0xe89c4d, 0xfaf2e4, 0.28));
  grp.add(makeCat(0.18, 0.04, 0x2f3338, 0xfaf7f2, -0.35));
  return grp;
}

export function buildParkBench(): THREE.Group {
  const grp = new THREE.Group();
  const wood = solidMat(0xa56b43, 0.75);
  const iron = solidMat(0x2b3336, 0.5);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.65), wood);
  seat.position.y = 0.48;
  seat.castShadow = true;
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.5, 0.1), wood);
  back.position.set(0, 0.82, -0.27);
  back.rotation.x = -0.15;
  back.castShadow = true;
  grp.add(seat, back);

  for (const lx of [-0.85, 0.85]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.6), iron);
    leg.position.set(lx, 0.24, 0);
    grp.add(leg);
  }
  return grp;
}

export type VehicleKind = "van_mint" | "van_tan" | "car_pink" | "sedan_teal" | "scooter_red";

export interface VehicleBuildResult {
  root: THREE.Group;
  body: THREE.Group;
  wheels: THREE.Object3D[];
  brakeLights: THREE.MeshStandardMaterial[];
  wheelRadius: number;
}

function makeWheel(radius: number, width: number): THREE.Group {
  const wg = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 16),
    solidMat(0x23262b, 0.85),
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.02, 12),
    solidMat(0xdce2e8, 0.25, 0.72),
  );
  rim.rotation.z = Math.PI / 2;

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.04, 8),
    solidMat(0x3a4048, 0.4, 0.5),
  );
  cap.rotation.z = Math.PI / 2;

  wg.add(tire, rim, cap);
  return wg;
}

export function buildStyledVehicle(kind: VehicleKind, withRider = false): VehicleBuildResult {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const wheels: THREE.Object3D[] = [];
  const brakeLights: THREE.MeshStandardMaterial[] = [];

  const bumperMat = solidMat(0x2a2e35, 0.65, 0.15);
  const grilleMat = solidMat(0x1b1e23, 0.5, 0.35);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xaad8e6,
    roughness: 0.12,
    metalness: 0.2,
    transparent: true,
    opacity: 0.78,
  });
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8df,
    emissive: 0xffe49c,
    emissiveIntensity: 1.1,
    roughness: 0.2,
  });
  const makeBrakeMat = () =>
    new THREE.MeshStandardMaterial({
      color: 0xd63226,
      emissive: 0xff2b1c,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });

  // Ground soft shadow under vehicle
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(kind === "scooter_red" ? 0.75 : 1.85, kind === "scooter_red" ? 1.5 : 3.2),
    new THREE.MeshBasicMaterial({ color: 0x1e1812, transparent: true, opacity: 0.22, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);

  if (kind === "scooter_red") {
    const wheelRadius = 0.22;
    const red = solidMat(0xe25845, 0.42, 0.12);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 1.32), red);
    frame.position.set(0, 0.4, 0);
    frame.castShadow = true;

    const frontShield = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.24), red);
    frontShield.position.set(0, 0.64, 0.48);
    frontShield.rotation.x = -0.2;
    frontShield.castShadow = true;

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.58), solidMat(0x4b3121, 0.72));
    seat.position.set(0, 0.64, -0.14);

    const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.56, 8), solidMat(0xcfd5dc, 0.3, 0.7));
    handleBar.rotation.z = Math.PI / 2;
    handleBar.position.set(0, 0.94, 0.46);

    const hLight = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), headLightMat);
    hLight.position.set(0, 0.8, 0.62);

    const bMat = makeBrakeMat();
    brakeLights.push(bMat);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.06), bMat);
    tail.position.set(0, 0.52, -0.68);

    // Delivery pizza/parcel box on back rack
    const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.42), solidMat(0xf2ba49, 0.45));
    parcel.position.set(0, 0.76, -0.48);
    parcel.castShadow = true;

    body.add(frame, frontShield, seat, handleBar, hLight, tail, parcel);
    if (withRider) {
      const rider = new THREE.Group();
      const jeans = solidMat(0x284e58, 0.72);
      const jacket = solidMat(0xf07a5b, 0.52);
      const skin = solidMat(0xe5b899, 0.6);
      const helmetMat = solidMat(0x1f4b4f, 0.28, 0.15);
      const visorMat = solidMat(0x1b262c, 0.15, 0.35);

      const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.24), jeans);
      pelvis.position.set(0, 0.74, -0.1);
      for (const sx of [-0.14, 0.14]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.42, 0.12), jeans);
        leg.position.set(sx, 0.56, 0.06);
        leg.rotation.x = -0.38;
        rider.add(leg);
      }
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.22), jacket);
      torso.position.set(0, 0.99, -0.05);
      torso.rotation.x = 0.22;
      torso.castShadow = true;

      for (const sx of [-0.19, 0.19]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.42), jacket);
        arm.position.set(sx, 1.0, 0.18);
        arm.rotation.x = 0.26;
        rider.add(arm);
      }
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), skin);
      head.position.set(0, 1.28, 0.02);
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.165, 12, 12), helmetMat);
      helmet.position.set(0, 1.31, 0.01);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.08), visorMat);
      visor.position.set(0, 1.29, 0.14);

      rider.add(pelvis, torso, head, helmet, visor);
      body.add(rider);
    }
    for (const wz of [-0.46, 0.46]) {
      const w = makeWheel(wheelRadius, 0.14);
      w.position.set(0, wheelRadius, wz);
      root.add(w);
      wheels.push(w);
    }
    return { root, body, wheels, brakeLights, wheelRadius };
  }

  const wheelRadius = 0.29;
  const isVan = kind === "van_mint" || kind === "van_tan";
  const paintHex =
    kind === "van_mint"
      ? 0x7bc4b5
      : kind === "van_tan"
        ? 0xdcae7b
        : kind === "sedan_teal"
          ? 0x3b7b85
          : 0xef8c7e;
  const paint = solidMat(paintHex, 0.4, 0.14);

  if (isVan) {
    // Detailed Delivery Van with sloped nose, cargo body, roof rack, bumpers & lights
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(1.56, 1.18, 2.35), paint);
    cargo.position.set(0, 0.86, -0.35);
    cargo.castShadow = true;
    cargo.receiveShadow = true;

    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.92, 0.96), paint);
    cab.position.set(0, 0.73, 1.12);
    cab.castShadow = true;

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.46, 0.6), paint);
    hood.position.set(0, 0.52, 1.42);
    hood.rotation.x = 0.12;
    hood.castShadow = true;

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.1, 2.2), solidMat(0xf8f1e4, 0.55));
    roof.position.set(0, 1.48, -0.35);

    // Windshield + side cabin windows
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.48, 0.08), glassMat);
    windshield.position.set(0, 1.02, 1.46);
    windshield.rotation.x = -0.28;

    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.42, 0.65), glassMat);
    sideWin.position.set(0, 1.0, 1.05);

    // Bumpers & front grille
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.16, 0.14), bumperMat);
    fBumper.position.set(0, 0.28, 1.72);
    const rBumper = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.16, 0.14), bumperMat);
    rBumper.position.set(0, 0.28, -1.55);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.2, 0.06), grilleMat);
    grille.position.set(0, 0.48, 1.72);

    body.add(cargo, cab, hood, roof, windshield, sideWin, fBumper, rBumper, grille);

    // Wing mirrors
    for (const sx of [-0.84, 0.84]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.1), bumperMat);
      mirror.position.set(sx, 0.94, 1.32);
      body.add(mirror);
    }

    // Headlights & Tail-lights
    for (const lx of [-0.54, 0.54]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.06), headLightMat);
      hl.position.set(lx, 0.5, 1.72);
      const bMat = makeBrakeMat();
      brakeLights.push(bMat);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.06), bMat);
      tl.position.set(lx, 0.56, -1.54);
      body.add(hl, tl);
    }
  } else {
    // Detailed Compact Hatchback / Sedan with sculpted hood, sloped windshield, mirrors & lights
    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.58, 2.85), paint);
    lowerBody.position.set(0, 0.52, 0);
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.54, kind === "sedan_teal" ? 1.5 : 1.35), paint);
    cabin.position.set(0, 1.03, -0.15);
    cabin.castShadow = true;

    const glassWrap = new THREE.Mesh(
      new THREE.BoxGeometry(1.31, 0.4, kind === "sedan_teal" ? 1.42 : 1.28),
      glassMat,
    );
    glassWrap.position.set(0, 1.02, -0.15);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.46, 0.08), glassMat);
    windshield.position.set(0, 0.98, 0.58);
    windshield.rotation.x = -0.52;

    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.42, 0.08), glassMat);
    rearGlass.position.set(0, 0.98, -0.88);
    rearGlass.rotation.x = 0.52;

    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 0.12), bumperMat);
    fBumper.position.set(0, 0.28, 1.44);
    const rBumper = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 0.12), bumperMat);
    rBumper.position.set(0, 0.28, -1.44);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.06), grilleMat);
    grille.position.set(0, 0.45, 1.43);

    body.add(lowerBody, cabin, glassWrap, windshield, rearGlass, fBumper, rBumper, grille);

    for (const sx of [-0.78, 0.78]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.09), paint);
      mirror.position.set(sx, 0.84, 0.46);
      body.add(mirror);
    }

    for (const lx of [-0.52, 0.52]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.06), headLightMat);
      hl.position.set(lx, 0.52, 1.43);
      const bMat = makeBrakeMat();
      brakeLights.push(bMat);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.06), bMat);
      tl.position.set(lx, 0.54, -1.43);
      body.add(hl, tl);
    }
  }

  for (const [wx, wz] of [
    [-0.76, -0.92],
    [0.76, -0.92],
    [-0.76, 0.96],
    [0.76, 0.96],
  ]) {
    const w = makeWheel(wheelRadius, 0.2);
    w.position.set(wx, wheelRadius, wz);
    root.add(w);
    wheels.push(w);
  }

  return { root, body, wheels, brakeLights, wheelRadius };
}

/**
 * Arched Sandstone Cafe Colonnade + String Lights + Rattan Seating for Image 2's Main Menu Alley!
 */
export function buildCafeAlleySet(): THREE.Group {
  const grp = new THREE.Group();
  const sand = stuccoMat("#efd7b8");
  const darkSand = stuccoMat("#d9b48f");
  const wood = solidMat(0x7c4e32, 0.75);
  const glow = warmGlowMat(0xffdf9e, 0.75);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xffc864,
    emissiveIntensity: 1.6,
    roughness: 0.15,
  });

  // Left-side arched cafe colonnade (from viewer looking +Z down X=-29.5, Left = +X side at X=-25.5)
  const leftCafe = new THREE.Group();
  leftCafe.position.set(5.4, 0, 0);

  // Back wall behind arcade
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(3.8, 6.8, 15.0), sand);
  backWall.position.set(1.9, 3.4, 0);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  leftCafe.add(backWall);

  // Warm illuminated cafe interior counter inside the arcade
  const innerGlow = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.8, 12.6), glow);
  innerGlow.position.set(0.1, 1.6, 0);
  leftCafe.add(innerGlow);

  // Arched pillars facing the cobblestone alley (-X)
  for (let z = -6.0; z <= 6.0; z += 4.0) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, 3.4, 0.65), darkSand);
    pillar.position.set(-1.35, 1.7, z);
    pillar.castShadow = true;
    leftCafe.add(pillar);
  }

  // Upper facade + burlap awning above arches
  const upperFront = new THREE.Mesh(new THREE.BoxGeometry(0.7, 3.4, 15.0), sand);
  upperFront.position.set(-1.35, 5.1, 0);
  upperFront.castShadow = true;
  leftCafe.add(upperFront);

  const burlapAwning = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.12, 13.5),
    awningMat("burlap"),
  );
  burlapAwning.position.set(-2.15, 3.55, 0);
  burlapAwning.rotation.z = 0.28;
  burlapAwning.castShadow = true;
  leftCafe.add(burlapAwning);

  // Hanging string light bulbs under the arches & across the alley!
  for (let z = -5.5; z <= 5.5; z += 1.1) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), bulbMat);
    const sag = Math.sin(((z + 6) / 12) * Math.PI * 3) * 0.22;
    bulb.position.set(-1.55, 3.15 - Math.abs(sag), z);
    leftCafe.add(bulb);
  }

  // Rattan cafe seating & potted plants on the left terrace
  addCafeTableSet(leftCafe, -2.5, 0.05, -2.8);
  addCafeTableSet(leftCafe, -2.5, 0.05, 1.8);
  addPottedPlant(leftCafe, -2.1, 0.05, -5.2, 1.1);
  addPottedPlant(leftCafe, -2.1, 0.05, 4.8, 1.05);

  const warmCafeLight = new THREE.PointLight(0xffcb78, 5.5, 14, 1.4);
  warmCafeLight.position.set(-1.8, 2.8, 0);
  leftCafe.add(warmCafeLight);

  grp.add(leftCafe);

  // Right-side sandstone house with arched wooden door, balcony & burlap awning (at X = -5.4)
  const rightWall = new THREE.Group();
  rightWall.position.set(-5.4, 0, 0);

  const rBody = new THREE.Mesh(new THREE.BoxGeometry(4.2, 7.2, 15.0), sand);
  rBody.position.set(-1.5, 3.6, 0);
  rBody.castShadow = true;
  rBody.receiveShadow = true;
  rightWall.add(rBody);

  // Wooden door + burlap awning + upper balcony
  const rDoor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.4, 1.45), wood);
  rDoor.position.set(0.62, 1.25, -0.5);
  rightWall.add(rDoor);

  const rAwning = new THREE.Mesh(
    new THREE.BoxGeometry(1.65, 0.12, 4.2),
    awningMat("burlap"),
  );
  rAwning.position.set(1.3, 3.25, -0.5);
  rAwning.rotation.z = -0.28;
  rAwning.castShadow = true;
  rightWall.add(rAwning);

  const rBalcony = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 2.8), wood);
  rBalcony.position.set(1.05, 4.45, -0.5);
  rBalcony.castShadow = true;
  const rRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 2.8), wood);
  rRail.position.set(1.55, 4.85, -0.5);
  rightWall.add(rBalcony, rRail);

  addPottedPlant(rightWall, 1.2, 0.05, -3.5, 1.25);
  addPottedPlant(rightWall, 1.35, 0.05, 2.4, 1.15);
  addCafeTableSet(rightWall, 1.65, 0.05, 4.2);

  grp.add(rightWall);

  // Overhead festive string lights draped across the cobblestone lane!
  for (const sz of [-4.2, 0.6, 4.8]) {
    for (let i = -4; i <= 4; i++) {
      const lx = i * 0.85;
      const ly = 4.65 - (1 - (i * i) / 16) * 0.55;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), bulbMat);
      b.position.set(lx, ly, sz);
      grp.add(b);
    }
  }

  return grp;
}

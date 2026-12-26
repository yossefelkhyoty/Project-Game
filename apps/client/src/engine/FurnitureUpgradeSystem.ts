import * as THREE from "three";
import {
  getFurnitureTierSlotCount,
  getFurnitureTierSpec,
  getNextFurnitureTierSpec,
  isUpgradeableFurnitureKind,
  normalizeFurnitureTier,
  type FurnitureTier,
} from "@mashro3/shared";
import type { FurnitureKind, PlacedFurnitureRecord } from "@mashro3/shared/types";

/**
 * 3D Clay Visual Builders for Tier 1 -> Tier 2 -> Tier 3 Furniture Progression,
 * matching the 3 cozy turnaround reference sheets (Shelves, Fridges, Produce Stands).
 */

export function buildShelfTierMesh(target: THREE.Group, tier: FurnitureTier) {
  const labelStripMat = new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.4 });

  if (tier === 1) {
    // Tier 1: Compact Wood & Terracotta 3-Tier Shelf (1.71 × 0.96 × 1.65)
    const oakMat = new THREE.MeshStandardMaterial({ color: 0xd8aa74, roughness: 0.68 });
    const oakDarkMat = new THREE.MeshStandardMaterial({ color: 0xb4804c, roughness: 0.72 });
    const terraMat = new THREE.MeshStandardMaterial({ color: 0xc4623f, roughness: 0.62 });

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.71, 0.16, 0.94), terraMat);
    plinth.position.y = 0.08;
    plinth.castShadow = true;
    plinth.receiveShadow = true;

    const backBoard = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.46, 0.1), oakDarkMat);
    backBoard.position.set(0, 0.88, -0.32);
    backBoard.castShadow = true;
    target.add(plinth, backBoard);

    for (const px of [-0.79, 0.79]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.54, 0.24), oakMat);
      post.position.set(px, 0.85, -0.18);
      post.castShadow = true;
      target.add(post);
    }

    for (const sy of [0.22, 0.64, 1.06]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 0.78), oakMat);
      plank.position.set(0, sy, 0.04);
      plank.castShadow = true;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.042, 0.015), terraMat);
      strip.position.set(0, sy - 0.004, 0.435);
      target.add(plank, strip);
    }
    return;
  }

  if (tier === 2) {
    // Tier 2: Medium Mint & Cream 4-Tier Gondola (2.18 × 1.0 × 1.85)
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xf4ead6, roughness: 0.5 });
    const mintMat = new THREE.MeshStandardMaterial({ color: 0x85cbbd, roughness: 0.46 });
    const mintDarkMat = new THREE.MeshStandardMaterial({ color: 0x5ca798, roughness: 0.5 });

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.16, 1.0), mintDarkMat);
    plinth.position.y = 0.08;
    plinth.castShadow = true;
    plinth.receiveShadow = true;

    const spine = new THREE.Mesh(new THREE.BoxGeometry(2.04, 1.62, 0.11), mintMat);
    spine.position.y = 0.96;
    spine.castShadow = true;

    const topCap = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.1, 0.2), creamMat);
    topCap.position.y = 1.78;
    target.add(plinth, spine, topCap);

    for (const px of [-1.02, 1.02]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.68, 0.3), mintMat);
      pillar.position.set(px, 0.94, 0);
      pillar.castShadow = true;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 12), creamMat);
      crown.rotation.z = Math.PI / 2;
      crown.position.set(px, 1.74, 0);
      target.add(pillar, crown);
    }

    for (const sy of [0.2, 0.56, 0.92, 1.28]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.055, 0.9), mintMat);
      plank.position.y = sy;
      plank.castShadow = true;
      target.add(plank);
      for (const sz of [0.455, -0.455]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.04, 0.015), labelStripMat);
        strip.position.set(0, sy - 0.004, sz);
        target.add(strip);
      }
    }
    return;
  }

  // Tier 3: Large Double-Wide Deep Teal & Gold LED 5-Tier Gondola (2.68 × 1.08 × 2.15)
  const deepTealMat = new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.44 });
  const mintMat = new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.46 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe8b04b, roughness: 0.34, metalness: 0.18 });
  const ledGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff4cc,
    emissive: 0xffd578,
    emissiveIntensity: 0.95,
    roughness: 0.25,
  });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.16, 1.08), deepTealMat);
  plinth.position.y = 0.08;
  plinth.castShadow = true;
  plinth.receiveShadow = true;

  const spine = new THREE.Mesh(new THREE.BoxGeometry(2.54, 1.78, 0.12), deepTealMat);
  spine.position.y = 1.02;
  spine.castShadow = true;
  target.add(plinth, spine);

  for (const px of [-1.26, 0, 1.26]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(px === 0 ? 0.08 : 0.13, 1.84, 0.24), mintMat);
    post.position.set(px, 1.04, 0);
    post.castShadow = true;
    target.add(post);
  }

  for (const sy of [0.18, 0.5, 0.82, 1.14, 1.46]) {
    const tierPlank = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.055, 0.98), mintMat);
    tierPlank.position.y = sy;
    tierPlank.castShadow = true;
    target.add(tierPlank);
    for (const sz of [0.495, -0.495]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.04, 0.014), labelStripMat);
      strip.position.set(0, sy - 0.004, sz);
      target.add(strip);
    }
  }

  // Warm Mustard Gold Top Canopy + Luminous LED Trim
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.16, 1.18), goldMat);
  canopy.position.y = 2.02;
  canopy.castShadow = true;
  target.add(canopy);
  for (const lz of [0.595, -0.595]) {
    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.075, 0.025), ledGlowMat);
    ledStrip.position.set(0, 2.02, lz);
    target.add(ledStrip);
  }
}

export function buildFridgeTierMesh(target: THREE.Group, tier: FurnitureTier) {
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd9e3e6, roughness: 0.24, metalness: 0.75 });
  const interiorGlowMat = new THREE.MeshStandardMaterial({
    color: 0xe6fbff,
    emissive: 0xaef1ff,
    emissiveIntensity: 0.42,
    roughness: 0.3,
  });

  const width = tier === 1 ? 1.18 : tier === 2 ? 1.66 : 2.38;
  const depth = tier === 1 ? 0.84 : tier === 2 ? 0.86 : 0.9;
  const height = tier === 1 ? 1.94 : tier === 2 ? 2.04 : 2.16;

  const bodyMat =
    tier === 1
      ? new THREE.MeshStandardMaterial({ color: 0xf6f0e3, roughness: 0.34 })
      : tier === 2
        ? new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.4 })
        : new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.38 });

  const accentMat =
    tier === 1
      ? new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.42 })
      : tier === 2
        ? new THREE.MeshStandardMaterial({ color: 0xf07a5b, roughness: 0.44 })
        : new THREE.MeshStandardMaterial({ color: 0xf07a5b, roughness: 0.42 });

  const trimMat =
    tier === 3
      ? new THREE.MeshStandardMaterial({ color: 0xe8b04b, roughness: 0.32, metalness: 0.25 })
      : accentMat;

  const handleMat = tier === 3 ? trimMat : tier === 2 ? accentMat : chromeMat;

  // Plinth & outer shell
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, depth), tier === 3 ? bodyMat : accentMat);
  plinth.position.y = 0.07;
  const backPanel = new THREE.Mesh(new THREE.BoxGeometry(width - 0.04, height - 0.14, 0.1), bodyMat);
  backPanel.position.set(0, height * 0.5, -depth * 0.5 + 0.06);
  backPanel.castShadow = true;

  const coolBackWall = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.2, height - 0.52), interiorGlowMat);
  coolBackWall.position.set(0, height * 0.5 - 0.04, -depth * 0.5 + 0.12);

  for (const sx of [-(width * 0.5 - 0.055), width * 0.5 - 0.055]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.1, height - 0.1, depth - 0.02), bodyMat);
    side.position.set(sx, height * 0.5, 0);
    side.castShadow = true;
    target.add(side);
  }

  const topHeader = new THREE.Mesh(new THREE.BoxGeometry(width, 0.24, depth), trimMat);
  topHeader.position.set(0, height - 0.12, 0);
  const lightbox = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.22, 0.14, 0.03),
    new THREE.MeshStandardMaterial({
      color: 0xfff8e2,
      emissive: tier === 3 ? 0xffdb78 : 0xbcf7eb,
      emissiveIntensity: 0.85,
    }),
  );
  lightbox.position.set(0, height - 0.12, depth * 0.5 + 0.005);

  if (tier === 3) {
    const goldBand = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, 0.05, depth + 0.03), trimMat);
    goldBand.position.set(0, 0.16, 0);
    target.add(goldBand);
  }

  // 4 chilled wire grates
  for (const sy of [0.22, 0.58, 0.94, 1.3]) {
    const grate = new THREE.Mesh(new THREE.BoxGeometry(width - 0.22, 0.035, depth - 0.2), chromeMat);
    grate.position.set(0, sy, -0.02);
    target.add(grate);
  }

  // Doors: Tier 1 = 1 door, Tier 2 = 2 doors, Tier 3 = 3 panoramic doors
  const doorCount = tier;
  const doorSpan = (width - 0.22) / doorCount;
  const frontZ = depth * 0.5 - 0.03;

  for (let d = 0; d < doorCount; d++) {
    const dx = -((width - 0.22) * 0.5) + doorSpan * (d + 0.5);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(doorSpan - 0.07, height - 0.44, 0.02),
      new THREE.MeshStandardMaterial({
        color: 0xd9f6fb,
        emissive: 0x8de3ef,
        emissiveIntensity: 0.16,
        transparent: true,
        opacity: 0.24,
        roughness: 0.08,
        depthWrite: false,
      }),
    );
    glass.position.set(dx, height * 0.5 - 0.04, frontZ);
    glass.renderOrder = 20;

    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(doorSpan - 0.02, 0.05, 0.05), accentMat);
    frameTop.position.set(dx, height - 0.26, frontZ);
    const frameBot = frameTop.clone();
    frameBot.position.set(dx, 0.2, frontZ);

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 8), handleMat);
    handle.position.set(dx + (d === doorCount - 1 && doorCount > 1 ? -doorSpan * 0.34 : doorSpan * 0.34), height * 0.48, frontZ + 0.04);
    target.add(glass, frameTop, frameBot, handle);
  }

  target.add(plinth, backPanel, coolBackWall, topHeader, lightbox);
}

export function buildProduceStandTierMesh(target: THREE.Group, tier: FurnitureTier) {
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xc8955c, roughness: 0.72 });
  const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x9b6b3e, roughness: 0.78 });
  const terraMat = new THREE.MeshStandardMaterial({ color: 0xc4623f, roughness: 0.65 });
  const mintMat = new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.48 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf6eedf, roughness: 0.52 });
  const wickerMat = new THREE.MeshStandardMaterial({ color: 0xb98249, roughness: 0.85 });

  if (tier === 1) {
    // Tier 1: Small 2-Basket Wooden Crate (1.24 × 0.84 × 0.95)
    for (const sx of [-0.56, 0.56]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.66, 0.76), woodDarkMat);
      leg.position.set(sx, 0.33, 0);
      leg.castShadow = true;
      target.add(leg);
    }
    const baseTray = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.07, 0.76), woodMat);
    baseTray.position.y = 0.32;
    const frontSlats = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.34, 0.06), woodMat);
    frontSlats.position.set(0, 0.42, 0.37);
    const backSlats = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.52, 0.06), woodMat);
    backSlats.position.set(0, 0.52, -0.37);
    target.add(baseTray, frontSlats, backSlats);

    for (const bx of [-0.28, 0.28]) {
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.18, 12), wickerMat);
      basket.position.set(bx, 0.45, 0.02);
      basket.castShadow = true;
      target.add(basket);
      const col = bx < 0 ? 0xd93c2f : 0xf08524;
      for (let i = 0; i < 4; i += 1) {
        const fruit = new THREE.Mesh(
          new THREE.SphereGeometry(0.062, 10, 8),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.44 }),
        );
        fruit.position.set(bx + ((i % 2) - 0.5) * 0.12, 0.53, 0.02 + (Math.floor(i / 2) - 0.5) * 0.1);
        target.add(fruit);
      }
    }
    return;
  }

  if (tier === 2) {
    // Tier 2: Medium 2-Tier Terracotta Rack with Weighing Scale (1.64 × 0.96 × 1.48)
    for (const sx of [-0.74, 0.74]) {
      const backPost = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.38, 0.1), terraMat);
      backPost.position.set(sx, 0.69, -0.36);
      backPost.castShadow = true;
      const frontLeg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.12, 0.1), terraMat);
      frontLeg.position.set(sx, 0.52, 0.12);
      frontLeg.rotation.x = 0.3;
      target.add(backPost, frontLeg);
    }
    const signBar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.22, 0.06), terraMat);
    signBar.position.set(0, 1.36, -0.35);
    target.add(signBar);

    const tiers = [
      { y: 0.4, z: 0.22 },
      { y: 0.86, z: -0.14 },
    ];
    const produceColors = [0xd93c2f, 0xf08524, 0x62a844, 0xf2cc3d, 0xe54b38, 0x7cb844];
    let pIdx = 0;
    for (const t of tiers) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.055, 0.44), woodMat);
      plank.position.set(0, t.y, t.z);
      plank.rotation.x = 0.22;
      target.add(plank);
      for (const cx of [-0.46, 0, 0.46]) {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.36), woodDarkMat);
        crate.position.set(cx, t.y + 0.07, t.z);
        crate.rotation.x = 0.22;
        crate.castShadow = true;
        target.add(crate);
        const col = produceColors[pIdx % produceColors.length];
        pIdx += 1;
        for (let k = 0; k < 3; k += 1) {
          const fruit = new THREE.Mesh(
            new THREE.SphereGeometry(0.058, 10, 8),
            new THREE.MeshStandardMaterial({ color: col, roughness: 0.44 }),
          );
          fruit.position.set(cx + (k - 1) * 0.1, t.y + 0.16, t.z + 0.02);
          target.add(fruit);
        }
      }
    }

    // Analog weighing scale on top right corner
    const scaleBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.24), creamMat);
    scaleBase.position.set(0.54, 1.24, -0.22);
    const scaleBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.06, 12), new THREE.MeshStandardMaterial({ color: 0xcbd5da, metalness: 0.6 }));
    scaleBowl.position.set(0.54, 1.36, -0.22);
    target.add(scaleBase, scaleBowl);
    return;
  }

  // Tier 3: Large L-Shaped Wood & Mint Market Island with Striped Canopy & Digital Scale (2.36 × 1.38 × 2.24)
  const mainBase = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.72, 0.82), woodMat);
  mainBase.position.set(0, 0.36, -0.22);
  mainBase.castShadow = true;
  const mainTop = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.07, 0.9), woodDarkMat);
  mainTop.position.set(0, 0.74, -0.22);

  // Front L-return wing
  const wingBase = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.72, 0.56), woodMat);
  wingBase.position.set(-0.68, 0.36, 0.42);
  wingBase.castShadow = true;
  const wingTop = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.07, 0.62), woodDarkMat);
  wingTop.position.set(-0.68, 0.74, 0.42);
  target.add(mainBase, mainTop, wingBase, wingTop);

  // Mint inset trim panels
  for (const px of [-0.74, 0, 0.74]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.85), mintMat);
    panel.position.set(px, 0.36, -0.22);
    target.add(panel);
  }
  const wingPanel = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.44, 0.42), mintMat);
  wingPanel.position.set(-0.68, 0.36, 0.42);
  target.add(wingPanel);

  // 4 Wooden Baskets along main counter filled with apples, oranges, bananas, lettuce
  const mainCols = [0xd93c2f, 0xf08524, 0xf2cc3d, 0x62a844];
  [-0.82, -0.28, 0.28, 0.82].forEach((bx, idx) => {
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.16, 12), wickerMat);
    basket.position.set(bx, 0.86, -0.2);
    target.add(basket);
    const col = mainCols[idx % mainCols.length];
    for (let k = 0; k < 4; k += 1) {
      const fruit = new THREE.Mesh(
        new THREE.SphereGeometry(0.06, 10, 8),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.42 }),
      );
      fruit.position.set(bx + ((k % 2) - 0.5) * 0.12, 0.94, -0.2 + (Math.floor(k / 2) - 0.5) * 0.1);
      target.add(fruit);
    }
  });

  // Striped Mint & Cream Overhead Market Canopy
  for (const px of [-1.06, 1.06]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.48, 10), woodDarkMat);
    pole.position.set(px, 1.48, -0.58);
    target.add(pole);
  }
  const awning = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.12, 0.82), mintMat);
  awning.position.set(0, 2.18, -0.28);
  awning.rotation.x = 0.22;
  const awningTrim = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.3), creamMat);
  awningTrim.position.set(0, 2.13, -0.02);
  awningTrim.rotation.x = 0.22;
  target.add(awning, awningTrim);

  // Digital Weighing Scale on the L-wing counter with glowing teal screen
  const scaleFoot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.32), creamMat);
  scaleFoot.position.set(-0.68, 0.81, 0.46);
  const scalePost = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.32, 0.05), creamMat);
  scalePost.position.set(-0.68, 0.99, 0.33);
  const scaleDisplay = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.06), new THREE.MeshStandardMaterial({ color: 0x1f4b4f }));
  scaleDisplay.position.set(-0.68, 1.15, 0.34);
  const scaleGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.08, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x7fbfb0, emissive: 0x7fbfb0, emissiveIntensity: 0.65 }),
  );
  scaleGlow.position.set(-0.68, 1.15, 0.37);
  target.add(scaleFoot, scalePost, scaleDisplay, scaleGlow);

  // Canopy posts + Striped Mint & Cream Awning
  for (const cx of [-1.06, 1.06]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.48, 0.09), woodDarkMat);
    post.position.set(cx, 1.48, -0.58);
    post.castShadow = true;
    target.add(post);
  }
  const stripeW = 2.38 / 7;
  for (let s = 0; s < 7; s++) {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(stripeW, 0.08, 1.02),
      s % 2 === 0 ? mintMat : creamMat,
    );
    stripe.position.set(-1.19 + stripeW * (s + 0.5), 2.12, -0.18);
    stripe.rotation.x = 0.24;
    stripe.castShadow = true;
    target.add(stripe);
  }
}

export interface ProductAnchorSpec {
  plankTopYs: number[];
  bayCentersX: number[];
  stepX: number;
  frontZ: number;
  backRowOffsetZ: number;
}

export function getFurnitureTierProductAnchorParams(
  kind: FurnitureKind | string,
  tierRaw?: number,
): ProductAnchorSpec {
  const tier = normalizeFurnitureTier(tierRaw);
  if (kind === "fridge_double") {
    if (tier === 1) {
      return {
        plankTopYs: [0.238, 0.598, 0.958, 1.318],
        bayCentersX: [0],
        stepX: 0.19,
        frontZ: 0.2,
        backRowOffsetZ: 0.17,
      };
    }
    if (tier === 2) {
      return {
        plankTopYs: [0.238, 0.598, 0.958, 1.318],
        bayCentersX: [-0.38, 0.38],
        stepX: 0.18,
        frontZ: 0.22,
        backRowOffsetZ: 0.18,
      };
    }
    return {
      plankTopYs: [0.238, 0.598, 0.958, 1.318],
      bayCentersX: [-0.72, 0, 0.72],
      stepX: 0.17,
      frontZ: 0.24,
      backRowOffsetZ: 0.19,
    };
  }

  if (kind === "shelf_mint") {
    if (tier === 1) {
      return {
        plankTopYs: [0.672, 1.092],
        bayCentersX: [-0.36, 0.36],
        stepX: 0.195,
        frontZ: 0.28,
        backRowOffsetZ: 0.14,
      };
    }
    if (tier === 2) {
      return {
        plankTopYs: [0.2295, 0.5895, 0.9495, 1.3095],
        bayCentersX: [-0.5, 0.5],
        stepX: 0.23,
        frontZ: 0.31,
        backRowOffsetZ: 0.15,
      };
    }
    return {
      plankTopYs: [0.5295, 0.8495, 1.1695, 1.4895],
      bayCentersX: [-0.82, 0, 0.82],
      stepX: 0.21,
      frontZ: 0.34,
      backRowOffsetZ: 0.16,
    };
  }

  // Fallback for specialty counters & produce
  return {
    plankTopYs: [0.2295, 0.5895, 0.9495, 1.3095],
    bayCentersX: [-0.37, 0.37],
    stepX: 0.205,
    frontZ: 0.3,
    backRowOffsetZ: 0.15,
  };
}

export function renderBuildModeUpgradeCard(opts: {
  furniture: PlacedFurnitureRecord | null;
  cash: number;
  shopLevel: number;
}): string {
  const f = opts.furniture;
  if (!f) return "";
  const upgradeable = isUpgradeableFurnitureKind(f.kind);
  const curTier = normalizeFurnitureTier(f.tier);
  const curSpec = getFurnitureTierSpec(f.kind, curTier);
  const nextSpec = getNextFurnitureTierSpec(f.kind, curTier);

  const kindLabelMap: Record<string, string> = {
    shelf_mint: "🗄️ رف البضاعة",
    fridge_double: "🧊 ثلاجة العرض",
    stand_produce: "🥬 ستاند الخضار",
    counter_coral: "🧾 كاونتر الكاشير",
    storage_rack: "📦 ستاند المخزن",
  };
  const unitTitle = curSpec?.titleAr || kindLabelMap[f.kind] || "قطعة أثاث";
  const canAfford = nextSpec ? opts.cash >= nextSpec.upgradeCost : false;
  const levelMet = nextSpec ? opts.shopLevel >= nextSpec.requiredShopLevel : false;
  const canUpgrade = Boolean(nextSpec && canAfford && levelMet);
  const addedSlots = curSpec && nextSpec ? Math.max(0, nextSpec.slotCount - curSpec.slotCount) : 0;

  return `
    <div id="build-upgrade-card" class="clay-card interactive" style="position:fixed; left:16px; bottom:94px; z-index:48; width:min(335px, 92vw); direction:rtl; background:rgba(255,249,238,0.97); border:3px solid #E8B04B; border-radius:22px; padding:12px 14px; box-shadow:0 18px 40px rgba(24,42,44,0.28);">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:8px;">
        <div>
          <div style="font-size:10.5px; font-weight:900; color:#C4623F;">✨ ترقية وتطوير الأثاث</div>
          <h4 style="margin:2px 0 0; font-size:14.5px; font-weight:900; color:#1F4B4F;">${unitTitle}</h4>
        </div>
        <button type="button" id="btn-close-upgrade-card" class="clay-btn btn-ghost" style="padding:3px 9px; font-size:11px;">✕</button>
      </div>

      ${
        !upgradeable
          ? `<div style="font-size:11.5px; font-weight:700; color:#5a7577; background:#F4E7CF; border-radius:12px; padding:8px 10px;">
               هذه القطعة جاهزة بالكامل — يمكنك تدويرها أو تحريكها بالماوس بحرية.
             </div>`
          : nextSpec && curSpec
            ? `
              <div style="background:#F4E7CF; border-radius:14px; padding:9px 10px; display:flex; flex-direction:column; gap:6px; margin-bottom:9px; border:1.5px solid rgba(31,75,79,0.12);">
                <div style="display:flex; justify-content:space-between; align-items:center; font-size:12px; font-weight:900; color:#1F4B4F;">
                  <span>المستوى ${curSpec.tier} ⬅ <span style="color:#C4623F;">المستوى ${nextSpec.tier}</span></span>
                  <span class="badge" style="background:#FFF8E3; color:#8a5209;">${nextSpec.visualBadgeAr}</span>
                </div>
                <div style="font-size:12px; font-weight:800; color:#1F4B4F;">
                  🧩 خانات المنتجات: <b>${curSpec.slotCount} أصناف</b> ⬅ <b style="color:#1d7a4a;">${nextSpec.slotCount} أصناف</b>
                </div>
                <div style="font-size:11.5px; font-weight:900; color:#C4623F;">
                  +${addedSlots} خانات جديدة لمنتجات مختلفة!
                </div>
                ${
                  nextSpec.starBonusPct > 0
                    ? `<div style="font-size:11.5px; font-weight:900; color:#8a5209;">🌟 مكافأة فخامة: +${nextSpec.starBonusPct}% لتقييم المحل وإضاءة LED ذهبية!</div>`
                    : `<div style="font-size:11px; font-weight:700; color:#4b6769;">${nextSpec.descAr}</div>`
                }
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-top:2px;">
                  <span class="badge" style="background:${canAfford ? "#e3f6ec" : "#ffe4e0"}; color:${canAfford ? "#17633b" : "#9c2820"}; font-size:11.5px;">
                    🪙 التكلفة: ${nextSpec.upgradeCost.toLocaleString("en-US")} ج.م
                  </span>
                  <span class="badge" style="background:${levelMet ? "#e3f6ec" : "#fff1d6"}; color:${levelMet ? "#17633b" : "#8f5d00"}; font-size:11px;">
                    👑 يتطلب مستوى ${nextSpec.requiredShopLevel}
                  </span>
                </div>
              </div>

              <button type="button" id="btn-upgrade-furniture" data-upgrade-furniture="${f.id}" class="clay-btn ${canUpgrade ? "btn-mustard" : "btn-ghost"}" style="width:100%; padding:9px 12px; font-size:13px; border:2px solid #C4623F;" ${canUpgrade ? "" : "disabled"}>
                ${
                  !levelMet
                    ? `🔒 يتطلب مستوى المحل ${nextSpec.requiredShopLevel}`
                    : !canAfford
                      ? `💸 تحتاج ${nextSpec.upgradeCost.toLocaleString("en-US")} ج.م`
                      : `⬆️ ترقية للمستوى التالي (${nextSpec.upgradeCost.toLocaleString("en-US")} ج.م)`
                }
              </button>
            `
            : `<div style="background:linear-gradient(135deg,#FFF4D6,#E8F7F2); border:2px solid #E8B04B; border-radius:14px; padding:9px 11px; font-size:12px; font-weight:900; color:#1F4B4F; text-align:center;">
                 🏆 وصلت لأعلى مستوى تطوير (المستوى 3 — ${getFurnitureTierSlotCount(f.kind, 3)} أصناف مختلفة)!
               </div>`
      }

      <div style="display:flex; gap:6px; margin-top:8px;">
        <button type="button" id="btn-card-rot-furniture" data-card-rot="${f.id}" class="clay-btn btn-mint" style="flex:1; padding:6px 8px; font-size:11.5px;">⟳ لف 90°</button>
        ${
          f.id !== "furn_counter_1"
            ? `<button type="button" id="btn-card-sell-furniture" data-card-sell="${f.id}" class="clay-btn btn-coral" style="padding:6px 10px; font-size:11.5px;">🗑️ بيع</button>`
            : ""
        }
      </div>
    </div>
  `;
}

export function renderInlineShelfUpgradeBanner(opts: {
  furniture: PlacedFurnitureRecord;
  cash: number;
  shopLevel: number;
}): string {
  const f = opts.furniture;
  if (!isUpgradeableFurnitureKind(f.kind)) return "";
  const curTier = normalizeFurnitureTier(f.tier);
  const curSpec = getFurnitureTierSpec(f.kind, curTier);
  const nextSpec = getNextFurnitureTierSpec(f.kind, curTier);
  if (!curSpec) return "";
  if (!nextSpec) {
    return `
      <div style="display:flex; align-items:center; justify-content:space-between; background:#FFF6DB; border:2px solid #E8B04B; border-radius:12px; padding:6px 10px; margin-bottom:8px; font-size:11.5px; font-weight:900; color:#6d4707;">
        <span>👑 ${curSpec.titleAr} (أعلى مستوى · ${curSpec.slotCount} أصناف مختلفة)</span>
        <span class="badge" style="background:#E8B04B; color:#2b1c04;">Lv.3 MAX</span>
      </div>
    `;
  }
  const canAfford = opts.cash >= nextSpec.upgradeCost;
  const levelMet = opts.shopLevel >= nextSpec.requiredShopLevel;
  const canUpgrade = canAfford && levelMet;
  const addedSlots = Math.max(0, nextSpec.slotCount - curSpec.slotCount);
  return `
    <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; background:#FFF8E8; border:2px solid #E8B04B; border-radius:12px; padding:6px 10px; margin-bottom:8px;">
      <div style="font-size:11.5px; font-weight:800; color:#1F4B4F;">
        <b>${curSpec.shortLabelAr}</b> ⬅ <b style="color:#C4623F;">المستوى ${nextSpec.tier}</b>
        · خانات المنتجات: <b>${curSpec.slotCount} أصناف ⬅ ${nextSpec.slotCount} أصناف</b>
        · <span style="color:#1d7a4a;">+${addedSlots} خانات جديدة!</span>
        · <span style="color:#8a5209;">يتطلب Lv.${nextSpec.requiredShopLevel}</span>
      </div>
      <button type="button" data-upgrade-furniture="${f.id}" class="clay-btn ${canUpgrade ? "btn-mustard" : "btn-ghost"}" style="padding:4px 12px; font-size:11.5px;" ${canUpgrade ? "" : "disabled"}>
        ⬆️ ترقية (${nextSpec.upgradeCost.toLocaleString("en-US")} ج.م)
      </button>
    </div>
  `;
}

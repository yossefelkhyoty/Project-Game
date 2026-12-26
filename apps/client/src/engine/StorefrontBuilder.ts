import * as THREE from "three";
import { computeStoreBuildingFootprint, type SupermarketLotId } from "@mashro3/shared";
import { addPottedPlant } from "./CityArchitecture";
import { createArabicLabelSprite } from "./FloatingLabelFactory";
import { makeClayStuccoTexture, makeSignTexture, makeStripedAwningTexture, makeSupermarketFloorTexture } from "./textures";

export interface SupermarketBuildingOpts {
  lotId?: SupermarketLotId;
  gridSize: number;
  shopName: string;
  ownerName?: string;
  shopLevel?: number;
  gridTier?: number;
  rating?: number;
  shopOpen?: boolean;
  acUnitInstalled?: boolean;
  isOwnedByMe?: boolean;
  isClaimed?: boolean;
  includePreviewInterior?: boolean;
  badgeText?: string;
  badgeIcon?: string;
  badgeBgHex?: string;
}

export interface SupermarketBuildingHandle {
  root: THREE.Group;
  roofGroup: THREE.Group;
  shellWallsGroup: THREE.Group;
  backroomGroup: THREE.Group;
  previewInteriorGroup: THREE.Group;
  signMesh: THREE.Mesh;
  openSignMesh: THREE.Mesh;
  badgeSprite: THREE.Sprite;
  outdoorAcGroup: THREE.Group;
  outdoorAcFan: THREE.Group;
  dumpsterLid: THREE.Group;
  dumpsterBody: THREE.Mesh;
  doorTrigger: THREE.Mesh;
}

/**
 * Unified 1:1 Single-Story Expandable Supermarket Architectural Prefab.
 * Used identically across `lot_A`..`lot_D` so every shop shares brick/stucco
 * cladding, panoramic semi-transparent glass windows, striped awning, parapet roof,
 * solar panels, rooftop AC, raised overhead signboard (above roof trim), and a
 * compact brick-clad rear backroom strictly inside the sidewalk curb.
 */
export function createSupermarketBuilding(opts: SupermarketBuildingOpts): SupermarketBuildingHandle {
  const fp = computeStoreBuildingFootprint(opts.gridSize);
  const bounds = fp.floorBounds;
  const width = fp.shellWidth;
  const depth = fp.shellDepth;
  const centerZ = fp.centerZ;
  const halfW = width / 2;
  const frontZ = fp.frontWallZ;
  const tier = Math.max(1, opts.gridTier ?? 1);
  const lvl = Math.max(1, opts.shopLevel ?? 1);
  const isClaimed = opts.isClaimed !== false;
  const isOpen = Boolean(opts.shopOpen);

  const root = new THREE.Group();
  const roofGroup = new THREE.Group();
  const shellWallsGroup = new THREE.Group();
  const backroomGroup = new THREE.Group();
  const previewInteriorGroup = new THREE.Group();
  root.add(roofGroup, shellWallsGroup, backroomGroup, previewInteriorGroup);

  const stuccoTex = makeClayStuccoTexture("#df966d");
  const facadeMat = new THREE.MeshStandardMaterial({ map: stuccoTex, roughness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf7e8d0, roughness: 0.65 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.4, metalness: 0.45 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff5f7,
    transparent: true,
    opacity: 0.25,
    roughness: 0.08,
    metalness: 0.1,
  });

  // 1. Exterior Perimeter Cladding split cleanly around Backroom doorway (x: 3.2..5.0)
  const sideWallGeo = new THREE.BoxGeometry(0.28, 4.25, depth);
  const leftClad = new THREE.Mesh(sideWallGeo, facadeMat);
  leftClad.position.set(bounds.minX - 0.18, 2.12, centerZ);
  leftClad.castShadow = true;
  leftClad.receiveShadow = true;

  const rightClad = new THREE.Mesh(sideWallGeo, facadeMat);
  rightClad.position.set(bounds.maxX + 0.18, 2.12, centerZ);
  rightClad.castShadow = true;
  rightClad.receiveShadow = true;

  const extBackMinX = bounds.minX - 0.32;
  const extBackMaxX = bounds.maxX + 0.32;
  const backLeftW = Math.max(0.5, 3.2 - extBackMinX);
  const backRightW = Math.max(0.5, extBackMaxX - 5.0);
  const backCladLeft = new THREE.Mesh(new THREE.BoxGeometry(backLeftW, 4.25, 0.28), facadeMat);
  backCladLeft.position.set((extBackMinX + 3.2) * 0.5, 2.12, bounds.minZ - 0.18);
  backCladLeft.castShadow = true;
  backCladLeft.receiveShadow = true;

  const backCladRight = new THREE.Mesh(new THREE.BoxGeometry(backRightW, 4.25, 0.28), facadeMat);
  backCladRight.position.set((5.0 + extBackMaxX) * 0.5, 2.12, bounds.minZ - 0.18);
  backCladRight.castShadow = true;
  backCladRight.receiveShadow = true;

  const backCladLintel = new THREE.Mesh(new THREE.BoxGeometry(1.84, 1.55, 0.28), facadeMat);
  backCladLintel.position.set(4.1, 3.48, bounds.minZ - 0.18);
  shellWallsGroup.add(leftClad, rightClad, backCladLeft, backCladRight, backCladLintel);

  // 2. Spacious Brick-Clad Rear Storage Room (zero asphalt street overlap!) + Rear Service Door
  const storW = fp.backroomWidth + 0.36;
  const storD = fp.backroomDepth;
  const storLeft = new THREE.Mesh(new THREE.BoxGeometry(0.26, 4.2, storD), facadeMat);
  storLeft.position.set(fp.backroomMinX - 0.13, 2.1, fp.backroomCenterZ);
  storLeft.castShadow = true;
  storLeft.receiveShadow = true;

  const storRight = new THREE.Mesh(new THREE.BoxGeometry(0.26, 4.2, storD), facadeMat);
  storRight.position.set(fp.backroomMaxX + 0.13, 2.1, fp.backroomCenterZ);
  storRight.castShadow = true;
  storRight.receiveShadow = true;

  const storBack = new THREE.Mesh(new THREE.BoxGeometry(storW, 4.2, 0.28), facadeMat);
  storBack.position.set(fp.backroomCenterX, 2.1, fp.backroomMinZ + 0.14);
  storBack.castShadow = true;
  storBack.receiveShadow = true;

  const storTrim = new THREE.Mesh(new THREE.BoxGeometry(storW + 0.2, 0.26, storD + 0.2), trimMat);
  storTrim.position.set(fp.backroomCenterX, 4.25, fp.backroomCenterZ);

  // Rear metal/wood delivery door on outside of storage room
  const rearDoorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.45, 0.12), darkMetal);
  rearDoorFrame.position.set(fp.backroomCenterX, 1.24, fp.backroomMinZ - 0.02);
  const rearDoorLeaf = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 2.28, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x5ea897, roughness: 0.55 }),
  );
  rearDoorLeaf.position.set(fp.backroomCenterX, 1.18, fp.backroomMinZ - 0.05);
  const rearDoorLamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.16, 0.14),
    new THREE.MeshStandardMaterial({ color: 0xffe6a6, emissive: 0xffb84d, emissiveIntensity: 0.8 }),
  );
  rearDoorLamp.position.set(fp.backroomCenterX, 2.65, fp.backroomMinZ - 0.04);
  backroomGroup.add(storLeft, storRight, storBack, storTrim, rearDoorFrame, rearDoorLeaf, rearDoorLamp);

  // 3. Panoramic Semi-Transparent Display Glass Windows flanking central open entrance
  const wingW = Math.max(2.6, halfW - 2.35);
  const leftWin = new THREE.Mesh(new THREE.BoxGeometry(wingW, 3.2, 0.08), glassMat);
  leftWin.position.set(-(2.2 + wingW / 2), 1.9, frontZ);
  const rightWin = new THREE.Mesh(new THREE.BoxGeometry(wingW, 3.2, 0.08), glassMat);
  rightWin.position.set(2.2 + wingW / 2, 1.9, frontZ);
  root.add(leftWin, rightWin);

  for (const px of [-halfW + 0.15, -2.2, 2.2, halfW - 0.15]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.2, 0.45), darkMetal);
    pillar.position.set(px, 2.1, frontZ);
    pillar.castShadow = true;
    root.add(pillar);
  }

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(width, 0.9, 0.5), darkMetal);
  lintel.position.set(0, 3.9, frontZ + 0.1);
  lintel.castShadow = true;
  root.add(lintel);

  const awningMat = new THREE.MeshStandardMaterial({
    map: makeStripedAwningTexture("#e56d50", "#fbf0dd", Math.max(12, Math.round(width))),
    roughness: 0.72,
  });
  const awning = new THREE.Mesh(new THREE.BoxGeometry(width - 0.1, 0.18, 2.1), awningMat);
  awning.position.set(0, 3.45, frontZ + 1.05);
  awning.rotation.x = 0.22;
  awning.castShadow = true;
  root.add(awning);

  // 4. Flat Single-Story Commercial Roof + Parapet + Solar Panels + Rooftop AC
  const roofDeck = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 0.3, depth + 0.5), trimMat);
  roofDeck.position.set(0, 4.35, centerZ);
  roofDeck.castShadow = true;
  roofDeck.receiveShadow = true;
  roofGroup.add(roofDeck);

  const parapetH = 0.48;
  const parapetY = 4.68;
  const frontRim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, parapetH, 0.28), facadeMat);
  frontRim.position.set(0, parapetY, bounds.maxZ + 0.3);
  const backRim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, parapetH, 0.28), facadeMat);
  backRim.position.set(0, parapetY, bounds.minZ - 0.3);
  const leftRim = new THREE.Mesh(new THREE.BoxGeometry(0.28, parapetH, depth + 0.5), facadeMat);
  leftRim.position.set(bounds.minX - 0.3, parapetY, centerZ);
  const rightRim = new THREE.Mesh(new THREE.BoxGeometry(0.28, parapetH, depth + 0.5), facadeMat);
  rightRim.position.set(bounds.maxX + 0.3, parapetY, centerZ);
  roofGroup.add(frontRim, backRim, leftRim, rightRim);

  const solarFrameMat = new THREE.MeshStandardMaterial({ color: 0x38434a, metalness: 0.5, roughness: 0.45 });
  const solarCellMat = new THREE.MeshStandardMaterial({ color: 0x1e3f5c, metalness: 0.65, roughness: 0.22 });
  const solarCount = opts.gridSize >= 18 ? 4 : opts.gridSize >= 14 ? 3 : 2;
  for (let s = 0; s < solarCount; s++) {
    const panel = new THREE.Group();
    const sx = -halfW * 0.45 + s * 2.7;
    panel.position.set(sx, 4.72, centerZ - depth * 0.18);
    panel.rotation.x = 0.26;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 1.35), solarFrameMat);
    const cell = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.1, 1.2), solarCellMat);
    panel.add(frame, cell);
    roofGroup.add(panel);
  }

  const roofAcCount = opts.gridSize >= 14 ? 2 : 1;
  const acBoxMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd3, roughness: 0.52 });
  const fanGrillMat = new THREE.MeshStandardMaterial({ color: 0x2f3b40, roughness: 0.6 });
  for (let a = 0; a < roofAcCount; a++) {
    const acUnit = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.72, 1.15), acBoxMat);
    acUnit.position.set(halfW * 0.45 - a * 2.1, 4.86, centerZ + depth * 0.12);
    acUnit.castShadow = true;
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.06, 14), fanGrillMat);
    vent.position.set(halfW * 0.45 - a * 2.1, 5.24, centerZ + depth * 0.12);
    roofGroup.add(acUnit, vent);
  }

  // 5. Raised Overhead Signboard mounted cleanly ABOVE roof parapet (y=5.78, zero clipping!)
  const signWidth = Math.min(9.4, width - 2.4);
  const signY = 5.78;
  const signZ = frontZ + 0.26;

  for (const sx of [-signWidth * 0.34, signWidth * 0.34]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.1, 0.22), darkMetal);
    post.position.set(sx, 5.15, signZ - 0.1);
    roofGroup.add(post);
  }
  const signBackboard = new THREE.Mesh(
    new THREE.BoxGeometry(signWidth + 0.26, 1.62, 0.14),
    darkMetal,
  );
  signBackboard.position.set(0, signY, signZ - 0.08);
  signBackboard.castShadow = true;
  roofGroup.add(signBackboard);

  const starsStr = (opts.rating ?? 3.6).toFixed(1);
  const titleText = isClaimed ? `🛒 ${opts.shopName}` : `🏷️ ${opts.shopName} — متاح للمنافسة`;
  const subText = isClaimed
    ? `⭐ ${starsStr} · مستوى ${lvl}${opts.ownerName ? ` · ${opts.ownerName}` : ""}${tier >= 4 ? " · VIP 👑" : tier >= 2 ? " · فرع موسّع" : ""}`
    : "انضم بكود المدينة وافتح فرعك المنافس هنا";
  const signBg = !isClaimed ? "#5c4a38" : tier >= 3 ? "#5e3d0a" : opts.isOwnedByMe ? "#14484d" : "#1F4B4F";
  const signFg = tier >= 3 ? "#FFE9A8" : "#FFF6DF";
  const signTex = makeSignTexture(titleText, subText, signBg, signFg);
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(signWidth, 1.46),
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    }),
  );
  signMesh.position.set(0, signY, signZ);
  roofGroup.add(signMesh);

  // Floating RTL badge above the raised signboard
  const badgeSprite = createArabicLabelSprite({
    text: opts.badgeText || (isClaimed ? `${opts.shopName} • ⭐ ${starsStr}` : `${opts.shopName} — متاح`),
    icon: opts.badgeIcon || (opts.isOwnedByMe ? "🏠" : isClaimed ? "🏆" : "🏷️"),
    bgHex: opts.badgeBgHex || (opts.isOwnedByMe ? "#C4623F" : isClaimed ? "#1F4B4F" : "#6D5742"),
    fgHex: "#FFF6DF",
    worldHeight: 0.52,
    maxDistanceFade: { fadeStart: 28, fadeEnd: 74 },
  });
  badgeSprite.position.set(0, 7.25, signZ);
  roofGroup.add(badgeSprite);

  // 6. Sidewalk fixtures: Doorway Potted Plants, Open/Closed Sign, Dumpster & AC Unit
  addPottedPlant(root, -2.5, 0, frontZ + 0.55, 1.15);
  addPottedPlant(root, 2.5, 0, frontZ + 0.55, 1.15);

  const openTex = !isClaimed
    ? makeSignTexture("🆓 متاح", "قطعة منافسة", "#46585A", "#FFF6DF")
    : isOpen
      ? makeSignTexture("🟢 مفتوح", "أهلاً بالزباين", "#1f6c4a", "#E8FFDE")
      : makeSignTexture("🔴 مغلق", "مغلق حالياً", "#7a231c", "#FFE4B5");
  const openSignMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.35, 0.72),
    new THREE.MeshStandardMaterial({ map: openTex, emissive: 0xffffff, emissiveMap: openTex, emissiveIntensity: 0.28 }),
  );
  openSignMesh.position.set(-2.95, 2.3, frontZ + 0.12);
  root.add(openSignMesh);

  // Outdoor Wheeled Teal Dumpster
  const dumpster = new THREE.Group();
  dumpster.position.set(-5.7, 0, frontZ + 1.0);
  const steelTealMat = new THREE.MeshStandardMaterial({ color: 0x2c646d, roughness: 0.48, metalness: 0.16 });
  const darkLidMat = new THREE.MeshStandardMaterial({ color: 0x1e4a52, roughness: 0.44 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x262d32, roughness: 0.72 });
  const binBody = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.96, 1.02), steelTealMat);
  binBody.position.y = 0.6;
  binBody.castShadow = true;
  binBody.receiveShadow = true;
  dumpster.add(binBody);
  for (const rx of [-0.46, -0.15, 0.16, 0.47]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.72, 1.07), darkLidMat);
    rib.position.set(rx, 0.58, 0);
    dumpster.add(rib);
  }
  for (const wx of [-0.55, 0.55]) {
    for (const wz of [-0.36, 0.36]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.11, wz);
      dumpster.add(wheel);
    }
  }
  const dumpsterLid = new THREE.Group();
  dumpsterLid.position.set(0, 1.08, -0.48);
  const binLidMesh = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 1.08), darkLidMat);
  binLidMesh.position.set(0, 0.04, 0.48);
  binLidMesh.castShadow = true;
  dumpsterLid.add(binLidMesh);
  dumpsterLid.rotation.x = -0.22;
  dumpster.add(dumpsterLid);

  const binTag = createArabicLabelSprite({
    text: "صندوق الكراتين",
    icon: "🗑️",
    bgHex: "#1F4B4F",
    fgHex: "#FFF6DF",
    worldHeight: 0.38,
    maxDistanceFade: { fadeStart: 18, fadeEnd: 42 },
  });
  binTag.position.set(0, 1.9, 0);
  dumpster.add(binTag);
  binBody.userData = {
    action: "dispose_dumpster",
    lotId: opts.lotId || "lot_A",
    labelAr: "رمي الكرتونة في صندوق الزبالة 🗑️",
  };
  root.add(dumpster);

  // Exterior Mounted AC Condenser Unit
  const outdoorAcGroup = new THREE.Group();
  outdoorAcGroup.position.set(bounds.maxX - 1.4, 2.05, frontZ + 0.52);
  const acShellMat = new THREE.MeshStandardMaterial({ color: 0xf5efe3, roughness: 0.42 });
  const acDarkMat = new THREE.MeshStandardMaterial({ color: 0x374147, roughness: 0.55 });
  const acMetalMat = new THREE.MeshStandardMaterial({ color: 0x9aa4a9, roughness: 0.4, metalness: 0.45 });
  const acBody = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.82, 0.46), acShellMat);
  acBody.castShadow = true;
  const fanCutout = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 18), acDarkMat);
  fanCutout.rotation.x = Math.PI / 2;
  fanCutout.position.set(-0.2, 0, 0.22);
  const outdoorAcFan = new THREE.Group();
  outdoorAcFan.position.set(-0.2, 0, 0.245);
  for (let b = 0; b < 3; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.02), acMetalMat);
    blade.rotation.z = (b * Math.PI) / 3;
    outdoorAcFan.add(blade);
  }
  const grilleRing = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.024, 8, 22), acMetalMat);
  grilleRing.position.set(-0.2, 0, 0.25);
  outdoorAcGroup.add(acBody, fanCutout, outdoorAcFan, grilleRing);
  outdoorAcGroup.visible = Boolean(opts.acUnitInstalled);
  root.add(outdoorAcGroup);

  // 7. Lit Interior Preview visible through glass windows for remote/rival stores
  if (opts.includePreviewInterior) {
    const intGroup = previewInteriorGroup;
    const floorTex = makeSupermarketFloorTexture();
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.03, centerZ);
    floor.receiveShadow = true;
    intGroup.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf7eedf, roughness: 0.85 });
    const intBack = new THREE.Mesh(new THREE.BoxGeometry(bounds.maxX - bounds.minX, 4.1, 0.14), wallMat);
    intBack.position.set(0, 2.05, bounds.minZ + 0.05);
    const intLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.1, bounds.maxZ - bounds.minZ), wallMat);
    intLeft.position.set(bounds.minX + 0.05, 2.05, centerZ);
    const intRight = intLeft.clone();
    intRight.position.set(bounds.maxX - 0.05, 2.05, centerZ);
    intGroup.add(intBack, intLeft, intRight);

    // Warm interior lighting + ceiling strips
    const interiorGlow = new THREE.PointLight(isOpen ? 0xfff3d8 : 0xd0d7da, isOpen ? 6.5 : 1.8, 16, 1.4);
    interiorGlow.position.set(0, 3.4, centerZ);
    intGroup.add(interiorGlow);

    // Mini Checkout Counter on left-front + Stocked Mint Shelves & Glass Fridge visible from street!
    const counterBase = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.92, 0.95),
      new THREE.MeshStandardMaterial({ color: 0xc4623f, roughness: 0.65 }),
    );
    counterBase.position.set(-3.4, 0.46, -9.2);
    const counterTop = new THREE.Mesh(
      new THREE.BoxGeometry(2.7, 0.1, 1.05),
      new THREE.MeshStandardMaterial({ color: 0xf2e4cb, roughness: 0.5 }),
    );
    counterTop.position.set(-3.4, 0.97, -9.2);
    intGroup.add(counterBase, counterTop);

    const mintShelfMat = new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.55 });
    const itemPalette = [0xf07a5b, 0xe8b04b, 0x42a5f5, 0x66bb6a, 0xab47bc];
    for (const sx of [0.2, 2.8]) {
      const spine = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.6, 0.55), mintShelfMat);
      spine.position.set(sx, 0.8, -10.8);
      intGroup.add(spine);
      for (let t = 0; t < 3; t++) {
        for (let i = 0; i < 4; i++) {
          const box = new THREE.Mesh(
            new THREE.BoxGeometry(0.22, 0.24, 0.2),
            new THREE.MeshStandardMaterial({ color: itemPalette[(i + t) % itemPalette.length], roughness: 0.4 }),
          );
          box.position.set(sx - 0.55 + i * 0.36, 0.45 + t * 0.44, -10.48);
          intGroup.add(box);
        }
      }
    }

    const fridge = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 2.0, 0.78),
      new THREE.MeshStandardMaterial({ color: 0x5aa897, roughness: 0.42 }),
    );
    fridge.position.set(bounds.maxX - 1.1, 1.0, -11.6);
    const fridgeGlass = new THREE.Mesh(
      new THREE.BoxGeometry(1.32, 1.65, 0.8),
      new THREE.MeshStandardMaterial({ color: 0xd9f5f7, emissive: 0x9edce0, emissiveIntensity: isOpen ? 0.35 : 0.08, roughness: 0.15 }),
    );
    fridgeGlass.position.set(bounds.maxX - 1.1, 1.08, -11.6);
    intGroup.add(fridge, fridgeGlass);
  }

  // Entrance clickable trigger
  const doorTrigger = new THREE.Mesh(
    new THREE.BoxGeometry(4.0, 3.2, 2.0),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  doorTrigger.position.set(0, 1.6, frontZ + 0.6);
  root.add(doorTrigger);

  return {
    root,
    roofGroup,
    shellWallsGroup,
    backroomGroup,
    previewInteriorGroup,
    signMesh,
    openSignMesh,
    badgeSprite,
    outdoorAcGroup,
    outdoorAcFan,
    dumpsterLid,
    dumpsterBody: binBody,
    doorTrigger,
  };
}

import * as THREE from "three";
import {
  PARKED_EXTERIOR_VEHICLES,
  PLAZA_BENCH_OFFSETS,
  PLAZA_LAMP_OFFSETS,
  PLAZA_PALM_OFFSETS,
  REALISM_STREET_PROPS,
  STREET_LAMP_SPOTS,
  STREET_TREE_SPOTS,
  buildExpandedCityColliders,
  buildExteriorStaticColliders,
  computeStoreBuildingFootprint,
  getDoorSignState,
  getGridSizeForTier,
  getShopFloorBoundsForGrid,
  resolveLotDef,
  storeLocalToWorld,
  type CityStoreSummary,
  type SupermarketLotId,
} from "@mashro3/shared";
import { CityMapBuilder } from "./CityMapBuilder";
import { CityTrafficSystem } from "./CityTrafficSystem";
import { StreetCleanerController } from "./CleanerNPCSystem";
import { DeliverySystem } from "./DeliverySystem";
import { DumpsterSystem } from "./DumpsterSystem";
import type { FakkaRequestRecord, PlotSnapshot } from "@mashro3/shared/types";
import {
  buildCafeAlleySet,
  buildConstructionPlot,
  buildCozyShopBuilding,
  buildCuteStreetCats,
  buildCyberArcadeBuilding,
  buildGrandEmeraldBuilding,
  buildOrnateFountain,
  buildParkBench,
  buildStoneBollards,
  buildStreetLamp,
  buildStyledVehicle,
  buildStylizedTree,
  buildUtilityBox,
  addPottedPlant,
  type AwningTheme,
  type RoofStyle,
} from "./CityArchitecture";
import { createArabicLabelSprite } from "./FloatingLabelFactory";
import { createSupermarketBuilding } from "./StorefrontBuilder";
import {
  makeCardboardTexture,
  makeClayStuccoTexture,
  makePlazaMosaicTexture,
  makeSignTexture,
  makeStripedAwningTexture,
} from "./textures";

export interface MapRect {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  kind: "hero" | "plot";
}

export interface PlotMeshEntry {
  plotId: string;
  group: THREE.Group;
  signMesh?: THREE.Mesh;
  pinGroup?: THREE.Group;
  isEmpty: boolean;
  signature: string;
}

export interface StreetCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Optional height used by the camera spring arm; gameplay collision is 2D. */
  maxY?: number;
}

interface BuildingSlotDef {
  plotId: string;
  x: number;
  z: number;
  rotY: number;
  wallHex: string;
  awning: AwningTheme;
  roof: RoofStyle;
  floors: 1 | 2 | 3;
}

// 16 District Plots distributed cleanly across the 8 city blocks around Central Fountain Plaza
export const DISTRICT_SLOTS: BuildingSlotDef[] = [
  // North-West Block (Cafe Alley & Plaza corner)
  { plotId: "p_002", x: -24.5, z: -8.5, rotY: 0, wallHex: "#f3dec1", awning: "coral", roof: "pergola", floors: 2 },
  // North-East Block (Grand Plaza Corner + Sea St)
  { plotId: "p_001", x: 24.5, z: -8.5, rotY: 0, wallHex: "#eed2b5", awning: "sage", roof: "dome", floors: 2 },
  { plotId: "p_015", x: 24.5, z: -17.5, rotY: -Math.PI / 2, wallHex: "#e9be9b", awning: "gold", roof: "terrace", floors: 2 },
  // West-Center Block (facing Central Fountain Plaza across West Ave)
  { plotId: "p_005", x: -25.0, z: 9.2, rotY: Math.PI / 2, wallHex: "#f4dfc3", awning: "sage", roof: "dome", floors: 2 },
  { plotId: "p_013", x: -25.0, z: 18.2, rotY: Math.PI / 2, wallHex: "#e8c09c", awning: "coral", roof: "pergola", floors: 2 },
  { plotId: "p_014", x: -34.5, z: 13.5, rotY: 0, wallHex: "#edd2b0", awning: "gold", roof: "terrace", floors: 1 },
  // East-Center Block (Rival Al-Fotouh Market & Corner Strip facing Central Plaza)
  { plotId: "p_003", x: 25.0, z: 9.2, rotY: -Math.PI / 2, wallHex: "#d98261", awning: "coral", roof: "terrace", floors: 2 },
  { plotId: "p_004", x: 25.0, z: 18.2, rotY: -Math.PI / 2, wallHex: "#f2dbbe", awning: "gold", roof: "dome", floors: 2 },
  { plotId: "p_016", x: 34.5, z: 13.5, rotY: Math.PI, wallHex: "#eac8a6", awning: "sage", roof: "pergola", floors: 2 },
  // South-West Block
  { plotId: "p_009", x: -25.0, z: 35.2, rotY: Math.PI, wallHex: "#efd4b4", awning: "coral", roof: "dome", floors: 2 },
  { plotId: "p_010", x: -34.2, z: 35.2, rotY: Math.PI, wallHex: "#e5b995", awning: "sage", roof: "pergola", floors: 2 },
  // South-Center Block (facing Central Fountain Plaza across South Ave)
  { plotId: "p_006", x: -8.6, z: 35.2, rotY: Math.PI, wallHex: "#f3dec2", awning: "gold", roof: "terrace", floors: 2 },
  { plotId: "p_007", x: 0.0, z: 35.2, rotY: Math.PI, wallHex: "#2d3247", awning: "coral", roof: "parapet", floors: 2 },
  { plotId: "p_011", x: 8.6, z: 35.2, rotY: Math.PI, wallHex: "#e9c5a2", awning: "sage", roof: "dome", floors: 2 },
  // South-East Block
  { plotId: "p_008", x: 25.0, z: 35.2, rotY: Math.PI, wallHex: "#f2dcc0", awning: "coral", roof: "pergola", floors: 2 },
  { plotId: "p_012", x: 34.2, z: 35.2, rotY: Math.PI, wallHex: "#e7be98", awning: "gold", roof: "dome", floors: 2 },
];

export class StreetBuilder {
  public root = new THREE.Group();
  public interactables: THREE.Object3D[] = [];
  public plotEntries = new Map<string, PlotMeshEntry>();
  public deliveryBoxesGroup = new THREE.Group();
  public fakkaMarkersGroup = new THREE.Group();
  public deliverySystem = new DeliverySystem();
  public dumpsterSystem!: DumpsterSystem;
  public trafficSystem!: CityTrafficSystem;
  public streetCleanerSystem!: StreetCleanerController;
  public fountainWater?: THREE.Mesh;
  public heroSignMesh?: THREE.Mesh;
  public openSignMesh?: THREE.Mesh;
  public sunLight?: THREE.DirectionalLight;
  public hemiLight?: THREE.HemisphereLight;
  public fillLight?: THREE.DirectionalLight;
  public cityMap!: CityMapBuilder;
  private heroRoofGroup = new THREE.Group();
  private heroShellGroup = new THREE.Group();
  private currentShellGridSize = 0;
  private rentPinMode = false;
  private selectedRentPlotId = "";
  private dumpsterLid?: THREE.Group;
  private dumpsterLidTimer = 0;
  private outdoorAcGroup?: THREE.Group;
  private outdoorAcFan?: THREE.Group;
  private heroFacadeTier2 = new THREE.Group();
  private heroFacadeTier3 = new THREE.Group();
  private lotAFallbackGroup = new THREE.Group();
  private activeLiveLotId: SupermarketLotId = "lot_A";
  private lastFacadeSig = "";
  private lotGridSizes: Partial<Record<SupermarketLotId, number>> = {};
  private boxMarkers: Array<{
    worldX: number;
    worldZ: number;
    isEnemy?: boolean;
    labelAr: string;
    units: number;
    beam: THREE.Mesh;
    ring: THREE.Mesh;
    arrow: THREE.Mesh;
    sprite: THREE.Sprite;
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
    tex: THREE.CanvasTexture;
    lastDistMeters: number;
  }> = [];
  private lastBoxDistUpdateAt = -1;
  private lastCityBoxesSig = "";
  private lastFakkaSig = "";

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.root.add(this.deliveryBoxesGroup);
    this.root.add(this.fakkaMarkersGroup);
    this.root.add(this.deliverySystem.group);
    this.root.add(this.heroRoofGroup);
    this.dumpsterSystem = new DumpsterSystem(this.root);
    this.trafficSystem = new CityTrafficSystem(this.root);
    this.streetCleanerSystem = new StreetCleanerController(this.root);
    this.buildEnvironmentLights();
    this.cityMap = new CityMapBuilder(this.root, (lotId, lid, body) =>
      this.dumpsterSystem.registerLot(lotId, lid, body),
    );
    this.buildCentralFountainPlaza();
    this.buildHeroSupermarketShell();
    this.buildSignatureCityBuildings();
    this.spawnVehiclesAndFoliage();
  }

  private buildEnvironmentLights() {
    // Warm golden-hour sunlight matching both reference images
    const sun = new THREE.DirectionalLight(0xffe9c2, 2.35);
    sun.position.set(34, 44, 30);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 6;
    sun.shadow.camera.far = 165;
    sun.shadow.camera.left = -58;
    sun.shadow.camera.right = 58;
    sun.shadow.camera.top = 58;
    sun.shadow.camera.bottom = -58;
    sun.shadow.bias = -0.0005;
    this.sunLight = sun;
    this.root.add(sun);

    const hemi = new THREE.HemisphereLight(0xfff1d6, 0xc98b63, 0.95);
    this.hemiLight = hemi;
    this.root.add(hemi);

    // Subtle warm bounce fill from opposite side so shadows stay cozy and soft
    const fill = new THREE.DirectionalLight(0xffdcb0, 0.55);
    fill.position.set(-45, 25, -35);
    this.fillLight = fill;
    this.root.add(fill);
  }

  private buildCentralFountainPlaza() {
    const plazaGroup = new THREE.Group();
    plazaGroup.position.set(0, 0.125, 13.5);

    // Ornate mosaic stone courtyard surface
    const mosaic = new THREE.Mesh(
      new THREE.PlaneGeometry(25.8, 17.2),
      new THREE.MeshStandardMaterial({ map: makePlazaMosaicTexture(), roughness: 0.78 }),
    );
    mosaic.rotation.x = -Math.PI / 2;
    mosaic.receiveShadow = true;
    plazaGroup.add(mosaic);

    // Grand 3-Tier Fountain in the heart of the plaza
    const { group: fountain, waterMesh } = buildOrnateFountain();
    this.fountainWater = waterMesh;
    plazaGroup.add(fountain);

    const fountainGlow = new THREE.PointLight(0x74e7f5, 2.8, 12, 1.5);
    fountainGlow.position.set(0, 2.2, 0);
    plazaGroup.add(fountainGlow);

    // Stylized Palm Trees around plaza corners (exact positions from exteriorCollision.ts)
    for (const [px, pz] of PLAZA_PALM_OFFSETS) {
      const palm = buildStylizedTree("palm", 1.15);
      palm.position.set(px, 0, pz);
      plazaGroup.add(palm);
    }

    // Wooden Park Benches facing the fountain
    for (const [bx, bz, ry] of PLAZA_BENCH_OFFSETS) {
      const bench = buildParkBench();
      bench.position.set(bx, 0, bz);
      bench.rotation.y = ry;
      plazaGroup.add(bench);
    }

    // Classic plaza lamps around the fountain
    for (const [lx, lz] of PLAZA_LAMP_OFFSETS) {
      const lamp = buildStreetLamp();
      lamp.position.set(lx, 0, lz);
      plazaGroup.add(lamp);
    }

    this.root.add(plazaGroup);
  }

  /**
   * Our Hero Walkable Supermarket exterior shell (X: -7..+7, Z: -18..-6.2)
   * Front glass wall at Z = -6.2 lets you see directly inside from the street!
   */
  /**
   * Our standalone single-story expandable Supermarket exterior shell.
   * No upper residential apartments; clean flat commercial roof with AC condensers & solar panels.
   */
  private buildHeroSupermarketShell() {
    const heroGroup = new THREE.Group();
    heroGroup.add(this.heroShellGroup);
    this.rebuildHeroShopFootprint(10);

    const fpHero = computeStoreBuildingFootprint(10);
    const fz = fpHero.frontWallZ;

    // Potted plants flanking doorway
    addPottedPlant(heroGroup, -2.5, 0.1, fz + 0.55, 1.15);
    addPottedPlant(heroGroup, 2.5, 0.1, fz + 0.55, 1.15);

    // Tier 2 Facade (Levels 3-4 / Grid 14x14): Outdoor Produce Crates & Window Display Trim
    this.heroFacadeTier2.visible = false;
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xba7d49, roughness: 0.78 });
    const fruitColors = [0xe85a47, 0xf2a538, 0x62b66b, 0xf5d142];
    for (let c = 0; c < 3; c++) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.44, 0.62), crateMat);
      crate.position.set(-5.7 + c * 1.05, 0.34, fz + 0.55);
      crate.rotation.x = 0.14;
      crate.castShadow = true;
      this.heroFacadeTier2.add(crate);
      for (let f = 0; f < 4; f++) {
        const fruit = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 8, 8),
          new THREE.MeshStandardMaterial({ color: fruitColors[(c + f) % fruitColors.length], roughness: 0.48 }),
        );
        fruit.position.set(-5.95 + c * 1.05 + (f % 2) * 0.28, 0.56, fz + 0.5 + Math.floor(f / 2) * 0.22);
        this.heroFacadeTier2.add(fruit);
      }
    }
    const tier2CanopyTrim = new THREE.Mesh(
      new THREE.BoxGeometry(14.8, 0.12, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x7fbfb0, emissive: 0x2d7a69, emissiveIntensity: 0.3, roughness: 0.4 }),
    );
    tier2CanopyTrim.position.set(0, 3.22, fz + 2.05);
    this.heroFacadeTier2.add(tier2CanopyTrim);
    heroGroup.add(this.heroFacadeTier2);

    // Tier 3 Flagship VIP Facade (Levels 5+ / Grid 18x18+): Gold Crest, Lantern Sconces & Topiaries
    this.heroFacadeTier3.visible = false;
    const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0xe8b04b, emissive: 0x996515, emissiveIntensity: 0.38, metalness: 0.45, roughness: 0.3 });
    const crestBase = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.42, 6), goldTrimMat);
    crestBase.position.set(0, 6.72, fz + 0.26);
    this.heroFacadeTier3.add(crestBase);
    for (const sx of [-7.1, -2.2, 2.2, 7.1]) {
      const sconce = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xffe49c, emissive: 0xffb740, emissiveIntensity: 1.1 }),
      );
      sconce.position.set(sx, 3.15, fz + 0.32);
      this.heroFacadeTier3.add(sconce);
    }
    addPottedPlant(this.heroFacadeTier3, -6.9, 0.1, fz + 0.9, 1.45);
    addPottedPlant(this.heroFacadeTier3, 6.9, 0.1, fz + 0.9, 1.45);
    heroGroup.add(this.heroFacadeTier3);

    // Entrance clickable hotspot trigger at doorway
    const doorTrigger = new THREE.Mesh(
      new THREE.BoxGeometry(4.0, 3.2, 0.8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    doorTrigger.position.set(0, 1.6, fz);
    doorTrigger.userData = { action: "enter_shop", labelAr: "🚪 اضغط لدخول السوبر ماركت" };
    heroGroup.add(doorTrigger);
    this.interactables.push(doorTrigger);

    const dropPad = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 1.75),
      new THREE.MeshStandardMaterial({ color: 0xe8b04b, roughness: 0.8, transparent: true, opacity: 0.38 }),
    );
    dropPad.rotation.x = -Math.PI / 2;
    dropPad.position.set(5.2, 0.13, fz + 0.95);
    heroGroup.add(dropPad);

    // Interactive Open/Close Hanging Door Sign
    this.openSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.35, 0.72),
      new THREE.MeshStandardMaterial({
        map: makeSignTexture("🔴 مغلق", "اضغط للفتح", "#7a231c", "#FFE4B5"),
        emissive: 0xffffff,
        emissiveIntensity: 0.25,
      }),
    );
    this.openSignMesh.position.set(-2.95, 2.3, fz + 0.12);
    this.openSignMesh.userData = {
      action: "toggle_open",
      labelAr: "🪧 اضغط لتبديل حالة المحل (مفتوح / مغلق)",
    };
    heroGroup.add(this.openSignMesh);
    this.interactables.push(this.openSignMesh);

    // Stylized Outdoor Wheeled Teal Trash Dumpster (`util_trash_dumpster`) beside the Supermarket!
    const dumpster = new THREE.Group();
    dumpster.position.set(-5.7, 0.12, fz + 1.0);
    const steelTealMat = new THREE.MeshStandardMaterial({ color: 0x2c646d, roughness: 0.48, metalness: 0.16 });
    const darkLidMat = new THREE.MeshStandardMaterial({ color: 0x1e4a52, roughness: 0.44 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x262d32, roughness: 0.72 });

    const binBody = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.96, 1.02), steelTealMat);
    binBody.position.y = 0.6;
    binBody.castShadow = true;
    binBody.receiveShadow = true;
    dumpster.add(binBody);

    // 4 exterior side ribs + side handles
    for (const rx of [-0.46, -0.15, 0.16, 0.47]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.72, 1.07), darkLidMat);
      rib.position.set(rx, 0.58, 0);
      dumpster.add(rib);
    }
    for (const sx of [-0.74, 0.74]) {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.36), darkLidMat);
      handle.position.set(sx, 0.78, 0);
      dumpster.add(handle);
    }
    // 4 caster wheels
    for (const wx of [-0.55, 0.55]) {
      for (const wz of [-0.36, 0.36]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), tireMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.11, wz);
        dumpster.add(wheel);
      }
    }
    // Trash bags peeking inside when lid opens
    for (const [bx, bz, c] of [
      [-0.3, 0.08, 0x22262b],
      [0.24, -0.05, 0x678f84],
    ] as const) {
      const bag = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.24, 1),
        new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 }),
      );
      bag.position.set(bx, 1.02, bz);
      dumpster.add(bag);
    }

    // Hinged lid pivot so disposing empty cardboard boxes animates opening!
    this.dumpsterLid = new THREE.Group();
    this.dumpsterLid.position.set(0, 1.08, -0.48);
    const binLidMesh = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 1.08), darkLidMat);
    binLidMesh.position.set(0, 0.04, 0.48);
    binLidMesh.castShadow = true;
    this.dumpsterLid.add(binLidMesh);
    this.dumpsterLid.rotation.x = -0.22;
    dumpster.add(this.dumpsterLid);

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
      lotId: "lot_A",
      labelAr: "رمي الكرتونة في صندوق الزبالة 🗑️",
    };
    heroGroup.add(dumpster);
    this.interactables.push(binBody);
    this.dumpsterSystem.registerLot("lot_A", this.dumpsterLid, binBody);

    // Exterior Mounted AC Condenser Unit (`util_ac_unit`) on front-right exterior storefront wall
    this.outdoorAcGroup = new THREE.Group();
    this.outdoorAcGroup.position.set(5.45, 2.05, fz + 0.52);
    const acShellMat = new THREE.MeshStandardMaterial({ color: 0xf5efe3, roughness: 0.42 });
    const acDarkMat = new THREE.MeshStandardMaterial({ color: 0x374147, roughness: 0.55 });
    const acMetalMat = new THREE.MeshStandardMaterial({ color: 0x9aa4a9, roughness: 0.4, metalness: 0.45 });
    const acBody = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.82, 0.46), acShellMat);
    acBody.castShadow = true;
    const fanCutout = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 18), acDarkMat);
    fanCutout.rotation.x = Math.PI / 2;
    fanCutout.position.set(-0.2, 0, 0.22);
    this.outdoorAcFan = new THREE.Group();
    this.outdoorAcFan.position.set(-0.2, 0, 0.245);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.02), acMetalMat);
      blade.rotation.z = (b * Math.PI) / 3;
      this.outdoorAcFan.add(blade);
    }
    const grilleRing = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.024, 8, 22), acMetalMat);
    grilleRing.position.set(-0.2, 0, 0.25);
    for (const bx of [-0.42, 0.42]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.52), acMetalMat);
      bracket.position.set(bx, -0.44, -0.02);
      this.outdoorAcGroup.add(bracket);
    }
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 8), acMetalMat);
    pipe.position.set(0.64, -0.15, -0.05);
    this.outdoorAcGroup.add(acBody, fanCutout, this.outdoorAcFan, grilleRing, pipe);
    this.outdoorAcGroup.visible = false;
    heroGroup.add(this.outdoorAcGroup);

    this.lotAFallbackGroup.visible = this.activeLiveLotId !== "lot_A";
    heroGroup.add(this.lotAFallbackGroup);
    this.root.add(heroGroup);
  }

  public setActiveLiveLot(activeLotId: SupermarketLotId) {
    this.activeLiveLotId = activeLotId;
    this.lotAFallbackGroup.visible = activeLotId !== "lot_A";
    this.cityMap.setActiveLiveLot(activeLotId);
  }

  public rebuildHeroShopFootprint(gridSize: number) {
    const gs = Math.max(10, Math.round(gridSize));
    if (this.currentShellGridSize === gs) return;
    this.currentShellGridSize = gs;

    while (this.heroShellGroup.children.length > 0) {
      this.heroShellGroup.remove(this.heroShellGroup.children[0]);
    }
    while (this.heroRoofGroup.children.length > 0) {
      this.heroRoofGroup.remove(this.heroRoofGroup.children[0]);
    }

    const fp = computeStoreBuildingFootprint(gs);
    const bounds = fp.floorBounds;
    const width = fp.shellWidth;
    const depth = fp.shellDepth;
    const centerZ = fp.centerZ;
    const halfW = width / 2;
    const frontZ = fp.frontWallZ;

    // Fallback backroom + lit preview interior for Lot A whenever this.market inhabits lot_B/C/D
    this.lotAFallbackGroup.clear();
    const fallbackBuilt = createSupermarketBuilding({
      gridSize: gs,
      shopName: "سوبر ماركت الصحاب",
      shopOpen: true,
      includePreviewInterior: true,
    });
    this.lotAFallbackGroup.add(fallbackBuilt.backroomGroup, fallbackBuilt.previewInteriorGroup);
    this.lotAFallbackGroup.position.y = 0.08;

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

    // Detached Single-Story Exterior Perimeter Cladding split cleanly around Backroom doorway (x: 3.2..5.0)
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
    const backLeftW = 3.2 - extBackMinX;
    const backRightW = extBackMaxX - 5.0;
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
    this.heroShellGroup.add(leftClad, rightClad, backCladLeft, backCladRight, backCladLintel);

    // Panoramic Storefront Windows flanking central entrance (X: -2.0 .. +2.0 open)
    const wingW = Math.max(2.6, halfW - 2.35);
    const leftWin = new THREE.Mesh(new THREE.BoxGeometry(wingW, 3.2, 0.08), glassMat);
    leftWin.position.set(-(2.2 + wingW / 2), 1.9, frontZ);
    const rightWin = new THREE.Mesh(new THREE.BoxGeometry(wingW, 3.2, 0.08), glassMat);
    rightWin.position.set(2.2 + wingW / 2, 1.9, frontZ);
    this.heroShellGroup.add(leftWin, rightWin);

    for (const px of [-halfW + 0.15, -2.2, 2.2, halfW - 0.15]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.2, 0.45), darkMetal);
      pillar.position.set(px, 2.1, frontZ);
      pillar.castShadow = true;
      this.heroShellGroup.add(pillar);
    }

    const lintel = new THREE.Mesh(new THREE.BoxGeometry(width, 0.9, 0.5), darkMetal);
    lintel.position.set(0, 3.9, frontZ + 0.1);
    lintel.castShadow = true;
    this.heroShellGroup.add(lintel);

    const awningMat = new THREE.MeshStandardMaterial({
      map: makeStripedAwningTexture("#e56d50", "#fbf0dd", Math.max(12, Math.round(width))),
      roughness: 0.72,
    });
    const awning = new THREE.Mesh(new THREE.BoxGeometry(width - 0.1, 0.18, 1.85), awningMat);
    awning.position.set(0, 3.45, frontZ + 0.95);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    this.heroShellGroup.add(awning);

    // Clean Single-Story Commercial Flat Roof (`heroRoofGroup`, hidden during top-down edit view)
    const roofDeck = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 0.3, depth + 0.5), trimMat);
    roofDeck.position.set(0, 4.35, centerZ);
    roofDeck.castShadow = true;
    roofDeck.receiveShadow = true;
    this.heroRoofGroup.add(roofDeck);

    // Commercial Roof Parapet Rim (4 edge beams)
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
    this.heroRoofGroup.add(frontRim, backRim, leftRim, rightRim);

    // Rooftop AC Units + Tilted Solar Panels on flat roof
    const solarFrameMat = new THREE.MeshStandardMaterial({ color: 0x38434a, metalness: 0.5, roughness: 0.45 });
    const solarCellMat = new THREE.MeshStandardMaterial({ color: 0x1e3f5c, metalness: 0.65, roughness: 0.22 });
    const solarCount = gs >= 18 ? 4 : gs >= 14 ? 3 : 2;
    for (let s = 0; s < solarCount; s++) {
      const panel = new THREE.Group();
      const sx = -halfW * 0.45 + s * 2.7;
      panel.position.set(sx, 4.72, centerZ - depth * 0.18);
      panel.rotation.x = 0.26;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 1.35), solarFrameMat);
      const cell = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.1, 1.2), solarCellMat);
      panel.add(frame, cell);
      this.heroRoofGroup.add(panel);
    }

    const roofAcCount = gs >= 14 ? 2 : 1;
    const acBoxMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd3, roughness: 0.52 });
    const fanGrillMat = new THREE.MeshStandardMaterial({ color: 0x2f3b40, roughness: 0.6 });
    for (let a = 0; a < roofAcCount; a++) {
      const acUnit = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.72, 1.15), acBoxMat);
      acUnit.position.set(halfW * 0.45 - a * 2.1, 4.86, centerZ + depth * 0.12);
      acUnit.castShadow = true;
      const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.06, 14), fanGrillMat);
      vent.position.set(halfW * 0.45 - a * 2.1, 5.24, centerZ + depth * 0.12);
      this.heroRoofGroup.add(acUnit, vent);
    }

    // Raised Shop Signboard mounted cleanly ABOVE roof parapet (y=5.78, zero clipping!)
    const signWidth = Math.min(9.4, width - 2.4);
    const signY = 5.78;
    const signZ = frontZ + 0.26;
    for (const sx of [-signWidth * 0.34, signWidth * 0.34]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.1, 0.22), darkMetal);
      post.position.set(sx, 5.15, signZ - 0.1);
      this.heroRoofGroup.add(post);
    }
    const signBackboard = new THREE.Mesh(new THREE.BoxGeometry(signWidth + 0.26, 1.62, 0.14), darkMetal);
    signBackboard.position.set(0, signY, signZ - 0.08);
    signBackboard.castShadow = true;
    this.heroRoofGroup.add(signBackboard);

    const signTex = makeSignTexture("🛒 سوبر ماركت الصحاب", "مفتوح 24 ساعة · حي المشاريع");
    this.heroSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(signWidth, 1.46),
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: 0xffffff,
        emissiveMap: signTex,
        emissiveIntensity: 0.45,
        roughness: 0.35,
      }),
    );
    this.heroSignMesh.position.set(0, signY, signZ);
    this.heroShellGroup.add(this.heroSignMesh);

    const heroMarker = createArabicLabelSprite({
      text: "محلك — ادخل",
      icon: "🏠",
      bgHex: "#C4623F",
      fgHex: "#FFF6DF",
      worldHeight: 0.56,
      maxDistanceFade: { fadeStart: 28, fadeEnd: 65 },
    });
    heroMarker.position.set(0, 7.25, signZ);
    this.heroRoofGroup.add(heroMarker);

    if (this.outdoorAcGroup) {
      this.outdoorAcGroup.position.set(bounds.maxX - 1.4, 2.05, frontZ + 0.52);
    }
    this.lastFacadeSig = "";
  }

  public setAcUnitInstalled(installed: boolean) {
    if (this.outdoorAcGroup) this.outdoorAcGroup.visible = installed;
  }

  public animateDumpsterDispose(lotId: SupermarketLotId = this.activeLiveLotId) {
    this.dumpsterLidTimer = 1.1;
    this.dumpsterSystem.animateDispose(lotId);
  }

  public setInteriorTopDownView(active: boolean, insideShop = active) {
    const hideLotARoof = active || (insideShop && this.activeLiveLotId === "lot_A");
    this.heroRoofGroup.visible = !hideLotARoof;
    if (this.heroSignMesh) {
      this.heroSignMesh.visible = !hideLotARoof;
    }
    this.cityMap.setInteriorCutaway(this.activeLiveLotId, insideShop, active);
    if (hideLotARoof) {
      this.heroFacadeTier3.visible = false;
    } else {
      this.lastFacadeSig = "";
    }
  }

  public syncHeroFacade(opts: {
    shopName?: string;
    shopLevel?: number;
    gridTier?: number;
    rating?: number;
    acUnitInstalled?: boolean;
  }) {
    const shopName = (opts.shopName || "سوبر ماركت الصحاب").trim();
    const lvl = Math.max(1, opts.shopLevel ?? 1);
    const tier = Math.max(1, opts.gridTier ?? 1);
    const targetGridSize = getGridSizeForTier(tier);
    if (targetGridSize !== this.currentShellGridSize) {
      this.rebuildHeroShopFootprint(targetGridSize);
    }
    const stars = (opts.rating ?? 4.2).toFixed(1);
    const ac = Boolean(opts.acUnitInstalled) || lvl >= 3;
    const sig = `${shopName}|${lvl}|${tier}|${stars}|${ac}|${targetGridSize}`;
    if (sig === this.lastFacadeSig) return;
    this.lastFacadeSig = sig;

    if (this.heroSignMesh) {
      const sub = `⭐ ${stars} · مستوى ${lvl}${tier >= 4 ? " · هايبر VIP 👑" : tier >= 2 ? " · فرع موسّع" : ""}`;
      const bg = tier >= 3 ? "#5e3d0a" : lvl >= 3 || tier >= 2 ? "#14484d" : "#1F4B4F";
      const fg = tier >= 3 ? "#FFE9A8" : "#FFF6DF";
      const tex = makeSignTexture(`🛒 ${shopName}`, sub, bg, fg);
      const mat = this.heroSignMesh.material as THREE.MeshStandardMaterial;
      mat.map = tex;
      mat.emissiveMap = tex;
      mat.needsUpdate = true;
    }

    this.heroFacadeTier2.visible = lvl >= 3 || tier >= 2;
    this.heroFacadeTier3.visible = (lvl >= 5 || tier >= 3) && this.heroRoofGroup.visible;
    this.setAcUnitInstalled(ac);
  }

  public setShopOpenSign(isOpen: boolean, isClosing = false) {
    if (!this.openSignMesh) return;
    const sign = getDoorSignState(isOpen, isClosing);
    const bgHex =
      sign.badgeMode === "closing" ? "#9C5214" : sign.badgeMode === "open" ? "#1f6c4a" : "#7a231c";
    const fgHex =
      sign.badgeMode === "closing" ? "#FFF2D6" : sign.badgeMode === "open" ? "#E8FFDE" : "#FFE4B5";
    const icon = sign.badgeMode === "closing" ? "🟠" : sign.badgeMode === "open" ? "🟢" : "🔴";
    const tex = makeSignTexture(`${icon} ${sign.labelAr}`, sign.subAr, bgHex, fgHex);
    const mat = this.openSignMesh.material as THREE.MeshStandardMaterial;
    mat.map = tex;
    mat.emissiveMap = tex;
    mat.needsUpdate = true;
  }

  /**
   * Signature non-plot architectural landmarks that complete the full 3x3 diorama city!
   */
  private buildSignatureCityBuildings() {
    // 1. Cozy Arched Cafe Alley in Block NW (X = -29.5, Z = -12.5) — also frames Image 2's Main Menu!
    const cafeAlley = buildCafeAlleySet();
    cafeAlley.position.set(-29.5, 0.12, -12.5);
    this.root.add(cafeAlley);

    // 2. Grand Emerald-Teal & Gold Art-Deco Building in Block NE (X = 33.2, Z = -10.5)
    const grandEmerald = buildGrandEmeraldBuilding();
    grandEmerald.position.set(33.2, 0.12, -10.5);
    this.root.add(grandEmerald);

    // Hero Supermarket is now a standalone detached commercial building with clear expandable plot margins.

    // 4. Decorative corner Cyber Gaming Center in South-West rear + Construction site in South-East
    const swCornerCyber = buildCyberArcadeBuilding("صالة جيمرز الحي");
    swCornerCyber.position.set(-25.5, 0.12, 43.2);
    swCornerCyber.rotation.y = -Math.PI / 2;
    this.root.add(swCornerCyber);

    const swRearShop = buildCozyShopBuilding({
      width: 7.4,
      depth: 6.2,
      floors: 2,
      wallHex: "#f1d7b8",
      awning: "coral",
      roof: "pergola",
      props: "market",
    });
    swRearShop.position.set(-34.2, 0.12, 43.2);
    swRearShop.rotation.y = Math.PI;
    this.root.add(swRearShop);

    const scRearA = buildCozyShopBuilding({
      width: 8.4,
      depth: 6.2,
      floors: 2,
      wallHex: "#e6be9a",
      awning: "sage",
      roof: "dome",
      props: "none",
    });
    scRearA.position.set(-6.0, 0.12, 43.4);
    scRearA.rotation.y = Math.PI;
    this.root.add(scRearA);

    const scRearB = buildCozyShopBuilding({
      width: 8.4,
      depth: 6.2,
      floors: 3,
      wallHex: "#f3dfc4",
      awning: "gold",
      roof: "pergola",
      props: "none",
    });
    scRearB.position.set(5.5, 0.12, 43.4);
    scRearB.rotation.y = Math.PI;
    this.root.add(scRearB);

    const seConstruction = buildConstructionPlot();
    seConstruction.position.set(25.2, 0.12, 43.0);
    seConstruction.rotation.y = Math.PI;
    this.root.add(seConstruction);

    const seRearShop = buildCozyShopBuilding({
      width: 7.2,
      depth: 6.2,
      floors: 2,
      wallHex: "#ecc6a3",
      awning: "coral",
      roof: "terrace",
      props: "flowers",
    });
    seRearShop.position.set(34.2, 0.12, 43.0);
    seRearShop.rotation.y = Math.PI;
    this.root.add(seRearShop);

    const neRearShop = buildCozyShopBuilding({
      width: 7.2,
      depth: 6.2,
      floors: 2,
      wallHex: "#f3dfc2",
      awning: "burlap",
      roof: "pergola",
      props: "cafe",
    });
    neRearShop.position.set(34.0, 0.12, -18.5);
    neRearShop.rotation.y = Math.PI / 2;
    this.root.add(neRearShop);

    const wcRearShop = buildCozyShopBuilding({
      width: 6.8,
      depth: 6.2,
      floors: 2,
      wallHex: "#eecdb0",
      awning: "coral",
      roof: "dome",
      props: "flowers",
    });
    wcRearShop.position.set(-34.5, 0.12, 20.0);
    wcRearShop.rotation.y = -Math.PI / 2;
    this.root.add(wcRearShop);

    const ecRearShop = buildCozyShopBuilding({
      width: 6.8,
      depth: 6.2,
      floors: 2,
      wallHex: "#e9be98",
      awning: "gold",
      roof: "pergola",
      props: "market",
    });
    ecRearShop.position.set(34.5, 0.12, 20.0);
    ecRearShop.rotation.y = Math.PI / 2;
    this.root.add(ecRearShop);
  }

  public syncPlots(plots: Record<string, PlotSnapshot>, myGroupId?: string) {
    const myShop = Object.values(plots).find((p) => p.groupId === myGroupId);
    if (myShop && this.heroSignMesh) {
      const tex = makeSignTexture(
        `🛒 ${myShop.shopName}`,
        `مستوى ${myShop.level} · ⭐ ${myShop.reputation} · ⚡ ${myShop.hype}`,
      );
      const mat = this.heroSignMesh.material as THREE.MeshStandardMaterial;
      mat.map = tex;
      mat.emissiveMap = tex;
      mat.needsUpdate = true;
    }

    for (const slot of DISTRICT_SLOTS) {
      const p = plots[slot.plotId];
      if (!p) continue;
      const sig = `${p.businessType}_${p.level}_${p.shopName}_${p.reputation}`;
      const existing = this.plotEntries.get(slot.plotId);
      if (existing && existing.signature === sig) continue;

      if (existing) {
        this.root.remove(existing.group);
        this.interactables = this.interactables.filter((o) => o.userData?.plotId !== slot.plotId);
      }

      const grp = new THREE.Group();
      grp.position.set(slot.x, 0.12, slot.z);
      grp.rotation.y = slot.rotY;

      const isEmpty = p.businessType === "empty";
      let buildingMesh: THREE.Group;

      if (isEmpty) {
        if (slot.plotId === "p_007") {
          buildingMesh = buildCyberArcadeBuilding("سنتر الشباب");
        } else if (slot.plotId === "p_002") {
          buildingMesh = buildCozyShopBuilding({
            width: 7.4,
            depth: 6.2,
            floors: 2,
            wallHex: slot.wallHex,
            awning: "coral",
            roof: "pergola",
            props: "cafe",
          });
        } else {
          buildingMesh = buildConstructionPlot();
        }
      } else if (p.businessType === "gaming") {
        buildingMesh = buildCyberArcadeBuilding(p.shopName);
      } else {
        const awningByBiz: Record<string, AwningTheme> = {
          cafe: "burlap",
          bakery: "gold",
          supermarket: "coral",
          bookstore: "sage",
        };
        const propsByBiz: Record<string, "cafe" | "market" | "flowers"> = {
          cafe: "cafe",
          bakery: "cafe",
          supermarket: "market",
          bookstore: "flowers",
        };
        buildingMesh = buildCozyShopBuilding({
          width: 7.6,
          depth: 6.4,
          floors: p.level >= 2 || p.isRival ? 3 : slot.floors,
          wallHex: p.isRival ? "#d57758" : slot.wallHex,
          awning: p.isRival ? "coral" : awningByBiz[p.businessType] ?? slot.awning,
          roof: slot.roof,
          props: propsByBiz[p.businessType] ?? "cafe",
        });
      }

      grp.add(buildingMesh);

      const signTex = makeSignTexture(
        isEmpty ? `🏷️ ${p.nameAr}` : p.isRival ? `😈 ${p.shopName}` : `🏪 ${p.shopName}`,
        isEmpty ? `للإيجار · ${p.rentPerDay} ج.م/يوم` : `⭐ ${p.reputation} · ⚡ ${p.hype}`,
        p.isRival ? "#8c1d18" : isEmpty ? "#6c4b32" : "#1F4B4F",
        "#E8B04B",
      );
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 1.25),
        new THREE.MeshStandardMaterial({
          map: signTex,
          emissive: 0xffffff,
          emissiveMap: signTex,
          emissiveIntensity: 0.25,
        }),
      );
      sign.position.set(0, isEmpty && slot.plotId !== "p_007" && slot.plotId !== "p_002" ? 2.4 : 3.7, 3.42);
      grp.add(sign);

      const marker = createArabicLabelSprite({
        text: isEmpty ? "للإيجار — اضغط" : p.isRival ? "😈 منافسك" : "🏪 زيارة — اضغط",
        bgHex: isEmpty ? "#E8B04B" : p.isRival ? "#8C1D18" : "#1F4B4F",
        fgHex: isEmpty ? "#3B2A06" : "#FFF6DF",
        worldHeight: 0.52,
        alwaysOnTop: false,
        maxDistanceFade: { fadeStart: 26, fadeEnd: 60 },
      });
      marker.position.set(0, isEmpty && slot.plotId !== "p_007" && slot.plotId !== "p_002" ? 4.1 : 7.6, 2.2);
      grp.add(marker);

      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(8.2, 8.0, 7.2),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.position.set(0, 4.0, 0);
      hit.userData = {
        action: "select_plot",
        plotId: p.id,
        labelAr: isEmpty ? `🏷️ اضغط لاستئجار ${p.nameAr}` : `🏪 اضغط لزيارة ${p.shopName}`,
      };
      grp.add(hit);
      this.interactables.push(hit);

      // Glowing 3D Map Pin + Ground Ring for Empty Plots (visible during Rent-a-Place screen!)
      let pinGroup: THREE.Group | undefined;
      if (isEmpty) {
        pinGroup = this.createPlotPin(p.id);
        pinGroup.visible = this.rentPinMode;
        grp.add(pinGroup);
      }

      this.root.add(grp);
      this.plotEntries.set(slot.plotId, {
        plotId: slot.plotId,
        group: grp,
        signMesh: sign,
        pinGroup,
        isEmpty,
        signature: sig,
      });
    }
    this.refreshRentPins();
  }

  private createPlotPin(plotId: string): THREE.Group {
    const pg = new THREE.Group();
    pg.position.set(0, 0.25, 0);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.1, 2.55, 28),
      new THREE.MeshBasicMaterial({ color: 0x56cab9, side: THREE.DoubleSide, transparent: true, opacity: 0.72 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.name = "pin_ring";

    const stem = new THREE.Mesh(
      new THREE.ConeGeometry(0.95, 2.2, 16),
      new THREE.MeshStandardMaterial({ color: 0x56cab9, emissive: 0x2da594, emissiveIntensity: 0.45, roughness: 0.35 }),
    );
    stem.rotation.x = Math.PI;
    stem.position.y = 4.6;
    stem.name = "pin_stem";

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(1.1, 16, 14),
      new THREE.MeshStandardMaterial({ color: 0x56cab9, emissive: 0x2da594, emissiveIntensity: 0.45, roughness: 0.35 }),
    );
    bulb.position.y = 5.75;
    bulb.name = "pin_bulb";

    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xfbf1df }),
    );
    dot.position.set(0, 5.75, 0.72);

    pg.userData = { plotId };
    pg.add(ring, stem, bulb, dot);
    return pg;
  }

  public setRentPinMode(enabled: boolean, selectedPlotId = "") {
    this.rentPinMode = enabled;
    this.selectedRentPlotId = selectedPlotId;
    this.refreshRentPins();
  }

  private refreshRentPins() {
    for (const entry of this.plotEntries.values()) {
      if (!entry.pinGroup) continue;
      entry.pinGroup.visible = this.rentPinMode && entry.isEmpty;
      const isSelected = entry.plotId === this.selectedRentPlotId;
      const col = isSelected ? 0xf07a5b : 0x56cab9;
      const em = isSelected ? 0xd94b2b : 0x2da594;
      entry.pinGroup.scale.setScalar(isSelected ? 1.24 : 0.96);
      entry.pinGroup.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.name === "pin_ring") {
          (mesh.material as THREE.MeshBasicMaterial).color.setHex(col);
        } else if (mesh.name === "pin_stem" || mesh.name === "pin_bulb") {
          const mat = mesh.material as THREE.MeshStandardMaterial;
          mat.color.setHex(col);
          mat.emissive.setHex(em);
        }
      });
    }
  }

  public getStreetColliders(shopGridSize = 10): StreetCollider[] {
    return [
      ...buildExteriorStaticColliders(DISTRICT_SLOTS, shopGridSize, this.heroFacadeTier2.visible),
      ...buildExpandedCityColliders(["lot_A", "lot_B", "lot_C", "lot_D"], shopGridSize, this.lotGridSizes),
    ];
  }

  public getStreetInteractables(): THREE.Object3D[] {
    return [...this.interactables, ...this.cityMap.storefrontInteractables];
  }

  public syncCityStores(stores: CityStoreSummary[], myStoreId?: string) {
    this.lotGridSizes = {};
    for (const st of stores) {
      if (st.gridSize) this.lotGridSizes[st.lotId] = st.gridSize;
    }
    this.cityMap.syncCompetitiveStorefronts(stores, myStoreId);
    const lotA = stores.find((s) => s.lotId === "lot_A");
    if (lotA) {
      this.syncHeroFacade({
        shopName: `${lotA.shopName}${lotA.ownerName ? ` (${lotA.ownerName})` : ""}`,
        shopLevel: lotA.shopLevel,
        gridTier: lotA.gridTier,
        rating: lotA.starRating,
      });
      this.setShopOpenSign(lotA.shopOpen);
    }
  }

  public setTrafficLightPhase(phase: string) {
    this.trafficSystem.setTrafficPhase(phase);
  }

  public canPedestrianCross(crossingRoadAxis: "ew" | "ns"): boolean {
    return this.trafficSystem.canPedestrianCross(crossingRoadAxis);
  }

  public getDynamicVehicleColliders(): StreetCollider[] {
    return this.trafficSystem.getDynamicColliders();
  }

  public syncSidewalkBoxes(
    boxes: Array<{ id: string; productId: string; labelAr: string; emoji: string; units: number; maxUnits: number }>,
    _isOwnStore = true,
  ) {
    const wrapped = boxes.map((b) => ({
      ...b,
      storeId: "store_" + this.activeLiveLotId,
      lotId: this.activeLiveLotId,
      shopName: "محلك",
    }));
    this.syncCitySidewalkBoxes(wrapped, "store_" + this.activeLiveLotId, false);
  }

  public syncCitySidewalkBoxes(
    boxes: Array<{
      storeId: string;
      lotId: SupermarketLotId;
      shopName: string;
      id: string;
      productId: string;
      labelAr: string;
      emoji: string;
      units: number;
      maxUnits: number;
    }>,
    myStoreId: string,
    thiefModeEnabled: boolean,
  ) {
    const sig = `${myStoreId}|${thiefModeEnabled}|${boxes.map((b) => `${b.storeId}:${b.id}:${b.units}`).join(",")}`;
    if (sig === this.lastCityBoxesSig) return;
    this.lastCityBoxesSig = sig;

    while (this.deliveryBoxesGroup.children.length > 0) {
      this.deliveryBoxesGroup.remove(this.deliveryBoxesGroup.children[0]);
    }
    for (const bm of this.boxMarkers) {
      bm.tex.dispose();
    }
    this.boxMarkers = [];
    this.lastBoxDistUpdateAt = -1;
    this.interactables = this.interactables.filter(
      (o) => o.userData?.action !== "pickup_box" && o.userData?.action !== "steal_sidewalk_box",
    );

    const boxTex = makeCardboardTexture();
    const boxMat = new THREE.MeshStandardMaterial({ map: boxTex, roughness: 0.85 });
    const ownBeamMat = new THREE.MeshBasicMaterial({
      color: 0xffdf6b,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const enemyBeamMat = new THREE.MeshBasicMaterial({
      color: 0xff5a4a,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ownRingMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const enemyRingMat = new THREE.MeshBasicMaterial({
      color: 0xff4d3d,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const arrowMat = new THREE.MeshStandardMaterial({
      color: 0xf07a5b,
      emissive: 0xffb84d,
      emissiveIntensity: 0.75,
      roughness: 0.35,
    });

    const perLotIndex = new Map<string, number>();
    const fpBoxes = computeStoreBuildingFootprint(10);
    const visible = boxes.slice(0, 24);
    visible.forEach((b) => {
      const idx = perLotIndex.get(b.lotId) ?? 0;
      if (idx >= 8) return;
      perLotIndex.set(b.lotId, idx + 1);

      const isOwn = b.storeId === myStoreId;
      const canSteal = !isOwn && thiefModeEnabled;
      if (!isOwn && !canSteal) return;

      const lotDef = resolveLotDef(b.lotId);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.68), boxMat);
      const wp = storeLocalToWorld(
        4.1 + (idx % 3) * 0.85,
        fpBoxes.frontWallZ + 1.1 + (idx % 2) * 0.55,
        lotDef,
      );
      const boxY = 0.4 + Math.floor(idx / 3) * 0.58;
      box.position.set(wp.x, boxY, wp.z);
      box.castShadow = true;
      box.receiveShadow = true;
      box.userData = isOwn
        ? {
            action: "pickup_box",
            boxId: b.id,
            labelAr: `📦 ${b.emoji} كرتونة ${b.labelAr} (${b.units}) — اضغط للحمل`,
          }
        : {
            action: "steal_sidewalk_box",
            targetStoreId: b.storeId,
            boxId: b.id,
            labelAr: `🕵️ اسرق كرتونة ${b.emoji} ${b.labelAr} من «${b.shopName}»!`,
          };

      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.28, 3.2, 12, 1, true),
        (isOwn ? ownBeamMat : enemyBeamMat).clone(),
      );
      beam.position.set(0, 1.85, 0);
      box.add(beam);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.46, 0.66, 20),
        (isOwn ? ownRingMat : enemyRingMat).clone(),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(0, -(boxY - 0.14), 0);
      box.add(ring);

      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.38, 8), arrowMat);
      arrow.rotation.x = Math.PI;
      arrow.position.set(0, 1.18, 0);
      box.add(arrow);

      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 72;
      const ctx = canvas.getContext("2d")!;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const spMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
      const sprite = new THREE.Sprite(spMat);
      sprite.position.set(0, 1.72, 0);
      sprite.scale.set(1.5, 0.42, 1);
      box.add(sprite);

      const prefix = isOwn ? `${b.emoji} ${b.units}` : `🕵️ ${b.emoji} سرقة`;
      this.drawBoxDistanceCanvas(ctx, tex, prefix, -1);

      this.boxMarkers.push({
        worldX: wp.x,
        worldZ: wp.z,
        isEnemy: !isOwn,
        labelAr: prefix,
        units: b.units,
        beam,
        ring,
        arrow,
        sprite,
        canvas,
        ctx,
        tex,
        lastDistMeters: -1,
      });

      this.deliveryBoxesGroup.add(box);
      this.interactables.push(box);
    });
  }

  public syncFakkaMarkers(requests: FakkaRequestRecord[], mySessionId: string, myStoreId = "") {
    const visible = (requests || []).filter(
      (r) =>
        r.requesterSessionId !== mySessionId &&
        (!myStoreId || !r.storeId || r.storeId !== myStoreId),
    );
    const sig = visible.map((r) => `${r.id}:${r.x}:${r.z}:${r.amount}`).join("|");
    if (sig === this.lastFakkaSig) return;
    this.lastFakkaSig = sig;

    while (this.fakkaMarkersGroup.children.length > 0) {
      this.fakkaMarkersGroup.remove(this.fakkaMarkersGroup.children[0]);
    }
    this.interactables = this.interactables.filter((o) => o.userData?.action !== "fulfill_fakka");

    for (const r of visible) {
      const grp = new THREE.Group();
      grp.position.set(r.x, 0.14, r.z);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.5, 0.72, 24),
        new THREE.MeshBasicMaterial({
          color: 0xe8b04b,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      grp.add(ring);

      if (r.isNpc) {
        const body = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.24, 0.85, 6, 10),
          new THREE.MeshStandardMaterial({ color: 0x3b8ea5, roughness: 0.55 }),
        );
        body.position.y = 0.65;
        body.castShadow = true;
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0xf2c9a0, roughness: 0.6 }),
        );
        head.position.y = 1.32;
        head.castShadow = true;
        grp.add(body, head);
      }

      const coin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 0.08, 16),
        new THREE.MeshStandardMaterial({
          color: 0xffd54f,
          emissive: 0xe8b04b,
          emissiveIntensity: 0.7,
          metalness: 0.45,
          roughness: 0.25,
        }),
      );
      coin.rotation.x = Math.PI / 2;
      coin.position.y = r.isNpc ? 1.85 : 1.35;
      grp.add(coin);

      const label = createArabicLabelSprite({
        text: r.shopName && !r.isNpc ? `🪙 فكة ${r.amount}ج (${r.shopName})` : `🪙 فكة ${r.amount}ج (+${r.rewardCash}ج)`,
        bgHex: "#8c5608",
        fgHex: "#FFF8EB",
        worldHeight: 0.34,
        alwaysOnTop: true,
      });
      label.position.y = r.isNpc ? 2.35 : 1.85;
      grp.add(label);

      const hit = new THREE.Mesh(
        new THREE.CylinderGeometry(0.7, 0.7, 2.0, 10),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.position.y = 1.0;
      hit.userData = {
        action: "fulfill_fakka",
        requestId: r.id,
        labelAr: `🪙 فكّ ${r.amount} ج.م لـ ${r.requesterName} (+${r.rewardCash} ج.م)`,
      };
      grp.add(hit);

      this.fakkaMarkersGroup.add(grp);
      this.interactables.push(hit);
    }
  }

  private drawBoxDistanceCanvas(
    ctx: CanvasRenderingContext2D,
    tex: THREE.CanvasTexture,
    labelPrefix: string,
    distMeters: number,
  ) {
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(31, 75, 79, 0.9)";
    ctx.strokeStyle = "#FFE066";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(6, 6, w - 12, h - 12, 18);
    ctx.fill();
    ctx.stroke();

    const text = distMeters >= 0 ? `${labelPrefix} • ${distMeters}م` : `📦 ${labelPrefix}`;
    ctx.font = "bold 28px Cairo, Tajawal, sans-serif";
    ctx.fillStyle = "#FFF6DF";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h / 2 + 1);
    tex.needsUpdate = true;
  }

  public getNearestBoxWorldPos(fromPos: THREE.Vector3, outPos: THREE.Vector3): boolean {
    if (this.boxMarkers.length === 0) return false;
    let bestSq = Infinity;
    let bestIdx = -1;
    for (let i = 0; i < this.boxMarkers.length; i++) {
      const m = this.boxMarkers[i];
      if (m.isEnemy) continue;
      const dx = m.worldX - fromPos.x;
      const dz = m.worldZ - fromPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestSq) {
        bestSq = dSq;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) return false;
    outPos.set(this.boxMarkers[bestIdx].worldX, 0.4, this.boxMarkers[bestIdx].worldZ);
    return true;
  }

  public spawnDeliveryBoxes(pendingBoxes: number) {
    const fake = Array.from({ length: Math.min(6, Math.max(0, pendingBoxes)) }).map((_, i) => ({
      id: `demo_${i}`,
      productId: "milk",
      labelAr: "بضاعة",
      emoji: "📦",
      units: 12,
      maxUnits: 12,
    }));
    this.syncSidewalkBoxes(fake);
  }

  private spawnVehiclesAndFoliage() {
    for (const [lx, lz] of STREET_LAMP_SPOTS) {
      const lamp = buildStreetLamp();
      lamp.position.set(lx, 0.12, lz);
      this.root.add(lamp);
    }

    for (const [tx, tz, kind, scale] of STREET_TREE_SPOTS) {
      const tree = buildStylizedTree(kind, scale);
      tree.position.set(tx, 0.12, tz);
      this.root.add(tree);
    }

    for (const pv of PARKED_EXTERIOR_VEHICLES) {
      const parked = buildStyledVehicle(pv.kind);
      parked.root.position.set(pv.x, 0.08, pv.z);
      parked.root.rotation.y = pv.yaw;
      parked.root.renderOrder = Math.round((pv.z + 40) * 100);
      this.root.add(parked.root);
    }

    // Street Sidewalk Realism Props: Utility Boxes, Stone Chain Bollards & Cute Street Cats
    for (const sp of REALISM_STREET_PROPS) {
      const propObj =
        sp.kind === "utility_box"
          ? buildUtilityBox()
          : sp.kind === "street_bollards"
            ? buildStoneBollards()
            : buildCuteStreetCats();
      propObj.position.set(sp.x, 0.12, sp.z);
      propObj.rotation.y = sp.rotY;
      propObj.renderOrder = Math.round((sp.z + 40) * 100);
      this.root.add(propObj);
    }
  }

  public update(dt: number, elapsed: number, playerPos?: THREE.Vector3, checkTrafficPlayer = true) {
    const safeDt = Math.max(0.001, Math.min(0.05, dt || 0.016));
    this.deliverySystem.update(safeDt, elapsed);
    this.dumpsterSystem.update(safeDt);
    this.trafficSystem.update(safeDt, elapsed, checkTrafficPlayer ? playerPos : undefined);
    this.streetCleanerSystem.update(safeDt, elapsed);
    if (this.boxMarkers.length > 0) {
      const updateDist = Boolean(playerPos && elapsed - this.lastBoxDistUpdateAt >= 0.25);
      if (updateDist) this.lastBoxDistUpdateAt = elapsed;
      const pulse = 0.22 + Math.sin(elapsed * 4.4) * 0.12;
      const ringScale = 1 + Math.sin(elapsed * 4.4) * 0.16;
      const arrowY = 1.18 + Math.sin(elapsed * 5.2) * 0.14;
      for (let i = 0; i < this.boxMarkers.length; i++) {
        const bm = this.boxMarkers[i];
        (bm.beam.material as THREE.MeshBasicMaterial).opacity = pulse;
        bm.ring.scale.set(ringScale, ringScale, 1);
        bm.arrow.position.y = arrowY;
        bm.arrow.rotation.y = elapsed * 1.8;
        if (updateDist && playerPos) {
          const distMeters = Math.max(0, Math.round(Math.hypot(bm.worldX - playerPos.x, bm.worldZ - playerPos.z)));
          if (distMeters !== bm.lastDistMeters) {
            bm.lastDistMeters = distMeters;
            this.drawBoxDistanceCanvas(bm.ctx, bm.tex, bm.labelAr, distMeters);
          }
        }
      }
    }
    if (this.outdoorAcFan && this.outdoorAcGroup?.visible) {
      this.outdoorAcFan.rotation.z += safeDt * 7.5;
    }
    if (this.dumpsterLid) {
      if (this.dumpsterLidTimer > 0) {
        this.dumpsterLidTimer = Math.max(0, this.dumpsterLidTimer - safeDt);
        this.dumpsterLid.rotation.x = THREE.MathUtils.lerp(this.dumpsterLid.rotation.x, -1.05, Math.min(1, safeDt * 12));
      } else {
        this.dumpsterLid.rotation.x = THREE.MathUtils.lerp(this.dumpsterLid.rotation.x, -0.22, Math.min(1, safeDt * 8));
      }
    }
    if (this.fountainWater) {
      this.fountainWater.position.y = 0.54 + Math.sin(elapsed * 3.2) * 0.03;
    }
    if (this.rentPinMode) {
      for (const entry of this.plotEntries.values()) {
        if (entry.pinGroup && entry.pinGroup.visible) {
          const isSel = entry.plotId === this.selectedRentPlotId;
          entry.pinGroup.position.y = 0.25 + Math.sin(elapsed * 3.4 + entry.group.position.x) * (isSel ? 0.42 : 0.22);
        }
      }
    }
  }

  /** Static 2D footprint of the district, used by the minimap. */
  public getMapRects(): MapRect[] {
    const b = getShopFloorBoundsForGrid(this.currentShellGridSize || 10);
    return [
      {
        id: "hero",
        x: (b.minX + b.maxX) / 2,
        z: (b.minZ + b.maxZ) / 2,
        w: b.maxX - b.minX + 0.6,
        d: b.maxZ - b.minZ + 0.6,
        kind: "hero",
      },
      ...DISTRICT_SLOTS.map((s) => ({
        id: s.plotId,
        x: s.x,
        z: s.z,
        w: 8.2,
        d: 7.2,
        kind: "plot" as const,
      })),
    ];
  }
}

import * as THREE from "three";
import type { PlotSnapshot } from "@mashro3/shared/types";
import {
  buildCafeAlleySet,
  buildConstructionPlot,
  buildCozyShopBuilding,
  buildCyberArcadeBuilding,
  buildGrandEmeraldBuilding,
  buildOrnateFountain,
  buildParkBench,
  buildStreetLamp,
  buildStyledVehicle,
  buildStylizedTree,
  addPottedPlant,
  type AwningTheme,
  type RoofStyle,
  type VehicleKind,
} from "./CityArchitecture";
import {
  makeAsphaltTexture,
  makeCardboardTexture,
  makeClayStuccoTexture,
  makeCobbleStreetTexture,
  makeLabelSprite,
  makePlazaMosaicTexture,
  makeSignTexture,
  makeStripedAwningTexture,
  makeWarmSidewalkTexture,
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

export interface MovingCar {
  obj: THREE.Object3D;
  body: THREE.Group;
  wheels: THREE.Object3D[];
  brakeLights: THREE.MeshStandardMaterial[];
  wheelRadius: number;
  waypoints: Array<[number, number]>;
  wpIdx: number;
  cruiseSpeed: number;
  curSpeed: number;
  yaw: number;
  mode: "loop" | "line";
  axis?: "x" | "z";
  dir?: number;
  minBound?: number;
  maxBound?: number;
  blockedTime?: number;
  bypassTime?: number;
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
  public cars: MovingCar[] = [];
  public fountainWater?: THREE.Mesh;
  public heroSignMesh?: THREE.Mesh;
  public openSignMesh?: THREE.Mesh;
  public sunLight?: THREE.DirectionalLight;
  public hemiLight?: THREE.HemisphereLight;
  public fillLight?: THREE.DirectionalLight;
  private heroUpperStories = new THREE.Group();
  private rentPinMode = false;
  private selectedRentPlotId = "";
  private dumpsterLid?: THREE.Group;
  private dumpsterLidTimer = 0;
  private outdoorAcGroup?: THREE.Group;
  private outdoorAcFan?: THREE.Group;
  private heroFacadeTier2 = new THREE.Group();
  private heroFacadeTier3 = new THREE.Group();
  private lastFacadeSig = "";

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.root.add(this.deliveryBoxesGroup);
    this.root.add(this.heroUpperStories);
    this.buildEnvironmentLights();
    this.buildDioramaBaseAndRoads();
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
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 140;
    sun.shadow.camera.left = -56;
    sun.shadow.camera.right = 56;
    sun.shadow.camera.top = 56;
    sun.shadow.camera.bottom = -56;
    sun.shadow.bias = -0.0005;
    this.sunLight = sun;
    this.root.add(sun);

    const hemi = new THREE.HemisphereLight(0xfff1d6, 0xc98b63, 0.95);
    this.hemiLight = hemi;
    this.root.add(hemi);

    // Subtle warm bounce fill from opposite side so shadows stay cozy and soft
    const fill = new THREE.DirectionalLight(0xffdcb0, 0.55);
    fill.position.set(-30, 20, -25);
    this.fillLight = fill;
    this.root.add(fill);
  }

  private buildDioramaBaseAndRoads() {
    // Infinite warm cream studio floor underneath the floating island plinth
    const studioFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(360, 360),
      new THREE.MeshStandardMaterial({ color: 0xf4e8d2, roughness: 0.96 }),
    );
    studioFloor.rotation.x = -Math.PI / 2;
    studioFloor.position.set(0, -1.65, 13);
    studioFloor.receiveShadow = true;
    this.root.add(studioFloor);

    // Terracotta Diorama Island Base (spans X: -42..+42, Z: -24..+50 -> 84 x 74, centered at (0, 13))
    const islandW = 84;
    const islandD = 74;
    const centerZ = 13;

    const plinthRim = new THREE.Mesh(
      new THREE.BoxGeometry(islandW + 1.6, 1.55, islandD + 1.6),
      new THREE.MeshStandardMaterial({ color: 0xc26546, roughness: 0.78 }),
    );
    plinthRim.position.set(0, -0.82, centerZ);
    plinthRim.castShadow = true;
    plinthRim.receiveShadow = true;
    this.root.add(plinthRim);

    const plinthSub = new THREE.Mesh(
      new THREE.BoxGeometry(islandW + 0.6, 0.3, islandD + 0.6),
      new THREE.MeshStandardMaterial({ color: 0xd98f6d, roughness: 0.78 }),
    );
    plinthSub.position.set(0, -0.1, centerZ);
    plinthSub.receiveShadow = true;
    this.root.add(plinthSub);

    // Warm salmon-terracotta tiled sidewalk base covering the island top
    const sidewalkTex = makeWarmSidewalkTexture();
    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: sidewalkTex,
      roughness: 0.85,
      metalness: 0.02,
    });
    const topGround = new THREE.Mesh(new THREE.BoxGeometry(islandW, 0.14, islandD), sidewalkMat);
    topGround.position.set(0, -0.02, centerZ);
    topGround.receiveShadow = true;
    this.root.add(topGround);

    // 4 Intersecting Asphalt Avenues forming the 3x3 City Block Grid
    // Horizontal: North Ave (Z = +0.5), South Ave (Z = +26.5)
    // Vertical: West Ave (X = -17.5), East Ave (X = +17.5)
    const asphaltH = makeAsphaltTexture();
    asphaltH.rotation = Math.PI / 2;
    asphaltH.repeat.set(1, 11);
    const roadMatH = new THREE.MeshStandardMaterial({ map: asphaltH, roughness: 0.8 });

    const asphaltV = makeAsphaltTexture();
    asphaltV.repeat.set(1, 10);
    const roadMatV = new THREE.MeshStandardMaterial({ map: asphaltV, roughness: 0.8 });

    const roadPlainMat = new THREE.MeshStandardMaterial({ color: 0x484d56, roughness: 0.82 });

    for (const rz of [0.5, 26.5]) {
      const road = new THREE.Mesh(new THREE.BoxGeometry(islandW - 3.0, 0.06, 6.4), roadMatH);
      road.position.set(0, 0.03, rz);
      road.receiveShadow = true;
      this.root.add(road);
    }
    for (const rx of [-17.5, 17.5]) {
      const road = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.06, islandD - 3.0), roadMatV);
      road.position.set(rx, 0.03, centerZ);
      road.receiveShadow = true;
      this.root.add(road);
    }

    // Clean intersection patches (no overlapping dashed lines inside intersections)
    for (const ix of [-17.5, 17.5]) {
      for (const iz of [0.5, 26.5]) {
        const patch = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.065, 6.5), roadPlainMat);
        patch.position.set(ix, 0.032, iz);
        patch.receiveShadow = true;
        this.root.add(patch);
      }
    }

    // Crisp Cream Zebra Crosswalks on all 4 sides of every intersection + Hero shopfront crosswalk
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf7efe1, roughness: 0.65 });
    for (const ix of [-17.5, 17.5]) {
      for (const iz of [0.5, 26.5]) {
        // Crosswalks along X approaches
        for (const dx of [-4.2, 4.2]) {
          for (let s = -2.2; s <= 2.2; s += 1.1) {
            const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.02, 0.45), stripeMat);
            stripe.position.set(ix + dx, 0.068, iz + s);
            stripe.receiveShadow = true;
            this.root.add(stripe);
          }
        }
        // Crosswalks along Z approaches
        for (const dz of [-4.2, 4.2]) {
          for (let s = -2.2; s <= 2.2; s += 1.1) {
            const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.02, 1.75), stripeMat);
            stripe.position.set(ix + s, 0.068, iz + dz);
            stripe.receiveShadow = true;
            this.root.add(stripe);
          }
        }
      }
    }
    // Zebra crosswalk right in front of Hero Supermarket
    for (let s = -2.2; s <= 2.2; s += 1.1) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.02, 0.46), stripeMat);
      stripe.position.set(-7.5, 0.068, 0.5 + s);
      stripe.receiveShadow = true;
      this.root.add(stripe);
    }

    // Raised Salmon-Terracotta Sidewalk Block Pads (gives clean curbs around every city block!)
    const blockPads: Array<[number, number, number, number]> = [
      [0, 13.5, 28.4, 19.4],    // Center Plaza block
      [0, -12.6, 28.4, 19.6],   // North-Center (Hero block)
      [-30.0, -12.6, 18.4, 19.6], // North-West (Cafe Alley)
      [30.0, -12.6, 18.4, 19.6],  // North-East (Emerald Building)
      [-30.0, 13.5, 18.4, 19.4],  // West-Center
      [30.0, 13.5, 18.4, 19.4],   // East-Center
      [-30.0, 39.0, 18.4, 18.4],  // South-West
      [0, 39.0, 28.4, 18.4],      // South-Center
      [30.0, 39.0, 18.4, 18.4],   // South-East
    ];
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xe3b193, roughness: 0.82 });
    for (const [bx, bz, bw, bd] of blockPads) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.14, bd), curbMat);
      pad.position.set(bx, 0.05, bz);
      pad.receiveShadow = true;
      this.root.add(pad);
    }

    // Cobblestone Pedestrian Cafe Lane in North-West Block (X = -29.5, Z = -21..-3) -> Image 2 Main Menu Vista!
    const cobbleTex = makeCobbleStreetTexture();
    const cobbleLane = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 18.8),
      new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.84 }),
    );
    cobbleLane.rotation.x = -Math.PI / 2;
    cobbleLane.position.set(-29.5, 0.13, -12.4);
    cobbleLane.receiveShadow = true;
    this.root.add(cobbleLane);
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

    // 4 Stylized Palm Trees at the 4 corners of the plaza
    for (const [px, pz] of [
      [-9.8, -6.2],
      [9.8, -6.2],
      [-9.8, 6.2],
      [9.8, 6.2],
    ]) {
      const palm = buildStylizedTree("palm", 1.15);
      palm.position.set(px, 0, pz);
      plazaGroup.add(palm);
    }

    // Wooden Park Benches facing the fountain
    for (const [bx, bz, ry] of [
      [0, -6.2, 0],
      [0, 6.2, Math.PI],
      [-7.2, 0, Math.PI / 2],
      [7.2, 0, -Math.PI / 2],
    ]) {
      const bench = buildParkBench();
      bench.position.set(bx, 0, bz);
      bench.rotation.y = ry;
      plazaGroup.add(bench);
    }

    // Classic plaza lamps around the fountain
    for (const [lx, lz] of [
      [-5.5, -4.5],
      [5.5, -4.5],
      [-5.5, 4.5],
      [5.5, 4.5],
    ]) {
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
  private buildHeroSupermarketShell() {
    const heroGroup = new THREE.Group();
    const stuccoTex = makeClayStuccoTexture("#df966d");
    const facadeMat = new THREE.MeshStandardMaterial({ map: stuccoTex, roughness: 0.78 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf7e8d0, roughness: 0.65 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.4, metalness: 0.45 });

    // Upper 2 cozy clay-sandstone apartment stories above the supermarket (Y = 4.2 to 11.4)
    // Placed in heroUpperStories so top-down Build Mode can hide them cleanly!
    const upperBlock = new THREE.Mesh(new THREE.BoxGeometry(14.8, 7.0, 12.2), facadeMat);
    upperBlock.position.set(0, 7.7, -12.2);
    upperBlock.castShadow = true;
    upperBlock.receiveShadow = true;
    this.heroUpperStories.add(upperBlock);

    // Warm roof parapet & trim
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.5, 12.6), trimMat);
    roofTrim.position.set(0, 11.35, -12.2);
    roofTrim.castShadow = true;
    this.heroUpperStories.add(roofTrim);

    // Cozy rooftop pergola on the Hero building so it matches the city skyline!
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4e32, roughness: 0.75 });
    for (const [px, pz] of [
      [-3.5, -14.8],
      [3.5, -14.8],
      [-3.5, -9.8],
      [3.5, -9.8],
    ]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.0, 0.18), woodMat);
      post.position.set(px, 12.6, pz);
      this.heroUpperStories.add(post);
    }
    const roofCanopy = new THREE.Mesh(
      new THREE.BoxGeometry(7.8, 0.14, 5.6),
      new THREE.MeshStandardMaterial({ map: makeStripedAwningTexture("#5da28b", "#fbf0dd", 8), roughness: 0.75 }),
    );
    roofCanopy.position.set(0, 13.65, -12.3);
    roofCanopy.castShadow = true;
    this.heroUpperStories.add(roofCanopy);

    // Balconies & lit apartment windows on upper stories
    const winMat = new THREE.MeshStandardMaterial({
      color: 0xffe4a3,
      emissive: 0xffb347,
      emissiveIntensity: 0.48,
      roughness: 0.2,
    });
    for (const floorY of [5.8, 8.8]) {
      for (const wx of [-4.5, 0, 4.5]) {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.85, 0.16), woodMat);
        frame.position.set(wx, floorY, -6.08);
        const win = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.55, 0.19), winMat);
        win.position.set(wx, floorY, -6.05);
        this.heroUpperStories.add(frame, win);

        const balcony = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.22, 0.9), trimMat);
        balcony.position.set(wx, floorY - 0.9, -5.7);
        balcony.castShadow = true;
        this.heroUpperStories.add(balcony);

        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.75, 0.08), darkMetal);
        rail.position.set(wx, floorY - 0.45, -5.28);
        this.heroUpperStories.add(rail);
      }
    }

    // Ground floor storefront frame + large transparent glass windows at Z = -6.2
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff5f7,
      transparent: true,
      opacity: 0.25,
      roughness: 0.08,
      metalness: 0.1,
    });

    const leftWin = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.2, 0.08), glassMat);
    leftWin.position.set(-4.6, 1.9, -6.2);
    const rightWin = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.2, 0.08), glassMat);
    rightWin.position.set(4.6, 1.9, -6.2);
    heroGroup.add(leftWin, rightWin);

    for (const px of [-7.1, -2.2, 2.2, 7.1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.2, 0.45), darkMetal);
      pillar.position.set(px, 2.1, -6.2);
      pillar.castShadow = true;
      heroGroup.add(pillar);
    }

    const lintel = new THREE.Mesh(new THREE.BoxGeometry(14.8, 0.9, 0.5), darkMetal);
    lintel.position.set(0, 3.9, -6.1);
    lintel.castShadow = true;
    heroGroup.add(lintel);

    const signTex = makeSignTexture("🛒 سوبر ماركت الصحاب", "مفتوح 24 ساعة · حي المشاريع");
    this.heroSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(7.8, 1.65),
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: 0xffffff,
        emissiveMap: signTex,
        emissiveIntensity: 0.45,
        roughness: 0.35,
      }),
    );
    this.heroSignMesh.position.set(0, 4.75, -5.8);
    heroGroup.add(this.heroSignMesh);

    // Striped coral & cream awning over sidewalk
    const awningMat = new THREE.MeshStandardMaterial({
      map: makeStripedAwningTexture("#e56d50", "#fbf0dd", 14),
      roughness: 0.72,
    });
    const awning = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.18, 2.1), awningMat);
    awning.position.set(0, 3.45, -5.15);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    heroGroup.add(awning);

    // Potted plants flanking doorway
    addPottedPlant(heroGroup, -2.5, 0.1, -5.5, 1.15);
    addPottedPlant(heroGroup, 2.5, 0.1, -5.5, 1.15);

    // Tier 2 Facade (Levels 3-4 / Grid 16x16): Outdoor Produce Crates & Window Display Trim
    this.heroFacadeTier2.visible = false;
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xba7d49, roughness: 0.78 });
    const fruitColors = [0xe85a47, 0xf2a538, 0x62b66b, 0xf5d142];
    for (let c = 0; c < 3; c++) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.44, 0.62), crateMat);
      crate.position.set(-5.7 + c * 1.05, 0.34, -5.45);
      crate.rotation.x = 0.14;
      crate.castShadow = true;
      this.heroFacadeTier2.add(crate);
      for (let f = 0; f < 4; f++) {
        const fruit = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 8, 8),
          new THREE.MeshStandardMaterial({ color: fruitColors[(c + f) % fruitColors.length], roughness: 0.48 }),
        );
        fruit.position.set(-5.95 + c * 1.05 + (f % 2) * 0.28, 0.56, -5.5 + Math.floor(f / 2) * 0.22);
        this.heroFacadeTier2.add(fruit);
      }
    }
    const tier2CanopyTrim = new THREE.Mesh(
      new THREE.BoxGeometry(14.8, 0.12, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x7fbfb0, emissive: 0x2d7a69, emissiveIntensity: 0.3, roughness: 0.4 }),
    );
    tier2CanopyTrim.position.set(0, 3.22, -4.1);
    this.heroFacadeTier2.add(tier2CanopyTrim);
    heroGroup.add(this.heroFacadeTier2);

    // Tier 3 Flagship VIP Facade (Levels 5+ / Grid 24x24): Gold Crest, Lantern Sconces & Topiaries
    this.heroFacadeTier3.visible = false;
    const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0xe8b04b, emissive: 0x996515, emissiveIntensity: 0.38, metalness: 0.45, roughness: 0.3 });
    const crestBase = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.42, 6), goldTrimMat);
    crestBase.position.set(0, 5.82, -5.75);
    this.heroFacadeTier3.add(crestBase);
    for (const sx of [-7.1, -2.2, 2.2, 7.1]) {
      const sconce = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xffe49c, emissive: 0xffb740, emissiveIntensity: 1.1 }),
      );
      sconce.position.set(sx, 3.15, -5.85);
      this.heroFacadeTier3.add(sconce);
    }
    addPottedPlant(this.heroFacadeTier3, -6.9, 0.1, -5.1, 1.45);
    addPottedPlant(this.heroFacadeTier3, 6.9, 0.1, -5.1, 1.45);
    heroGroup.add(this.heroFacadeTier3);

    // Entrance clickable hotspot trigger at doorway
    const doorTrigger = new THREE.Mesh(
      new THREE.BoxGeometry(4.0, 3.2, 0.6),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    doorTrigger.position.set(0, 1.6, -6.2);
    doorTrigger.userData = { action: "enter_shop", labelAr: "🚪 اضغط لدخول السوبر ماركت" };
    heroGroup.add(doorTrigger);
    this.interactables.push(doorTrigger);

    const heroMarker = makeLabelSprite("🏠 محلك — ادخل", "#C4623F", "#FFF6DF", 5.0);
    heroMarker.position.set(0, 6.6, -5.9);
    this.heroUpperStories.add(heroMarker);

    const dropPad = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 2.2),
      new THREE.MeshStandardMaterial({ color: 0xe8b04b, roughness: 0.8, transparent: true, opacity: 0.38 }),
    );
    dropPad.rotation.x = -Math.PI / 2;
    dropPad.position.set(5.2, 0.13, -4.4);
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
    this.openSignMesh.position.set(-2.95, 2.3, -6.08);
    this.openSignMesh.userData = {
      action: "toggle_open",
      labelAr: "🪧 اضغط لتبديل حالة المحل (مفتوح / مغلق)",
    };
    heroGroup.add(this.openSignMesh);
    this.interactables.push(this.openSignMesh);

    // Stylized Outdoor Wheeled Teal Trash Dumpster (`util_trash_dumpster`) beside the Supermarket!
    const dumpster = new THREE.Group();
    dumpster.position.set(-5.7, 0.12, -4.5);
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

    const binTag = makeLabelSprite("🗑️ صندوق الكراتين", "#1F4B4F", "#FFF6DF", 2.0);
    binTag.position.set(0, 1.9, 0);
    dumpster.add(binTag);
    binBody.userData = {
      action: "dispose_dumpster",
      labelAr: "🗑️ اضغط لرمي الكرتونة الفاضية في الصندوق",
    };
    heroGroup.add(dumpster);
    this.interactables.push(binBody);

    // Exterior Mounted AC Condenser Unit (`util_ac_unit`) on front-right exterior storefront wall
    this.outdoorAcGroup = new THREE.Group();
    this.outdoorAcGroup.position.set(5.45, 2.05, -5.68);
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

    this.root.add(heroGroup);
  }

  public setAcUnitInstalled(installed: boolean) {
    if (this.outdoorAcGroup) this.outdoorAcGroup.visible = installed;
  }

  public animateDumpsterDispose() {
    this.dumpsterLidTimer = 1.1;
  }

  public setInteriorTopDownView(active: boolean) {
    this.heroUpperStories.visible = !active;
    if (this.heroSignMesh) {
      this.heroSignMesh.visible = !active;
    }
    if (active) {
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
    const stars = (opts.rating ?? 4.2).toFixed(1);
    const ac = Boolean(opts.acUnitInstalled) || lvl >= 3;
    const sig = `${shopName}|${lvl}|${tier}|${stars}|${ac}`;
    if (sig === this.lastFacadeSig) return;
    this.lastFacadeSig = sig;

    if (this.heroSignMesh) {
      const sub = `⭐ ${stars} · مستوى ${lvl}${tier >= 3 ? " · VIP 👑" : tier >= 2 ? " · فرع موسّع" : ""}`;
      const bg = tier >= 3 ? "#5e3d0a" : lvl >= 3 || tier >= 2 ? "#14484d" : "#1F4B4F";
      const fg = tier >= 3 ? "#FFE9A8" : "#FFF6DF";
      const tex = makeSignTexture(`🛒 ${shopName}`, sub, bg, fg);
      const mat = this.heroSignMesh.material as THREE.MeshStandardMaterial;
      mat.map = tex;
      mat.emissiveMap = tex;
      mat.needsUpdate = true;
    }

    this.heroFacadeTier2.visible = lvl >= 3 || tier >= 2;
    this.heroFacadeTier3.visible = (lvl >= 5 || tier >= 3) && this.heroUpperStories.visible;
    this.setAcUnitInstalled(ac);
  }

  public setShopOpenSign(isOpen: boolean) {
    if (!this.openSignMesh) return;
    const tex = isOpen
      ? makeSignTexture("🟢 مفتوح", "أهلاً بالزباين", "#1f6c4a", "#E8FFDE")
      : makeSignTexture("🔴 مغلق", "اضغط للفتح", "#7a231c", "#FFE4B5");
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

    // 3. Flanking cozy stalls/cafes beside Hero Supermarket in Block NC
    const leftSideCafe = buildCozyShopBuilding({
      width: 5.2,
      depth: 8.6,
      floors: 2,
      wallHex: "#f3dec0",
      awning: "sage",
      roof: "dome",
      props: "cafe",
    });
    leftSideCafe.position.set(-10.8, 0.12, -11.5);
    this.root.add(leftSideCafe);

    const rightSideBakery = buildCozyShopBuilding({
      width: 5.2,
      depth: 8.6,
      floors: 2,
      wallHex: "#eac19c",
      awning: "gold",
      roof: "terrace",
      props: "flowers",
    });
    rightSideBakery.position.set(10.8, 0.12, -11.5);
    this.root.add(rightSideBakery);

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

      const marker = makeLabelSprite(
        isEmpty ? "للإيجار — اضغط" : p.isRival ? "😈 منافسك" : "🏪 زيارة — اضغط",
        isEmpty ? "#E8B04B" : p.isRival ? "#8C1D18" : "#1F4B4F",
        isEmpty ? "#3B2A06" : "#FFF6DF",
        3.9,
      );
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

  public getStreetColliders(): StreetCollider[] {
    const list: StreetCollider[] = [
      // Central fountain basin (low: the camera can look over it)
      { minX: -4.4, maxX: 4.4, minZ: 9.1, maxZ: 17.9, maxY: 1.6 },
      // Flanking Hero block buildings
      { minX: -13.6, maxX: -8.0, minZ: -16.0, maxZ: -7.0, maxY: 12 },
      { minX: 8.0, maxX: 13.6, minZ: -16.0, maxZ: -7.0, maxY: 12 },
      // Grand Emerald building
      { minX: 27.3, maxX: 39.1, minZ: -14.9, maxZ: -6.1, maxY: 12 },
      // Cafe alley buildings (keeps walkable cobblestone lane open between X=-33 and X=-26!)
      { minX: -26.5, maxX: -22.2, minZ: -20.0, maxZ: -5.0, maxY: 11 },
      { minX: -37.2, maxX: -32.8, minZ: -20.0, maxZ: -5.0, maxY: 11 },
    ];
    for (const s of DISTRICT_SLOTS) {
      list.push({
        minX: s.x - 3.9,
        maxX: s.x + 3.9,
        minZ: s.z - 3.3,
        maxZ: s.z + 3.3,
        maxY: 11,
      });
    }
    return list;
  }

  public syncSidewalkBoxes(
    boxes: Array<{ id: string; productId: string; labelAr: string; emoji: string; units: number; maxUnits: number }>,
  ) {
    while (this.deliveryBoxesGroup.children.length > 0) {
      this.deliveryBoxesGroup.remove(this.deliveryBoxesGroup.children[0]);
    }
    this.interactables = this.interactables.filter((o) => o.userData?.action !== "pickup_box");

    const boxTex = makeCardboardTexture();
    const boxMat = new THREE.MeshStandardMaterial({ map: boxTex, roughness: 0.85 });

    const visible = boxes.slice(0, 8);
    visible.forEach((b, i) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.68), boxMat);
      box.position.set(4.1 + (i % 3) * 0.85, 0.4 + Math.floor(i / 3) * 0.58, -4.5 + (i % 2) * 0.65);
      box.castShadow = true;
      box.receiveShadow = true;
      box.userData = {
        action: "pickup_box",
        boxId: b.id,
        labelAr: `📦 ${b.emoji} كرتونة ${b.labelAr} (${b.units}) — اضغط للحمل`,
      };
      const tag = makeLabelSprite(`${b.emoji} ${b.units}`, "#8b5228", "#FFF6DF", 1.15);
      tag.position.set(0, 0.58, 0);
      box.add(tag);
      this.deliveryBoxesGroup.add(box);
      this.interactables.push(box);
    });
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
    const lampSpots: Array<[number, number]> = [
      [-11.5, -3.2],
      [11.5, -3.2],
      [-23.0, -3.2],
      [23.0, -3.2],
      [-11.5, 4.2],
      [11.5, 4.2],
      [-11.5, 22.8],
      [11.5, 22.8],
      [-11.5, 30.2],
      [11.5, 30.2],
      [-23.0, 30.2],
      [23.0, 30.2],
    ];
    for (const [lx, lz] of lampSpots) {
      const lamp = buildStreetLamp();
      lamp.position.set(lx, 0.12, lz);
      this.root.add(lamp);
    }

    const trees: Array<[number, number, "palm" | "round", number]> = [
      // Cafe alley vista palms (visible in Main Menu!)
      [-27.0, -3.5, "palm", 1.15],
      [-32.2, -5.2, "palm", 1.05],
      [-26.5, -19.0, "palm", 1.1],
      [-33.5, -18.5, "round", 1.0],
      // Around Hero & North Ave
      [-14.2, -3.8, "round", 1.1],
      [14.2, -3.8, "palm", 1.15],
      [38.5, -3.8, "round", 1.05],
      [-38.5, -3.8, "round", 1.05],
      // West & East blocks
      [-21.2, 4.5, "round", 1.0],
      [-21.2, 22.2, "palm", 1.1],
      [21.2, 4.5, "palm", 1.1],
      [21.2, 22.2, "round", 1.05],
      [38.5, 5.5, "round", 1.0],
      [-38.5, 5.5, "palm", 1.05],
      // South blocks
      [-14.2, 30.6, "round", 1.1],
      [14.2, 30.6, "palm", 1.1],
      [-38.5, 30.6, "palm", 1.05],
      [38.5, 30.6, "round", 1.05],
      [-14.2, 46.5, "round", 1.0],
      [14.2, 46.5, "round", 1.05],
    ];
    for (const [tx, tz, kind, scale] of trees) {
      const tree = buildStylizedTree(kind, scale);
      tree.position.set(tx, 0.12, tz);
      this.root.add(tree);
    }

    // Dynamic Right-Hand-Drive City Traffic:
    // 5 vehicles drive closed turning loops around the Central Plaza & blocks,
    // 4 vehicles cruise the full avenues — all with braking, wheel spin, & corner roll!
    const ccwPlazaLoop: Array<[number, number]> = [
      [19.1, -1.1],
      [-19.1, -1.1],
      [-19.1, 28.1],
      [19.1, 28.1],
    ];
    const cwInnerLoop: Array<[number, number]> = [
      [-15.9, 2.1],
      [15.9, 2.1],
      [15.9, 24.9],
      [-15.9, 24.9],
    ];

    const loopVehicles: Array<{
      kind: VehicleKind;
      waypoints: Array<[number, number]>;
      startWp: number;
      t: number;
      speed: number;
    }> = [
      { kind: "van_mint", waypoints: ccwPlazaLoop, startWp: 0, t: 0.25, speed: 6.2 },
      { kind: "car_pink", waypoints: ccwPlazaLoop, startWp: 2, t: 0.4, speed: 7.4 },
      { kind: "scooter_red", waypoints: ccwPlazaLoop, startWp: 1, t: 0.55, speed: 8.4 },
      { kind: "sedan_teal", waypoints: cwInnerLoop, startWp: 0, t: 0.2, speed: 7.0 },
      { kind: "van_tan", waypoints: cwInnerLoop, startWp: 2, t: 0.45, speed: 5.8 },
    ];

    for (const lv of loopVehicles) {
      const built = buildStyledVehicle(lv.kind);
      const a = lv.waypoints[lv.startWp];
      const b = lv.waypoints[(lv.startWp + 1) % lv.waypoints.length];
      const sx = THREE.MathUtils.lerp(a[0], b[0], lv.t);
      const sz = THREE.MathUtils.lerp(a[1], b[1], lv.t);
      const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);

      built.root.position.set(sx, 0.06, sz);
      built.root.rotation.y = yaw;
      this.root.add(built.root);

      this.cars.push({
        obj: built.root,
        body: built.body,
        wheels: built.wheels,
        brakeLights: built.brakeLights,
        wheelRadius: built.wheelRadius,
        waypoints: lv.waypoints,
        wpIdx: (lv.startWp + 1) % lv.waypoints.length,
        cruiseSpeed: lv.speed,
        curSpeed: lv.speed * 0.6,
        yaw,
        mode: "loop",
      });
    }

    const lineVehicles: Array<{
      kind: VehicleKind;
      axis: "x" | "z";
      lane: number;
      start: number;
      dir: number;
      speed: number;
      minBound: number;
      maxBound: number;
    }> = [
      // Right-hand aligned avenues so street traffic flows seamlessly without head-on deadlocks
      { kind: "sedan_teal", axis: "x", lane: 2.35, start: -34, dir: 1, speed: 7.4, minBound: -39, maxBound: 39 },
      { kind: "van_tan", axis: "x", lane: 28.35, start: 29, dir: 1, speed: 6.2, minBound: -39, maxBound: 39 },
      { kind: "scooter_red", axis: "z", lane: -19.35, start: -17, dir: 1, speed: 8.6, minBound: -21, maxBound: 47 },
      { kind: "car_pink", axis: "z", lane: 19.35, start: 38, dir: -1, speed: 7.5, minBound: -21, maxBound: 47 },
    ];

    for (const v of lineVehicles) {
      const built = buildStyledVehicle(v.kind);
      const yaw =
        v.axis === "x"
          ? v.dir > 0
            ? Math.PI / 2
            : -Math.PI / 2
          : v.dir > 0
            ? 0
            : Math.PI;
      if (v.axis === "x") {
        built.root.position.set(v.start, 0.06, v.lane);
      } else {
        built.root.position.set(v.lane, 0.06, v.start);
      }
      built.root.rotation.y = yaw;
      this.root.add(built.root);
      this.cars.push({
        obj: built.root,
        body: built.body,
        wheels: built.wheels,
        brakeLights: built.brakeLights,
        wheelRadius: built.wheelRadius,
        waypoints: [],
        wpIdx: 0,
        cruiseSpeed: v.speed,
        curSpeed: v.speed * 0.7,
        yaw,
        mode: "line",
        axis: v.axis,
        dir: v.dir,
        minBound: v.minBound,
        maxBound: v.maxBound,
      });
    }
  }

  public update(dt: number, elapsed: number, playerPos?: THREE.Vector3) {
    const safeDt = Math.max(0.001, Math.min(0.05, dt || 0.016));
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      const pos = car.obj.position;
      const fwdX = Math.sin(car.yaw);
      const fwdZ = Math.cos(car.yaw);

      if ((car.bypassTime ?? 0) > 0) {
        car.bypassTime = Math.max(0, (car.bypassTime ?? 0) - safeDt);
      }

      // Check forward clearance ONLY for same-heading vehicles ahead (never head-on/cross deadlocks!)
      let blocked = false;
      if ((car.bypassTime ?? 0) <= 0) {
        for (let j = 0; j < this.cars.length; j++) {
          if (i === j) continue;
          const otherCar = this.cars[j];
          const other = otherCar.obj.position;
          const dx = other.x - pos.x;
          const dz = other.z - pos.z;
          const distSq = dx * dx + dz * dz;
          if (distSq < 34 && distSq > 0.01) {
            const dist = Math.sqrt(distSq);
            const forwardDot = (dx * fwdX + dz * fwdZ) / dist;
            const otherFwdX = Math.sin(otherCar.yaw);
            const otherFwdZ = Math.cos(otherCar.yaw);
            const headingDot = fwdX * otherFwdX + fwdZ * otherFwdZ;
            // Only brake for cars ahead moving in a compatible direction or very close in front
            if (forwardDot > 0.78 && ((headingDot > 0.4 && dist < 5.4) || dist < 3.1)) {
              blocked = true;
              break;
            }
          }
        }
        if (!blocked && playerPos) {
          const dx = playerPos.x - pos.x;
          const dz = playerPos.z - pos.z;
          const distSq = dx * dx + dz * dz;
          if (distSq < 18 && distSq > 0.01) {
            const dist = Math.sqrt(distSq);
            const forwardDot = (dx * fwdX + dz * fwdZ) / dist;
            if (forwardDot > 0.8 && dist < 4.0) {
              blocked = true;
            }
          }
        }
      }

      // Deadlock breaker: if stopped > 1.3s at an intersection, smoothly creep through
      if (blocked && car.curSpeed < 0.8) {
        car.blockedTime = (car.blockedTime ?? 0) + safeDt;
        if (car.blockedTime > 1.35) {
          car.blockedTime = 0;
          car.bypassTime = 1.75;
          blocked = false;
        }
      } else {
        car.blockedTime = 0;
      }

      let turnRate = 0;
      if (car.mode === "loop" && car.waypoints.length > 0) {
        const wp = car.waypoints[car.wpIdx];
        const dx = wp[0] - pos.x;
        const dz = wp[1] - pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 2.2) {
          car.wpIdx = (car.wpIdx + 1) % car.waypoints.length;
        }
        const nextWp = car.waypoints[car.wpIdx];
        const desiredYaw = Math.atan2(nextWp[0] - pos.x, nextWp[1] - pos.z);
        let diff = desiredYaw - car.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const step = Math.min(1, safeDt * 5.6) * diff;
        car.yaw += step;
        turnRate = THREE.MathUtils.clamp(diff, -1, 1);
      }

      // Smooth braking / corner slow-down / acceleration
      const cornerFactor = Math.abs(turnRate) > 0.25 ? 0.65 : 1.0;
      const targetSpeed = blocked ? 0 : car.cruiseSpeed * cornerFactor;
      const prevSpeed = car.curSpeed;
      car.curSpeed = THREE.MathUtils.lerp(
        car.curSpeed,
        targetSpeed,
        1 - Math.exp(-safeDt * (blocked ? 7.5 : 3.6)),
      );
      const isBraking = blocked || car.curSpeed < prevSpeed - 0.02;

      // Advance position along actual heading
      if (car.mode === "loop") {
        pos.x += Math.sin(car.yaw) * car.curSpeed * safeDt;
        pos.z += Math.cos(car.yaw) * car.curSpeed * safeDt;
      } else if (car.axis === "x") {
        pos.x += (car.dir ?? 1) * car.curSpeed * safeDt;
        if (pos.x > (car.maxBound ?? 39)) pos.x = car.minBound ?? -39;
        if (pos.x < (car.minBound ?? -39)) pos.x = car.maxBound ?? 39;
      } else {
        pos.z += (car.dir ?? 1) * car.curSpeed * safeDt;
        if (pos.z > (car.maxBound ?? 47)) pos.z = car.minBound ?? -21;
        if (pos.z < (car.minBound ?? -21)) pos.z = car.maxBound ?? 47;
      }

      car.obj.rotation.y = car.yaw;

      // Spin wheels proportionally to speed
      const wheelSpin = (car.curSpeed * safeDt) / Math.max(0.1, car.wheelRadius);
      for (const w of car.wheels) {
        w.rotation.x += wheelSpin;
      }

      // Realistic suspension pitch, corner roll & subtle engine idle vibration
      const targetRoll = -turnRate * 0.08 * (car.curSpeed / Math.max(1, car.cruiseSpeed));
      const targetPitch = isBraking ? 0.04 : -(car.curSpeed / Math.max(1, car.cruiseSpeed)) * 0.015;
      car.body.rotation.z = THREE.MathUtils.lerp(car.body.rotation.z, targetRoll, Math.min(1, safeDt * 8));
      car.body.rotation.x = THREE.MathUtils.lerp(car.body.rotation.x, targetPitch, Math.min(1, safeDt * 8));
      car.body.position.y = Math.sin(elapsed * 18 + i * 2) * (car.curSpeed > 0.4 ? 0.008 : 0.003);

      // Glow brake lights bright red when slowing or stopped!
      const brakeGlow = isBraking ? 1.55 : 0.32;
      for (const bm of car.brakeLights) {
        bm.emissiveIntensity = THREE.MathUtils.lerp(bm.emissiveIntensity, brakeGlow, Math.min(1, safeDt * 10));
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
    return [
      { id: "hero", x: 0, z: -12.2, w: 14.8, d: 12.4, kind: "hero" },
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

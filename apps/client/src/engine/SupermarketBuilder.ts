import * as THREE from "three";
import { FLOOR_THEMES, MARKET_PRODUCT_MAP, WALL_THEMES } from "@mashro3/shared";
import type { CustomerOrder, CustomerSimSnapshot, FurnitureKind, PlacedFurnitureRecord } from "@mashro3/shared/types";
import { models } from "./modelLoader";
import { ALL_CHARACTER_PRESETS, HeroCharacterRig } from "./HeroCharacter";
import { GROUND_Y, furnitureBounds } from "./config";
import {
  makeCardboardTexture,
  makeRegisterScreenTexture,
  makeSignTexture,
  makeSupermarketFloorTexture,
  makeLabelSprite,
} from "./textures";

interface Customer3D {
  orderId: string;
  group: THREE.Group;
  targetPos: THREE.Vector3;
  isVip: boolean;
  rig?: HeroCharacterRig;
}

export interface CounterScanItem {
  mesh: THREE.Mesh;
  orderId: string;
  itemId: string;
  scanned: boolean;
}

export class SupermarketBuilder {
  public root = new THREE.Group();
  public interactables: THREE.Object3D[] = [];
  private ceilingLights: THREE.PointLight[] = [];
  private ceilingPanels: THREE.Mesh[] = [];
  private stockItemMeshes: THREE.Mesh[] = [];
  private counterItemsGroup = new THREE.Group();
  public counterScanItems: CounterScanItem[] = [];
  private registerScreenMesh?: THREE.Mesh;
  private laserBeam?: THREE.Mesh;
  private laserTimer = 0;

  private customersGroup = new THREE.Group();
  private customerVisuals = new Map<string, Customer3D>();
  private simCustomersGroup = new THREE.Group();
  private simCustomerVisuals = new Map<
    string,
    {
      id: string;
      group: THREE.Group;
      targetPos: THREE.Vector3;
      rig?: HeroCharacterRig;
      bubble?: THREE.Sprite;
      lastBubble: string;
      lastState: string;
      patienceGroup?: THREE.Group;
      patienceFill?: THREE.Mesh;
    }
  >();
  private extraFurnitureGroup = new THREE.Group();
  private emptyFloorBoxesGroup = new THREE.Group();
  private decorPropsGroup = new THREE.Group();
  private ceilingShellGroup = new THREE.Group();
  private buildGridGroup = new THREE.Group();
  private lastOverlayGrid = 10;
  private floorMesh?: THREE.Mesh;
  private counterGroup?: THREE.Group;
  private wallMeshes: THREE.Mesh[] = [];
  private baseboardMeshes: THREE.Mesh[] = [];
  private lastDecorSig = "";
  private prevShelfCounts = new Map<string, number>();
  private floatingPops: Array<{ sprite: THREE.Sprite; vy: number; age: number; maxAge: number }> = [];
  private placementGhost: THREE.Group | null = null;
  private lastFurnitureSig = "";
  private lastFurniture: PlacedFurnitureRecord[] = [];
  private lastFurnitureGrid = 10;
  private cameraProp?: THREE.Group;
  private cameraLed?: THREE.Mesh;
  private breakerBox?: THREE.Mesh;
  private spillMesh?: THREE.Mesh;
  private heldBoxMesh?: THREE.Mesh;

  private activeCounterOrderId: string | null = null;
  private scannedCount = 0;
  private requiredScans = 2;

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.root.add(this.counterItemsGroup);
    this.root.add(this.customersGroup);
    this.root.add(this.simCustomersGroup);
    this.root.add(this.extraFurnitureGroup);
    this.root.add(this.emptyFloorBoxesGroup);
    this.root.add(this.decorPropsGroup);
    this.root.add(this.ceilingShellGroup);
    this.root.add(this.buildGridGroup);
    this.buildShell();
    this.buildAislesAndStock();
    this.buildCheckoutCounter();
    this.buildProps();
    this.buildGridOverlay(10);
  }

  private buildGridOverlay(gridSize: number) {
    this.lastOverlayGrid = gridSize;
    this.buildGridGroup.clear();
    const cellW = 11.8 / Math.max(4, gridSize);
    const cellD = 10.0 / Math.max(4, gridSize);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x3ba896, transparent: true, opacity: 0.45 });

    for (let i = 0; i <= gridSize; i++) {
      const x = -5.9 + i * cellW;
      const gV = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x, 0.03, -17.0),
        new THREE.Vector3(x, 0.03, -7.0),
      ]);
      this.buildGridGroup.add(new THREE.Line(gV, lineMat));

      const z = -17.0 + i * cellD;
      const gH = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-5.9, 0.03, z),
        new THREE.Vector3(5.9, 0.03, z),
      ]);
      this.buildGridGroup.add(new THREE.Line(gH, lineMat));
    }
    this.buildGridGroup.visible = false;
  }

  public setBuildTopDown(active: boolean) {
    this.ceilingShellGroup.visible = !active;
    this.buildGridGroup.visible = active;
  }

  public gridToWorld(gx: number, gz: number, gridSize: number): { x: number; z: number } {
    const wx = ((gx + 0.5) / Math.max(4, gridSize) - 0.5) * 11.8;
    const wz = -17.0 + ((gz + 0.5) / Math.max(4, gridSize)) * 10.0;
    return { x: wx, z: wz };
  }

  public worldToGrid(wx: number, wz: number, gridSize: number): { gx: number; gz: number } {
    const gx = Math.floor(((wx / 11.8) + 0.5) * gridSize);
    const gz = Math.floor(((wz + 17.0) / 10.0) * gridSize);
    return {
      gx: Math.max(0, Math.min(gridSize - 1, gx)),
      gz: Math.max(0, Math.min(gridSize - 1, gz)),
    };
  }

  /**
   * World-space AABBs for the live furniture layout. The builder owns the
   * dimensions, so gameplay collision and the camera spring arm can never
   * disagree with what the player sees (rotation included).
   */
  public getFurnitureColliders(): Array<{
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    minY: number;
    maxY: number;
  }> {
    const out: Array<{
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
      minY: number;
      maxY: number;
    }> = [];
    for (let i = 0; i < this.lastFurniture.length; i++) {
      const f = this.lastFurniture[i];
      // Starter checkout counter collider is already matched by static shopObstacles[0]
      if (f.id === "furn_counter_1") continue;
      const size = furnitureBounds(f.kind);
      const swap = f.rot % 2 === 1;
      const w = swap ? size.d : size.w;
      const d = swap ? size.w : size.d;
      const p = this.gridToWorld(f.gx, f.gz, this.lastFurnitureGrid);
      out.push({
        minX: p.x - w / 2,
        maxX: p.x + w / 2,
        minZ: p.z - d / 2,
        maxZ: p.z + d / 2,
        minY: GROUND_Y.shop,
        maxY: GROUND_Y.shop + size.h,
      });
    }
    return out;
  }

  private buildShell() {
    const floorTex = makeSupermarketFloorTexture();
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.48,
      metalness: 0.04,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14.2, 11.8), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.01, -12.2);
    floor.receiveShadow = true;
    this.floorMesh = floor;
    this.root.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf7eedf, roughness: 0.85 });
    const baseboardMat = new THREE.MeshStandardMaterial({ color: 0xd17954, roughness: 0.72 });

    // Back wall + baseboard
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(14.2, 4.2, 0.25), wallMat);
    backWall.position.set(0, 2.1, -18.1);
    backWall.receiveShadow = true;
    this.wallMeshes.push(backWall);
    this.root.add(backWall);

    const backTrim = new THREE.Mesh(new THREE.BoxGeometry(14.0, 0.22, 0.3), baseboardMat);
    backTrim.position.set(0, 0.11, -18.02);
    this.baseboardMeshes.push(backTrim);
    this.root.add(backTrim);

    // Side walls + baseboards
    for (const wx of [-7.0, 7.0]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.25, 4.2, 11.8), wallMat);
      side.position.set(wx, 2.1, -12.2);
      side.receiveShadow = true;
      this.wallMeshes.push(side);
      this.root.add(side);

      const sTrim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 11.6), baseboardMat);
      sTrim.position.set(wx, 0.11, -12.2);
      this.baseboardMeshes.push(sTrim);
      this.root.add(sTrim);
    }

    // Wooden back-room storage door on right-back wall (matching Image 1!)
    const woodDoorFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 2.65, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xc9a374, roughness: 0.7 }),
    );
    woodDoorFrame.position.set(4.1, 1.35, -17.95);
    const woodDoorPanel = new THREE.Mesh(
      new THREE.BoxGeometry(1.28, 2.42, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xdec094, roughness: 0.72 }),
    );
    woodDoorPanel.position.set(4.1, 1.28, -17.92);
    const doorKnob = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0x9b6d41, roughness: 0.4 }),
    );
    doorKnob.position.set(4.6, 1.18, -17.81);
    this.root.add(woodDoorFrame, woodDoorPanel, doorKnob);

    // Ceiling
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(14.2, 11.8),
      new THREE.MeshStandardMaterial({ color: 0xf1e5d1, roughness: 0.92 }),
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, 4.18, -12.2);
    this.ceilingShellGroup.add(ceil);

    // Mustard-Gold Track Rail + 4 Hanging Dome Pendant Lamps (Image 1!)
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe3ac48, roughness: 0.55 });
    const backRail = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.1, 0.14), railMat);
    backRail.position.set(-0.5, 3.65, -16.6);
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 6.2), railMat);
    sideRail.position.set(4.8, 3.65, -13.5);
    this.ceilingShellGroup.add(backRail, sideRail);

    const bulbMatBase = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xffd578,
      emissiveIntensity: 1.15,
    });
    for (const [lx, lz] of [
      [-4.2, -16.2],
      [-0.4, -16.2],
      [4.5, -14.8],
      [4.5, -11.2],
    ]) {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 8), railMat);
      stem.position.set(lx, 3.45, lz);
      const shade = new THREE.Mesh(
        new THREE.ConeGeometry(0.38, 0.34, 16, 1, true),
        new THREE.MeshStandardMaterial({ color: 0xe6af4b, roughness: 0.45, side: THREE.DoubleSide }),
      );
      shade.position.set(lx, 3.18, lz);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), bulbMatBase.clone());
      bulb.position.set(lx, 3.06, lz);
      this.ceilingShellGroup.add(stem, shade, bulb);
      this.ceilingPanels.push(bulb);

      const light = new THREE.PointLight(0xfff1d0, 10.5, 14, 1.35);
      light.position.set(lx, 2.9, lz);
      this.root.add(light);
      this.ceilingLights.push(light);
    }

    // Center warm fill light over aisles & checkout
    const centerFill = new THREE.PointLight(0xfff4df, 6.5, 16, 1.3);
    centerFill.position.set(-0.8, 3.6, -10.8);
    this.root.add(centerFill);
    this.ceilingLights.push(centerFill);

    // Back wall Arabic aisle banner
    const aisleSign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 1.05),
      new THREE.MeshStandardMaterial({
        map: makeSignTexture("المشروع سوبر ماركت", "جودة مضمونة · أسعار الحي", "#1F4B4F", "#7FBFB0"),
      }),
    );
    aisleSign.position.set(-1.4, 3.25, -17.95);
    this.root.add(aisleSign);
  }

  private buildAislesAndStock() {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb7804f, roughness: 0.78 });
    const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x916138, roughness: 0.8 });

    // Back-Wall Stepped Wooden Produce Racks (apples, oranges, cabbages, carrots!)
    const produceBins: Array<{ x: number; z: number; color: number; kind: "sphere" | "carrot" }> = [
      { x: -5.0, z: -16.9, color: 0xdd4b39, kind: "sphere" },
      { x: -3.6, z: -16.9, color: 0xf2a93b, kind: "sphere" },
      { x: -2.2, z: -16.9, color: 0x6db354, kind: "sphere" },
      { x: -0.8, z: -16.9, color: 0xf07829, kind: "carrot" },
      { x: 0.6, z: -16.9, color: 0xe35542, kind: "sphere" },
    ];
    for (const bin of produceBins) {
      const rack = new THREE.Group();
      rack.position.set(bin.x, 0, bin.z);

      const stand = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.72, 1.15), woodDarkMat);
      stand.position.y = 0.36;
      stand.castShadow = true;
      const tray = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.24, 1.1), woodMat);
      tray.position.set(0, 0.8, 0.04);
      tray.rotation.x = 0.22;
      tray.castShadow = true;
      rack.add(stand, tray);

      const pMat = new THREE.MeshStandardMaterial({ color: bin.color, roughness: 0.5 });
      for (let r = 0; r < 2; r++) {
        for (let c = -2; c <= 2; c++) {
          const item =
            bin.kind === "carrot"
              ? new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 7), pMat)
              : new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), pMat);
          item.position.set(c * 0.2, 0.96 - r * 0.06, -0.18 + r * 0.34);
          if (bin.kind === "carrot") item.rotation.x = Math.PI / 2;
          rack.add(item);
        }
      }
      this.root.add(rack);

      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 1.5, 1.2),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.position.set(bin.x, 0.75, bin.z);
      hit.userData = {
        action: "interact_shelf",
        labelAr: "🥬 خضار وفواكه طازجة — اضغط لرصّ البضاعة",
      };
      this.root.add(hit);
      this.interactables.push(hit);
    }
  }

  private buildCheckoutCounterMesh(target: THREE.Group, scaleX = 1.0) {
    const coralMat = new THREE.MeshStandardMaterial({ color: 0xec7b5e, roughness: 0.52 });
    const mintMat = new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.48 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xf5ecdc, roughness: 0.55 });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x2f363d, roughness: 0.82 });
    const slatMat = new THREE.MeshStandardMaterial({ color: 0x454f58, roughness: 0.72 });

    // Mint bottom plinth trim + rounded coral-terracotta base
    const mintPlinth = new THREE.Mesh(new THREE.BoxGeometry(2.96 * scaleX, 0.1, 1.14), mintMat);
    mintPlinth.position.set(0, 0.05, 0);
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.86 * scaleX, 0.84, 1.06), coralMat);
    base.position.set(0, 0.52, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    const creamTop = new THREE.Mesh(new THREE.BoxGeometry(2.94 * scaleX, 0.07, 1.12), creamMat);
    creamTop.position.set(0, 0.96, 0);
    target.add(mintPlinth, base, creamTop);

    for (const ex of [-1.42 * scaleX, 1.42 * scaleX]) {
      const capPlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.1, 16), mintMat);
      capPlinth.position.set(ex, 0.05, 0);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.53, 0.53, 0.84, 16), coralMat);
      cap.position.set(ex, 0.52, 0);
      cap.castShadow = true;
      const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.07, 16), creamMat);
      capTop.position.set(ex, 0.96, 0);
      target.add(capPlinth, cap, capTop);
    }

    // Dark ribbed conveyor belt + raised cream belt edge rails
    const beltW = 1.56 * scaleX;
    const belt = new THREE.Mesh(new THREE.BoxGeometry(beltW, 0.05, 0.6), beltMat);
    belt.position.set(0.45 * scaleX, 1.01, 0);
    target.add(belt);
    for (let s = 0; s < 5; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.015, 0.58), slatMat);
      slat.position.set((-0.18 + s * 0.31) * scaleX, 1.038, 0);
      target.add(slat);
    }
    for (const rz of [-0.32, 0.32]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(beltW + 0.06, 0.09, 0.05), creamMat);
      rail.position.set(0.45 * scaleX, 1.03, rz);
      target.add(rail);
    }

    // Curved Coral & Mint Overhead Barcode Scanner Arch
    const archLeft = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.62, 0.11), coralMat);
    archLeft.position.set(0.16 * scaleX, 1.3, -0.35);
    const archRight = archLeft.clone();
    archRight.position.set(0.16 * scaleX, 1.3, 0.35);
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 0.78), coralMat);
    archTop.position.set(0.16 * scaleX, 1.62, 0);
    const scannerHead = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.24), mintMat);
    scannerHead.position.set(0.16 * scaleX, 1.63, 0);
    target.add(archLeft, archRight, archTop, scannerHead);

    // Rotary Mint Shopping Bag Carousel at end of counter
    const carouselBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.06, 12), creamMat);
    carouselBase.position.set(-1.18 * scaleX, 1.02, 0.22);
    const carouselPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 8), creamMat);
    carouselPole.position.set(-1.18 * scaleX, 1.16, 0.22);
    target.add(carouselBase, carouselPole);
    for (const bx of [-0.12, 0.12]) {
      const bag = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.12), mintMat);
      bag.position.set(-1.18 * scaleX + bx, 1.15, 0.22);
      target.add(bag);
    }

    // Protruding Open Cash Drawer + colored bills beside Register
    const drawerFrame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.38), coralMat);
    drawerFrame.position.set(-0.82 * scaleX, 1.03, -0.18);
    const openTray = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.26), mintMat);
    openTray.position.set(-0.82 * scaleX, 1.03, -0.34);
    const billPink = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, 0.14), new THREE.MeshStandardMaterial({ color: 0xf497a9 }));
    billPink.position.set(-0.91 * scaleX, 1.065, -0.34);
    const billMint = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, 0.14), mintMat);
    billMint.position.set(-0.82 * scaleX, 1.065, -0.34);
    const billGold = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, 0.14), new THREE.MeshStandardMaterial({ color: 0xe8b04b }));
    billGold.position.set(-0.73 * scaleX, 1.065, -0.34);
    target.add(drawerFrame, openTray, billPink, billMint, billGold);

    // Mint + Coral POS Card Terminal with inserted Visa Card
    const posBody = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.25), mintMat);
    posBody.position.set(-0.42 * scaleX, 1.05, 0.18);
    posBody.rotation.x = -0.22;
    const posScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.13, 0.08),
      new THREE.MeshBasicMaterial({ color: 0x172f32 }),
    );
    posScreen.position.set(-0.42 * scaleX, 1.1, 0.16);
    posScreen.rotation.x = -Math.PI / 2 - 0.22;
    const visaCard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.01, 0.08), coralMat);
    visaCard.position.set(-0.42 * scaleX, 1.03, 0.31);
    target.add(posBody, posScreen, visaCard);

    models.spawnInto(target, "mini-shop_cash-register.glb", {
      x: -0.82 * scaleX,
      y: 1.07,
      z: -0.12,
      rotY: Math.PI,
      fitHeight: 0.36,
    });
  }

  private buildCheckoutCounter() {
    const counterGroup = new THREE.Group();
    counterGroup.position.set(-4.2, 0, -9.2);
    this.counterGroup = counterGroup;

    this.buildCheckoutCounterMesh(counterGroup, 1.0);

    // Compact LCD Register Screen on slender stand facing the cashier
    const standPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.42, 8),
      new THREE.MeshStandardMaterial({ color: 0x2b3438, roughness: 0.5 }),
    );
    standPole.position.set(-0.82, 1.32, -0.24);
    this.registerScreenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.58, 0.34),
      new THREE.MeshBasicMaterial({
        map: makeRegisterScreenTexture(["الكاشير جاهز", "0 ج.م", "اضغط على المنتجات"]),
      }),
    );
    this.registerScreenMesh.position.set(-0.82, 1.62, -0.24);
    this.registerScreenMesh.rotation.y = Math.PI;
    counterGroup.add(standPole, this.registerScreenMesh);

    // Red laser scanner beam inside overhead coral arch
    this.laserBeam = new THREE.Mesh(
      new THREE.PlaneGeometry(0.58, 0.045),
      new THREE.MeshBasicMaterial({ color: 0xff2b2b, side: THREE.DoubleSide, transparent: true, opacity: 0 }),
    );
    this.laserBeam.position.set(0.16, 1.16, 0);
    this.laserBeam.rotation.x = Math.PI / 2;
    counterGroup.add(this.laserBeam);

    // Clickable register complete-sale trigger
    const regHit = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.1, 1.1),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    regHit.position.set(-0.82, 1.3, 0);
    regHit.userData = {
      action: "finish_checkout",
      labelAr: "💵 اضغط على الكاشير لإتمام الدفع للزبون",
    };
    counterGroup.add(regHit);
    this.interactables.push(regHit);

    this.root.add(counterGroup);
  }

  private buildProps() {
    // Electrical breaker box on back right wall
    this.breakerBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.75, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x627074, roughness: 0.5, metalness: 0.4 }),
    );
    this.breakerBox.position.set(5.4, 1.6, -17.95);
    this.breakerBox.userData = {
      action: "fix_power",
      labelAr: "⚡ لوحة الكهرباء — اضغط لإعادة تشغيل النور",
    };
    this.root.add(this.breakerBox);
    this.interactables.push(this.breakerBox);

    // Wall Security Camera (shown when installed!)
    this.cameraProp = new THREE.Group();
    this.cameraProp.position.set(-6.3, 3.3, -17.4);
    const camBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.18, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.3 }),
    );
    camBody.rotation.set(0.45, -0.6, 0);
    this.cameraLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.04, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2222 }),
    );
    this.cameraLed.position.set(0.1, 0.08, 0.22);
    this.cameraProp.add(camBody, this.cameraLed);
    this.cameraProp.visible = false;
    this.root.add(this.cameraProp);

    // Floor spill puddle (shown when cleanliness drops)
    this.spillMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.72, 0.02, 16),
      new THREE.MeshStandardMaterial({
        color: 0x7b4c2e,
        roughness: 0.1,
        metalness: 0.2,
        transparent: true,
        opacity: 0.85,
      }),
    );
    this.spillMesh.position.set(0.2, 0.02, -10.5);
    this.spillMesh.visible = false;
    this.spillMesh.userData = {
      action: "clean_spill",
      labelAr: "🧹 بقعة على الأرض — اضغط لمسحها (+نظافة)",
    };
    this.root.add(this.spillMesh);
    this.interactables.push(this.spillMesh);

    // MarketOS PC / Tablet Desk on left wall for Wholesale Ordering, Pricing & Upgrades!
    const pcDesk = new THREE.Group();
    pcDesk.position.set(-5.95, 0, -14.0);
    pcDesk.rotation.y = Math.PI / 2;

    const deskTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.08, 0.75),
      new THREE.MeshStandardMaterial({ color: 0xc59361, roughness: 0.72 }),
    );
    deskTop.position.y = 0.78;
    deskTop.castShadow = true;
    const deskLegL = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.76, 0.65),
      new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.5 }),
    );
    deskLegL.position.set(-0.65, 0.38, 0);
    const deskLegR = deskLegL.clone();
    deskLegR.position.set(0.65, 0.38, 0);

    const monitorFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.48, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.4 }),
    );
    monitorFrame.position.set(0, 1.15, -0.18);
    const monitorScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.4),
      new THREE.MeshStandardMaterial({
        map: makeRegisterScreenTexture(["MarketOS PC", "طلب بضاعة 📦", "تسعير وتوسعة"]),
        emissive: 0x56d8c4,
        emissiveIntensity: 0.35,
      }),
    );
    monitorScreen.position.set(0, 1.15, -0.145);

    const pcTag = makeLabelSprite("🖥️ كمبيوتر MarketOS", "#1F4B4F", "#FFF6DF", 1.8);
    pcTag.position.set(0, 1.75, -0.1);

    const pcHit = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 1.6, 1.0),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    pcHit.position.set(0, 0.9, 0);
    pcHit.userData = {
      action: "open_pc",
      labelAr: "🖥️ اضغط لفتح كمبيوتر MarketOS (طلبات الجملة والتسعير والأثاث)",
    };

    pcDesk.add(deskTop, deskLegL, deskLegR, monitorFrame, monitorScreen, pcTag, pcHit);
    this.root.add(pcDesk);
    this.interactables.push(pcHit);
  }

  public attachHeldBox(parent: THREE.Object3D, offset = new THREE.Vector3(0, 0.9, 0.42)) {
    if (!this.heldBoxMesh) {
      this.heldBoxMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.28, 0.36),
        new THREE.MeshStandardMaterial({ color: 0xc8925b, roughness: 0.85 }),
      );
      this.heldBoxMesh.castShadow = true;
    }
    this.heldBoxMesh.position.copy(offset);
    parent.add(this.heldBoxMesh);
    this.heldBoxMesh.visible = false;
  }

  public setHoldingBox(holding: boolean) {
    if (this.heldBoxMesh) {
      this.heldBoxMesh.visible = holding;
    }
  }

  public syncState(opts: {
    stock: number;
    cleanliness: number;
    cameraInstalled: boolean;
    powerOutage: boolean;
    orders: CustomerOrder[];
    emptyBoxesOnFloor?: number;
    furniture?: PlacedFurnitureRecord[];
    gridSize?: number;
    customers?: CustomerSimSnapshot[];
    prices?: Record<string, number>;
    floorTheme?: string;
    wallTheme?: string;
    decorProps?: string[];
  }) {
    // Visual shelf product visibility proportional to stock
    const visibleItems = Math.min(
      this.stockItemMeshes.length,
      Math.round((Math.min(50, opts.stock) / 50) * this.stockItemMeshes.length),
    );
    this.stockItemMeshes.forEach((m, i) => {
      m.visible = i < visibleItems;
    });

    if (this.cameraProp) {
      this.cameraProp.visible = opts.cameraInstalled;
    }

    if (this.spillMesh) {
      this.spillMesh.visible = opts.cleanliness < 78;
    }

    if (typeof opts.emptyBoxesOnFloor === "number") {
      this.syncEmptyFloorBoxes(opts.emptyBoxesOnFloor);
    }

    if (opts.furniture && opts.gridSize) {
      if (opts.gridSize !== this.lastOverlayGrid) {
        const prevVis = this.buildGridGroup.visible;
        this.buildGridOverlay(opts.gridSize);
        this.buildGridGroup.visible = prevVis;
      }
      this.syncDynamicFurniture(opts.furniture, opts.gridSize, opts.prices);
    }

    if (opts.customers && opts.gridSize) {
      this.syncSimCustomers(opts.customers, opts.gridSize);
    }

    if (opts.floorTheme || opts.wallTheme || opts.decorProps) {
      this.syncDecor(opts.floorTheme || "terracotta_cream", opts.wallTheme || "pastel_cream", opts.decorProps || []);
    }

    // Power outage lights
    this.ceilingLights.forEach((l) => {
      l.intensity = opts.powerOutage ? 0.6 : 9.5;
      l.color.setHex(opts.powerOutage ? 0xff4c3b : 0xfff5e0);
    });
    this.ceilingPanels.forEach((p) => {
      (p.material as THREE.MeshStandardMaterial).emissiveIntensity = opts.powerOutage ? 0.05 : 1.0;
    });
    if (this.breakerBox) {
      (this.breakerBox.material as THREE.MeshStandardMaterial).emissive.setHex(
        opts.powerOutage ? 0xff7700 : 0x000000,
      );
    }

    // Sync customer 3D queue & conveyor belt (supports both live CustomerSimSnapshot & legacy orders)
    this.syncCustomers(opts.orders);
    const activeSimCust =
      opts.customers?.find((c) => c.state === "checking_out") ||
      opts.customers?.find((c) => c.state === "queued");
    this.syncCounterBelt(opts.orders[0], activeSimCust);
  }

  private syncCustomers(orders: CustomerOrder[]) {
    const activeIds = new Set(orders.map((o) => o.id));
    for (const [id, vis] of this.customerVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.customersGroup.remove(vis.group);
        this.customerVisuals.delete(id);
      }
    }

    orders.forEach((order, idx) => {
      const targetPos = new THREE.Vector3(-4.0, 0.02, -7.8 + idx * 1.15);
      let vis = this.customerVisuals.get(order.id);
      if (!vis) {
        const grp = new THREE.Group();
        grp.position.set(0, 0.02, -6.2); // Enter right from the street glass door!
        const preset = order.isVip
          ? "finance"
          : ALL_CHARACTER_PRESETS[idx % ALL_CHARACTER_PRESETS.length];
        const rig = new HeroCharacterRig(preset);
        rig.rotation.y = Math.PI;
        grp.add(rig);
        const created: Customer3D = { orderId: order.id, group: grp, targetPos, isVip: Boolean(order.isVip), rig };

        // Overhead status ring
        const halo = new THREE.Mesh(
          new THREE.RingGeometry(0.22, 0.3, 16),
          new THREE.MeshBasicMaterial({
            color: order.isVip ? 0xe8b04b : 0x7fbfb0,
            side: THREE.DoubleSide,
          }),
        );
        halo.rotation.x = -Math.PI / 2;
        halo.position.y = 1.9;
        grp.add(halo);

        const tag = makeLabelSprite(order.isVip ? "VIP زبون" : "زبون", "#1F4B4F", "#FFF6DF", 1.3);
        tag.position.set(0, 2.22, 0);
        grp.add(tag);

        this.customersGroup.add(grp);
        vis = created;
        this.customerVisuals.set(order.id, vis);
      }
      vis.targetPos.copy(targetPos);
    });
  }

  public pulseScannerLaser() {
    this.laserTimer = 0.25;
    if (this.laserBeam) {
      (this.laserBeam.material as THREE.MeshBasicMaterial).opacity = 0.95;
    }
  }

  private syncCounterBelt(frontOrder?: CustomerOrder, simCust?: CustomerSimSnapshot) {
    if (!frontOrder && !simCust) {
      if (this.activeCounterOrderId !== null) {
        this.activeCounterOrderId = null;
        this.clearCounterBelt();
        this.updateRegisterScreen(["في انتظار زبون", "الشيفت شغال", "جاهز للمسح 🔍"]);
      }
      return;
    }

    if (frontOrder) {
      if (this.activeCounterOrderId === frontOrder.id) return;
      this.activeCounterOrderId = frontOrder.id;
      this.scannedCount = 0;
      this.requiredScans = 2;
      this.clearCounterBelt();

      const itemColors = [0xf07a5b, 0x7fbfb0, 0xe8b04b];
      for (let i = 0; i < this.requiredScans; i++) {
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.32, 0.24),
          new THREE.MeshStandardMaterial({ color: itemColors[i % itemColors.length], roughness: 0.4 }),
        );
        box.position.set(-4.2 + i * 0.45, 1.16, -9.2);
        box.castShadow = true;
        box.userData = {
          action: "scan_item",
          orderId: frontOrder.id,
          itemId: frontOrder.itemId,
          scanIdx: i,
          labelAr: `🔍 اضغط لمسح ${frontOrder.itemLabelAr} (${i + 1}/${this.requiredScans})`,
        };
        this.counterItemsGroup.add(box);
        this.interactables.push(box);
        this.counterScanItems.push({
          mesh: box,
          orderId: frontOrder.id,
          itemId: frontOrder.itemId,
          scanned: false,
        });
      }

      this.updateRegisterScreen([
        `${frontOrder.nameAr}: ${frontOrder.itemLabelAr}`,
        `السعر: ${frontOrder.price} ج.م`,
        `امسح المنتجات (0/${this.requiredScans})`,
      ]);
      return;
    }

    if (simCust) {
      const sig = `${simCust.id}_${simCust.cartItems.length}_${simCust.totalPrice}`;
      if (this.activeCounterOrderId === sig) return;
      this.activeCounterOrderId = sig;
      this.clearCounterBelt();

      const flatUnits: Array<{ productId: string; labelAr: string }> = [];
      for (const line of simCust.cartItems) {
        const qty = Math.max(1, line.qty || 1);
        for (let q = 0; q < qty && flatUnits.length < 8; q++) {
          flatUnits.push({ productId: line.productId, labelAr: line.labelAr });
        }
      }
      const originX = this.counterGroup ? this.counterGroup.position.x : -4.2;
      const originZ = this.counterGroup ? this.counterGroup.position.z : -9.2;
      flatUnits.forEach((u, i) => {
        const def = MARKET_PRODUCT_MAP[u.productId];
        const col = def ? new THREE.Color(def.colorHex) : new THREE.Color(0xf07a5b);
        const box = new THREE.Mesh(
          def?.category === "fridge"
            ? new THREE.CylinderGeometry(0.085, 0.085, 0.24, 10)
            : new THREE.BoxGeometry(0.18, 0.24, 0.16),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.42 }),
        );
        box.position.set(originX + 0.95 - i * 0.16, 1.16, originZ + (i % 2 === 0 ? -0.09 : 0.09));
        box.castShadow = true;
        box.userData = {
          action: "scan_item",
          isSimOrder: true,
          customerId: simCust.id,
          scanIdx: i,
          labelAr: `🔍 ${u.labelAr} (${simCust.nameAr}) — اضغط لفتح السكانر`,
        };
        this.counterItemsGroup.add(box);
        this.interactables.push(box);
      });

      const unitTotal = simCust.cartItems.reduce((s, x) => s + x.qty, 0);
      this.updateRegisterScreen([
        `🧾 ${simCust.nameAr} (${unitTotal} قطع)`,
        `الإجمالي: ${simCust.totalPrice} ج.م`,
        simCust.paymentMethod === "cash" ? "الدفع: 💵 كاش" : "الدفع: 💳 فيزا",
      ]);
    }
  }

  public setCounterScannedState(scannedMask: number[]) {
    const originX = this.counterGroup ? this.counterGroup.position.x : -4.2;
    this.counterItemsGroup.children.forEach((ch, idx) => {
      const m = ch as THREE.Mesh;
      const done = scannedMask.includes(idx);
      if (done) {
        m.position.x = originX - 0.65 - (idx % 3) * 0.12;
        m.scale.setScalar(0.75);
        (m.material as THREE.MeshStandardMaterial).emissive.setHex(0x2f7a68);
      }
    });
  }

  public scanCounterItem(scanIdx: number): { orderId: string; itemId: string; readyToPay: boolean } | null {
    const entry = this.counterScanItems[scanIdx];
    if (!entry || entry.scanned) return null;

    entry.scanned = true;
    entry.mesh.position.x -= 0.5;
    entry.mesh.scale.setScalar(0.6);
    (entry.mesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x2f7a68);
    this.scannedCount += 1;

    // Flash red barcode laser!
    this.laserTimer = 0.22;
    if (this.laserBeam) {
      (this.laserBeam.material as THREE.MeshBasicMaterial).opacity = 0.95;
    }

    const ready = this.scannedCount >= this.requiredScans;
    this.updateRegisterScreen(
      ready
        ? ["تم المسح ✅", "اضغط الكاشير", "لإتمام الدفع 💵"]
        : [`تم مسح ${this.scannedCount}/${this.requiredScans}`, "امسح المنتج التالي 🔍"],
    );

    return { orderId: entry.orderId, itemId: entry.itemId, readyToPay: ready };
  }

  public getFrontOrder(): { orderId: string; itemId: string } | null {
    const first = this.counterScanItems[0];
    return first ? { orderId: first.orderId, itemId: first.itemId } : null;
  }

  private clearCounterBelt() {
    while (this.counterItemsGroup.children.length > 0) {
      this.counterItemsGroup.remove(this.counterItemsGroup.children[0]);
    }
    this.counterScanItems = [];
    this.interactables = this.interactables.filter((o) => o.userData?.action !== "scan_item");
  }

  private updateRegisterScreen(lines: string[]) {
    if (!this.registerScreenMesh) return;
    const mat = this.registerScreenMesh.material as THREE.MeshBasicMaterial;
    mat.map = makeRegisterScreenTexture(lines);
    mat.needsUpdate = true;
  }

  public update(dt: number, elapsed: number) {
    // Customer queue smooth walk
    const lerp = Math.min(1, dt * 3.5);
    for (const c of this.customerVisuals.values()) {
      const before = c.group.position.clone();
      c.group.position.lerp(c.targetPos, lerp);
      c.group.position.y = 0.02;
      const moved = dt > 0 ? before.distanceTo(c.group.position) / dt : 0;

      if (c.rig) {
        c.rig.playLocomotion(Math.min(moved, 4), 4.4);
        c.rig.update(dt);
        // Face the checkout queue destination while walking
        const dir = c.targetPos.clone().sub(c.group.position);
        if (dir.lengthSq() > 0.004) {
          c.group.rotation.y = Math.atan2(dir.x, dir.z);
        }
      }
    }

    // Laser beam fade
    if (this.laserTimer > 0) {
      this.laserTimer -= dt;
      if (this.laserTimer <= 0 && this.laserBeam) {
        (this.laserBeam.material as THREE.MeshBasicMaterial).opacity = 0;
      }
    }

    // Blink security camera LED
    if (this.cameraLed && this.cameraProp?.visible) {
      this.cameraLed.visible = Math.floor(elapsed * 2) % 2 === 0;
    }

    // Smoothly walk server-driven A* Customer AI walkers inside the shop
    for (const sc of this.simCustomerVisuals.values()) {
      const before = sc.group.position.clone();
      sc.group.position.lerp(sc.targetPos, Math.min(1, dt * 5.2));
      sc.group.position.y = 0.02;
      const moved = dt > 0 ? before.distanceTo(sc.group.position) / dt : 0;
      if (sc.rig) {
        sc.rig.playLocomotion(Math.min(moved, 4), 4.4);
        sc.rig.update(dt);
        const dir = sc.targetPos.clone().sub(sc.group.position);
        if (dir.lengthSq() > 0.002) {
          sc.group.rotation.y = Math.atan2(dir.x, dir.z);
        }
      }
    }

    // Floating +1 restock & happy/angry particle pops
    for (let i = this.floatingPops.length - 1; i >= 0; i--) {
      const fp = this.floatingPops[i];
      fp.age += dt;
      fp.sprite.position.y += fp.vy * dt;
      (fp.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - fp.age / fp.maxAge);
      if (fp.age >= fp.maxAge) {
        this.root.remove(fp.sprite);
        this.floatingPops.splice(i, 1);
      }
    }
  }

  public spawnFloatingPop(text: string, worldPos: THREE.Vector3, bg = "#7FBFB0", fg = "#0F2E30", scale = 1.2) {
    const sp = makeLabelSprite(text, bg, fg, scale);
    sp.position.copy(worldPos);
    (sp.material as THREE.SpriteMaterial).transparent = true;
    this.root.add(sp);
    this.floatingPops.push({ sprite: sp, vy: 1.15, age: 0, maxAge: 1.35 });
  }

  private syncEmptyFloorBoxes(count: number) {
    if (this.emptyFloorBoxesGroup.children.length === count) return;
    this.emptyFloorBoxesGroup.clear();
    const boxMat = new THREE.MeshStandardMaterial({ map: makeCardboardTexture(), roughness: 0.85 });
    for (let i = 0; i < Math.min(6, count); i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.34, 0.45), boxMat);
      b.position.set(-2.2 + (i % 3) * 0.9, 0.18, -11.4 + Math.floor(i / 3) * 0.8);
      b.rotation.y = i * 0.6;
      b.castShadow = true;
      this.emptyFloorBoxesGroup.add(b);
    }
  }

  private syncDynamicFurniture(list: PlacedFurnitureRecord[], gridSize: number, prices?: Record<string, number>) {
    // Keep the live layout so physics/camera can ask the builder for colliders
    // that always match the meshes below (including rotation and grid tier).
    this.lastFurniture = list;
    this.lastFurnitureGrid = gridSize;
    const sig = JSON.stringify(list) + `_${gridSize}_${JSON.stringify(prices || {})}`;
    if (sig === this.lastFurnitureSig) return;
    this.lastFurnitureSig = sig;

    this.extraFurnitureGroup.clear();
    this.interactables = this.interactables.filter((o) => o.userData?.action !== "furniture_slot");

    for (const f of list) {
      const isStarterCounter = f.id === "furn_counter_1";
      const pos = isStarterCounter && f.gx === 2 && f.gz === 7
        ? { x: -4.2, z: -9.2 }
        : this.gridToWorld(f.gx, f.gz, gridSize);

      if (isStarterCounter && this.counterGroup) {
        this.counterGroup.position.set(pos.x, 0, pos.z);
        this.counterGroup.rotation.y = f.gx === 2 && f.gz === 7 && f.rot === 0 ? 0 : f.rot * (Math.PI / 2);
      }

      const grp = new THREE.Group();
      grp.position.set(pos.x, 0, pos.z);
      grp.rotation.y = isStarterCounter && f.gx === 2 && f.gz === 7 && f.rot === 0 ? 0 : f.rot * (Math.PI / 2);

      if (!isStarterCounter) {
        if (f.kind === "shelf_mint") {
          const terraMat = new THREE.MeshStandardMaterial({ color: 0xc4623f, roughness: 0.62 });
          const mintMat = new THREE.MeshStandardMaterial({ color: 0x85cbbd, roughness: 0.48 });
          const mintDarkMat = new THREE.MeshStandardMaterial({ color: 0x62aa9b, roughness: 0.52 });
          const labelStripMat = new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.4 });

          const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.16, 0.96), terraMat);
          plinth.position.y = 0.08;
          plinth.castShadow = true;
          plinth.receiveShadow = true;

          const spine = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.56, 0.1), mintDarkMat);
          spine.position.y = 0.92;
          spine.castShadow = true;

          for (const px of [-0.79, 0.79]) {
            const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.62, 0.18), mintDarkMat);
            pillar.position.set(px, 0.94, 0);
            pillar.castShadow = true;
            grp.add(pillar);
          }

          grp.add(plinth, spine);

          for (const sy of [0.2, 0.56, 0.92, 1.28]) {
            const tier = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.055, 0.86), mintMat);
            tier.position.y = sy;
            tier.castShadow = true;
            grp.add(tier);
            for (const sz of [0.435, -0.435]) {
              const strip = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 0.014), labelStripMat);
              strip.position.set(0, sy - 0.005, sz);
              grp.add(strip);
            }
          }
        } else if (f.kind === "fridge_double") {
          const fr = new THREE.Mesh(
            new THREE.BoxGeometry(1.3, 1.9, 0.8),
            new THREE.MeshStandardMaterial({ color: 0xf4eee2, roughness: 0.4 }),
          );
          fr.position.y = 0.95;
          fr.castShadow = true;
          const gl = new THREE.Mesh(
            new THREE.BoxGeometry(1.1, 1.4, 0.08),
            new THREE.MeshStandardMaterial({ color: 0xdaf6fa, emissive: 0x8de3ef, emissiveIntensity: 0.5 }),
          );
          gl.position.set(0, 1.0, 0.39);
          grp.add(fr, gl);
        } else if (f.kind === "counter_coral") {
          this.buildCheckoutCounterMesh(grp, 0.58);
          const badge = makeLabelSprite("🧾 كاشير", "#1F4B4F", "#FFF6DF", 1.1);
          badge.position.set(0, 1.95, 0);
          grp.add(badge);
        } else {
          const rk = new THREE.Mesh(
            new THREE.BoxGeometry(1.4, 1.5, 0.8),
            new THREE.MeshStandardMaterial({ color: 0xb7804f, roughness: 0.78 }),
          );
          rk.position.y = 0.75;
          rk.castShadow = true;
          grp.add(rk);
        }
      }

      // Floating stock & price badges showing real product counts + retail prices on this shelf/fridge!
      if (f.kind === "shelf_mint" || f.kind === "fridge_double") {
        const pA = MARKET_PRODUCT_MAP[f.productA];
        const pB = MARKET_PRODUCT_MAP[f.productB];
        const prA = pA ? prices?.[pA.id] ?? pA.recommendedPrice : 0;
        const prB = pB ? prices?.[pB.id] ?? pB.recommendedPrice : 0;
        const partA = pA ? `${pA.emoji}${f.countA}(${prA}ج)` : "⬜";
        const partB = pB ? `${pB.emoji}${f.countB}(${prB}ج)` : "⬜";
        const label = `${partA} · ${partB}`;
        const tag = makeLabelSprite(label, "#1F4B4F", "#FFF6DF", 1.45);
        tag.position.set(0, 2.08, 0);
        grp.add(tag);

        // Spawn +1 / +N floating restock pop animation when stock rises
        const total = f.countA + f.countB;
        const prevTotal = this.prevShelfCounts.get(f.id);
        if (typeof prevTotal === "number" && total > prevTotal) {
          this.spawnFloatingPop(`+${total - prevTotal} 📦`, new THREE.Vector3(pos.x, 1.95, pos.z), "#7FBFB0", "#0F2E30", 1.25);
        }
        this.prevShelfCounts.set(f.id, total);

        // Visual 1-by-1 item rendering per slot across all 4 tiers × 2 sides of the gondola!
        if (!isStarterCounter) {
          const slots = Array.isArray(f.slots) && f.slots.length > 0 ? f.slots : [];
          const tierHeights = [0.24, 0.6, 0.96, 1.32];
          if (slots.length > 0) {
            slots.forEach((sl, sIdx) => {
              if (!sl.productId || sl.count <= 0) return;
              const sp = MARKET_PRODUCT_MAP[sl.productId];
              const col = sp ? new THREE.Color(sp.colorHex) : new THREE.Color(0xe8b04b);
              const tier = Math.floor(sIdx / 2) % 4;
              const sideSign = sIdx % 2 === 0 ? -1 : 1;
              const bayCenter = sideSign * 0.37;
              const isCylinder = sl.productId === "soda" || sl.productId === "coffee" || sl.productId === "cleaning";
              const count = Math.min(12, sl.count);
              const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.42 });

              for (let k = 0; k < count; k++) {
                const colIdx = k % 6;
                const rowDepth = Math.floor(k / 6);
                const ix = bayCenter - 0.25 + colIdx * 0.1;
                const iz = f.kind === "fridge_double"
                  ? 0.24 - rowDepth * 0.14
                  : rowDepth === 0 ? 0.27 : -0.27;
                const itemMesh = new THREE.Mesh(
                  isCylinder
                    ? new THREE.CylinderGeometry(0.042, 0.042, 0.17, 10)
                    : new THREE.BoxGeometry(0.082, 0.16, 0.095),
                  mat,
                );
                itemMesh.position.set(ix, tierHeights[tier] + 0.085, iz);
                itemMesh.castShadow = true;
                grp.add(itemMesh);
              }
            });
          } else if (total > 0) {
            const colA = pA ? new THREE.Color(pA.colorHex) : new THREE.Color(0xe8b04b);
            const matA = new THREE.MeshStandardMaterial({ color: colA, roughness: 0.45 });
            const countShown = Math.min(16, total);
            for (let k = 0; k < countShown; k++) {
              const box = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.1), matA);
              box.position.set(-0.56 + (k % 8) * 0.16, tierHeights[Math.floor(k / 8) % 4] + 0.085, 0.28);
              grp.add(box);
            }
          }
        }
      } else if (f.kind === "storage_rack") {
        const tag = makeLabelSprite("📦 ستاند المخزن", "#7c4e32", "#FFF6DF", 1.45);
        tag.position.set(0, 1.9, 0);
        grp.add(tag);
      }

      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 1.8, 1.0),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.position.y = 0.9;
      hit.userData = {
        action: "furniture_slot",
        furnitureId: f.id,
        furnitureKind: f.kind,
        productA: f.productA,
        productB: f.productB,
        labelAr:
          f.kind === "counter_coral"
            ? "🧾 كاشير — اضغط لفتح محطة الكاشير"
            : f.kind === "storage_rack"
              ? "📦 ستاند المخزن — اضغط لتخزين أو سحب كرتونة"
              : "🛒 رف بضاعة — اضغط لرص الكرتونة أو تعديل السعر",
      };
      grp.add(hit);
      this.interactables.push(hit);
      this.extraFurnitureGroup.add(grp);
    }
  }

  private syncSimCustomers(customers: CustomerSimSnapshot[], gridSize: number) {
    const activeIds = new Set(customers.map((c) => c.id));
    for (const [id, vis] of this.simCustomerVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.simCustomersGroup.remove(vis.group);
        this.simCustomerVisuals.delete(id);
      }
    }
    this.interactables = this.interactables.filter((o) => o.userData?.action !== "sim_customer");

    customers.forEach((c, idx) => {
      const world = this.gridToWorld(c.gx, c.gz, gridSize);
      const targetPos = new THREE.Vector3(world.x, 0.02, world.z);
      let vis = this.simCustomerVisuals.get(c.id);

      if (!vis) {
        const grp = new THREE.Group();
        grp.position.copy(targetPos);

        // 3D Floating patience meter above waiting/checkout customers
        const patienceGroup = new THREE.Group();
        patienceGroup.position.set(0, 1.98, 0);
        const track = new THREE.Mesh(
          new THREE.PlaneGeometry(0.68, 0.09),
          new THREE.MeshBasicMaterial({ color: 0x162426, side: THREE.DoubleSide }),
        );
        const fill = new THREE.Mesh(
          new THREE.PlaneGeometry(0.62, 0.055),
          new THREE.MeshBasicMaterial({ color: 0x55c98a, side: THREE.DoubleSide }),
        );
        fill.position.z = 0.005;
        patienceGroup.add(track, fill);
        patienceGroup.visible = false;
        grp.add(patienceGroup);

        const hash = c.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), idx);
        const preset = c.isVip
          ? "finance"
          : ALL_CHARACTER_PRESETS[hash % ALL_CHARACTER_PRESETS.length];
        const rig = new HeroCharacterRig(preset);
        grp.add(rig);

        const created = {
          id: c.id,
          group: grp,
          targetPos,
          rig,
          bubble: undefined as THREE.Sprite | undefined,
          lastBubble: "",
          lastState: c.state,
          patienceGroup,
          patienceFill: fill,
        };

        const hit = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 1.9, 0.9),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        hit.position.y = 0.95;
        hit.userData = {
          action: "sim_customer",
          customerId: c.id,
          isShoplifter: c.isShoplifter,
          labelAr: c.isShoplifter
            ? `🚨 ${c.nameAr} (مشتبه فيه!) — اضغط للإمساك به`
            : `💳 ${c.nameAr} (${c.totalPrice} ج.م) — اضغط لفتح الكاشير`,
        };
        grp.add(hit);
        this.interactables.push(hit);

        this.simCustomersGroup.add(grp);
        vis = created;
        this.simCustomerVisuals.set(c.id, vis);
      } else {
        // Keep interactable registered while alive
        const hitMesh = vis.group.children.find((ch) => ch.userData?.action === "sim_customer");
        if (hitMesh) {
          hitMesh.userData.labelAr = c.isShoplifter
            ? `🚨 ${c.nameAr} (مشتبه فيه!) — اضغط للإمساك به`
            : `💳 ${c.nameAr} (${c.totalPrice} ج.م) — اضغط لفتح الكاشير`;
          this.interactables.push(hitMesh);
        }
      }

      vis.targetPos.copy(targetPos);

      // Update patience bar (green -> yellow -> red) while queueing/checking_out
      if (vis.patienceGroup && vis.patienceFill) {
        const showBar = c.state === "queued" || c.state === "checking_out";
        vis.patienceGroup.visible = showBar;
        if (showBar) {
          const pct = Math.max(0.04, Math.min(1, c.patience / Math.max(1, c.maxPatience)));
          vis.patienceFill.scale.x = pct;
          vis.patienceFill.position.x = -(1 - pct) * 0.31;
          const barMat = vis.patienceFill.material as THREE.MeshBasicMaterial;
          barMat.color.setHex(pct > 0.55 ? 0x55c98a : pct > 0.25 ? 0xe8b04b : 0xe65142);
        }
      }

      // Leaving particle bursts (happy heart/coin vs angry cloud)
      if (vis.lastState !== "leaving" && c.state === "leaving") {
        const unhappy =
          c.thoughtBubble.includes("💸") ||
          c.thoughtBubble.includes("❌") ||
          c.thoughtBubble.includes("غالي") ||
          c.thoughtBubble.includes("فاضي") ||
          c.thoughtBubble.includes("زهق") ||
          c.patience <= 0;
        if (unhappy) {
          this.spawnFloatingPop("💢 ☁️", new THREE.Vector3(targetPos.x, 2.25, targetPos.z), "#C4623F", "#FFF6DF", 1.35);
        } else {
          this.spawnFloatingPop("💚 🪙", new THREE.Vector3(targetPos.x, 2.25, targetPos.z), "#55c98a", "#FFFFFF", 1.35);
        }
      }
      vis.lastState = c.state;

      const bubbleText =
        c.thoughtBubble ||
        (c.state === "checking_out"
          ? c.paymentMethod === "cash"
            ? "💵 يدفع كاش"
            : "💳 يدفع فيزا"
          : c.state === "queued"
            ? "⏳ في الطابور"
            : "🛒");
      if (vis.lastBubble !== bubbleText) {
        vis.lastBubble = bubbleText;
        if (vis.bubble) vis.group.remove(vis.bubble);
        const sp = makeLabelSprite(
          bubbleText,
          c.isShoplifter ? "#9c2820" : c.isVip ? "#b8821d" : "#1F4B4F",
          "#FFF6DF",
          1.7,
        );
        sp.position.set(0, 2.25, 0);
        vis.group.add(sp);
        vis.bubble = sp;
      }
    });
  }

  private syncDecor(floorThemeId: string, wallThemeId: string, decorIds: string[]) {
    const sig = `${floorThemeId}|${wallThemeId}|${decorIds.join(",")}`;
    if (sig === this.lastDecorSig) return;
    this.lastDecorSig = sig;

    const fl = FLOOR_THEMES.find((f) => f.id === floorThemeId) ?? FLOOR_THEMES[0];
    if (this.floorMesh) {
      const mat = this.floorMesh.material as THREE.MeshStandardMaterial;
      mat.map = makeSupermarketFloorTexture(fl.colorA, fl.colorB, fl.pattern);
      mat.needsUpdate = true;
    }

    const wl = WALL_THEMES.find((w) => w.id === wallThemeId) ?? WALL_THEMES[0];
    for (const wm of this.wallMeshes) {
      (wm.material as THREE.MeshStandardMaterial).color.set(wl.wallHex);
    }
    for (const bm of this.baseboardMeshes) {
      (bm.material as THREE.MeshStandardMaterial).color.set(wl.trimHex);
    }

    this.decorPropsGroup.clear();
    if (decorIds.includes("potted_plant")) {
      const potMat = new THREE.MeshStandardMaterial({ color: 0xc4623f, roughness: 0.75 });
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x4e9484, roughness: 0.55 });
      for (const [px, pz] of [
        [-6.2, -7.2],
        [6.2, -7.2],
      ]) {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.45, 12), potMat);
        pot.position.set(px, 0.24, pz);
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 10), leafMat);
        leaf.position.set(px, 0.68, pz);
        this.decorPropsGroup.add(pot, leaf);
      }
    }
    if (decorIds.includes("neon_open_sign")) {
      const neon = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.42, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x7fbfb0, emissive: 0x4ef0d0, emissiveIntensity: 0.9 }),
      );
      neon.position.set(-3.4, 2.8, -6.3);
      this.decorPropsGroup.add(neon);
    }
    if (decorIds.includes("fairy_lights")) {
      for (let i = -4; i <= 4; i++) {
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.08, 8, 8),
          new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffdf80 : 0xff9e7d }),
        );
        bulb.position.set(i * 1.3, 3.62 + Math.sin(i) * 0.14, -9.2);
        this.decorPropsGroup.add(bulb);
      }
    }
    if (decorIds.includes("wall_poster")) {
      const poster = new THREE.Mesh(
        new THREE.PlaneGeometry(1.6, 1.1),
        new THREE.MeshBasicMaterial({ map: makeSignTexture("عروض اليوم 🔥", "أفضل أسعار الحي", "#F07A5B", "#FFF8EB") }),
      );
      poster.position.set(-6.84, 2.1, -11.5);
      poster.rotation.y = Math.PI / 2;
      this.decorPropsGroup.add(poster);
    }
    if (decorIds.includes("pendant_lamps")) {
      this.ceilingLights.forEach((l) => {
        l.intensity = Math.max(l.intensity, 11.5);
      });
    }
  }

  public setPlacementPreview(kind: FurnitureKind | null, gx: number, gz: number, rot: number, valid: boolean, gridSize: number) {
    if (!kind) {
      if (this.placementGhost) this.placementGhost.visible = false;
      return;
    }
    if (!this.placementGhost) {
      this.placementGhost = new THREE.Group();
      const pad = new THREE.Mesh(
        new THREE.PlaneGeometry(1.45, 1.05),
        new THREE.MeshBasicMaterial({ color: 0x4cc980, transparent: true, opacity: 0.42, side: THREE.DoubleSide }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = 0.05;
      pad.name = "ghost_pad";

      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.38, 1.35, 0.85),
        new THREE.MeshBasicMaterial({ color: 0x4cc980, transparent: true, opacity: 0.45 }),
      );
      box.position.y = 0.7;
      box.name = "ghost_box";

      const frontArrow = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 0.45, 12),
        new THREE.MeshBasicMaterial({ color: 0xfff07a, transparent: true, opacity: 0.94 }),
      );
      frontArrow.rotation.x = Math.PI / 2;
      frontArrow.position.set(0, 0.28, 0.74);
      frontArrow.name = "ghost_arrow";

      this.placementGhost.add(pad, box, frontArrow);
      this.root.add(this.placementGhost);
    }

    const b = furnitureBounds(kind);
    const boxMesh = this.placementGhost.getObjectByName("ghost_box") as THREE.Mesh | undefined;
    const padMesh = this.placementGhost.getObjectByName("ghost_pad") as THREE.Mesh | undefined;
    const arrowMesh = this.placementGhost.getObjectByName("ghost_arrow") as THREE.Mesh | undefined;
    if (boxMesh) {
      boxMesh.scale.set(b.w / 1.38, b.h / 1.35, b.d / 0.85);
      boxMesh.position.y = b.h * 0.5;
    }
    if (padMesh) {
      padMesh.scale.set(Math.max(1, b.w / 1.3), 1, Math.max(1, b.d / 0.95));
    }
    if (arrowMesh) {
      arrowMesh.position.set(0, 0.3, b.d * 0.5 + 0.28);
    }

    const pos = this.gridToWorld(gx, gz, gridSize);
    this.placementGhost.visible = true;
    this.placementGhost.position.set(pos.x, 0, pos.z);
    this.placementGhost.rotation.y = rot * (Math.PI / 2);
    const col = valid ? 0x4cc980 : 0xef5350;
    this.placementGhost.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.name !== "ghost_arrow") (m.material as THREE.MeshBasicMaterial).color.setHex(col);
    });
  }
}

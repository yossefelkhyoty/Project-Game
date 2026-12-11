import * as THREE from "three";
import { MARKET_PRODUCT_MAP } from "@mashro3/shared";
import type { CustomerOrder, CustomerSimSnapshot, FurnitureKind, PlacedFurnitureRecord } from "@mashro3/shared/types";
import { models, type CharacterRig } from "./modelLoader";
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
  rig?: CharacterRig;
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
      rig?: CharacterRig;
      bubble?: THREE.Sprite;
      lastBubble: string;
      lastState: string;
      patienceGroup?: THREE.Group;
      patienceFill?: THREE.Mesh;
    }
  >();
  private extraFurnitureGroup = new THREE.Group();
  private emptyFloorBoxesGroup = new THREE.Group();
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
    this.buildShell();
    this.buildAislesAndStock();
    this.buildCheckoutCounter();
    this.buildProps();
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
    this.root.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf7eedf, roughness: 0.85 });
    const baseboardMat = new THREE.MeshStandardMaterial({ color: 0xd17954, roughness: 0.72 });

    // Back wall + baseboard
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(14.2, 4.2, 0.25), wallMat);
    backWall.position.set(0, 2.1, -18.1);
    backWall.receiveShadow = true;
    this.root.add(backWall);

    const backTrim = new THREE.Mesh(new THREE.BoxGeometry(14.0, 0.22, 0.3), baseboardMat);
    backTrim.position.set(0, 0.11, -18.02);
    this.root.add(backTrim);

    // Side walls + baseboards
    for (const wx of [-7.0, 7.0]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.25, 4.2, 11.8), wallMat);
      side.position.set(wx, 2.1, -12.2);
      side.receiveShadow = true;
      this.root.add(side);

      const sTrim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 11.6), baseboardMat);
      sTrim.position.set(wx, 0.11, -12.2);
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
    this.root.add(ceil);

    // Mustard-Gold Track Rail + 4 Hanging Dome Pendant Lamps (Image 1!)
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe3ac48, roughness: 0.55 });
    const backRail = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.1, 0.14), railMat);
    backRail.position.set(-0.5, 3.65, -16.6);
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 6.2), railMat);
    sideRail.position.set(4.8, 3.65, -13.5);
    this.root.add(backRail, sideRail);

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
      this.root.add(stem, shade, bulb);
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
    const mintMat = new THREE.MeshStandardMaterial({ color: 0x7ac7b8, roughness: 0.52 });
    const mintTrimMat = new THREE.MeshStandardMaterial({ color: 0x5aa89a, roughness: 0.55 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb7804f, roughness: 0.78 });
    const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x916138, roughness: 0.8 });

    // 1. Two Mint-Teal Double-Sided Center Gondola Shelves (matching Image 1!)
    const gondolaSpots = [
      { x: 1.8, z: -12.2, tag: "مشروبات وقهوة" },
      { x: 1.8, z: -14.8, tag: "سناكس وحلويات" },
    ];
    for (const g of gondolaSpots) {
      const grp = new THREE.Group();
      grp.position.set(g.x, 0, g.z);

      const base = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.2, 1.15), mintTrimMat);
      base.position.y = 0.1;
      base.castShadow = true;
      base.receiveShadow = true;
      const spine = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.55, 0.16), mintMat);
      spine.position.y = 0.92;
      spine.castShadow = true;
      grp.add(base, spine);

      for (const px of [-1.25, 1.25]) {
        const endCap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.62, 1.12), mintMat);
        endCap.position.set(px, 0.9, 0);
        endCap.castShadow = true;
        grp.add(endCap);
      }

      for (const sy of [0.58, 1.06, 1.52]) {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.08, 1.06), mintMat);
        shelf.position.y = sy;
        shelf.castShadow = true;
        shelf.receiveShadow = true;
        grp.add(shelf);
      }
      this.root.add(grp);

      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(2.7, 1.8, 1.3),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.position.set(g.x, 0.9, g.z);
      hit.userData = {
        action: "interact_shelf",
        labelAr: `🛒 ${g.tag} — اضغط لرصّ البضاعة أو تعديل السعر`,
      };
      this.root.add(hit);
      this.interactables.push(hit);
    }

    // 2. Back-Wall Stepped Wooden Produce Racks (apples, oranges, cabbages, carrots!)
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

    // 3. Right-Wall Standing Glass-Door Drink Fridges (matching Image 1!)
    for (const [fz, tag] of [
      [-12.2, "ثلاجة المشروبات"],
      [-15.0, "ثلاجة العصائر والألبان"],
    ] as const) {
      const fridge = new THREE.Group();
      fridge.position.set(5.3, 0, fz);
      fridge.rotation.y = -Math.PI / 2;

      const shell = new THREE.Mesh(
        new THREE.BoxGeometry(1.65, 2.25, 0.95),
        new THREE.MeshStandardMaterial({ color: 0xf4eee2, roughness: 0.45 }),
      );
      shell.position.y = 1.12;
      shell.castShadow = true;
      const interiorGlow = new THREE.Mesh(
        new THREE.BoxGeometry(1.38, 1.72, 0.14),
        new THREE.MeshStandardMaterial({
          color: 0xdff7fa,
          emissive: 0x99e7f0,
          emissiveIntensity: 0.6,
          roughness: 0.2,
        }),
      );
      interiorGlow.position.set(0, 1.2, 0.42);
      fridge.add(shell, interiorGlow);

      const drinkCols = [0x42a5f5, 0xef5350, 0x66bb6a, 0xffca28];
      for (let row = 0; row < 3; row++) {
        for (let col = -2; col <= 2; col++) {
          const bottle = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.06, 0.24, 8),
            new THREE.MeshStandardMaterial({ color: drinkCols[(row + col + 4) % drinkCols.length], roughness: 0.3 }),
          );
          bottle.position.set(col * 0.24, 0.62 + row * 0.52, 0.49);
          fridge.add(bottle);
        }
      }
      this.root.add(fridge);

      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 2.2, 1.8),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.position.set(5.3, 1.1, fz);
      hit.userData = {
        action: "interact_shelf",
        labelAr: `🥤 ${tag} — اضغط لرصّ البضاعة`,
      };
      this.root.add(hit);
      this.interactables.push(hit);
    }

    // 4. Colorful 3D Product Boxes on Center Mint Gondolas (controlled by stock level)
    const productColors = [0xdf5844, 0xf0ba43, 0x4b93c9, 0xec7a5d, 0x5ca874, 0xf7e7c8];
    const shelfAnchors = [
      { x: 1.8, z: -12.2 },
      { x: 1.8, z: -14.8 },
    ];
    for (const anchor of shelfAnchors) {
      for (const sideZ of [-0.3, 0.3]) {
        for (let row = 0; row < 3; row++) {
          for (let col = -3; col <= 3; col++) {
            const color = productColors[(Math.abs(col) + row) % productColors.length];
            const item = new THREE.Mesh(
              new THREE.BoxGeometry(0.22, 0.3, 0.2),
              new THREE.MeshStandardMaterial({ color, roughness: 0.45 }),
            );
            item.position.set(anchor.x + col * 0.32, 0.76 + row * 0.48, anchor.z + sideZ);
            item.castShadow = true;
            this.root.add(item);
            this.stockItemMeshes.push(item);
          }
        }
      }
    }
  }

  private buildCheckoutCounter() {
    const counterGroup = new THREE.Group();
    counterGroup.position.set(-4.2, 0, -9.2);

    // Warm Coral Rounded Checkout Counter (matching Image 1!)
    const coralMat = new THREE.MeshStandardMaterial({ color: 0xec7b5e, roughness: 0.55 });
    const counterTopMat = new THREE.MeshStandardMaterial({ color: 0xf59980, roughness: 0.48 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.94, 1.16), coralMat);
    base.position.set(0, 0.47, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    const topLip = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.08, 1.24), counterTopMat);
    topLip.position.set(0, 0.95, 0);
    counterGroup.add(base, topLip);

    // Conveyor belt surface
    const belt = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 0.05, 0.7),
      new THREE.MeshStandardMaterial({ color: 0x2f343a, roughness: 0.78 }),
    );
    belt.position.set(0.5, 1.0, 0);
    counterGroup.add(belt);

    // Red stacked shopping baskets beside counter (matching Image 1!)
    const basketRed = new THREE.MeshStandardMaterial({ color: 0xdd4b3b, roughness: 0.5 });
    for (let b = 0; b < 3; b++) {
      const basket = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.36), basketRed);
      basket.position.set(1.95, 0.14 + b * 0.22, 0.25);
      basket.castShadow = true;
      counterGroup.add(basket);
    }

    // CC0 cash register GLB
    models.spawnInto(counterGroup, "mini-shop_cash-register.glb", {
      x: -0.95,
      y: 0.98,
      z: 0,
      rotY: 0,
      scale: 2.1,
    });

    // Glowing LCD Register Screen facing the player
    this.registerScreenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.75, 0.45),
      new THREE.MeshBasicMaterial({
        map: makeRegisterScreenTexture(["الكاشير جاهز", "0 ج.م", "اضغط على المنتجات"]),
      }),
    );
    this.registerScreenMesh.position.set(-0.95, 1.62, -0.2);
    this.registerScreenMesh.rotation.y = Math.PI;
    counterGroup.add(this.registerScreenMesh);

    // Red laser scanner beam flash
    this.laserBeam = new THREE.Mesh(
      new THREE.PlaneGeometry(0.6, 0.04),
      new THREE.MeshBasicMaterial({ color: 0xff2b2b, side: THREE.DoubleSide, transparent: true, opacity: 0 }),
    );
    this.laserBeam.position.set(0.2, 1.15, 0);
    this.laserBeam.rotation.x = Math.PI / 2;
    counterGroup.add(this.laserBeam);

    // Clickable register complete-sale trigger
    const regHit = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.1, 1.1),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    regHit.position.set(-0.95, 1.3, 0);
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
      this.syncDynamicFurniture(opts.furniture, opts.gridSize, opts.prices);
    }

    if (opts.customers && opts.gridSize) {
      this.syncSimCustomers(opts.customers, opts.gridSize);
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

    // Sync customer 3D queue standing at checkout counter
    this.syncCustomers(opts.orders);
    this.syncCounterBelt(opts.orders[0]);
  }

  private syncCustomers(orders: CustomerOrder[]) {
    const activeIds = new Set(orders.map((o) => o.id));
    for (const [id, vis] of this.customerVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.customersGroup.remove(vis.group);
        this.customerVisuals.delete(id);
      }
    }

    const charFiles = [
      "mini-characters_character-male-a.glb",
      "mini-characters_character-female-a.glb",
      "mini-characters_character-male-b.glb",
      "mini-characters_character-female-b.glb",
    ];

    orders.forEach((order, idx) => {
      const targetPos = new THREE.Vector3(-4.0, 0.02, -7.8 + idx * 1.15);
      let vis = this.customerVisuals.get(order.id);
      if (!vis) {
        const grp = new THREE.Group();
        grp.position.set(0, 0.02, -6.2); // Enter right from the street glass door!
        const file = charFiles[idx % charFiles.length];
        const created: Customer3D = { orderId: order.id, group: grp, targetPos, isVip: Boolean(order.isVip) };
        models.spawnCharacter(grp, file, { height: 1.7, rotY: Math.PI }).then((rig) => {
          if (rig && this.customerVisuals.get(order.id) === created) created.rig = rig;
        });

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

  private syncCounterBelt(frontOrder?: CustomerOrder) {
    if (!frontOrder) {
      if (this.activeCounterOrderId !== null) {
        this.activeCounterOrderId = null;
        this.clearCounterBelt();
        this.updateRegisterScreen(["في انتظار زبون", "الشيفت شغال", "جاهز للمسح 🔍"]);
      }
      return;
    }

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

    const starterIds = new Set(["furn_counter_1", "furn_shelf_1", "furn_shelf_2", "furn_fridge_1", "furn_rack_1"]);

    for (const f of list) {
      const pos = this.gridToWorld(f.gx, f.gz, gridSize);
      const isStarter = starterIds.has(f.id);

      // Build visual mesh for newly bought furniture, and stock/status indicators for ALL slots!
      const grp = new THREE.Group();
      grp.position.set(pos.x, 0, pos.z);
      grp.rotation.y = f.rot * (Math.PI / 2);

      if (!isStarter) {
        if (f.kind === "shelf_mint") {
          const base = new THREE.Mesh(
            new THREE.BoxGeometry(1.4, 1.35, 0.8),
            new THREE.MeshStandardMaterial({ color: 0x7ac7b8, roughness: 0.55 }),
          );
          base.position.y = 0.68;
          base.castShadow = true;
          grp.add(base);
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
          const ct = new THREE.Mesh(
            new THREE.BoxGeometry(1.5, 0.95, 0.85),
            new THREE.MeshStandardMaterial({ color: 0xec7b5e, roughness: 0.52 }),
          );
          ct.position.y = 0.48;
          ct.castShadow = true;
          grp.add(ct);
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

        // Visual fill boxes when stocked
        if (!isStarter && total > 0) {
          const colA = pA ? new THREE.Color(pA.colorHex) : new THREE.Color(0xe8b04b);
          const countShown = Math.min(6, Math.ceil(total / 4));
          for (let k = 0; k < countShown; k++) {
            const box = new THREE.Mesh(
              new THREE.BoxGeometry(0.18, 0.22, 0.18),
              new THREE.MeshStandardMaterial({ color: colA, roughness: 0.45 }),
            );
            box.position.set(-0.4 + (k % 3) * 0.4, 0.7 + Math.floor(k / 3) * 0.45, 0.36);
            grp.add(box);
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

    const charFiles = [
      "mini-characters_character-male-a.glb",
      "mini-characters_character-female-a.glb",
      "mini-characters_character-male-b.glb",
      "mini-characters_character-female-b.glb",
    ];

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

        const created = {
          id: c.id,
          group: grp,
          targetPos,
          rig: undefined as CharacterRig | undefined,
          bubble: undefined as THREE.Sprite | undefined,
          lastBubble: "",
          lastState: c.state,
          patienceGroup,
          patienceFill: fill,
        };
        models.spawnCharacter(grp, charFiles[idx % charFiles.length], { height: 1.7 }).then((rig) => {
          if (rig && this.simCustomerVisuals.get(c.id) === created) {
            created.rig = rig;
          }
        });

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

  public setPlacementPreview(kind: FurnitureKind | null, gx: number, gz: number, rot: number, valid: boolean, gridSize: number) {
    if (!kind) {
      if (this.placementGhost) this.placementGhost.visible = false;
      return;
    }
    if (!this.placementGhost) {
      this.placementGhost = new THREE.Group();
      const pad = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 1.0),
        new THREE.MeshBasicMaterial({ color: 0x4cc980, transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = 0.05;
      pad.name = "ghost_pad";

      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.0, 1.1, 0.7),
        new THREE.MeshBasicMaterial({ color: 0x4cc980, transparent: true, opacity: 0.45, wireframe: false }),
      );
      box.position.y = 0.6;
      box.name = "ghost_box";

      this.placementGhost.add(pad, box);
      this.root.add(this.placementGhost);
    }

    const pos = this.gridToWorld(gx, gz, gridSize);
    this.placementGhost.visible = true;
    this.placementGhost.position.set(pos.x, 0, pos.z);
    this.placementGhost.rotation.y = rot * (Math.PI / 2);
    const col = valid ? 0x4cc980 : 0xef5350;
    this.placementGhost.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) (m.material as THREE.MeshBasicMaterial).color.setHex(col);
    });
  }
}

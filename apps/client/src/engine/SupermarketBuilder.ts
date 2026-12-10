import * as THREE from "three";
import type { CustomerOrder } from "@mashro3/shared/types";
import { models, type CharacterRig } from "./modelLoader";
import {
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
    this.buildShell();
    this.buildAislesAndStock();
    this.buildCheckoutCounter();
    this.buildProps();
  }

  private buildShell() {
    const floorTex = makeSupermarketFloorTexture();
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.28,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14.2, 11.8), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.01, -12.2);
    floor.receiveShadow = true;
    this.root.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf4eee3, roughness: 0.8 });
    // Back wall
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(14.2, 4.2, 0.25), wallMat);
    backWall.position.set(0, 2.1, -18.1);
    backWall.receiveShadow = true;
    this.root.add(backWall);

    // Side walls
    for (const wx of [-7.0, 7.0]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.25, 4.2, 11.8), wallMat);
      side.position.set(wx, 2.1, -12.2);
      side.receiveShadow = true;
      this.root.add(side);
    }

    // Ceiling
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(14.2, 11.8),
      new THREE.MeshStandardMaterial({ color: 0xeae4d7, roughness: 0.9 }),
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, 4.18, -12.2);
    this.root.add(ceil);

    // Ceiling LED light panels
    const panelMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff7e2,
      emissiveIntensity: 1.0,
    });
    for (const [lx, lz] of [
      [-3.5, -10],
      [3.5, -10],
      [-3.5, -14.8],
      [3.5, -14.8],
    ]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.7), panelMat.clone());
      panel.position.set(lx, 4.12, lz);
      this.root.add(panel);
      this.ceilingPanels.push(panel);

      const light = new THREE.PointLight(0xfff5e0, 9.5, 13, 1.4);
      light.position.set(lx, 3.8, lz);
      this.root.add(light);
      this.ceilingLights.push(light);
    }

    // Back wall Arabic aisle banner
    const aisleSign = new THREE.Mesh(
      new THREE.PlaneGeometry(6.2, 1.15),
      new THREE.MeshStandardMaterial({
        map: makeSignTexture("المشروع سوبر ماركت", "جودة مضمونة · أسعار الحي", "#1F4B4F", "#7FBFB0"),
      }),
    );
    aisleSign.position.set(0, 3.1, -17.95);
    this.root.add(aisleSign);
  }

  private buildAislesAndStock() {
    // Place CC0 mini-shop shelves, fruit/bread displays, and freezers
    const placements: Array<{ file: string; x: number; z: number; rotY: number; scale: number; tag: string }> = [
      { file: "mini-shop_shelf-boxes.glb", x: 1.8, z: -12.2, rotY: 0, scale: 2.3, tag: "مشروبات وقهوة" },
      { file: "mini-shop_shelf-bags.glb", x: 1.8, z: -14.8, rotY: Math.PI, scale: 2.3, tag: "سناكس وحلويات" },
      { file: "mini-shop_display-cans.glb", x: 4.8, z: -12.2, rotY: -Math.PI / 2, scale: 2.3, tag: "معلبات وعصائر" },
      { file: "mini-shop_display-bread.glb", x: 4.8, z: -15.0, rotY: -Math.PI / 2, scale: 2.3, tag: "مخبوزات طازجة" },
      { file: "mini-shop_display-fruit.glb", x: 4.8, z: -9.3, rotY: -Math.PI / 2, scale: 2.2, tag: "خضار وفواكه" },
      { file: "mini-shop_freezers-standing.glb", x: -3.2, z: -16.8, rotY: 0, scale: 2.3, tag: "ثلاجة المشروبات" },
      { file: "mini-shop_freezer.glb", x: 0.2, z: -16.8, rotY: 0, scale: 2.3, tag: "مجمدات وآيس كريم" },
      { file: "mini-shop_shopping-cart.glb", x: 5.5, z: -7.5, rotY: Math.PI / 4, scale: 2.0, tag: "عربية تسوق" },
    ];

    for (const p of placements) {
      models.spawnInto(this.root, p.file, {
        x: p.x,
        y: 0.02,
        z: p.z,
        rotY: p.rotY,
        scale: p.scale,
      });

      // Invisible clickable shelf collider for restocking / price check
      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 1.8, 1.4),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.position.set(p.x, 0.9, p.z);
      hit.userData = {
        action: "interact_shelf",
        labelAr: `🛒 ${p.tag} — اضغط لرصّ البضاعة أو تعديل السعر`,
      };
      this.root.add(hit);
      this.interactables.push(hit);
    }

    // Add colorful physical 3D product items across main aisles so stock changes visually!
    const productColors = [0xc4623f, 0xe8b04b, 0x7fbfb0, 0xf07a5b, 0x3b7a9e, 0xd946ef];
    const shelfAnchors = [
      { x: 1.8, z: -12.2 },
      { x: 1.8, z: -14.8 },
      { x: 4.8, z: -12.2 },
      { x: 4.8, z: -15.0 },
    ];

    for (const anchor of shelfAnchors) {
      for (let row = 0; row < 2; row++) {
        for (let col = -2; col <= 2; col++) {
          const color = productColors[Math.floor(Math.random() * productColors.length)];
          const item = new THREE.Mesh(
            new THREE.BoxGeometry(0.22, 0.28, 0.2),
            new THREE.MeshStandardMaterial({ color, roughness: 0.45 }),
          );
          item.position.set(anchor.x + col * 0.34, 0.65 + row * 0.48, anchor.z + (row === 0 ? 0.18 : -0.15));
          item.castShadow = true;
          this.root.add(item);
          this.stockItemMeshes.push(item);
        }
      }
    }
  }

  private buildCheckoutCounter() {
    const counterGroup = new THREE.Group();
    counterGroup.position.set(-4.2, 0, -9.2);

    // Main counter body
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.95, 1.15),
      new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.55 }),
    );
    base.position.set(0, 0.48, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    counterGroup.add(base);

    // Conveyor belt surface
    const belt = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.06, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x25282c, roughness: 0.8 }),
    );
    belt.position.set(0.45, 0.97, 0);
    counterGroup.add(belt);

    // CC0 cash register GLB
    models.spawnInto(counterGroup, "mini-shop_cash-register.glb", {
      x: -0.95,
      y: 0.95,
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
    this.registerScreenMesh.position.set(-0.95, 1.58, -0.2);
    this.registerScreenMesh.rotation.y = Math.PI;
    counterGroup.add(this.registerScreenMesh);

    // Red laser scanner beam flash
    this.laserBeam = new THREE.Mesh(
      new THREE.PlaneGeometry(0.6, 0.04),
      new THREE.MeshBasicMaterial({ color: 0xff2b2b, side: THREE.DoubleSide, transparent: true, opacity: 0 }),
    );
    this.laserBeam.position.set(0.2, 1.12, 0);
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
  }
}

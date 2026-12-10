import * as THREE from "three";
import type { PlotSnapshot } from "@mashro3/shared/types";
import { models } from "./modelLoader";
import {
  makeAsphaltTexture,
  makeBrickFacadeTexture,
  makeCardboardTexture,
  makeLabelSprite,
  makeSidewalkTexture,
  makeSignTexture,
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
  signature: string;
}

export interface MovingCar {
  obj: THREE.Object3D;
  dir: number;
  speed: number;
  laneZ: number;
}

export class StreetBuilder {
  public root = new THREE.Group();
  public interactables: THREE.Object3D[] = [];
  public plotEntries = new Map<string, PlotMeshEntry>();
  public deliveryBoxesGroup = new THREE.Group();
  public cars: MovingCar[] = [];
  public fountainWater?: THREE.Mesh;
  public heroSignMesh?: THREE.Mesh;
  private buildingSlots: Array<{ plotId: string; x: number; z: number; rotY: number; isHero?: boolean }> = [];

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.root.add(this.deliveryBoxesGroup);
    this.buildEnvironment();
    this.buildMainRoadAndSidewalks();
    this.buildHeroSupermarketShell();
    this.buildPlotSlots();
    this.spawnVehiclesAndProps();
  }

  private buildEnvironment() {
    // Sky dome gradient feel via scene background + fog
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.1);
    sun.position.set(28, 38, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 110;
    sun.shadow.camera.left = -45;
    sun.shadow.camera.right = 45;
    sun.shadow.camera.top = 45;
    sun.shadow.camera.bottom = -45;
    sun.shadow.bias = -0.0005;
    this.root.add(sun);

    const hemi = new THREE.HemisphereLight(0xd9efff, 0xb88b5a, 0.85);
    this.root.add(hemi);
  }

  private buildMainRoadAndSidewalks() {
    // Ground base
    const sidewalkTex = makeSidewalkTexture();
    const groundMat = new THREE.MeshStandardMaterial({
      map: sidewalkTex,
      roughness: 0.88,
      metalness: 0.04,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 90), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.02, 0);
    ground.receiveShadow = true;
    this.root.add(ground);

    // Main asphalt boulevard along X axis (Z = -2 to +6)
    const asphaltTex = makeAsphaltTexture();
    asphaltTex.repeat.set(1, 10);
    asphaltTex.rotation = Math.PI / 2;
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.82,
      metalness: 0.08,
    });
    const road = new THREE.Mesh(new THREE.BoxGeometry(110, 0.06, 8.6), roadMat);
    road.position.set(0, 0, 1.5);
    road.receiveShadow = true;
    this.root.add(road);

    // Concrete curbs
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xb7ab98, roughness: 0.9 });
    for (const zPos of [-2.9, 5.9]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(110, 0.16, 0.3), curbMat);
      curb.position.set(0, 0.08, zPos);
      curb.receiveShadow = true;
      curb.castShadow = true;
      this.root.add(curb);
    }

    // Zebra crosswalk in front of our Supermarket
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.7 });
    for (let z = -1.8; z <= 4.8; z += 1.1) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.02, 0.48), stripeMat);
      stripe.position.set(-7.5, 0.035, z);
      stripe.receiveShadow = true;
      this.root.add(stripe);
    }

    // Central Plaza Fountain at X = -20, Z = -10
    const basin = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.5, 0.6, 24),
      new THREE.MeshStandardMaterial({ color: 0xd9cbb4, roughness: 0.6 }),
    );
    basin.position.set(-20, 0.3, -10);
    basin.castShadow = true;
    basin.receiveShadow = true;
    this.root.add(basin);

    this.fountainWater = new THREE.Mesh(
      new THREE.CylinderGeometry(2.8, 2.8, 0.15, 24),
      new THREE.MeshStandardMaterial({
        color: 0x56b9c8,
        roughness: 0.15,
        metalness: 0.2,
        transparent: true,
        opacity: 0.86,
      }),
    );
    this.fountainWater.position.set(-20, 0.56, -10);
    this.root.add(this.fountainWater);

    const spire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.55, 1.8, 16),
      new THREE.MeshStandardMaterial({ color: 0xc4623f, roughness: 0.5 }),
    );
    spire.position.set(-20, 1.1, -10);
    spire.castShadow = true;
    this.root.add(spire);
  }

  /**
   * Our Hero Walkable Supermarket exterior shell (X: -7..+7, Z: -18..-6.2)
   * Front glass wall at Z = -6.2 lets you see directly inside from the street!
   */
  private buildHeroSupermarketShell() {
    const heroGroup = new THREE.Group();
    const brickTex = makeBrickFacadeTexture("#c4623f");
    const facadeMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.78 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf2e4cb, roughness: 0.65 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.4, metalness: 0.45 });

    // Upper 2 Egyptian apartment stories above the supermarket (Y = 4.2 to 11.4)
    const upperBlock = new THREE.Mesh(new THREE.BoxGeometry(14.8, 7.0, 12.2), facadeMat);
    upperBlock.position.set(0, 7.7, -12.2);
    upperBlock.castShadow = true;
    upperBlock.receiveShadow = true;
    heroGroup.add(upperBlock);

    // Roof parapet
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.45, 12.6), trimMat);
    roofTrim.position.set(0, 11.35, -12.2);
    roofTrim.castShadow = true;
    heroGroup.add(roofTrim);

    // Balconies & lit apartment windows on upper stories
    const winMat = new THREE.MeshStandardMaterial({
      color: 0xffe4a3,
      emissive: 0xffb347,
      emissiveIntensity: 0.35,
      roughness: 0.2,
    });
    for (const floorY of [5.8, 8.8]) {
      for (const wx of [-4.5, 0, 4.5]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.6, 0.15), winMat);
        win.position.set(wx, floorY, -6.08);
        heroGroup.add(win);

        const balcony = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.22, 0.9), trimMat);
        balcony.position.set(wx, floorY - 0.9, -5.7);
        balcony.castShadow = true;
        heroGroup.add(balcony);

        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.75, 0.08), darkMetal);
        rail.position.set(wx, floorY - 0.45, -5.28);
        heroGroup.add(rail);
      }
    }

    // Ground floor storefront frame + large transparent glass windows at Z = -6.2
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff5f7,
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
      metalness: 0.1,
    });

    // Left glass window
    const leftWin = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.2, 0.08), glassMat);
    leftWin.position.set(-4.6, 1.9, -6.2);
    heroGroup.add(leftWin);

    // Right glass window
    const rightWin = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.2, 0.08), glassMat);
    rightWin.position.set(4.6, 1.9, -6.2);
    heroGroup.add(rightWin);

    // Pillars framing the front
    for (const px of [-7.1, -2.2, 2.2, 7.1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.2, 0.45), darkMetal);
      pillar.position.set(px, 2.1, -6.2);
      pillar.castShadow = true;
      heroGroup.add(pillar);
    }

    // Header lintel + Giant glowing Arabic Supermarket Signboard!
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

    // Striped awning over sidewalk
    const awningMat = new THREE.MeshStandardMaterial({ color: 0xf07a5b, roughness: 0.7 });
    const awning = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.18, 2.1), awningMat);
    awning.position.set(0, 3.45, -5.15);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    heroGroup.add(awning);

    // Entrance clickable hotspot trigger at doorway
    const doorTrigger = new THREE.Mesh(
      new THREE.BoxGeometry(4.0, 3.2, 0.6),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    doorTrigger.position.set(0, 1.6, -6.2);
    doorTrigger.userData = { action: "enter_shop", labelAr: "🚪 اضغط لدخول السوبر ماركت" };
    heroGroup.add(doorTrigger);
    this.interactables.push(doorTrigger);

    // Big readable billboard: "this is YOUR shop, walk in"
    const heroMarker = makeLabelSprite("🏠 محلك — ادخل", "#C4623F", "#FFF6DF", 5.2);
    heroMarker.position.set(0, 6.6, -5.9);
    heroGroup.add(heroMarker);

    // Outdoor delivery drop pad highlight
    const dropPad = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 2.2),
      new THREE.MeshStandardMaterial({ color: 0xe8b04b, roughness: 0.8, transparent: true, opacity: 0.35 }),
    );
    dropPad.rotation.x = -Math.PI / 2;
    dropPad.position.set(5.2, 0.02, -4.4);
    heroGroup.add(dropPad);

    this.root.add(heroGroup);
  }

  private buildPlotSlots() {
    // Define visible 3D street slots along the boulevard matching Masharee District plots
    this.buildingSlots = [
      { plotId: "p_002", x: -16, z: -11, rotY: 0 }, // Neighbor Bakery on same side
      { plotId: "p_001", x: 16, z: -11, rotY: 0 }, // Corner Plaza slot
      { plotId: "p_004", x: 27, z: -11, rotY: 0 }, // End strip
      { plotId: "p_003", x: 0, z: 12.5, rotY: Math.PI }, // Rival Al-Fotouh Market directly across the street!
      { plotId: "p_005", x: -15, z: 12.5, rotY: Math.PI }, // Bookstore across street
      { plotId: "p_007", x: 15, z: 12.5, rotY: Math.PI }, // Youth center plot across street
      { plotId: "p_008", x: 27, z: 12.5, rotY: Math.PI }, // University corner across street
    ];
  }

  public syncPlots(plots: Record<string, PlotSnapshot>, myGroupId?: string) {
    // Update hero supermarket signboard if group owns a shop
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

    for (const slot of this.buildingSlots) {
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
      grp.position.set(slot.x, 0, slot.z);
      grp.rotation.y = slot.rotY;

      // Base building pad
      const isEmpty = p.businessType === "empty";
      const padColor = isEmpty ? 0xe8b04b : p.isRival ? 0x9c2f25 : 0x7fbfb0;
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(10.5, 0.25, 9.5),
        new THREE.MeshStandardMaterial({ color: padColor, roughness: 0.85 }),
      );
      pad.position.y = 0.12;
      pad.receiveShadow = true;
      grp.add(pad);

      // Load CC0 Kenney commercial building GLB
      const glbChoice = isEmpty
        ? "city-kit-commercial_building-a.glb"
        : p.isRival
          ? "city-kit-commercial_building-f.glb"
          : p.businessType === "bakery"
            ? "city-kit-commercial_building-c.glb"
            : p.businessType === "bookstore"
              ? "city-kit-commercial_building-d.glb"
              : "city-kit-commercial_building-e.glb";

      models.spawnInto(grp, glbChoice, { y: 0.25, scale: 3.4 });
      if (p.level >= 2 || p.isRival) {
        models.spawnInto(grp, "city-kit-commercial_detail-awning-wide.glb", {
          y: 0.25,
          z: 4.5,
          scale: 3.4,
        });
      }

      // Arabic Signboard on building front
      const signTex = makeSignTexture(
        isEmpty ? `🏷️ ${p.nameAr}` : p.isRival ? `😈 ${p.shopName}` : `🏪 ${p.shopName}`,
        isEmpty ? `للإيجار · ${p.rentPerDay} ج.م/يوم` : `⭐ ${p.reputation} · ⚡ ${p.hype}`,
        p.isRival ? "#8c1d18" : isEmpty ? "#5c4a32" : "#1F4B4F",
        "#E8B04B",
      );
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(7.0, 1.5),
        new THREE.MeshStandardMaterial({
          map: signTex,
          emissive: 0xffffff,
          emissiveMap: signTex,
          emissiveIntensity: 0.28,
        }),
      );
      sign.position.set(0, 5.2, 4.4);
      grp.add(sign);

      // Floating call-to-action so the street reads like a playable map,
      // not like a static model viewer.
      const marker = makeLabelSprite(
        isEmpty ? "للإيجار — اضغط" : p.isRival ? "😈 منافسك" : "🏪 زيارة — اضغط",
        isEmpty ? "#E8B04B" : p.isRival ? "#8C1D18" : "#1F4B4F",
        isEmpty ? "#3B2A06" : "#FFF6DF",
        4.4,
      );
      marker.position.set(0, 7.3, 4.4);
      grp.add(marker);

      // Clickable bounding hit-box
      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(10.5, 8.5, 9.5),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.position.set(0, 4.2, 0);
      hit.userData = {
        action: "select_plot",
        plotId: p.id,
        labelAr: isEmpty ? `🏷️ اضغط لاستئجار ${p.nameAr}` : `🏪 اضغط لزيارة ${p.shopName}`,
      };
      grp.add(hit);
      this.interactables.push(hit);

      this.root.add(grp);
      this.plotEntries.set(slot.plotId, { plotId: slot.plotId, group: grp, signMesh: sign, signature: sig });
    }
  }

  public spawnDeliveryBoxes(pendingBoxes: number) {
    while (this.deliveryBoxesGroup.children.length > 0) {
      const c = this.deliveryBoxesGroup.children[0];
      this.deliveryBoxesGroup.remove(c);
    }
    this.interactables = this.interactables.filter((o) => o.userData?.action !== "pickup_box");

    const boxTex = makeCardboardTexture();
    const boxMat = new THREE.MeshStandardMaterial({ map: boxTex, roughness: 0.85 });

    const count = Math.min(6, Math.max(0, pendingBoxes));
    for (let i = 0; i < count; i++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.68), boxMat);
      box.position.set(4.4 + (i % 3) * 0.85, 0.3 + Math.floor(i / 3) * 0.58, -4.4 + (i % 2) * 0.5);
      box.castShadow = true;
      box.receiveShadow = true;
      box.userData = {
        action: "pickup_box",
        labelAr: "📦 اضغط لحمل صندوق البضاعة لرصّه على الرفوف",
      };
      this.deliveryBoxesGroup.add(box);
      this.interactables.push(box);
    }
  }

  private spawnVehiclesAndProps() {
    // Street lamps on both sidewalks
    for (let x = -28; x <= 28; x += 14) {
      models.spawnInto(this.root, "city-kit-roads_light-curved.glb", {
        x,
        y: 0.08,
        z: -3.4,
        rotY: 0,
        scale: 2.2,
      });
      models.spawnInto(this.root, "city-kit-roads_light-curved.glb", {
        x: x + 7,
        y: 0.08,
        z: 6.4,
        rotY: Math.PI,
        scale: 2.2,
      });

      const lampGlow = new THREE.PointLight(0xffd28a, 4.5, 14, 1.6);
      lampGlow.position.set(x, 4.6, -2.5);
      this.root.add(lampGlow);
    }

    // Palm & Oak trees for warm Egyptian street atmosphere
    for (const [tx, tz, file] of [
      [-10.5, -4.5, "nature-kit_tree-palmtall.glb"],
      [10.5, -4.5, "nature-kit_tree-palmtall.glb"],
      [-23, -4.5, "nature-kit_tree-oak.glb"],
      [22, -4.5, "nature-kit_tree-palmtall.glb"],
      [-9, 7.2, "nature-kit_tree-oak.glb"],
      [9, 7.2, "nature-kit_tree-palmtall.glb"],
      [-24, 7.2, "nature-kit_tree-palmtall.glb"],
    ] as const) {
      models.spawnInto(this.root, file, { x: tx, y: 0.05, z: tz, scale: 2.3 });
    }

    // Distant skyline buildings behind the district
    for (const [bx, bz, file] of [
      [-32, -26, "city-kit-commercial_building-skyscraper-a.glb"],
      [-12, -28, "city-kit-commercial_building-g.glb"],
      [14, -27, "city-kit-commercial_building-h.glb"],
      [34, -26, "city-kit-commercial_building-skyscraper-a.glb"],
      [-32, 24, "city-kit-commercial_building-b.glb"],
      [34, 24, "city-kit-commercial_building-e.glb"],
    ] as const) {
      models.spawnInto(this.root, file, { x: bx, y: 0, z: bz, scale: 4.5 });
    }

    // Moving cars & delivery vans on the street!
    const carConfigs = [
      { file: "car-kit_delivery.glb", dir: 1, speed: 5.5, laneZ: 3.3, startX: -30 },
      { file: "car-kit_hatchback-sports.glb", dir: -1, speed: 7.2, laneZ: -0.3, startX: 28 },
    ];
    for (const cfg of carConfigs) {
      models.spawnInto(this.root, cfg.file, {
        x: cfg.startX,
        y: 0.06,
        z: cfg.laneZ,
        rotY: cfg.dir > 0 ? Math.PI / 2 : -Math.PI / 2,
        scale: 1.45,
      }).then((obj) => {
        if (obj) {
          this.cars.push({ obj, dir: cfg.dir, speed: cfg.speed, laneZ: cfg.laneZ });
        }
      });
    }
  }

  public update(dt: number, elapsed: number) {
    for (const car of this.cars) {
      car.obj.position.x += car.dir * car.speed * dt;
      if (car.obj.position.x > 46) car.obj.position.x = -46;
      if (car.obj.position.x < -46) car.obj.position.x = 46;
    }
    if (this.fountainWater) {
      this.fountainWater.position.y = 0.56 + Math.sin(elapsed * 3) * 0.03;
    }
  }

  /** Static 2D footprint of the district, used by the minimap. */
  public getMapRects(): MapRect[] {
    return [
      { id: "hero", x: 0, z: -12.2, w: 14.8, d: 12.4, kind: "hero" },
      ...this.buildingSlots.map((s) => ({
        id: s.plotId,
        x: s.x,
        z: s.z,
        w: 10.5,
        d: 9.5,
        kind: "plot" as const,
      })),
    ];
  }
}

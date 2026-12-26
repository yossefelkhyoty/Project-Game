import * as THREE from "three";
import {
  CITY_HORIZONTAL_ROADS_Z,
  CITY_ISLAND_BOUNDS,
  CITY_LANDMARKS,
  CITY_SUPERMARKET_LOTS,
  CITY_VERTICAL_ROADS_X,
  type CityStoreSummary,
  type SupermarketLotDef,
  type SupermarketLotId,
} from "@mashro3/shared";
import {
  buildCozyShopBuilding,
  buildCyberArcadeBuilding,
  buildParkBench,
  buildStreetLamp,
  buildStyledVehicle,
  buildStylizedTree,
  buildCuteStreetCats,
} from "./CityArchitecture";
import { createSupermarketBuilding } from "./StorefrontBuilder";
import {
  makeAsphaltTexture,
  makeCobbleStreetTexture,
  makePlazaMosaicTexture,
  makeSignTexture,
  makeStripedAwningTexture,
  makeWarmSidewalkTexture,
} from "./textures";

interface StorefrontSlotVisual {
  lotId: SupermarketLotId;
  group: THREE.Group;
  roofGroup: THREE.Group;
  shellWallsGroup: THREE.Group;
  backroomGroup: THREE.Group;
  previewInteriorGroup: THREE.Group;
  signMesh: THREE.Mesh;
  openLedMesh: THREE.Mesh;
  badgeSprite: THREE.Sprite;
  hitMesh: THREE.Mesh;
  dumpsterBody: THREE.Mesh;
  dumpsterLid: THREE.Group;
  signature: string;
}

/**
 * Builds the 2.5x expanded Multi-Store Open City diorama base, multi-block
 * street network, stylized neighborhood landmarks (Wholesale Depot, Residential
 * Towers, Botanical Park, Corner Cafe/Bakery/Pharmacy), and live multi-store
 * supermarket storefronts (`lot_A`..`lot_D`).
 */
export class CityMapBuilder {
  public readonly root = new THREE.Group();
  public readonly storefrontInteractables: THREE.Object3D[] = [];
  private readonly storefrontsGroup = new THREE.Group();
  private readonly storefrontMap = new Map<string, StorefrontSlotVisual>();
  private activeLiveLotId: SupermarketLotId = "lot_A";
  private insideShop = false;
  private isBuildMode = false;
  private onRegisterDumpster?: (lotId: SupermarketLotId, lid: THREE.Group, body: THREE.Object3D) => void;

  constructor(
    parent: THREE.Group,
    onRegisterDumpster?: (lotId: SupermarketLotId, lid: THREE.Group, body: THREE.Object3D) => void,
  ) {
    this.onRegisterDumpster = onRegisterDumpster;
    parent.add(this.root);
    this.buildExpandedBaseAndAvenues();
    this.buildExpandedLandmarks();
    this.root.add(this.storefrontsGroup);
  }

  private buildExpandedBaseAndAvenues() {
    const { width: islandW, depth: islandD, centerZ } = CITY_ISLAND_BOUNDS;

    // Wide warm cream studio plane underneath the expanded island plinth
    const studioFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(460, 460),
      new THREE.MeshStandardMaterial({ color: 0xf4e8d2, roughness: 0.96 }),
    );
    studioFloor.rotation.x = -Math.PI / 2;
    studioFloor.position.set(0, -1.65, centerZ);
    studioFloor.receiveShadow = true;
    this.root.add(studioFloor);

    const plinthRim = new THREE.Mesh(
      new THREE.BoxGeometry(islandW + 2.0, 1.55, islandD + 2.0),
      new THREE.MeshStandardMaterial({ color: 0xc26546, roughness: 0.78 }),
    );
    plinthRim.position.set(0, -0.82, centerZ);
    plinthRim.castShadow = true;
    plinthRim.receiveShadow = true;
    this.root.add(plinthRim);

    const plinthSub = new THREE.Mesh(
      new THREE.BoxGeometry(islandW + 0.8, 0.3, islandD + 0.8),
      new THREE.MeshStandardMaterial({ color: 0xd98f6d, roughness: 0.78 }),
    );
    plinthSub.position.set(0, -0.1, centerZ);
    plinthSub.receiveShadow = true;
    this.root.add(plinthSub);

    const sidewalkTex = makeWarmSidewalkTexture();
    sidewalkTex.repeat.set(16, 13);
    const topGround = new THREE.Mesh(
      new THREE.BoxGeometry(islandW, 0.14, islandD),
      new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.85, metalness: 0.02 }),
    );
    topGround.position.set(0, -0.02, centerZ);
    topGround.receiveShadow = true;
    this.root.add(topGround);

    // Connected multi-block asphalt network (4 Horizontal x 4 Vertical Avenues)
    const asphaltH = makeAsphaltTexture();
    asphaltH.rotation = Math.PI / 2;
    asphaltH.repeat.set(1, 18);
    const roadMatH = new THREE.MeshStandardMaterial({ map: asphaltH, roughness: 0.8 });

    const asphaltV = makeAsphaltTexture();
    asphaltV.repeat.set(1, 15);
    const roadMatV = new THREE.MeshStandardMaterial({ map: asphaltV, roughness: 0.8 });
    const roadPlainMat = new THREE.MeshStandardMaterial({ color: 0x484d56, roughness: 0.82 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf7efe1, roughness: 0.65 });

    for (const rz of CITY_HORIZONTAL_ROADS_Z) {
      const road = new THREE.Mesh(new THREE.BoxGeometry(islandW - 3.6, 0.06, 6.4), roadMatH);
      road.position.set(0, 0.03, rz);
      road.receiveShadow = true;
      this.root.add(road);
    }

    for (const rx of CITY_VERTICAL_ROADS_X) {
      const road = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.06, islandD - 3.6), roadMatV);
      road.position.set(rx, 0.03, centerZ);
      road.receiveShadow = true;
      this.root.add(road);
    }

    // Clean intersections & zebra crosswalks across the multi-block grid
    for (const ix of CITY_VERTICAL_ROADS_X) {
      for (const iz of CITY_HORIZONTAL_ROADS_Z) {
        const patch = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.065, 6.5), roadPlainMat);
        patch.position.set(ix, 0.032, iz);
        patch.receiveShadow = true;
        this.root.add(patch);

        for (const dx of [-4.2, 4.2]) {
          for (let s = -2.2; s <= 2.2; s += 1.1) {
            const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.02, 0.45), stripeMat);
            stripe.position.set(ix + dx, 0.068, iz + s);
            stripe.receiveShadow = true;
            this.root.add(stripe);
          }
        }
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

    // Zebra crosswalk right in front of Hero Supermarket (Lot A)
    for (let s = -2.2; s <= 2.2; s += 1.1) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.02, 0.46), stripeMat);
      stripe.position.set(-7.5, 0.068, 0.5 + s);
      stripe.receiveShadow = true;
      this.root.add(stripe);
    }

    // Raised Salmon-Terracotta Sidewalk Block Pads (inner 3x3 + outer ring blocks!)
    const blockPads: Array<[number, number, number, number]> = [
      // Inner 3x3 district
      [0, 13.5, 28.4, 19.4],
      [0, -11.5, 28.4, 17.4],
      [-31.5, -11.5, 21.4, 17.4],
      [31.5, -11.5, 21.4, 17.4],
      [-31.5, 13.5, 21.4, 19.4],
      [31.5, 13.5, 21.4, 19.4],
      [-31.5, 39.5, 21.4, 19.4],
      [0, 39.5, 28.4, 19.4],
      [31.5, 39.5, 21.4, 19.4],
      // Expanded Outer Ring North Row (Z = -33.5)
      [-57.5, -33.5, 17.2, 13.2],
      [-31.5, -33.5, 21.4, 13.2],
      [0, -33.5, 28.4, 13.2],
      [31.5, -33.5, 21.4, 13.2],
      [57.5, -33.5, 17.2, 13.2],
      // Expanded Outer West & East Columns
      [-57.5, -11.5, 17.2, 17.4],
      [-57.5, 13.5, 17.2, 19.4],
      [-57.5, 39.5, 17.2, 19.4],
      [57.5, -11.5, 17.2, 17.4],
      [57.5, 13.5, 17.2, 19.4],
      [57.5, 39.5, 17.2, 19.4],
      // Expanded Outer South Row (Z = +61.5)
      [-57.5, 61.5, 17.2, 11.4],
      [-31.5, 61.5, 21.4, 11.4],
      [0, 61.5, 28.4, 11.4],
      [31.5, 61.5, 21.4, 11.4],
      [57.5, 61.5, 17.2, 11.4],
    ];
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xe3b193, roughness: 0.82 });
    for (const [bx, bz, bw, bd] of blockPads) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.14, bd), curbMat);
      pad.position.set(bx, 0.05, bz);
      pad.receiveShadow = true;
      this.root.add(pad);
    }

    // Cobblestone Pedestrian Cafe Lane (North-West inner block for Main Menu camera!)
    const cobbleTex = makeCobbleStreetTexture();
    const cobbleLane = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 17.0),
      new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.84 }),
    );
    cobbleLane.rotation.x = -Math.PI / 2;
    cobbleLane.position.set(-29.5, 0.13, -11.8);
    cobbleLane.receiveShadow = true;
    this.root.add(cobbleLane);

    // Outer avenue streetlamps & palms
    const outerLamps: Array<[number, number]> = [
      [-41.5, -3.2], [41.5, -3.2], [-41.5, 30.2], [41.5, 30.2],
      [-49.2, -19.8], [49.2, -19.8], [-49.2, 48.8], [49.2, 48.8],
      [-14.5, -27.2], [14.5, -27.2], [-14.5, 56.2], [14.5, 56.2],
    ];
    for (const [lx, lz] of outerLamps) {
      const lamp = buildStreetLamp();
      lamp.position.set(lx, 0.12, lz);
      this.root.add(lamp);
    }

    const outerTrees: Array<[number, number, "palm" | "round", number]> = [
      [-49.5, -27.8, "palm", 1.1],
      [49.5, -27.8, "palm", 1.1],
      [-49.5, 56.5, "round", 1.05],
      [49.5, 56.5, "palm", 1.15],
      [-64.5, -18.5, "round", 1.0],
      [64.5, 56.0, "round", 1.05],
      [-18.0, -37.5, "palm", 1.1],
      [18.0, -37.5, "palm", 1.1],
    ];
    for (const [tx, tz, kind, sc] of outerTrees) {
      const t = buildStylizedTree(kind, sc);
      t.position.set(tx, 0.12, tz);
      this.root.add(t);
    }
  }

  private buildExpandedLandmarks() {
    for (const lm of CITY_LANDMARKS) {
      if (lm.kind === "plaza") continue; // Central Fountain Plaza built by StreetBuilder

      if (lm.kind === "warehouse_depot") {
        const depot = this.buildWarehouseDepot(lm.w, lm.d, lm.labelAr);
        depot.position.set(lm.x, 0.12, lm.z);
        depot.rotation.y = lm.rotY;
        this.root.add(depot);
      } else if (lm.kind === "residential") {
        const resBlock = this.buildResidentialBlock(lm.w, lm.d, lm.labelAr);
        resBlock.position.set(lm.x, 0.12, lm.z);
        resBlock.rotation.y = lm.rotY;
        this.root.add(resBlock);
      } else if (lm.kind === "park") {
        const park = this.buildEastBotanicalPark(lm.w, lm.d);
        park.position.set(lm.x, 0.12, lm.z);
        this.root.add(park);
      } else if (lm.kind === "arcade") {
        const arc = buildCyberArcadeBuilding(lm.labelAr);
        arc.position.set(lm.x, 0.12, lm.z);
        arc.rotation.y = lm.rotY;
        this.root.add(arc);
      } else {
        // Corner Cafe, Bakery, or Pharmacy
        const awningMap = { cafe: "burlap", bakery: "gold", pharmacy: "sage" } as const;
        const propMap = { cafe: "cafe", bakery: "market", pharmacy: "flowers" } as const;
        const shop = buildCozyShopBuilding({
          width: lm.w * 0.78,
          depth: lm.d * 0.78,
          floors: 2,
          wallHex: lm.kind === "pharmacy" ? "#e9f3ee" : lm.kind === "bakery" ? "#f4dfc0" : "#edd0af",
          awning: awningMap[lm.kind],
          roof: lm.kind === "pharmacy" ? "dome" : "pergola",
          props: propMap[lm.kind],
        });
        const signTex = makeSignTexture(
          `${lm.emoji} ${lm.labelAr}`,
          lm.kind === "pharmacy" ? "خدمة 24 ساعة" : lm.kind === "bakery" ? "عيش بلدي طازة" : "قهوة وشاي على الفحم",
          lm.kind === "pharmacy" ? "#1b6b58" : "#1F4B4F",
          "#FFF6DF",
        );
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(5.8, 1.25),
          new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.25 }),
        );
        sign.position.set(0, 3.85, lm.d * 0.39 + 0.18);
        shop.add(sign);
        shop.position.set(lm.x, 0.12, lm.z);
        shop.rotation.y = lm.rotY;
        this.root.add(shop);
      }
    }
  }

  private buildWarehouseDepot(w: number, d: number, labelAr: string): THREE.Group {
    const grp = new THREE.Group();
    const h = 5.4;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color: 0xe6d4b7, roughness: 0.8 }),
    );
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.5, 0.55, d + 0.5),
      new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.65 }),
    );
    roof.position.y = h + 0.28;
    roof.castShadow = true;
    grp.add(roof);

    // 2 Wide Corrugated Loading Bay Doors facing North Blvd (+Z)
    const bayMat = new THREE.MeshStandardMaterial({ color: 0x7a8a90, roughness: 0.55, metalness: 0.25 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xc4623f, roughness: 0.7 });
    for (const bx of [-w * 0.26, w * 0.26]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.5, 0.2), frameMat);
      frame.position.set(bx, 1.75, d / 2 + 0.06);
      const bay = new THREE.Mesh(new THREE.BoxGeometry(3.8, 3.1, 0.24), bayMat);
      bay.position.set(bx, 1.55, d / 2 + 0.08);
      grp.add(frame, bay);
    }

    // Loading canopy & supply crates
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.9, 0.22, 1.8),
      new THREE.MeshStandardMaterial({ map: makeStripedAwningTexture("#E8B04B", "#1F4B4F"), roughness: 0.7 }),
    );
    awning.position.set(0, 3.9, d / 2 + 0.9);
    awning.rotation.x = 0.22;
    grp.add(awning);

    const crateMat = new THREE.MeshStandardMaterial({ color: 0xc7894f, roughness: 0.8 });
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 0.95), crateMat);
      c.position.set(-w * 0.42 + i * 1.15, 0.44, d / 2 + 0.95);
      c.castShadow = true;
      grp.add(c);
    }

    const signTex = makeSignTexture(`🏭 ${labelAr}`, "توريد جملة لجميع الفروع", "#1F4B4F", "#E8B04B");
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(10, w * 0.72), 1.45),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.28 }),
    );
    sign.position.set(0, h + 1.0, d / 2 + 0.12);
    grp.add(sign);

    // Parked wholesale cargo van beside depot
    const truck = buildStyledVehicle("van_mint");
    truck.root.position.set(w * 0.34, 0, d / 2 + 2.1);
    truck.root.rotation.y = Math.PI / 2;
    grp.add(truck.root);

    return grp;
  }

  private buildResidentialBlock(w: number, d: number, labelAr: string): THREE.Group {
    const grp = new THREE.Group();
    const floors = 3;
    const h = floors * 3.1 + 0.8;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color: 0xf1dbc0, roughness: 0.82 }),
    );
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.45, 0.5, d + 0.45),
      new THREE.MeshStandardMaterial({ color: 0xc4623f, roughness: 0.75 }),
    );
    trim.position.y = h + 0.25;
    grp.add(trim);

    // Warm glowing windows + balconies + AC boxes across floors
    const winMat = new THREE.MeshStandardMaterial({ color: 0xffefc2, emissive: 0xf3c26b, emissiveIntensity: 0.35, roughness: 0.25 });
    const winFrame = new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.6 });
    const balcMat = new THREE.MeshStandardMaterial({ color: 0xe6c7a1, roughness: 0.78 });
    const acMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d8, roughness: 0.55 });
    const awningMat = new THREE.MeshStandardMaterial({ map: makeStripedAwningTexture("#7FBFB0", "#F2E4CB"), roughness: 0.72 });

    const cols = Math.max(3, Math.floor(w / 4.2));
    for (let fl = 0; fl < floors; fl++) {
      const fy = 1.8 + fl * 3.1;
      for (let c = 0; c < cols; c++) {
        const wx = -w * 0.36 + (c / Math.max(1, cols - 1)) * (w * 0.72);
        const fr = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.55, 0.14), winFrame);
        fr.position.set(wx, fy, d / 2 + 0.04);
        const gl = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.25, 0.18), winMat);
        gl.position.set(wx, fy, d / 2 + 0.06);
        grp.add(fr, gl);

        if (fl >= 1) {
          const balc = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.9), balcMat);
          balc.position.set(wx, fy - 0.85, d / 2 + 0.45);
          balc.castShadow = true;
          grp.add(balc);
          if (c % 2 === 0) {
            const ac = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.5, 0.42), acMat);
            ac.position.set(wx + 1.1, fy - 0.25, d / 2 + 0.22);
            grp.add(ac);
          }
        } else if (c % 2 === 1) {
          const aw = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 1.0), awningMat);
          aw.position.set(wx, fy + 0.85, d / 2 + 0.48);
          aw.rotation.x = 0.28;
          grp.add(aw);
        }
      }
    }

    const signTex = makeSignTexture(`🏢 ${labelAr}`, "سكان الحي · حركة زبائن يومية", "#2C595D", "#FFF6DF");
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 1.2),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.22 }),
    );
    sign.position.set(0, h + 1.05, d / 2 + 0.15);
    grp.add(sign);

    return grp;
  }

  private buildEastBotanicalPark(w: number, d: number): THREE.Group {
    const grp = new THREE.Group();
    const lawn = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.16, d),
      new THREE.MeshStandardMaterial({ color: 0x7cb883, roughness: 0.88 }),
    );
    lawn.position.y = 0.08;
    lawn.receiveShadow = true;
    grp.add(lawn);

    const pathMat = new THREE.MeshStandardMaterial({ map: makePlazaMosaicTexture(), roughness: 0.8 });
    const pH = new THREE.Mesh(new THREE.BoxGeometry(w - 1.2, 0.18, 2.2), pathMat);
    pH.position.y = 0.1;
    const pV = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, d - 1.2), pathMat);
    pV.position.y = 0.1;
    grp.add(pH, pV);

    // Central garden pavilion / gazebo
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.8, 0.35, 16),
      new THREE.MeshStandardMaterial({ color: 0xe6d2b4, roughness: 0.78 }),
    );
    base.position.y = 0.22;
    grp.add(base);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(3.0, 1.6, 8),
      new THREE.MeshStandardMaterial({ color: 0xc4623f, roughness: 0.7 }),
    );
    roof.position.y = 3.2;
    roof.castShadow = true;
    grp.add(roof);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xf4e8d2, roughness: 0.65 });
    for (let k = 0; k < 4; k++) {
      const ang = (Math.PI / 4) + (k * Math.PI) / 2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.3, 10), pillarMat);
      col.position.set(Math.cos(ang) * 2.1, 1.4, Math.sin(ang) * 2.1);
      col.castShadow = true;
      grp.add(col);
    }

    for (const [bx, bz, ry] of [[-4.2, -3.5, 0], [4.2, 3.5, Math.PI], [-4.2, 4.5, Math.PI / 2]] as Array<[number, number, number]>) {
      const bench = buildParkBench();
      bench.position.set(bx, 0.18, bz);
      bench.rotation.y = ry;
      grp.add(bench);
    }
    for (const [tx, tz, kind] of [[-5.2, -6.5, "palm"], [5.2, -6.5, "round"], [-5.2, 6.5, "round"], [5.2, 6.5, "palm"]] as Array<[number, number, "palm" | "round"]>) {
      const tr = buildStylizedTree(kind, 1.05);
      tr.position.set(tx, 0.16, tz);
      grp.add(tr);
    }
    const cats = buildCuteStreetCats();
    cats.position.set(2.8, 0.2, -2.8);
    grp.add(cats);

    return grp;
  }

  public setActiveLiveLot(activeLotId: SupermarketLotId) {
    this.activeLiveLotId = activeLotId;
    this.refreshLotCutaways();
  }

  public setInteriorCutaway(activeLotId: SupermarketLotId, insideShop: boolean, isBuildMode: boolean) {
    this.activeLiveLotId = activeLotId;
    this.insideShop = insideShop;
    this.isBuildMode = isBuildMode;
    this.refreshLotCutaways();
  }

  private refreshLotCutaways() {
    for (const [lotId, entry] of this.storefrontMap.entries()) {
      const isLive = lotId === this.activeLiveLotId;
      entry.previewInteriorGroup.visible = !isLive;
      entry.backroomGroup.visible = !isLive;
      entry.shellWallsGroup.visible = !isLive;
      // Dynamic Cutaway Roof: hide rival/owned store roof when camera is inside OR in Build Mode (B)
      entry.roofGroup.visible = !(isLive && (this.insideShop || this.isBuildMode));
    }
  }

  /**
   * Renders & updates external 3D storefronts for competitive lots `lot_B`, `lot_C`,
   * `lot_D` (Lot A uses the full live Hero Supermarket shell inside StreetBuilder).
   */
  public syncCompetitiveStorefronts(
    stores: CityStoreSummary[],
    myStoreId?: string,
  ) {
    const byLot = new Map<string, CityStoreSummary>();
    for (const s of stores) byLot.set(s.lotId, s);

    for (const lot of CITY_SUPERMARKET_LOTS) {
      if (lot.id === "lot_A") continue; // Lot A rendered as live Hero shell by StreetBuilder
      const store = byLot.get(lot.id);
      const isOwnedByMe = Boolean(store && store.storeId === myStoreId);
      const existing = this.storefrontMap.get(lot.id);
      const gridSize = store?.gridSize ?? 10;
      const gridTier = store?.gridTier ?? 1;
      const sig = store
        ? `${store.shopName}|${store.shopOpen}|${store.starRating}|${store.shopLevel}|${gridSize}|${gridTier}|${store.ownerName}|${isOwnedByMe}`
        : `empty_${lot.id}`;
      if (existing && existing.signature === sig) continue;

      if (existing) {
        this.storefrontsGroup.remove(existing.group);
        for (const obj of [existing.hitMesh, existing.dumpsterBody]) {
          const idx = this.storefrontInteractables.indexOf(obj);
          if (idx >= 0) this.storefrontInteractables.splice(idx, 1);
        }
      }

      const built = this.createLotStorefrontVisual(lot, store, isOwnedByMe, sig);
      this.storefrontsGroup.add(built.group);
      this.storefrontInteractables.push(built.hitMesh, built.dumpsterBody);
      this.storefrontMap.set(lot.id, built);
      this.onRegisterDumpster?.(lot.id, built.dumpsterLid, built.dumpsterBody);
    }
    this.refreshLotCutaways();
  }

  private createLotStorefrontVisual(
    lot: SupermarketLotDef,
    store: CityStoreSummary | undefined,
    isOwnedByMe: boolean,
    signature: string,
  ): StorefrontSlotVisual {
    const isClaimed = Boolean(store);
    const gridSize = store?.gridSize ?? 10;
    const gridTier = store?.gridTier ?? 1;
    const built = createSupermarketBuilding({
      lotId: lot.id,
      gridSize,
      gridTier,
      shopName: isClaimed ? store!.shopName : `موقع منافس (${lot.shortLabelAr})`,
      ownerName: store?.ownerName,
      shopLevel: store?.shopLevel ?? 1,
      rating: store?.starRating ?? 3.6,
      shopOpen: Boolean(store?.shopOpen),
      acUnitInstalled: Boolean(store && (store.shopLevel >= 3 || gridTier >= 2)),
      isOwnedByMe,
      isClaimed,
      includePreviewInterior: true,
    });

    built.root.position.set(lot.originX, 0.12, lot.originZ);
    built.root.rotation.y = lot.rotY;

    built.doorTrigger.userData = {
      action: isClaimed ? "enter_store_lot" : "claim_lot_prompt",
      storeId: store?.storeId || "",
      lotId: lot.id,
      labelAr: isClaimed
        ? isOwnedByMe
          ? `🏠 اضغط E لدخول محلك «${store!.shopName}»`
          : `👀 اضغط E لزيارة محل «${store!.shopName}» (${store!.ownerName})`
        : `🏆 ${lot.labelAr} متاح عند الانضمام كمنافس!`,
    };

    return {
      lotId: lot.id,
      group: built.root,
      roofGroup: built.roofGroup,
      shellWallsGroup: built.shellWallsGroup,
      backroomGroup: built.backroomGroup,
      previewInteriorGroup: built.previewInteriorGroup,
      signMesh: built.signMesh,
      openLedMesh: built.openSignMesh,
      badgeSprite: built.badgeSprite,
      hitMesh: built.doorTrigger,
      dumpsterBody: built.dumpsterBody,
      dumpsterLid: built.dumpsterLid,
      signature,
    };
  }
}

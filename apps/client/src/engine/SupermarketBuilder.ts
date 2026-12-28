import * as THREE from "three";
import {
  FLOOR_THEMES,
  MARKET_PRODUCT_MAP,
  WALL_THEMES,
  computeStoreBuildingFootprint,
  getBlueprintGridCounts,
  getDirectionalSpriteKey,
  getFurnitureRotatedAABB,
  getFurnitureWorldCenter,
  getGridSizeForTier,
  getShopExclusionZonesForGrid,
  getShopFloorBoundsForGrid,
  normalizeFurnitureTier,
  normalizeRotationIndex,
  shopGridToWorld,
  worldToShopGrid,
} from "@mashro3/shared";
import {
  buildFridgeTierMesh,
  buildProduceStandTierMesh,
  buildShelfTierMesh,
  getFurnitureTierProductAnchorParams,
} from "./FurnitureUpgradeSystem";
import { audioManager } from "../audio/AudioManager";
import {
  BOOMBOX_TRACK_LABELS,
  spawnInteractiveBurst,
  stepInteractiveBursts,
  type BurstParticle,
} from "./InteractiveEvents";
import type {
  CustomerOrder,
  CustomerSimSnapshot,
  EmoteKind,
  FurnitureKind,
  PlacedDecorRecord,
  PlacedFurnitureRecord,
} from "@mashro3/shared/types";
import { models } from "./modelLoader";
import { CharacterMeshRig } from "./CharacterMeshFactory";
import { spawnGlbCustomerRig } from "./CustomerSpawner";
import { HeroCharacterRig } from "./HeroCharacter";
import { InStoreCleanerController, type CleanerWorkStatus } from "./CleanerNPCSystem";
import { GROUND_Y, furnitureBounds } from "./config";
import { Product3DMeshFactory } from "./ShelfProductMeshBuilder";
import { createArabicLabelSprite } from "./FloatingLabelFactory";
import type { ShopMinimapBlueprint } from "../ui/MinimapRenderer";
import {
  makeCardboardTexture,
  makeClayStuccoTexture,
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
  rig?: CharacterMeshRig;
  walkSpeedScale: number;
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
      rig?: CharacterMeshRig;
      walkSpeedScale: number;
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
  private placedDecorGroup = new THREE.Group();
  private tierDetailGroup = new THREE.Group();
  private decorPlacementGhost: THREE.Group | null = null;
  private lastPlacedDecorSig = "";
  private lastGridTier = 0;
  private ceilingShellGroup = new THREE.Group();
  private buildGridGroup = new THREE.Group();
  private buildOccupiedGroup = new THREE.Group();
  private buildMovingExcludeId: string | null = null;
  private buildWallFlushGroup = new THREE.Group();
  private backroomBoxGroup = new THREE.Group();
  private porterGroup?: THREE.Group;
  private porterRig?: HeroCharacterRig;
  private porterBoxMesh?: THREE.Mesh;
  private porterTarget = new THREE.Vector3(3.9, 0.02, -14.8);
  private lastPorterStatus: "idle" | "carrying" | "returning" = "idle";
  private storeCleanerController!: InStoreCleanerController;
  private lastBackroomSig = "";
  private lastOverlayGrid = 10;
  private floorMesh?: THREE.Mesh;
  private texLoader = new THREE.TextureLoader();
  private product3DFactory = new Product3DMeshFactory();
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
  private cachedBlueprintStaticKey = "";
  private cachedBlueprintStatic: Pick<ShopMinimapBlueprint, "gridSize" | "bounds" | "furniture" | "decor" | "pcDesk"> | null = null;
  private shellGeometryGroup = new THREE.Group();
  private currentShellGrid = 0;
  private pcDeskGroup?: THREE.Group;
  private hasInitialCustomerSync = false;
  private fireworksParticles: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number; age: number; maxAge: number }> = [];
  private interactiveBursts: BurstParticle[] = [];
  private boomboxGroup?: THREE.Group;
  private readonly tmpBefore = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private boomboxLedMat?: THREE.MeshBasicMaterial;
  private boomboxTrack = 0;
  private cameraProp?: THREE.Group;
  private cameraLed?: THREE.Mesh;
  private antiTheftGatesGroup?: THREE.Group;
  private gateLedMats: THREE.MeshBasicMaterial[] = [];
  private gateAlarmTimer = 0;
  private acIndoorGroup?: THREE.Group;
  private cautionConeGroup?: THREE.Group;
  private porterEmoteSprite?: THREE.Sprite;
  private emoteMatCache = new Map<EmoteKind, THREE.SpriteMaterial>();
  private activeEmotes: Array<{ sprite: THREE.Sprite; baseScale: number; vy: number; age: number; maxAge: number }> = [];
  private breakerBox?: THREE.Mesh;
  private spillMesh?: THREE.Mesh;
  private heldBoxMesh?: THREE.Mesh;
  private heldTrolleyGroup?: THREE.Group;
  private heldTrolleyBoxes: THREE.Mesh[] = [];
  private parkedHandTrolley?: THREE.Group;

  private activeCounterOrderId: string | null = null;
  private scannedCount = 0;
  private requiredScans = 2;

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.root.add(this.customersGroup);
    this.root.add(this.simCustomersGroup);
    this.root.add(this.extraFurnitureGroup);
    this.root.add(this.emptyFloorBoxesGroup);
    this.root.add(this.decorPropsGroup);
    this.root.add(this.placedDecorGroup);
    this.root.add(this.tierDetailGroup);
    this.root.add(this.shellGeometryGroup);
    this.root.add(this.ceilingShellGroup);
    this.root.add(this.buildGridGroup);
    this.storeCleanerController = new InStoreCleanerController(this.root);
    this.buildGridGroup.add(this.buildOccupiedGroup);
    this.buildGridGroup.add(this.buildWallFlushGroup);
    this.buildShell();
    this.buildAislesAndStock();
    this.buildCheckoutCounter();
    this.buildProps();
    this.buildGridOverlay(10);
  }

  private buildGridOverlay(gridSize: number) {
    this.lastOverlayGrid = gridSize;
    this.buildGridGroup.clear();
    this.buildGridGroup.add(this.buildOccupiedGroup);
    this.buildGridGroup.add(this.buildWallFlushGroup);

    const { cols, rows, cellW, cellD } = getBlueprintGridCounts(gridSize);
    const { minX, maxX, minZ, maxZ } = getShopFloorBoundsForGrid(gridSize);
    const totalW = maxX - minX;
    const totalD = maxZ - minZ;

    // Subtle blueprint tint over the whole buildable wall-to-wall floor
    const floorSheet = new THREE.Mesh(
      new THREE.PlaneGeometry(totalW, totalD),
      new THREE.MeshBasicMaterial({ color: 0x1e7e70, transparent: true, opacity: 0.08, depthWrite: false }),
    );
    floorSheet.rotation.x = -Math.PI / 2;
    floorSheet.position.set((minX + maxX) * 0.5, 0.025, (minZ + maxZ) * 0.5);
    this.buildGridGroup.add(floorSheet);

    const minorMat = new THREE.LineBasicMaterial({ color: 0x2ba894, transparent: true, opacity: 0.36 });
    const majorMat = new THREE.LineBasicMaterial({ color: 0x16524e, transparent: true, opacity: 0.62 });

    for (let i = 0; i <= cols; i++) {
      const x = minX + i * cellW;
      const isMajor = i === 0 || i === cols || i % 2 === 0;
      const gV = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x, 0.032, minZ),
        new THREE.Vector3(x, 0.032, maxZ),
      ]);
      this.buildGridGroup.add(new THREE.Line(gV, isMajor ? majorMat : minorMat));
    }

    for (let j = 0; j <= rows; j++) {
      const z = minZ + j * cellD;
      const isMajor = j === 0 || j === rows || j % 2 === 0;
      const gH = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(minX, 0.032, z),
        new THREE.Vector3(maxX, 0.032, z),
      ]);
      this.buildGridGroup.add(new THREE.Line(gH, isMajor ? majorMat : minorMat));
    }

    // Exclusion zones (doorways & fixed MarketOS PC desk) rendered clearly in coral-red
    const exclFillMat = new THREE.MeshBasicMaterial({ color: 0xef5350, transparent: true, opacity: 0.16, depthWrite: false });
    const exclEdgeMat = new THREE.LineBasicMaterial({ color: 0xd9383a, transparent: true, opacity: 0.65 });
    for (const zone of getShopExclusionZonesForGrid(gridSize)) {
      const zw = zone.maxX - zone.minX;
      const zd = zone.maxZ - zone.minZ;
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(zw, zd), exclFillMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set((zone.minX + zone.maxX) * 0.5, 0.034, (zone.minZ + zone.maxZ) * 0.5);
      const border = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(zone.minX, 0.036, zone.minZ),
          new THREE.Vector3(zone.maxX, 0.036, zone.minZ),
          new THREE.Vector3(zone.maxX, 0.036, zone.maxZ),
          new THREE.Vector3(zone.minX, 0.036, zone.maxZ),
        ]),
        exclEdgeMat,
      );
      this.buildGridGroup.add(pad, border);
    }

    this.refreshOccupiedPads();
    this.buildGridGroup.visible = false;
  }

  private refreshOccupiedPads() {
    this.buildOccupiedGroup.clear();
    const fillMat = new THREE.MeshBasicMaterial({ color: 0xe8b04b, transparent: true, opacity: 0.18, depthWrite: false });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xc97b1e, transparent: true, opacity: 0.85 });

    for (const f of this.lastFurniture) {
      if (this.buildMovingExcludeId && f.id === this.buildMovingExcludeId) continue;
      const c = getFurnitureWorldCenter(f, this.lastFurnitureGrid);
      const aabb = getFurnitureRotatedAABB(f.kind, f.rot, f.id, f.tier || 1);
      const grp = new THREE.Group();
      grp.position.set(c.x, 0.036, c.z);
      grp.rotation.y = aabb.theta;

      const pad = new THREE.Mesh(new THREE.PlaneGeometry(aabb.w, aabb.d), fillMat);
      pad.rotation.x = -Math.PI / 2;
      const hw = aabb.w * 0.5;
      const hd = aabb.d * 0.5;
      const loop = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-hw, 0.002, -hd),
          new THREE.Vector3(hw, 0.002, -hd),
          new THREE.Vector3(hw, 0.002, hd),
          new THREE.Vector3(-hw, 0.002, hd),
        ]),
        edgeMat,
      );
      grp.add(pad, loop);
      this.buildOccupiedGroup.add(grp);
    }
  }

  public setBuildTopDown(active: boolean) {
    this.ceilingShellGroup.visible = !active;
    this.buildGridGroup.visible = active;
    if (active) {
      this.refreshOccupiedPads();
    } else {
      this.buildWallFlushGroup.clear();
      this.buildMovingExcludeId = null;
    }
  }

  public gridToWorld(gx: number, gz: number, gridSize: number): { x: number; z: number } {
    return shopGridToWorld(gx, gz, gridSize);
  }

  public worldToGrid(wx: number, wz: number, gridSize: number): { gx: number; gz: number } {
    return worldToShopGrid(wx, wz, gridSize);
  }

  /**
   * World-space AABBs for the live furniture layout. The builder owns the
   * dimensions, so gameplay collision and the camera spring arm can never
   * disagree with what the player sees (rotation included).
   */
  /** Live floor bounds, rotated furniture, placed decor, and customers for MinimapRenderer. */
  public getMinimapBlueprint(): ShopMinimapBlueprint {
    const gs = this.currentShellGrid || this.lastFurnitureGrid || 10;
    const staticKey = `${gs}|${this.lastFurnitureSig}|${this.lastPlacedDecorSig}`;
    if (!this.cachedBlueprintStatic || this.cachedBlueprintStaticKey !== staticKey) {
      this.cachedBlueprintStaticKey = staticKey;
      const bounds = getShopFloorBoundsForGrid(gs);
      const furniture = this.lastFurniture.map((f) => {
        const aabb = getFurnitureRotatedAABB(f.kind, f.rot, f.id, f.tier || 1);
        const p = getFurnitureWorldCenter(f, this.lastFurnitureGrid || gs);
        return {
          id: f.id,
          kind: f.kind,
          x: p.x,
          z: p.z,
          w: aabb.halfX * 2,
          d: aabb.halfZ * 2,
          rot: f.rot,
        };
      });
      const decor = this.placedDecorGroup.children.map((ch) => ({
        x: ch.position.x,
        z: ch.position.z,
      }));
      const pcDesk = this.pcDeskGroup
        ? { x: this.pcDeskGroup.position.x, z: this.pcDeskGroup.position.z, w: 1.4, d: 1.4 }
        : null;
      this.cachedBlueprintStatic = { gridSize: gs, bounds, furniture, decor, pcDesk };
    }
    const customers: Array<{ x: number; z: number; isVip?: boolean }> = [];
    for (const vis of this.simCustomerVisuals.values()) {
      customers.push({ x: vis.group.position.x, z: vis.group.position.z });
    }
    return {
      ...this.cachedBlueprintStatic,
      customers,
    };
  }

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
      const aabb = getFurnitureRotatedAABB(f.kind, f.rot, f.id, f.tier || 1);
      const p = getFurnitureWorldCenter(f, this.lastFurnitureGrid);
      out.push({
        minX: p.x - aabb.halfX,
        maxX: p.x + aabb.halfX,
        minZ: p.z - aabb.halfZ,
        maxZ: p.z + aabb.halfZ,
        minY: GROUND_Y.shop,
        maxY: GROUND_Y.shop + (f.tier && f.tier >= 3 ? size.h + 0.45 : size.h),
      });
    }
    return out;
  }

  private buildShell() {
    this.root.add(this.backroomBoxGroup);
    this.rebuildShellGeometry(10);
  }

  public rebuildShellGeometry(gridSize: number) {
    const gs = Math.max(10, Math.round(gridSize));
    if (this.currentShellGrid === gs) return;
    this.currentShellGrid = gs;

    this.shellGeometryGroup.clear();
    this.ceilingShellGroup.clear();
    this.wallMeshes = [];
    this.baseboardMeshes = [];
    this.ceilingPanels = [];
    this.ceilingLights = [];
    this.interactables = this.interactables.filter(
      (o) => o.userData?.action !== "open_backroom_storage" && o.userData?.action !== "toggle_hand_trolley",
    );

    const fp = computeStoreBuildingFootprint(gs);
    const bounds = fp.floorBounds;
    const width = bounds.maxX - bounds.minX + 0.5;
    const depth = bounds.maxZ - bounds.minZ + 0.5;
    const centerX = (bounds.minX + bounds.maxX) * 0.5;
    const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;
    const backWallZ = fp.backWallZ;
    const offsetZ = bounds.minZ - computeStoreBuildingFootprint(10).floorBounds.minZ;

    const floorTex = makeSupermarketFloorTexture();
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.48,
      metalness: 0.04,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(centerX, 0.01, centerZ);
    floor.receiveShadow = true;
    this.floorMesh = floor;
    this.shellGeometryGroup.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf7eedf, roughness: 0.85 });
    const baseboardMat = new THREE.MeshStandardMaterial({ color: 0xd17954, roughness: 0.72 });

    // Back wall split around open wooden Backroom doorway (x: 3.2 .. 5.0)
    const doorMinX = 3.2;
    const doorMaxX = 5.0;
    const leftBackW = doorMinX - (bounds.minX - 0.25);
    const leftBackCx = (bounds.minX - 0.25 + doorMinX) * 0.5;
    const rightBackW = bounds.maxX + 0.25 - doorMaxX;
    const rightBackCx = (doorMaxX + bounds.maxX + 0.25) * 0.5;

    const backLeftWall = new THREE.Mesh(new THREE.BoxGeometry(leftBackW, 4.2, 0.25), wallMat);
    backLeftWall.position.set(leftBackCx, 2.1, backWallZ);
    backLeftWall.receiveShadow = true;
    const backRightWall = new THREE.Mesh(new THREE.BoxGeometry(rightBackW, 4.2, 0.25), wallMat);
    backRightWall.position.set(rightBackCx, 2.1, backWallZ);
    backRightWall.receiveShadow = true;
    const doorLintel = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.55, 0.25), wallMat);
    doorLintel.position.set(4.1, 3.42, backWallZ);
    this.wallMeshes.push(backLeftWall, backRightWall, doorLintel);
    this.shellGeometryGroup.add(backLeftWall, backRightWall, doorLintel);

    const backTrimL = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.5, leftBackW - 0.15), 0.22, 0.3), baseboardMat);
    backTrimL.position.set(leftBackCx, 0.11, backWallZ + 0.08);
    const backTrimR = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.5, rightBackW - 0.15), 0.22, 0.3), baseboardMat);
    backTrimR.position.set(rightBackCx, 0.11, backWallZ + 0.08);
    this.baseboardMeshes.push(backTrimL, backTrimR);
    this.shellGeometryGroup.add(backTrimL, backTrimR);

    // Side walls + baseboards
    for (const wx of [bounds.minX - 0.15, bounds.maxX + 0.15]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.25, 4.2, depth), wallMat);
      side.position.set(wx, 2.1, centerZ);
      side.receiveShadow = true;
      this.wallMeshes.push(side);
      this.shellGeometryGroup.add(side);

      const sTrim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, depth - 0.2), baseboardMat);
      sTrim.position.set(wx, 0.11, centerZ);
      this.baseboardMeshes.push(sTrim);
      this.shellGeometryGroup.add(sTrim);
    }

    // Wooden frame & open wooden/mint staff door leading into the Walk-In Backroom Storage Room
    const doorFrameMat = new THREE.MeshStandardMaterial({ color: 0xc9a374, roughness: 0.7 });
    const mintDoorMat = new THREE.MeshStandardMaterial({ color: 0x5ea897, roughness: 0.52 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe8b04b, metalness: 0.6, roughness: 0.3 });
    const doorWindowMat = new THREE.MeshPhysicalMaterial({ color: 0xdff5f7, transparent: true, opacity: 0.55, roughness: 0.15 });

    const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.68, 0.36), doorFrameMat);
    jambL.position.set(3.2, 1.34, backWallZ);
    const jambR = jambL.clone();
    jambR.position.set(5.0, 1.34, backWallZ);
    const jambTop = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.16, 0.36), doorFrameMat);
    jambTop.position.set(4.1, 2.66, backWallZ);

    // Propped-open hinged staff door visibly angled into the backroom so doorway cutout is crystal clear
    const doorPivot = new THREE.Group();
    doorPivot.position.set(4.92, 0, backWallZ - 0.12);
    doorPivot.rotation.y = -0.68;
    const openDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.52, 1.56), mintDoorMat);
    openDoorLeaf.position.set(0, 1.26, -0.78);
    openDoorLeaf.castShadow = true;
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.78, 0.54), doorWindowMat);
    doorGlass.position.set(0, 1.72, -0.92);
    const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 0.18), brassMat);
    doorHandle.position.set(-0.04, 1.05, -1.35);
    doorPivot.add(openDoorLeaf, doorGlass, doorHandle);

    // Threshold mat + glowing badge clearly marking the walk-in storage entrance
    const thresholdMat = new THREE.Mesh(
      new THREE.BoxGeometry(1.78, 0.028, 0.92),
      new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.85 }),
    );
    thresholdMat.position.set(4.1, 0.022, backWallZ + 0.32);
    const thresholdStrip = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.032, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xe8b04b, emissive: 0xe8b04b, emissiveIntensity: 0.25 }),
    );
    thresholdStrip.position.set(4.1, 0.024, backWallZ + 0.02);

    const doorSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.68, 0.48),
      new THREE.MeshStandardMaterial({
        map: makeSignTexture("📦 غرفة المخزن", "ادخل لرصّ الكراتين", "#1F4B4F", "#FFE9A8"),
        emissive: 0xffffff,
        emissiveIntensity: 0.22,
      }),
    );
    doorSign.position.set(4.1, 2.98, backWallZ + 0.16);
    const doorFloat = createArabicLabelSprite({
      text: "المخزن",
      icon: "🚪📦",
      bgHex: "#1F4B4F",
      fgHex: "#FFF6DF",
      worldHeight: 0.34,
      maxDistanceFade: { fadeStart: 12, fadeEnd: 26 },
    });
    doorFloat.position.set(4.1, 2.38, backWallZ + 0.24);
    this.shellGeometryGroup.add(jambL, jambR, jambTop, doorPivot, thresholdMat, thresholdStrip, doorSign, doorFloat);

    // Welcome Doormat inside front entrance
    const matZ = bounds.maxZ - 0.52;
    const matBase = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.025, 1.05),
      new THREE.MeshStandardMaterial({ color: 0xc4623f, roughness: 0.9 }),
    );
    matBase.position.set(0, 0.022, matZ);
    const matInner = new THREE.Mesh(
      new THREE.BoxGeometry(1.92, 0.028, 0.8),
      new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.9 }),
    );
    matInner.position.set(0, 0.024, matZ);
    this.shellGeometryGroup.add(matBase, matInner);

    // Compact Brick-Clad Walk-In Backroom Storage Room (strictly behind curb, ZERO rear road overlap!)
    const storCz = fp.backroomCenterZ;
    const storBackZ = fp.backroomMinZ;
    const storW = fp.backroomWidth;
    const storD = fp.backroomDepth;
    const storCx = fp.backroomCenterX;
    const storageFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(storW, storD),
      new THREE.MeshStandardMaterial({ color: 0xdcc9ab, roughness: 0.85 }),
    );
    storageFloor.rotation.x = -Math.PI / 2;
    storageFloor.position.set(storCx, 0.012, storCz);
    storageFloor.receiveShadow = true;
    this.shellGeometryGroup.add(storageFloor);

    const storInnerMat = new THREE.MeshStandardMaterial({ color: 0xf7eedf, roughness: 0.86 });
    const storBrickMat = new THREE.MeshStandardMaterial({ map: makeClayStuccoTexture("#df966d"), roughness: 0.78 });
    const storTrimMat = new THREE.MeshStandardMaterial({ color: 0xf7e8d0, roughness: 0.65 });
    const storMetalMat = new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.42, metalness: 0.42 });

    const storLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.2, storD), storInnerMat);
    storLeft.position.set(fp.backroomMinX + 0.05, 2.1, storCz);
    const storRight = storLeft.clone();
    storRight.position.set(fp.backroomMaxX - 0.05, 2.1, storCz);
    const storBack = new THREE.Mesh(new THREE.BoxGeometry(storW, 4.2, 0.14), storInnerMat);
    storBack.position.set(storCx, 2.1, storBackZ + 0.07);
    this.wallMeshes.push(storLeft, storRight, storBack);
    this.shellGeometryGroup.add(storLeft, storRight, storBack);

    // Exterior warm brick/stucco cladding + roof trim + rear delivery door
    const extStorLeft = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.24, storD + 0.1), storBrickMat);
    extStorLeft.position.set(fp.backroomMinX - 0.12, 2.12, storCz);
    extStorLeft.castShadow = true;
    extStorLeft.receiveShadow = true;
    const extStorRight = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.24, storD + 0.1), storBrickMat);
    extStorRight.position.set(fp.backroomMaxX + 0.12, 2.12, storCz);
    extStorRight.castShadow = true;
    extStorRight.receiveShadow = true;
    const extStorBack = new THREE.Mesh(new THREE.BoxGeometry(storW + 0.44, 4.24, 0.22), storBrickMat);
    extStorBack.position.set(storCx, 2.12, storBackZ - 0.04);
    extStorBack.castShadow = true;
    extStorBack.receiveShadow = true;
    const extStorRoofTrim = new THREE.Mesh(new THREE.BoxGeometry(storW + 0.56, 0.26, storD + 0.34), storTrimMat);
    extStorRoofTrim.position.set(storCx, 4.28, storCz - 0.04);
    const rearDoorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.45, 0.12), storMetalMat);
    rearDoorFrame.position.set(storCx, 1.24, storBackZ - 0.14);
    const rearDoorLeaf = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 2.28, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x5ea897, roughness: 0.55 }),
    );
    rearDoorLeaf.position.set(storCx, 1.18, storBackZ - 0.17);
    const rearDoorLamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.16, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xffe6a6, emissive: 0xffb84d, emissiveIntensity: 0.8 }),
    );
    rearDoorLamp.position.set(storCx, 2.65, storBackZ - 0.16);
    this.shellGeometryGroup.add(extStorLeft, extStorRight, extStorBack, extStorRoofTrim, rearDoorFrame, rearDoorLeaf, rearDoorLamp);

    const storCeil = new THREE.Mesh(
      new THREE.PlaneGeometry(storW + 0.1, storD),
      new THREE.MeshStandardMaterial({ color: 0xebdec7, roughness: 0.92 }),
    );
    storCeil.rotation.x = Math.PI / 2;
    storCeil.position.set(storCx, 4.18, storCz);
    this.ceilingShellGroup.add(storCeil);

    const storLight = new THREE.PointLight(0xfff1d2, 9.0, 12, 1.3);
    storLight.position.set(storCx, 3.3, storCz);
    this.shellGeometryGroup.add(storLight);
    this.ceilingLights.push(storLight);

    this.backroomBoxGroup.position.z = offsetZ;

    // 5 Multi-Tier Warehouse Racks fitted with wide walkable aisles inside the 10.6m x 3.8m backroom
    const rackDefs = [
      { x: -1.2, z: storBackZ + 0.52, rotY: 0 },
      { x: 1.6, z: storBackZ + 0.52, rotY: 0 },
      { x: 4.4, z: storBackZ + 0.52, rotY: 0 },
      { x: fp.backroomMinX + 0.55, z: storCz + 0.15, rotY: Math.PI / 2 },
      { x: fp.backroomMaxX - 0.55, z: storCz + 0.15, rotY: -Math.PI / 2 },
    ];
    for (const rd of rackDefs) {
      const rackGrp = new THREE.Group();
      rackGrp.position.set(rd.x, 0, rd.z);
      rackGrp.rotation.y = rd.rotY;
      this.buildWarehouseRackMesh(rackGrp);
      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 2.2, 0.95),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.position.y = 1.1;
      hit.userData = {
        action: "open_backroom_storage",
        furnitureId: "__backroom__",
        furnitureKind: "storage_rack",
        labelAr: "📦 غرفة المخزن — خُد أو خزّن كرتونة",
      };
      rackGrp.add(hit);
      this.interactables.push(hit);
      this.shellGeometryGroup.add(rackGrp);
    }

    // Functional Back-Room Flatbed Hand-Trolley (`hand_trolley` — carries up to 3 boxes at normal speed!)
    const trolleySpot = new THREE.Group();
    trolleySpot.position.set(0.4, 0.02, fp.backroomMaxZ - 1.05);
    trolleySpot.rotation.y = 0.25;
    const tTeal = new THREE.MeshStandardMaterial({ color: 0x3b858b, roughness: 0.45 });
    const tDark = new THREE.MeshStandardMaterial({ color: 0x252d32, roughness: 0.65 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.09, 1.06), tTeal);
    deck.position.y = 0.2;
    deck.castShadow = true;
    const handlePostL = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.88, 8), tTeal);
    handlePostL.position.set(-0.28, 0.64, -0.48);
    const handlePostR = handlePostL.clone();
    handlePostR.position.set(0.28, 0.64, -0.48);
    const handleTop = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.62, 8), tTeal);
    handleTop.rotation.z = Math.PI / 2;
    handleTop.position.set(0, 1.08, -0.48);
    trolleySpot.add(deck, handlePostL, handlePostR, handleTop);
    for (const wx of [-0.25, 0.25]) {
      for (const wz of [-0.42, 0.42]) {
        const caster = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 10), tDark);
        caster.rotation.z = Math.PI / 2;
        caster.position.set(wx, 0.08, wz);
        trolleySpot.add(caster);
      }
    }
    const trolleyBadge = createArabicLabelSprite({
      text: "ترولي (يحمل 3 كراتين)",
      icon: "🛒",
      bgHex: "#1F4B4F",
      fgHex: "#FFE9A8",
      worldHeight: 0.30,
      alwaysOnTop: true,
      maxDistanceFade: { fadeStart: 10, fadeEnd: 22 },
    });
    trolleyBadge.position.set(0, 1.5, 0);
    trolleySpot.add(trolleyBadge);
    const trolleyHit = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 1.3, 1.25),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    trolleyHit.position.y = 0.65;
    trolleyHit.userData = {
      action: "toggle_hand_trolley",
      labelAr: "🛒 خُد ترولي المخزن (حمل 3 كراتين بسرعة كاملة!)",
    };
    trolleySpot.add(trolleyHit);
    this.parkedHandTrolley = trolleySpot;
    this.interactables.push(trolleyHit);
    this.shellGeometryGroup.add(trolleySpot);

    // Ceiling
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshStandardMaterial({ color: 0xf1e5d1, roughness: 0.92 }),
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(centerX, 4.18, centerZ);
    this.ceilingShellGroup.add(ceil);

    // Mustard-Gold Track Rail + Hanging Dome Pendant Lamps
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe3ac48, roughness: 0.55 });
    const backRail = new THREE.Mesh(new THREE.BoxGeometry(width - 2.6, 0.1, 0.14), railMat);
    backRail.position.set(centerX - 0.3, 3.65, bounds.minZ + 1.25);
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, Math.max(6.2, depth * 0.55)), railMat);
    sideRail.position.set(bounds.maxX - 2.0, 3.65, centerZ - 1.1);
    this.ceilingShellGroup.add(backRail, sideRail);

    const bulbMatBase = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xffd578,
      emissiveIntensity: 1.15,
    });
    for (const [lx, lz] of [
      [bounds.minX + 2.6, bounds.minZ + 1.6],
      [-0.4, bounds.minZ + 1.6],
      [bounds.maxX - 2.3, centerZ - 2.4],
      [bounds.maxX - 2.3, centerZ + 1.1],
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

      const light = new THREE.PointLight(0xfff1d0, 10.5, 16, 1.35);
      light.position.set(lx, 2.9, lz);
      this.shellGeometryGroup.add(light);
      this.ceilingLights.push(light);
    }

    // Center warm fill light over aisles & checkout
    const centerFill = new THREE.PointLight(0xfff4df, 6.8, 22, 1.25);
    centerFill.position.set(centerX - 0.5, 3.6, centerZ + 1.2);
    this.shellGeometryGroup.add(centerFill);
    this.ceilingLights.push(centerFill);

    // Back wall Arabic aisle banner
    const aisleSign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 1.05),
      new THREE.MeshStandardMaterial({
        map: makeSignTexture("المشروع سوبر ماركت", "جودة مضمونة · أسعار الحي", "#1F4B4F", "#7FBFB0"),
      }),
    );
    aisleSign.position.set(-1.4, 3.25, backWallZ + 0.16);
    this.shellGeometryGroup.add(aisleSign);

    if (this.pcDeskGroup) {
      this.pcDeskGroup.position.set(bounds.minX + 0.9, 0, -12.8);
    }
    this.lastDecorSig = "";
  }

  private buildWarehouseRackMesh(target: THREE.Group) {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.55, metalness: 0.2 });
    const plankMat = new THREE.MeshStandardMaterial({ color: 0xc9965c, roughness: 0.72 });
    for (const sx of [-0.88, 0.88]) {
      for (const sz of [-0.34, 0.34]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.18, 0.07), steelMat);
        post.position.set(sx, 1.09, sz);
        post.castShadow = true;
        target.add(post);
      }
    }
    for (const sy of [0.22, 0.85, 1.48, 2.08]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.06, 0.74), plankMat);
      shelf.position.y = sy;
      shelf.castShadow = true;
      target.add(shelf);
    }
  }

  private buildAislesAndStock() {
    // Produce stands are now real movable/stockable furniture ("stand_produce") in state.furniture.
    // Leave back wall clear for dynamic produce stands, fridges, and shelves.
  }

  private addStandingProduct(
    parent: THREE.Group,
    productId: string,
    x: number,
    bottomY: number,
    z: number,
    size = 0.23,
    rotY = 0,
    options?: { isBackRow?: boolean; renderOrder?: number },
  ) {
    const isBack = Boolean(options?.isBackRow);
    const renderOrd = options?.renderOrder ?? 4;
    const scale = size / 0.23;

    // Grounded contact shadow disc sitting flat right beneath product bottom pivot
    const baseShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.08 * scale, 10),
      new THREE.MeshBasicMaterial({
        color: 0x1e1610,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      }),
    );
    baseShadow.rotation.x = -Math.PI / 2;
    baseShadow.position.set(x, bottomY + 0.001, z);
    baseShadow.renderOrder = renderOrd;
    parent.add(baseShadow);

    const mesh = this.product3DFactory.createProductMesh(productId, {
      scale,
      backRow: isBack,
      renderOrder: renderOrd,
    });
    mesh.position.set(x, bottomY, z);
    mesh.rotation.y = rotY;
    parent.add(mesh);
  }

  private buildProduceScaleDeptMesh(target: THREE.Group) {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xc9965c, roughness: 0.72 });
    const woodTrimMat = new THREE.MeshStandardMaterial({ color: 0x9b6b3e, roughness: 0.76 });
    const mintMat = new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.5 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xf4ece0, roughness: 0.45 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xcfd6da, roughness: 0.25, metalness: 0.65 });
    const wickerMat = new THREE.MeshStandardMaterial({ color: 0xb98249, roughness: 0.85 });

    // Wooden counter base + mint side panels + top deck
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.72, 1.16), woodMat);
    base.position.set(0, 0.36, 0.04);
    base.castShadow = true;
    const mintApron = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.34, 1.18), mintMat);
    mintApron.position.set(0, 0.36, 0.04);
    const topDeck = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.08, 1.26), woodTrimMat);
    topDeck.position.set(0, 0.75, 0.04);
    target.add(base, mintApron, topDeck);

    // Striped mint/cream overhead canopy posts
    for (const px of [-0.94, 0.94]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.38, 10), woodTrimMat);
      post.position.set(px, 1.44, -0.44);
      target.add(post);
    }
    const awning = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.14, 0.76), mintMat);
    awning.position.set(0, 2.08, -0.18);
    awning.rotation.x = 0.24;
    const awningStripe = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.08, 0.3), creamMat);
    awningStripe.position.set(0, 2.04, 0.05);
    awningStripe.rotation.x = 0.24;
    target.add(awning, awningStripe);

    // Digital Weighing Scale with glowing teal display screen
    const scaleBase = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.36), creamMat);
    scaleBase.position.set(-0.62, 0.83, 0.2);
    const scaleTray = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.3), metalMat);
    scaleTray.position.set(-0.62, 0.89, 0.2);
    const scalePole = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.05), metalMat);
    scalePole.position.set(-0.62, 1.07, 0.04);
    const scaleHead = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.15, 0.06), new THREE.MeshStandardMaterial({ color: 0x1f4b4f }));
    scaleHead.position.set(-0.62, 1.31, 0.05);
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.09, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x7fbfb0, emissive: 0x7fbfb0, emissiveIntensity: 0.65 }),
    );
    screen.position.set(-0.62, 1.31, 0.08);
    target.add(scaleBase, scaleTray, scalePole, scaleHead, screen);

    // Woven Baskets & Tilted Fruit Crates filled with apples, oranges, bananas, lettuce
    const basketDefs = [
      { x: 0.02, z: -0.22, col: 0xd93c2f },
      { x: 0.58, z: -0.22, col: 0xf08524 },
      { x: 0.14, z: 0.32, col: 0xf2cc3d },
      { x: 0.68, z: 0.26, col: 0x62a844 },
    ];
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b843b, roughness: 0.6 });
    for (const bd of basketDefs) {
      const crate = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.17, 12), wickerMat);
      crate.position.set(bd.x, 0.87, bd.z);
      crate.castShadow = true;
      target.add(crate);
      for (let i = 0; i < 5; i += 1) {
        const fruit = new THREE.Mesh(
          new THREE.SphereGeometry(0.068, 10, 10),
          new THREE.MeshStandardMaterial({ color: bd.col, roughness: 0.42 }),
        );
        const angle = (i / 5) * Math.PI * 2;
        const rad = i === 4 ? 0 : 0.09;
        fruit.position.set(bd.x + Math.cos(angle) * rad, i === 4 ? 0.99 : 0.94, bd.z + Math.sin(angle) * rad);
        target.add(fruit);
        if (i % 2 === 0) {
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.014, 0.05), leafMat);
          leaf.position.set(fruit.position.x + 0.02, fruit.position.y + 0.065, fruit.position.z);
          target.add(leaf);
        }
      }
    }
  }

  private buildBakeryOvenDeptMesh(target: THREE.Group) {
    const brickMat = new THREE.MeshStandardMaterial({ color: 0xc25e3f, roughness: 0.82 });
    const hearthMat = new THREE.MeshStandardMaterial({ color: 0x7a3824, roughness: 0.85 });
    const fireMat = new THREE.MeshStandardMaterial({ color: 0xffaa33, emissive: 0xff6b1a, emissiveIntensity: 1.4 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb98552, roughness: 0.72 });
    const loafMat = new THREE.MeshStandardMaterial({ color: 0xe6ad5c, roughness: 0.65 });

    // Brick Oven Dome on Left
    const ovenBase = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.82, 0.92), brickMat);
    ovenBase.position.set(-0.52, 0.41, -0.05);
    ovenBase.castShadow = true;
    const ovenDome = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.78, 16), brickMat);
    ovenDome.position.set(-0.52, 1.2, -0.08);
    ovenDome.castShadow = true;
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.45, 0.26), brickMat);
    chimney.position.set(-0.52, 1.78, -0.1);
    const fireGlow = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), fireMat);
    fireGlow.position.set(-0.52, 1.04, 0.26);
    const logHole = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.24), hearthMat);
    logHole.position.set(-0.52, 0.24, 0.32);
    target.add(ovenBase, ovenDome, chimney, fireGlow, logHole);

    // 3-Tier Wooden Bread Rack on Right
    for (const px of [0.16, 0.96]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.56, 0.72), woodMat);
      post.position.set(px, 0.78, 0.04);
      target.add(post);
    }
    for (const ty of [0.28, 0.78, 1.26]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.06, 0.68), woodMat);
      shelf.position.set(0.56, ty, 0.04);
      target.add(shelf);
      for (let lx = -0.22; lx <= 0.24; lx += 0.22) {
        const loaf = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), loafMat);
        loaf.scale.set(1.25, 0.75, 1.0);
        loaf.position.set(0.56 + lx, ty + 0.09, 0.08);
        target.add(loaf);
      }
    }
  }

  private buildDeliCheeseDeptMesh(target: THREE.Group) {
    const tealMat = new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.55 });
    const mintMat = new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.45 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xf2e4cb, roughness: 0.48 });
    const marbleMat = new THREE.MeshStandardMaterial({ color: 0xfff8ee, roughness: 0.28 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd2dce0, roughness: 0.25, metalness: 0.65 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6fbff,
      transparent: true,
      opacity: 0.34,
      roughness: 0.06,
      depthWrite: false,
    });
    const cheeseMat = new THREE.MeshStandardMaterial({ color: 0xf0be3e, roughness: 0.46 });
    const fetaMat = new THREE.MeshStandardMaterial({ color: 0xfffcf2, roughness: 0.42 });
    const oliveMat = new THREE.MeshStandardMaterial({ color: 0x527a34, roughness: 0.52 });
    const meatMat = new THREE.MeshStandardMaterial({ color: 0xc9534b, roughness: 0.5 });

    // 1) Deep teal plinth & insulated cream/mint refrigerated cabinet
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.14, 1.22), tealMat);
    plinth.position.set(0, 0.07, 0);
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.56, 1.14), creamMat);
    body.position.set(0, 0.42, 0);
    body.castShadow = true;
    const mintBand = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.12, 1.18), mintMat);
    mintBand.position.set(0, 0.72, 0);

    // Chilled metallic display floor & rear marble service ledge
    const chillFloor = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.06, 0.88), chromeMat);
    chillFloor.position.set(0, 0.78, 0.06);
    const serviceLedge = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.06, 0.26), marbleMat);
    serviceLedge.position.set(0, 0.88, -0.44);

    // Side insulated cheeks & upper cool-LED canopy rail
    for (const sx of [-1.02, 1.02]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.58, 1.06), mintMat);
      cheek.position.set(sx, 1.06, -0.02);
      target.add(cheek);
    }
    const ledStrip = new THREE.Mesh(
      new THREE.BoxGeometry(1.94, 0.05, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xe6ffff, emissive: 0x9ef0ff, emissiveIntensity: 1.15 }),
    );
    ledStrip.position.set(0, 1.32, -0.34);

    // Digital temp readout badge on front + curved panoramic glass shield
    const tempBadge = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.1, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x163438, emissive: 0x7fbfb0, emissiveIntensity: 0.45 }),
    );
    tempBadge.position.set(0, 0.52, 0.58);

    const glassFront = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.5, 0.03), glassMat);
    glassFront.position.set(0, 1.04, 0.46);
    glassFront.rotation.x = -0.26;
    glassFront.renderOrder = 19;
    const glassTop = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.03, 0.42), glassMat);
    glassTop.position.set(0, 1.3, 0.18);
    glassTop.renderOrder = 19;
    target.add(plinth, body, mintBand, chillFloor, serviceLedge, ledStrip, tempBadge, glassFront, glassTop);

    // Overhead Cheese & Deli header sign
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.24, 0.06), tealMat);
    signBoard.position.set(0, 1.48, -0.44);
    const signTrim = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.05, 0.08), new THREE.MeshStandardMaterial({ color: 0xe8b04b }));
    signTrim.position.set(0, 1.61, -0.44);
    target.add(signBoard, signTrim);

    // 2) Chilled Delicacies Inside: Gouda Cheese Wheels + Triangular Wedges, Feta Cubes, Olive Bowls, Cold Cuts
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.03, 0.42), new THREE.MeshStandardMaterial({ color: 0xb8844c, roughness: 0.72 }));
    board.position.set(-0.56, 0.83, 0.06);
    target.add(board);

    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 16), cheeseMat);
    wheel.position.set(-0.62, 0.9, -0.02);
    const wedge = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.18, 3), cheeseMat);
    wedge.rotation.x = Math.PI / 2;
    wedge.position.set(-0.42, 0.89, 0.16);
    target.add(wheel, wedge);

    for (const fx of [-0.08, 0.14]) {
      const feta = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.18), fetaMat);
      feta.position.set(fx, 0.86, -0.08);
      const oliveBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.07, 12), creamMat);
      oliveBowl.position.set(fx, 0.84, 0.18);
      const olives = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), oliveMat);
      olives.scale.set(1, 0.5, 1);
      olives.position.set(fx, 0.87, 0.18);
      target.add(feta, oliveBowl, olives);
    }

    for (const mx of [0.54, 0.78]) {
      const roast = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.34), meatMat);
      roast.position.set(mx, 0.86, 0.05);
      target.add(roast);
    }
    // Mini deli slicer on back service ledge
    const slicerBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.2), chromeMat);
    slicerBody.position.set(0.65, 0.99, -0.44);
    const slicerBlade = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 16), chromeMat);
    slicerBlade.rotation.z = Math.PI / 2.2;
    slicerBlade.position.set(0.62, 1.07, -0.44);
    target.add(slicerBody, slicerBlade);
  }

  private buildButcherFishDeptMesh(target: THREE.Group) {
    const slateMat = new THREE.MeshStandardMaterial({ color: 0x1e3846, roughness: 0.45 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xb9c7cf, roughness: 0.3, metalness: 0.55 });
    const iceMat = new THREE.MeshStandardMaterial({ color: 0xdff6ff, roughness: 0.2, metalness: 0.1 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xe6faff,
      transparent: true,
      opacity: 0.34,
      roughness: 0.12,
      metalness: 0.18,
      depthWrite: false,
    });
    const beefMat = new THREE.MeshStandardMaterial({ color: 0xb8292f, roughness: 0.5 });
    const chickenMat = new THREE.MeshStandardMaterial({ color: 0xf2c694, roughness: 0.55 });
    const fishMat = new THREE.MeshStandardMaterial({ color: 0x76b2d4, roughness: 0.32, metalness: 0.35 });
    const shrimpMat = new THREE.MeshStandardMaterial({ color: 0xe86a48, roughness: 0.45 });

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.14, 1.22), slateMat);
    plinth.position.set(0, 0.07, 0);
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.56, 1.14), steelMat);
    body.position.set(0, 0.42, 0);
    body.castShadow = true;
    const frostBand = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.12, 1.18), slateMat);
    frostBand.position.set(0, 0.72, 0);

    // Crushed ice tray & stainless steel rear prep counter
    const iceBed = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.06, 0.88), iceMat);
    iceBed.position.set(0, 0.78, 0.06);
    const prepLedge = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.06, 0.26), steelMat);
    prepLedge.position.set(0, 0.88, -0.44);

    for (const sx of [-1.06, 1.06]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.62, 1.06), slateMat);
      cheek.position.set(sx, 1.08, -0.02);
      target.add(cheek);
    }
    const coolLed = new THREE.Mesh(
      new THREE.BoxGeometry(2.02, 0.05, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xe0ffff, emissive: 0x85e3ff, emissiveIntensity: 1.2 }),
    );
    coolLed.position.set(0, 1.36, -0.34);

    const glassFront = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.52, 0.03), glassMat);
    glassFront.position.set(0, 1.06, 0.46);
    glassFront.rotation.x = -0.26;
    glassFront.renderOrder = 19;
    const glassTop = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.03, 0.42), glassMat);
    glassTop.position.set(0, 1.34, 0.18);
    glassTop.renderOrder = 19;

    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.24, 0.06), slateMat);
    signBoard.position.set(0, 1.52, -0.44);
    const signTrim = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 0.05, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xe86a48 }),
    );
    signTrim.position.set(0, 1.65, -0.44);

    target.add(plinth, body, frostBand, iceBed, prepLedge, coolLed, glassFront, glassTop, signBoard, signTrim);

    // Chilled butcher & seafood trays (Beef, Chicken, Tilapia Fish, Shrimp)
    const trayMat = new THREE.MeshStandardMaterial({ color: 0xeaf2f5, roughness: 0.35 });
    for (const tx of [-0.72, -0.24, 0.24, 0.72]) {
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.04, 0.56), trayMat);
      tray.position.set(tx, 0.83, 0.08);
      target.add(tray);
    }
    const beefCut = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.36), beefMat);
    beefCut.position.set(-0.72, 0.89, 0.08);
    const chickenCut = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.34), chickenMat);
    chickenCut.position.set(-0.24, 0.88, 0.08);
    const fishBody = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.34, 10), fishMat);
    fishBody.rotation.x = Math.PI / 2;
    fishBody.position.set(0.24, 0.88, 0.08);
    const shrimpBowl = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.045, 8, 14), shrimpMat);
    shrimpBowl.rotation.x = Math.PI / 2;
    shrimpBowl.position.set(0.72, 0.88, 0.08);
    target.add(beefCut, chickenCut, fishBody, shrimpBowl);
  }

  private buildCoffeeSlushieDeptMesh(target: THREE.Group) {
    const coralMat = new THREE.MeshStandardMaterial({ color: 0xf07a5b, roughness: 0.5 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xf6eedf, roughness: 0.48 });
    const espressoMat = new THREE.MeshStandardMaterial({ color: 0xe8b04b, roughness: 0.35, metalness: 0.25 });
    const slushRedMat = new THREE.MeshStandardMaterial({ color: 0xf04f4f, transparent: true, opacity: 0.85 });
    const slushBlueMat = new THREE.MeshStandardMaterial({ color: 0x3da8eb, transparent: true, opacity: 0.85 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x566268, roughness: 0.35, metalness: 0.5 });

    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.82, 1.02), coralMat);
    barBase.position.set(0, 0.42, 0);
    barBase.castShadow = true;
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.08, 1.08), creamMat);
    barTop.position.set(0, 0.86, 0);
    target.add(barBase, barTop);

    // Twin Slushie Machine Tanks on left
    const slushBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.18, 0.44), steelMat);
    slushBase.position.set(-0.58, 0.99, 0);
    const tankRed = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.38, 0.26), slushRedMat);
    tankRed.position.set(-0.7, 1.27, 0);
    const tankBlue = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.38, 0.26), slushBlueMat);
    tankBlue.position.set(-0.44, 1.27, 0);
    target.add(slushBase, tankRed, tankBlue);

    // Mustard Espresso Coffee Machine on right
    const coffeeMachine = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.52, 0.44), espressoMat);
    coffeeMachine.position.set(0.58, 1.16, -0.08);
    coffeeMachine.castShadow = true;
    target.add(coffeeMachine);

    // Stacked paper cups in the middle
    for (let i = 0; i < 3; i++) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.16, 10), creamMat);
      cup.position.set(-0.08 + i * 0.14, 0.98, 0.12);
      target.add(cup);
    }
  }

  private buildIceCreamFreezerMesh(target: THREE.Group) {
    const mintMat = new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.48 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xf2e4cb, roughness: 0.52 });
    const coralMat = new THREE.MeshStandardMaterial({ color: 0xf07a5b, roughness: 0.5 });
    const tealMat = new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.55 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff7ff,
      transparent: true,
      opacity: 0.42,
      roughness: 0.08,
    });

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.72, 0.98), creamMat);
    base.position.set(0, 0.36, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.12, 1.02), tealMat);
    plinth.position.set(0, 0.06, 0);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.1, 1.02), mintMat);
    rim.position.set(0, 0.74, 0);
    const frostWell = new THREE.Mesh(
      new THREE.BoxGeometry(1.58, 0.06, 0.78),
      new THREE.MeshStandardMaterial({ color: 0xdbeafe, emissive: 0x7dd3fc, emissiveIntensity: 0.25 }),
    );
    frostWell.position.set(0, 0.63, 0);
    const glassLid = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.04, 0.84), glassMat);
    glassLid.position.set(0, 0.8, 0);
    glassLid.renderOrder = 18;
    const frontSticker = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.28, 0.04), coralMat);
    frontSticker.position.set(0, 0.42, 0.5);

    // Cute cone/scoop badge on back lip
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.35, 8), tealMat);
    pole.position.set(0, 0.92, -0.4);
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.26, 0.06), coralMat);
    signBoard.position.set(0, 1.14, -0.4);
    const scoop = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), new THREE.MeshStandardMaterial({ color: 0xf7b2bd }));
    scoop.position.set(-0.24, 1.28, -0.4);
    const scoopMint = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), mintMat);
    scoopMint.position.set(0.24, 1.28, -0.4);

    target.add(base, plinth, rim, frostWell, glassLid, frontSticker, pole, signBoard, scoop, scoopMint);
  }

  private buildBakeryRackMesh(target: THREE.Group) {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xc28a56, roughness: 0.72 });
    const mintMat = new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.5 });
    const wickerMat = new THREE.MeshStandardMaterial({ color: 0xb98249, roughness: 0.85 });
    const chalkMat = new THREE.MeshStandardMaterial({ color: 0x243336, roughness: 0.8 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xeaf8ff,
      transparent: true,
      opacity: 0.34,
      roughness: 0.08,
    });

    const baseCabinet = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.34, 0.92), woodMat);
    baseCabinet.position.set(0, 0.17, 0);
    baseCabinet.castShadow = true;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(1.88, 1.56, 0.08), woodMat);
    backWall.position.set(0, 0.92, -0.42);
    backWall.castShadow = true;
    target.add(baseCabinet, backWall);

    for (const sx of [-0.94, 0.94]) {
      const sideFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.66, 0.94), mintMat);
      sideFrame.position.set(sx, 0.83, 0);
      sideFrame.castShadow = true;
      target.add(sideFrame);
    }

    for (const [py, pz] of [
      [0.44, 0.1],
      [0.9, -0.02],
      [1.34, -0.14],
    ]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 0.62), woodMat);
      plank.position.set(0, py, pz);
      plank.rotation.x = 0.12;
      target.add(plank);
      for (const bx of [-0.55, 0, 0.55]) {
        const basket = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.44), wickerMat);
        basket.position.set(bx, py + 0.06, pz + 0.02);
        target.add(basket);
      }
    }

    const sneezeGuard = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.95, 0.04), glassMat);
    sneezeGuard.position.set(0, 1.15, 0.32);
    sneezeGuard.rotation.x = -0.18;
    sneezeGuard.renderOrder = 18;
    const headerBoard = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 0.06), woodMat);
    headerBoard.position.set(0, 1.82, -0.4);
    const chalk = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.2, 0.07), chalkMat);
    chalk.position.set(0, 1.82, -0.39);
    target.add(sneezeGuard, headerBoard, chalk);
  }

  private buildCoffeeStationMesh(target: THREE.Group) {
    const tealMat = new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.52 });
    const tealDarkMat = new THREE.MeshStandardMaterial({ color: 0x153538, roughness: 0.58 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb68150, roughness: 0.65 });
    const mustardMat = new THREE.MeshStandardMaterial({ color: 0xe8b04b, roughness: 0.34, metalness: 0.18 });
    const coralMat = new THREE.MeshStandardMaterial({ color: 0xf07a5b, roughness: 0.48 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xf6eedf, roughness: 0.5 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5da, roughness: 0.25, metalness: 0.65 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe8b04b, roughness: 0.3, metalness: 0.6 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.36,
      roughness: 0.08,
      depthWrite: false,
    });

    // 1) Rounded Deep Teal Shaker Cabinet + Brass Door/Drawer Knobs + Trash Slot
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.82, 0.98), tealMat);
    cabinet.position.set(0, 0.41, 0);
    cabinet.castShadow = true;
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.08, 1.02), tealDarkMat);
    plinth.position.set(0, 0.04, 0);
    const trashRim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.04), metalMat);
    trashRim.position.set(-0.48, 0.56, 0.49);
    const trashHole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.05), tealDarkMat);
    trashHole.position.set(-0.48, 0.56, 0.5);
    target.add(cabinet, plinth, trashRim, trashHole);

    for (const [kx, ky] of [
      [0.14, 0.62],
      [0.64, 0.62],
      [0.34, 0.44],
      [0.44, 0.44],
    ]) {
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), brassMat);
      knob.position.set(kx, ky, 0.5);
      target.add(knob);
    }

    // 2) Warm Wood Countertop + Back Wall + Overhead Canopy + Illuminated Chalkboard Menu
    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.08, 1.06), woodMat);
    counterTop.position.set(0, 0.86, 0);
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(1.96, 1.02, 0.09), creamMat);
    backWall.position.set(0, 1.4, -0.44);
    for (const sx of [-0.95, 0.95]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.08, 0.24), tealMat);
      pillar.position.set(sx, 1.42, -0.38);
      target.add(pillar);
    }
    const canopyTeal = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.12, 0.46), tealMat);
    canopyTeal.position.set(0, 1.92, -0.26);
    const canopyWood = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.07, 0.5), woodMat);
    canopyWood.position.set(0, 2.0, -0.26);
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.26, 0.06),
      new THREE.MeshBasicMaterial({ map: makeSignTexture("☕ ركن القهوة", "إسبريسو • تيك أواي", "#1F4B4F", "#F2E4CB") }),
    );
    signBoard.position.set(0, 1.98, -0.01);
    const underLight = new THREE.Mesh(
      new THREE.BoxGeometry(1.68, 0.03, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xffd77a, emissiveIntensity: 1.0 }),
    );
    underLight.position.set(0, 1.84, -0.22);
    target.add(counterTop, backWall, canopyTeal, canopyWood, signBoard, underLight);

    // 3) Chunky Mustard Espresso Machine with Warm Glowing Brew Bay + Portafilter + Steam Wand
    const espresso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 0.42), mustardMat);
    espresso.position.set(-0.52, 1.14, -0.1);
    espresso.castShadow = true;
    const brewGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.2, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xfff3d4, emissive: 0xffda84, emissiveIntensity: 0.9 }),
    );
    brewGlow.position.set(-0.52, 1.07, 0.1);
    const dripTray = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.045, 0.2), metalMat);
    dripTray.position.set(-0.52, 0.92, 0.15);
    const portafilter = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 8), new THREE.MeshStandardMaterial({ color: 0x262c30 }));
    portafilter.rotation.x = Math.PI / 2;
    portafilter.position.set(-0.52, 1.13, 0.2);
    const knobDial = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.04, 10), tealDarkMat);
    knobDial.rotation.x = Math.PI / 2;
    knobDial.position.set(-0.34, 1.26, 0.12);
    target.add(espresso, brewGlow, dripTray, portafilter, knobDial);

    // 4) Teal Cup Organizer with Stacked Coral & Cream Takeaway Cups + Milk Jug + Sugar Jar
    const cupRack = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 0.24), tealMat);
    cupRack.position.set(0.08, 0.98, -0.22);
    target.add(cupRack);
    for (let i = 0; i < 3; i += 1) {
      const mat = i === 2 ? creamMat : coralMat;
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.044, 0.28, 12), mat);
      cup.position.set(-0.06 + i * 0.14, 1.12, -0.22);
      target.add(cup);
    }
    const milkJug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.14, 12), creamMat);
    milkJug.position.set(-0.06, 0.97, 0.12);
    const sugarJar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.13, 12), glassMat);
    sugarJar.position.set(0.12, 0.96, 0.14);
    const sugar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.08, 10), creamMat);
    sugar.position.set(0.12, 0.94, 0.14);
    target.add(milkJug, sugarJar, sugar);

    // 5) Wood Pedestal Pastry Cloche Dome with Golden Croissants Inside
    const domeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.14, 0.07, 14), woodMat);
    domeBase.position.set(0.62, 0.94, 0.06);
    const croiss = new THREE.Mesh(
      new THREE.TorusGeometry(0.06, 0.028, 8, 12, Math.PI * 1.1),
      new THREE.MeshStandardMaterial({ color: 0xdda24b, roughness: 0.6 }),
    );
    croiss.rotation.x = Math.PI / 2;
    croiss.position.set(0.62, 1.0, 0.06);
    const domeGlass = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), glassMat);
    domeGlass.position.set(0.62, 0.98, 0.06);
    domeGlass.renderOrder = 19;
    target.add(domeBase, croiss, domeGlass);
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

    // === 5 Checkout Micro-Props automatically attached around every active Checkout Counter ===
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd0d8dc, metalness: 0.72, roughness: 0.25 });
    const printerMat = new THREE.MeshStandardMaterial({ color: 0xf4eee2, roughness: 0.42 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x353b40, roughness: 0.9 });

    // 1. Bagging Rack (`checkout_bagging_rack`) at counter end
    const rackBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.28), mintMat);
    rackBase.position.set(-1.18 * scaleX, 1.02, -0.22);
    const rackPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.38, 8), chromeMat);
    rackPostL.position.set(-1.3 * scaleX, 1.21, -0.22);
    const rackPostR = rackPostL.clone();
    rackPostR.position.set(-1.06 * scaleX, 1.21, -0.22);
    const bagRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.24, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }));
    bagRoll.rotation.z = Math.PI / 2;
    bagRoll.position.set(-1.18 * scaleX, 1.35, -0.22);
    target.add(rackBase, rackPostL, rackPostR, bagRoll);

    // 2. Customer Divider (`checkout_divider`) prism sitting across conveyor belt
    const divider = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.38, 3), coralMat);
    divider.rotation.x = Math.PI / 2;
    divider.rotation.z = Math.PI / 6;
    divider.position.set(0.56 * scaleX, 1.06, 0);
    target.add(divider);

    // 3. Impulse Candy Rack (`checkout_candy_rack`) facing queued customers
    const candyBody = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.24), creamMat);
    candyBody.position.set(0.38 * scaleX, 0.58, 0.62);
    const candyPlinth = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 0.26), mintMat);
    candyPlinth.position.set(0.38 * scaleX, 0.28, 0.62);
    target.add(candyBody, candyPlinth);
    const candyCols = [0xe85a47, 0xf2ba49, 0x5ab9a8, 0x4b87d6];
    for (let cy = 0; cy < 2; cy++) {
      for (let cx = 0; cx < 4; cx++) {
        const pack = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.14, 0.08),
          new THREE.MeshStandardMaterial({ color: candyCols[(cx + cy) % candyCols.length], roughness: 0.4 }),
        );
        pack.position.set(0.16 * scaleX + cx * 0.14, 0.46 + cy * 0.2, 0.72);
        target.add(pack);
      }
    }

    // 4. Thermal Receipt Printer (`checkout_receipt_printer`) beside cash register
    const printerBody = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.22), printerMat);
    printerBody.position.set(-0.56 * scaleX, 1.08, -0.26);
    const receiptSlip = new THREE.Mesh(
      new THREE.PlaneGeometry(0.09, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
    );
    receiptSlip.position.set(-0.56 * scaleX, 1.13, -0.38);
    receiptSlip.rotation.x = -0.35;
    target.add(printerBody, receiptSlip);

    // 5. Anti-Fatigue Floor Mat (`checkout_floor_mat`) behind counter for cashier
    const floorMat = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.025, 0.58), rubberMat);
    floorMat.position.set(-0.82 * scaleX, 0.015, -0.88);
    target.add(floorMat);
  }

  private buildCheckoutCounter() {
    const counterGroup = new THREE.Group();
    counterGroup.position.set(-4.2, 0, -9.2);
    this.counterGroup = counterGroup;
    counterGroup.add(this.counterItemsGroup);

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

    // Rounded CCTV Security Camera (`util_security_cam`) on back corner wall
    this.cameraProp = new THREE.Group();
    this.cameraProp.position.set(-6.35, 3.3, -17.3);
    const camWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.34 });
    const camDarkMat = new THREE.MeshStandardMaterial({ color: 0x262c30, roughness: 0.45 });
    const poleV = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 10), camWhiteMat);
    poleV.position.y = -0.2;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.25), camWhiteMat);
    arm.position.set(0, -0.05, 0.1);
    const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.44), camWhiteMat);
    camBody.position.set(0, -0.1, 0.28);
    camBody.rotation.set(0.42, -0.52, 0);
    const camLens = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.06, 12), camDarkMat);
    camLens.rotation.x = Math.PI / 2;
    camLens.position.set(0, 0, 0.22);
    this.cameraLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2b2b }),
    );
    this.cameraLed.position.set(0.04, 0.04, 0.24);
    camBody.add(camLens, this.cameraLed);
    this.cameraProp.add(poleV, arm, camBody);
    this.cameraProp.visible = false;
    this.root.add(this.cameraProp);

    // Anti-Theft Entrance Sensor Gates (`util_anti_theft_gates`) flanking doorway
    this.antiTheftGatesGroup = new THREE.Group();
    const gateMintMat = new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.42 });
    const gateBaseMat = new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.5 });
    for (const gx of [-1.72, 1.72]) {
      const gate = new THREE.Group();
      gate.position.set(gx, 0, -6.55);
      const baseFoot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.56), gateBaseMat);
      baseFoot.position.y = 0.06;
      const postF = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.38, 0.11), gateMintMat);
      postF.position.set(0, 0.72, 0.18);
      const postB = postF.clone();
      postB.position.set(0, 0.72, -0.18);
      const topArch = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.48), gateMintMat);
      topArch.position.set(0, 1.42, 0);
      const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.36), gateMintMat);
      crossbar.position.set(0, 0.92, 0);
      const ledMat = new THREE.MeshBasicMaterial({ color: 0x38d9a9 });
      this.gateLedMats.push(ledMat);
      const ledCap = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), ledMat);
      ledCap.position.set(0, 1.5, 0);
      gate.add(baseFoot, postF, postB, topArch, crossbar, ledCap);
      this.antiTheftGatesGroup.add(gate);
    }
    this.antiTheftGatesGroup.visible = false;
    this.root.add(this.antiTheftGatesGroup);

    // Indoor Wall AC Split Unit (`util_ac_unit`) on front-right upper wall
    this.acIndoorGroup = new THREE.Group();
    this.acIndoorGroup.position.set(5.45, 3.05, -17.92);
    const acCream = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.42, 0.32),
      new THREE.MeshStandardMaterial({ color: 0xf7f1e6, roughness: 0.38 }),
    );
    const acVent = new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 0.08, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x263236, roughness: 0.6 }),
    );
    acVent.position.set(0, -0.14, 0.15);
    const acStatusLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x4ef0d0 }),
    );
    acStatusLed.position.set(0.55, 0.05, 0.17);
    this.acIndoorGroup.add(acCream, acVent, acStatusLed);
    this.acIndoorGroup.visible = false;
    this.root.add(this.acIndoorGroup);

    // Floor spill puddle + Yellow Safety Caution Cone (`util_caution_cone`)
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

    this.cautionConeGroup = new THREE.Group();
    this.cautionConeGroup.position.set(0.95, 0, -10.1);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf3c63b, roughness: 0.42 });
    const coneBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), coneMat);
    coneBase.position.y = 0.03;
    const coneBody = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.56, 4), coneMat);
    coneBody.position.y = 0.34;
    coneBody.rotation.y = Math.PI / 4;
    coneBody.castShadow = true;
    const coneLoop = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.015, 6, 10), coneMat);
    coneLoop.position.y = 0.62;
    this.cautionConeGroup.add(coneBase, coneBody, coneLoop);
    this.cautionConeGroup.visible = false;
    this.root.add(this.cautionConeGroup);

    // Upgraded MarketOS PC Desk (`util_pc_desk`) with drawers, CRT chart screen, keyboard, mouse & swivel chair
    const pcDesk = new THREE.Group();
    pcDesk.position.set(-5.95, 0, -14.0);
    pcDesk.rotation.y = Math.PI / 2;

    const woodMat = new THREE.MeshStandardMaterial({ color: 0xc59361, roughness: 0.68 });
    const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0xa47447, roughness: 0.72 });
    const creamPlasticMat = new THREE.MeshStandardMaterial({ color: 0xf0e4ce, roughness: 0.45 });
    const chairMat = new THREE.MeshStandardMaterial({ color: 0xb8966e, roughness: 0.62 });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.5 });

    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 0.78), woodMat);
    deskTop.position.y = 0.78;
    deskTop.castShadow = true;
    const drawerCab = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.74, 0.68), woodMat);
    drawerCab.position.set(0.48, 0.37, 0);
    drawerCab.castShadow = true;
    for (const dy of [0.22, 0.5]) {
      const df = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.22, 0.04), woodDarkMat);
      df.position.set(0.48, dy, 0.34);
      pcDesk.add(df);
    }
    const deskLegL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.76, 0.66), darkMetalMat);
    deskLegL.position.set(-0.66, 0.38, 0);

    // Classic 3D CRT monitor box + dashboard screen + keyboard + mouse
    const crtBack = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.38), creamPlasticMat);
    crtBack.position.set(-0.12, 1.16, -0.14);
    crtBack.castShadow = true;
    const monitorScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.38),
      new THREE.MeshStandardMaterial({
        map: makeRegisterScreenTexture(["MarketOS PC", "طلب بضاعة 📦", "أقسام ومستويات"]),
        emissive: 0x56d8c4,
        emissiveIntensity: 0.36,
      }),
    );
    monitorScreen.position.set(-0.12, 1.18, 0.055);
    const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.035, 0.18), creamPlasticMat);
    keyboard.position.set(-0.12, 0.835, 0.14);
    const mouse = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 0.12), creamPlasticMat);
    mouse.position.set(0.24, 0.835, 0.16);

    // Swivel chair pushed neatly in front of desk
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.42), chairMat);
    chairSeat.position.set(-0.1, 0.46, 0.62);
    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.08), chairMat);
    chairBack.position.set(-0.1, 0.68, 0.8);
    const chairStem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.38, 8), darkMetalMat);
    chairStem.position.set(-0.1, 0.25, 0.62);
    const chairFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.05, 5), darkMetalMat);
    chairFoot.position.set(-0.1, 0.05, 0.62);

    const pcHit = new THREE.Mesh(
      new THREE.BoxGeometry(1.65, 1.65, 1.15),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    pcHit.position.set(0, 0.9, 0.1);
    pcHit.userData = {
      action: "open_pc",
      labelAr: "🖥️ افتح MarketOS",
    };

    pcDesk.add(
      deskTop,
      drawerCab,
      deskLegL,
      crtBack,
      monitorScreen,
      keyboard,
      mouse,
      chairSeat,
      chairBack,
      chairStem,
      chairFoot,
      pcHit,
    );
    this.pcDeskGroup = pcDesk;
    this.root.add(pcDesk);
    this.interactables.push(pcHit);

    // Cozy Retro Clay Boombox on the right corner of the MarketOS Desk
    const boombox = new THREE.Group();
    boombox.position.set(0.52, 0.9, -0.08);
    const bbBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.2, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xf07a5b, roughness: 0.48 }),
    );
    const bbHandle = new THREE.Mesh(
      new THREE.TorusGeometry(0.09, 0.014, 6, 12, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.5 }),
    );
    bbHandle.position.set(0, 0.1, 0);
    const bbSpkMat = new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.6 });
    const spkL = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.02, 14), bbSpkMat);
    spkL.rotation.x = Math.PI / 2;
    spkL.position.set(-0.1, 0, 0.082);
    const spkR = spkL.clone();
    spkR.position.set(0.1, 0, 0.082);
    this.boomboxLedMat = new THREE.MeshBasicMaterial({ color: 0x56d8c4 });
    const bbLed = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.028, 0.018), this.boomboxLedMat);
    bbLed.position.set(0, 0.04, 0.082);
    const bbHit = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.42, 0.34),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    bbHit.userData = {
      action: "toggle_boombox",
      labelAr: "📻 تغيير موسيقى المحل [E]",
    };
    boombox.add(bbBody, bbHandle, spkL, spkR, bbLed, bbHit);
    this.boomboxGroup = boombox;
    pcDesk.add(boombox);
    this.interactables.push(bbHit);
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

    if (!this.heldTrolleyGroup) {
      this.heldTrolleyGroup = new THREE.Group();
      const tTeal = new THREE.MeshStandardMaterial({ color: 0x3b858b, roughness: 0.45 });
      const tDark = new THREE.MeshStandardMaterial({ color: 0x252d32, roughness: 0.65 });
      const boxMat = new THREE.MeshStandardMaterial({ color: 0xc8925b, roughness: 0.85 });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.86), tTeal);
      deck.position.y = 0.16;
      const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.78, 8), tTeal);
      postL.position.set(-0.22, 0.55, -0.38);
      const postR = postL.clone();
      postR.position.set(0.22, 0.55, -0.38);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.5, 8), tTeal);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 0.94, -0.38);
      this.heldTrolleyGroup.add(deck, postL, postR, bar);
      for (const wx of [-0.2, 0.2]) {
        for (const wz of [-0.34, 0.34]) {
          const w = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8), tDark);
          w.rotation.z = Math.PI / 2;
          w.position.set(wx, 0.06, wz);
          this.heldTrolleyGroup.add(w);
        }
      }
      this.heldTrolleyBoxes = [];
      for (let b = 0; b < 3; b++) {
        const bx = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.26, 0.38), boxMat);
        bx.position.set(0, 0.33 + b * 0.27, 0.05);
        bx.castShadow = true;
        bx.visible = false;
        this.heldTrolleyBoxes.push(bx);
        this.heldTrolleyGroup.add(bx);
      }
      this.heldTrolleyGroup.position.set(0, 0, 0.72);
      this.heldTrolleyGroup.visible = false;
    }
    parent.add(this.heldTrolleyGroup);
  }

  public setHoldingBox(holding: boolean, holdingTrolley = false, boxCount = 1) {
    if (this.heldBoxMesh) {
      this.heldBoxMesh.visible = holding && !holdingTrolley;
    }
    if (this.heldTrolleyGroup) {
      this.heldTrolleyGroup.visible = holdingTrolley;
      this.heldTrolleyBoxes.forEach((m, idx) => {
        m.visible = holding && holdingTrolley && idx < boxCount;
      });
    }
    if (this.parkedHandTrolley) {
      this.parkedHandTrolley.visible = !holdingTrolley;
    }
  }

  public syncState(opts: {
    stock: number;
    cleanliness: number;
    cameraInstalled: boolean;
    antiTheftGatesInstalled?: boolean;
    acUnitInstalled?: boolean;
    powerOutage: boolean;
    electricityCutOff?: boolean;
    nonEssentialPowerOn?: boolean;
    orders: CustomerOrder[];
    emptyBoxesOnFloor?: number;
    furniture?: PlacedFurnitureRecord[];
    gridSize?: number;
    gridTier?: number;
    shopLevel?: number;
    customers?: CustomerSimSnapshot[];
    prices?: Record<string, number>;
    floorTheme?: string;
    wallTheme?: string;
    decorProps?: string[];
    placedDecor?: PlacedDecorRecord[];
    storageBoxesByProduct?: Array<{ id: string; count: number }>;
    warehousePorterHired?: boolean;
    porterStatus?: "idle" | "carrying" | "returning";
    storeCleanerHired?: boolean;
    cleanerStatus?: CleanerWorkStatus;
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
    if (this.antiTheftGatesGroup) {
      this.antiTheftGatesGroup.visible = Boolean(opts.antiTheftGatesInstalled);
    }
    if (this.acIndoorGroup) {
      this.acIndoorGroup.visible = Boolean(opts.acUnitInstalled);
    }

    if (this.spillMesh) {
      this.spillMesh.visible = opts.cleanliness < 78;
    }
    if (this.cautionConeGroup) {
      this.cautionConeGroup.visible = opts.cleanliness < 78;
    }

    if (typeof opts.emptyBoxesOnFloor === "number") {
      this.syncEmptyFloorBoxes(opts.emptyBoxesOnFloor);
    }

    if (opts.furniture && opts.gridSize) {
      if (opts.gridSize !== this.currentShellGrid) {
        this.rebuildShellGeometry(opts.gridSize);
        this.lastGridTier = 0; // force re-render of ceiling tier details
      }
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

    if (opts.floorTheme || opts.wallTheme || opts.decorProps || opts.placedDecor) {
      this.syncDecor(
        opts.floorTheme || "terracotta_cream",
        opts.wallTheme || "pastel_cream",
        opts.decorProps || [],
        opts.placedDecor || [],
      );
    }

    if (typeof opts.gridTier === "number") {
      this.syncInteriorTier(opts.gridTier);
    }

    if (opts.placedDecor) {
      this.syncPlacedDecor(opts.placedDecor);
    }

    if (opts.storageBoxesByProduct) {
      this.syncBackroomBoxes(opts.storageBoxesByProduct);
    }
    this.syncWarehousePorter(Boolean(opts.warehousePorterHired), opts.porterStatus || "idle");
    this.storeCleanerController.sync(
      Boolean(opts.storeCleanerHired),
      opts.cleanerStatus || "idle",
      opts.gridSize || this.currentShellGrid || 10,
    );

    // Power outage / cutoff / saver lights
    const cutOff = Boolean(opts.electricityCutOff);
    const saverOff = opts.nonEssentialPowerOn === false;
    this.ceilingLights.forEach((l) => {
      if (opts.powerOutage) {
        l.intensity = 0.6;
        l.color.setHex(0xff4c3b);
      } else if (cutOff) {
        l.intensity = 1.6;
        l.color.setHex(0xffb4a2);
      } else if (saverOff) {
        l.intensity = 3.2;
        l.color.setHex(0xffe8c2);
      } else {
        l.intensity = 9.5;
        l.color.setHex(0xfff5e0);
      }
    });
    this.ceilingPanels.forEach((p) => {
      (p.material as THREE.MeshStandardMaterial).emissiveIntensity =
        opts.powerOutage || cutOff ? 0.05 : saverOff ? 0.25 : 1.0;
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
        vis.rig?.dispose();
        this.customersGroup.remove(vis.group);
        this.customerVisuals.delete(id);
      }
    }

    orders.forEach((order, idx) => {
      const targetPos = new THREE.Vector3(-4.0, 0.02, -7.8 + idx * 1.15);
      let vis = this.customerVisuals.get(order.id);
      if (!vis) {
        const grp = new THREE.Group();
        grp.position.set(0, 0.02, computeStoreBuildingFootprint(10).frontWallZ); // Enter right from the street glass door!

        const halo = new THREE.Mesh(
          new THREE.RingGeometry(0.22, 0.3, 16),
          new THREE.MeshBasicMaterial({
            color: order.isVip ? 0xe8b04b : 0x7fbfb0,
            side: THREE.DoubleSide,
          }),
        );
        halo.rotation.x = -Math.PI / 2;
        halo.position.y = 1.9;

        const tag = createArabicLabelSprite({
          text: order.isVip ? "زبون VIP" : "زبون",
          bgHex: "#1F4B4F",
          fgHex: "#FFF6DF",
          worldHeight: 0.32,
          alwaysOnTop: true,
          maxDistanceFade: { fadeStart: 12, fadeEnd: 24 },
        });

        const spawned = spawnGlbCustomerRig(order.id, Boolean(order.isVip), (loaded) => {
          const topY = loaded.getNameTagY();
          halo.position.y = topY - 0.24;
          tag.position.y = topY;
        });
        spawned.rig.rotation.y = Math.PI;
        tag.position.set(0, spawned.rig.getNameTagY(), 0);
        grp.add(spawned.rig, halo, tag);

        const created: Customer3D = {
          orderId: order.id,
          group: grp,
          targetPos,
          isVip: Boolean(order.isVip),
          rig: spawned.rig,
          walkSpeedScale: spawned.walkSpeedScale,
        };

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

      for (let i = 0; i < this.requiredScans; i++) {
        const itemGrp = new THREE.Group();
        this.addStandingProduct(itemGrp, frontOrder.itemId, 0, 0, 0, 0.24, ((i * 23) % 13 - 6) * (Math.PI / 180), {
          renderOrder: 12,
        });
        const hit = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.3, 0.28),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        hit.position.y = 0.14;
        hit.userData = {
          action: "scan_item",
          orderId: frontOrder.id,
          itemId: frontOrder.itemId,
          scanIdx: i,
          labelAr: `🔍 اضغط لمسح ${frontOrder.itemLabelAr} (${i + 1}/${this.requiredScans})`,
        };
        itemGrp.add(hit);
        itemGrp.position.set(i * 0.45, 1.037, 0);
        this.counterItemsGroup.add(itemGrp);
        this.interactables.push(hit);
        this.counterScanItems.push({
          mesh: hit,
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
      flatUnits.forEach((u, i) => {
        const yawJitter = (((i * 37) % 17) - 8) * (Math.PI / 180);
        const itemGrp = new THREE.Group();
        this.addStandingProduct(itemGrp, u.productId, 0, 0, 0, 0.23, yawJitter, {
          renderOrder: 12,
        });
        const hit = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.28, 0.24),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        hit.position.y = 0.13;
        hit.userData = {
          action: "scan_item",
          isSimOrder: true,
          customerId: simCust.id,
          scanIdx: i,
          labelAr: `🔍 ${u.labelAr} (${simCust.nameAr}) — اضغط لفتح السكانر`,
        };
        itemGrp.add(hit);
        itemGrp.position.set(0.95 - i * 0.17, 1.037, i % 2 === 0 ? -0.09 : 0.09);
        this.counterItemsGroup.add(itemGrp);
        this.interactables.push(hit);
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
    this.counterItemsGroup.children.forEach((ch, idx) => {
      const done = scannedMask.includes(idx);
      if (done) {
        ch.position.x = -0.65 - (idx % 3) * 0.12;
        ch.scale.setScalar(0.75);
        ch.traverse((sub) => {
          const mat = (sub as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (mat && mat.emissive) mat.emissive.setHex(0x2f7a68);
        });
      }
    });
  }

  public scanCounterItem(scanIdx: number): { orderId: string; itemId: string; readyToPay: boolean } | null {
    const entry = this.counterScanItems[scanIdx];
    if (!entry || entry.scanned) return null;

    entry.scanned = true;
    const holder = entry.mesh.parent || entry.mesh;
    holder.position.x -= 0.5;
    holder.scale.setScalar(0.6);
    holder.traverse((sub) => {
      const mat = (sub as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (mat && mat.emissive) mat.emissive.setHex(0x2f7a68);
    });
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

  public setBoomboxTrack(track: number) {
    this.boomboxTrack = ((Math.round(track) % 4) + 4) % 4;
    if (this.boomboxLedMat) {
      const hexList = [0x56d8c4, 0xfacc15, 0xa78bfa, 0xef5350];
      this.boomboxLedMat.color.setHex(hexList[this.boomboxTrack] ?? 0x56d8c4);
    }
    const label = BOOMBOX_TRACK_LABELS[this.boomboxTrack] || BOOMBOX_TRACK_LABELS[0];
    this.boomboxGroup?.traverse((obj) => {
      if (obj.userData?.action === "toggle_boombox") {
        obj.userData.labelAr = `📻 ${label} (اضغط للتبديل)`;
      }
    });
  }

  public triggerSpillCleanBurst() {
    const pos = this.spillMesh?.position ?? new THREE.Vector3(0.2, 0.2, -10.5);
    this.interactiveBursts.push(...spawnInteractiveBurst(this.root, pos.x, 0.22, pos.z, "mop"));
  }

  public triggerVipCounterBurst() {
    const counter = this.root.position;
    this.interactiveBursts.push(...spawnInteractiveBurst(this.root, counter.x - 4.2, 1.35, -9.2, "vip"));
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
      this.tmpBefore.copy(c.group.position);
      c.group.position.lerp(c.targetPos, lerp);
      c.group.position.y = 0.02;
      const moved = dt > 0 ? this.tmpBefore.distanceTo(c.group.position) / dt : 0;

      if (c.rig) {
        c.rig.playLocomotion(Math.min(moved * c.walkSpeedScale, 4), 4.4);
        c.rig.update(dt);
        // Face the checkout queue destination while walking
        this.tmpDir.subVectors(c.targetPos, c.group.position);
        if (this.tmpDir.lengthSq() > 0.004) {
          c.group.rotation.y = Math.atan2(this.tmpDir.x, this.tmpDir.z);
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

    // Blink security camera LED + flash Anti-Theft Entrance Gates on alarm
    if (this.cameraLed && this.cameraProp?.visible) {
      this.cameraLed.visible = Math.floor(elapsed * 2) % 2 === 0;
    }
    if (this.gateAlarmTimer > 0) {
      this.gateAlarmTimer = Math.max(0, this.gateAlarmTimer - dt);
      const redPhase = Math.floor(elapsed * 10) % 2 === 0;
      for (const gm of this.gateLedMats) gm.color.setHex(redPhase ? 0xff2b2b : 0xf07a5b);
    } else {
      for (const gm of this.gateLedMats) gm.color.setHex(0x38d9a9);
    }

    if (this.boomboxGroup) {
      if (this.boomboxTrack !== 3) {
        const pulse = 1 + Math.sin(elapsed * (this.boomboxTrack === 1 ? 10 : 6)) * 0.035;
        this.boomboxGroup.scale.set(pulse, 2 - pulse * 0.98 + 0.02, pulse);
      } else {
        this.boomboxGroup.scale.set(1, 1, 1);
      }
    }
    if (this.interactiveBursts.length > 0) {
      stepInteractiveBursts(this.interactiveBursts, dt);
    }

    for (let i = this.activeEmotes.length - 1; i >= 0; i--) {
      const em = this.activeEmotes[i];
      em.age += dt;
      em.sprite.position.y += em.vy * dt;
      const t = em.age / em.maxAge;
      const pop = t < 0.18 ? 0.5 + (t / 0.18) * 0.65 : t < 0.32 ? 1.15 - ((t - 0.18) / 0.14) * 0.15 : 1.0;
      em.sprite.scale.setScalar(em.baseScale * pop);
      (em.sprite.material as THREE.SpriteMaterial).opacity = t > 0.72 ? Math.max(0, (1 - t) / 0.28) : 1.0;
      if (em.age >= em.maxAge) {
        this.root.remove(em.sprite);
        this.activeEmotes.splice(i, 1);
      }
    }

    // Smoothly walk server-driven A* Customer AI walkers inside the shop with separation & depth sort
    const simList = Array.from(this.simCustomerVisuals.values());
    for (let i = 0; i < simList.length; i++) {
      const sc = simList[i];
      this.tmpBefore.copy(sc.group.position);
      sc.group.position.lerp(sc.targetPos, Math.min(1, dt * 5.2 * sc.walkSpeedScale));
      // Minimum client separation clamp (42px+ world equivalent ~0.82m) so queued customers never overlap
      for (let j = 0; j < simList.length; j++) {
        if (i === j) continue;
        const other = simList[j];
        const dx = sc.group.position.x - other.group.position.x;
        const dz = sc.group.position.z - other.group.position.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 0.0001 && dSq < 0.67) {
          const dist = Math.sqrt(dSq);
          const push = (0.82 - dist) * 0.35;
          sc.group.position.x += (dx / dist) * push;
          sc.group.position.z += (dz / dist) * push;
        }
      }
      sc.group.position.y = 0.02;
      sc.group.renderOrder = Math.round((sc.group.position.z + 40) * 100);
      const moved = dt > 0 ? this.tmpBefore.distanceTo(sc.group.position) / dt : 0;
      if (sc.rig) {
        sc.rig.setHoldingBag(sc.lastState === "leaving" && !sc.lastBubble.includes("غالي") && !sc.lastBubble.includes("زهق"));
        sc.rig.playLocomotion(Math.min(moved, 4), 4.4);
        sc.rig.update(dt);
        this.tmpDir.subVectors(sc.targetPos, sc.group.position);
        if (this.tmpDir.lengthSq() > 0.002) {
          sc.group.rotation.y = Math.atan2(this.tmpDir.x, this.tmpDir.z);
        }
      }
    }

    // Weighted Porter carry walk & idle sleep emote
    if (this.porterGroup && this.porterGroup.visible) {
      this.tmpBefore.copy(this.porterGroup.position);
      const porterSpeedFactor = this.lastPorterStatus === "carrying" ? 2.15 : 3.6;
      this.porterGroup.position.lerp(this.porterTarget, Math.min(1, dt * porterSpeedFactor));
      const movedP = dt > 0 ? this.tmpBefore.distanceTo(this.porterGroup.position) / dt : 0;
      const carryBob =
        this.lastPorterStatus === "carrying" && movedP > 0.12
          ? Math.abs(Math.sin(elapsed * 7.5)) * 0.045
          : 0;
      this.porterGroup.position.y = 0.02 + carryBob;
      if (this.porterRig) {
        this.porterRig.setHoldingBox(this.lastPorterStatus === "carrying");
        this.porterRig.playLocomotion(Math.min(movedP, this.lastPorterStatus === "carrying" ? 2.6 : 4), 4.4);
        this.porterRig.update(dt);
        const dirP = this.porterTarget.clone().sub(this.porterGroup.position);
        if (dirP.lengthSq() > 0.004) {
          this.porterGroup.rotation.y = Math.atan2(dirP.x, dirP.z);
        }
      }
    }
    this.storeCleanerController.update(dt, elapsed, () => this.triggerSpillCleanBurst());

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

    // 3D Grand Opening celebratory fireworks & confetti physics
    for (let i = this.fireworksParticles.length - 1; i >= 0; i--) {
      const p = this.fireworksParticles[i];
      p.age += dt;
      p.vy -= 4.8 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 4.5;
      p.mesh.rotation.y += dt * 3.8;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 1 - p.age / p.maxAge);
      if (p.age >= p.maxAge || p.mesh.position.y < 0.05) {
        this.root.remove(p.mesh);
        this.fireworksParticles.splice(i, 1);
      }
    }
  }

  public spawnFireworksBurst(origin = new THREE.Vector3(0, 2.75, -10.8), count = 26) {
    const palette = [0xe8b04b, 0xf07a5b, 0x7fbfb0, 0xfff0a5];
    for (let i = 0; i < count; i++) {
      const col = palette[i % palette.length];
      const isConfetti = i % 3 !== 0;
      const geo = isConfetti ? new THREE.BoxGeometry(0.11, 0.04, 0.14) : new THREE.SphereGeometry(0.08, 6, 6);
      const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(origin);
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.6 + Math.random() * 2.8;
      const vy = 1.4 + Math.random() * 2.6;
      this.root.add(mesh);
      this.fireworksParticles.push({
        mesh,
        vx: Math.cos(angle) * speed,
        vy,
        vz: Math.sin(angle) * speed,
        age: 0,
        maxAge: 1.5 + Math.random() * 0.8,
      });
    }
  }

  public spawnUpgradeSparkleBurst(worldPos: THREE.Vector3, newTier = 2) {
    const palette = [0xe8b04b, 0xfff3b0, 0x7fbfb0, 0xffffff];
    for (let i = 0; i < 28; i++) {
      const col = palette[i % palette.length];
      const geo = i % 2 === 0 ? new THREE.OctahedronGeometry(0.085, 0) : new THREE.BoxGeometry(0.09, 0.04, 0.12);
      const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(worldPos.x, 1.35, worldPos.z);
      const angle = (i / 28) * Math.PI * 2 + Math.random() * 0.25;
      const speed = 1.4 + Math.random() * 2.4;
      const vy = 1.8 + Math.random() * 2.2;
      this.root.add(mesh);
      this.fireworksParticles.push({
        mesh,
        vx: Math.cos(angle) * speed,
        vy,
        vz: Math.sin(angle) * speed,
        age: 0,
        maxAge: 1.3 + Math.random() * 0.6,
      });
    }
    this.spawnFloatingPop(
      `⬆️ المستوى ${newTier}!`,
      new THREE.Vector3(worldPos.x, 2.35, worldPos.z),
      "#E8B04B",
      "#231807",
      1.35,
    );
  }

  public triggerSecurityAlarm() {
    this.gateAlarmTimer = 3.2;
    this.spawnEmoteBubble("emote_alert", new THREE.Vector3(0, 2.35, -6.6), 2.4);
  }

  private getEmoteMaterial(kind: EmoteKind): THREE.SpriteMaterial {
    let mat = this.emoteMatCache.get(kind);
    if (!mat) {
      const tex = this.texLoader.load(`/assets/supermarket/${kind}.png`);
      tex.colorSpace = THREE.SRGBColorSpace;
      mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
      this.emoteMatCache.set(kind, mat);
    }
    return mat;
  }

  public spawnEmoteBubble(kind: EmoteKind, worldPos: THREE.Vector3, maxAge = 2.0, size = 0.72) {
    const sp = new THREE.Sprite(this.getEmoteMaterial(kind).clone());
    sp.position.copy(worldPos);
    sp.scale.setScalar(size * 0.4);
    this.root.add(sp);
    this.activeEmotes.push({ sprite: sp, baseScale: size, vy: 0.42, age: 0, maxAge });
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

  private syncBackroomBoxes(items: Array<{ id: string; count: number }>) {
    const sig = JSON.stringify(items);
    if (sig === this.lastBackroomSig) return;
    this.lastBackroomSig = sig;
    this.backroomBoxGroup.clear();

    const boxMat = new THREE.MeshStandardMaterial({ map: makeCardboardTexture(), roughness: 0.82 });
    const fp10 = computeStoreBuildingFootprint(10);
    const racks = [
      { x: -1.2, z: fp10.backroomMinZ + 0.52, rotY: 0 },
      { x: 1.6, z: fp10.backroomMinZ + 0.52, rotY: 0 },
      { x: 4.4, z: fp10.backroomMinZ + 0.52, rotY: 0 },
      { x: fp10.backroomMinX + 0.55, z: fp10.backroomCenterZ + 0.15, rotY: Math.PI / 2 },
      { x: fp10.backroomMaxX - 0.55, z: fp10.backroomCenterZ + 0.15, rotY: -Math.PI / 2 },
    ];
    const tierY = [0.42, 1.05, 1.68];
    const slotX = [-0.52, 0, 0.52];

    let idx = 0;
    for (const item of items) {
      const def = MARKET_PRODUCT_MAP[item.id];
      const badgeMat = new THREE.MeshStandardMaterial({
        color: def ? def.colorHex : "#7fbfb0",
        roughness: 0.45,
      });
      const shown = Math.min(8, Math.max(0, item.count));
      for (let k = 0; k < shown; k++) {
        if (idx >= racks.length * tierY.length * slotX.length) break;
        const rIdx = idx % racks.length;
        const tierIdx = Math.floor(idx / racks.length) % tierY.length;
        const colIdx = Math.floor(idx / (racks.length * tierY.length)) % slotX.length;
        const rk = racks[rIdx];
        const localX = slotX[colIdx];
        const wx = rk.x + Math.cos(rk.rotY) * localX;
        const wz = rk.z - Math.sin(rk.rotY) * localX;

        const grp = new THREE.Group();
        grp.position.set(wx, tierY[tierIdx], wz);
        grp.rotation.y = rk.rotY + ((idx % 3) - 1) * 0.05;

        const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.44), boxMat);
        box.castShadow = true;
        const tape = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.45), badgeMat);
        tape.position.y = 0.04;
        grp.add(box, tape);
        this.backroomBoxGroup.add(grp);
        idx += 1;
      }
    }
  }

  private syncWarehousePorter(hired: boolean, status: "idle" | "carrying" | "returning") {
    if (!hired) {
      if (this.porterGroup) this.porterGroup.visible = false;
      return;
    }
    if (!this.porterGroup) {
      this.porterGroup = new THREE.Group();
      this.porterGroup.position.set(3.9, 0.02, -14.8);
      this.porterRig = new HeroCharacterRig("ops");
      this.porterGroup.add(this.porterRig);

      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.32, 0.42),
        new THREE.MeshStandardMaterial({ map: makeCardboardTexture(), roughness: 0.85 }),
      );
      box.position.set(0, 1.05, 0.44);
      box.castShadow = true;
      box.visible = false;
      this.porterBoxMesh = box;
      this.porterGroup.add(box);

      const badge = createArabicLabelSprite({
        text: "الشيّال",
        icon: "👷",
        bgHex: "#1F4B4F",
        fgHex: "#FFF6DF",
        worldHeight: 0.32,
        alwaysOnTop: true,
      });
      badge.position.set(0, 2.17, 0);
      this.porterGroup.add(badge);

      const sleepSp = new THREE.Sprite(this.getEmoteMaterial("emote_sleep"));
      sleepSp.position.set(0, 2.55, 0);
      sleepSp.scale.setScalar(0.55);
      sleepSp.visible = false;
      this.porterEmoteSprite = sleepSp;
      this.porterGroup.add(sleepSp);

      this.root.add(this.porterGroup);
    }
    this.porterGroup.visible = true;
    if (this.porterBoxMesh) {
      this.porterBoxMesh.visible = status === "carrying";
    }
    if (this.porterEmoteSprite) {
      this.porterEmoteSprite.visible = status === "idle";
    }
    if (this.lastPorterStatus !== status && status === "carrying") {
      // Start carrying from sidewalk doorway inside toward Backroom
      this.porterGroup.position.set(0.2, 0.02, -5.4);
    }
    this.lastPorterStatus = status;

    const fpPorter = computeStoreBuildingFootprint(10);
    if (status === "carrying") {
      this.porterTarget.set(1.6, 0.02, fpPorter.backroomCenterZ);
    } else if (status === "returning") {
      this.porterTarget.set(0.4, 0.02, fpPorter.spawnLocalZ);
    } else {
      this.porterTarget.set(3.9, 0.02, fpPorter.floorBounds.minZ + 0.7);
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
    if (this.buildGridGroup.visible) {
      this.refreshOccupiedPads();
    }
    this.interactables = this.interactables.filter((o) => o.userData?.action !== "furniture_slot");

    for (const f of list) {
      const isStarterCounter = f.id === "furn_counter_1";
      const pos = isStarterCounter && f.gx === 2 && f.gz === 7
        ? { x: -4.2, z: -9.2 }
        : this.gridToWorld(f.gx, f.gz, gridSize);

      if (isStarterCounter && this.counterGroup) {
        this.counterGroup.position.set(pos.x, 0, pos.z);
        this.counterGroup.rotation.y = f.gx === 2 && f.gz === 7 && f.rot === 0 ? 0 : f.rot * (Math.PI / 2);
        this.counterGroup.renderOrder = Math.round((pos.z + 40) * 100);
        this.counterGroup.userData.rotIndex = normalizeRotationIndex(f.rot);
        this.counterGroup.userData.spriteKey = getDirectionalSpriteKey(f.kind, f.rot);
      }

      const grp = new THREE.Group();
      grp.position.set(pos.x, 0, pos.z);
      grp.rotation.y = isStarterCounter && f.gx === 2 && f.gz === 7 && f.rot === 0 ? 0 : f.rot * (Math.PI / 2);
      grp.renderOrder = Math.round((pos.z + 40) * 100);
      grp.userData.rotIndex = normalizeRotationIndex(f.rot);
      grp.userData.spriteKey = getDirectionalSpriteKey(f.kind, f.rot);

      const ftier = normalizeFurnitureTier(f.tier);
      if (!isStarterCounter) {
        if (f.kind === "shelf_mint") {
          buildShelfTierMesh(grp, ftier);
        } else if (f.kind === "fridge_double") {
          buildFridgeTierMesh(grp, ftier);
        } else if (f.kind === "stand_produce") {
          buildProduceStandTierMesh(grp, ftier);
        } else if (f.kind === "dept_produce_scale") {
          this.buildProduceScaleDeptMesh(grp);
        } else if (f.kind === "dept_bakery_oven") {
          this.buildBakeryOvenDeptMesh(grp);
        } else if (f.kind === "dept_deli_cheese") {
          this.buildDeliCheeseDeptMesh(grp);
        } else if (f.kind === "dept_butcher_fish") {
          this.buildButcherFishDeptMesh(grp);
        } else if (f.kind === "dept_coffee_slushie") {
          this.buildCoffeeSlushieDeptMesh(grp);
        } else if (f.kind === "ice_cream_freezer") {
          this.buildIceCreamFreezerMesh(grp);
        } else if (f.kind === "bakery_rack") {
          this.buildBakeryRackMesh(grp);
        } else if (f.kind === "coffee_station") {
          this.buildCoffeeStationMesh(grp);
        } else if (f.kind === "counter_coral") {
          this.buildCheckoutCounterMesh(grp, 0.58);
        } else {
          this.buildWarehouseRackMesh(grp);
        }
      }

      // Compact price badge only when items are stocked (no overlapping giant text)
      if (
        f.kind === "shelf_mint" ||
        f.kind === "fridge_double" ||
        f.kind === "stand_produce" ||
        f.kind === "ice_cream_freezer" ||
        f.kind === "bakery_rack" ||
        f.kind === "coffee_station" ||
        f.kind.startsWith("dept_")
      ) {
        const pA = MARKET_PRODUCT_MAP[f.productA];
        const pB = MARKET_PRODUCT_MAP[f.productB];
        const prA = pA ? prices?.[pA.id] ?? pA.recommendedPrice : 0;
        const prB = pB ? prices?.[pB.id] ?? pB.recommendedPrice : 0;
        const hasA = Boolean(pA && f.countA > 0);
        const hasB = Boolean(pB && f.countB > 0);
        if (hasA || hasB) {
          const tag =
            hasA && hasB
              ? createArabicLabelSprite({
                  text: `${prA} ج  •  ${prB} ج`,
                  bgHex: "#1F4B4F",
                  fgHex: "#FFF6DF",
                  worldHeight: 0.24,
                  maxDistanceFade: { fadeStart: 11, fadeEnd: 23 },
                })
              : createArabicLabelSprite({
                  text: `${hasA ? prA : prB} ج.م`,
                  icon: (hasA ? pA : pB)!.emoji,
                  bgHex: "#1F4B4F",
                  fgHex: "#FFF6DF",
                  worldHeight: 0.24,
                  maxDistanceFade: { fadeStart: 11, fadeEnd: 23 },
                });
          const badgeY =
            f.kind === "fridge_double"
              ? 2.26
              : f.kind === "stand_produce"
                ? 1.66
                : f.kind === "ice_cream_freezer"
                  ? 1.54
                  : f.kind === "bakery_rack" || f.kind === "coffee_station"
                    ? 2.08
                    : 1.98;
          tag.position.set(0, badgeY, 0);
          grp.add(tag);
        }

        // Spawn +1 / +N floating restock pop animation when stock rises
        const total = f.countA + f.countB;
        const prevTotal = this.prevShelfCounts.get(f.id);
        if (typeof prevTotal === "number" && total > prevTotal) {
          this.spawnFloatingPop(`+${total - prevTotal} 📦`, new THREE.Vector3(pos.x, 1.85, pos.z), "#7FBFB0", "#0F2E30", 1.0);
        }
        this.prevShelfCounts.set(f.id, total);

        // Visual product standees matching the exact product PNG sprites & Tier dimensions!
        if (!isStarterCounter) {
          const slots = Array.isArray(f.slots) && f.slots.length > 0 ? f.slots : [];
          if (f.kind === "stand_produce") {
            if (ftier === 3 && slots.length > 0) {
              // Tier 3 (9 distinct produce slots across main counter + upper row + L-wing)
              const t3Anchors = [
                { x: -0.82, y: 0.94, z: -0.2 },
                { x: -0.28, y: 0.94, z: -0.2 },
                { x: 0.28, y: 0.94, z: -0.2 },
                { x: 0.82, y: 0.94, z: -0.2 },
                { x: -0.68, y: 0.82, z: 0.42 },
                { x: -0.35, y: 0.82, z: 0.42 },
                { x: 0.05, y: 0.82, z: 0.42 },
                { x: 0.45, y: 0.82, z: 0.42 },
                { x: 0.85, y: 0.82, z: 0.42 },
              ];
              slots.slice(0, 9).forEach((sl, sIdx) => {
                if (!sl.productId || sl.count <= 0) return;
                const pt = t3Anchors[sIdx % t3Anchors.length];
                const shown = Math.min(3, Math.max(1, Math.ceil(sl.count / 4)));
                for (let k = 0; k < shown; k++) {
                  const ox = (k - (shown - 1) / 2) * 0.11;
                  const jitter = (((k * 17 + sIdx * 7) % 9) - 4) * (Math.PI / 180);
                  this.addStandingProduct(grp, sl.productId, pt.x + ox, pt.y, pt.z + 0.02, 0.20, jitter);
                }
              });
            } else {
              const produceTiers =
                ftier === 1
                  ? [{ y: 0.48, z: 0.02 }]
                  : [
                      { y: 0.94, z: -0.14 },
                      { y: 0.48, z: 0.22 },
                    ];
              const produceCols = ftier === 1 ? [-0.28, 0.28] : [-0.46, 0, 0.46];
              if (slots.length > 0) {
                slots.slice(0, 6).forEach((sl, sIdx) => {
                  if (!sl.productId || sl.count <= 0) return;
                  const tierObj = produceTiers[Math.floor(sIdx / produceCols.length) % produceTiers.length];
                  const colX = produceCols[sIdx % produceCols.length];
                  const shown = Math.min(4, Math.max(1, Math.ceil(sl.count / 4)));
                  for (let k = 0; k < shown; k++) {
                    const ox = (k - (shown - 1) / 2) * 0.14;
                    const jitter = (((k * 17 + sIdx * 7) % 9) - 4) * (Math.PI / 180);
                    this.addStandingProduct(grp, sl.productId, colX + ox, tierObj.y, tierObj.z + 0.03, 0.21, jitter);
                  }
                });
              }
            }
          } else {
            const isFridge = f.kind === "fridge_double" || f.kind === "ice_cream_freezer";
            const anchorSpec =
              f.kind === "ice_cream_freezer"
                ? {
                    bayCentersX: [-0.36, 0.36],
                    plankTopYs: [0.66],
                    stepX: 0.13,
                    frontZ: 0.08,
                    backRowOffsetZ: 0.14,
                  }
                : f.kind === "bakery_rack"
                  ? {
                      bayCentersX: [-0.46, 0.46],
                      plankTopYs: [0.54, 1.0],
                      stepX: 0.14,
                      frontZ: 0.12,
                      backRowOffsetZ: 0.12,
                    }
                  : f.kind === "dept_deli_cheese"
                    ? {
                        bayCentersX: [-0.5, 0.5],
                        plankTopYs: [0.82],
                        stepX: 0.15,
                        frontZ: 0.16,
                        backRowOffsetZ: 0.14,
                      }
                    : f.kind === "dept_butcher_fish"
                      ? {
                          bayCentersX: [-0.52, 0.52],
                          plankTopYs: [0.84],
                          stepX: 0.15,
                          frontZ: 0.16,
                          backRowOffsetZ: 0.14,
                        }
                      : f.kind === "coffee_station"
                      ? {
                          bayCentersX: [-0.15, 0.35],
                          plankTopYs: [0.9],
                          stepX: 0.15,
                          frontZ: 0.18,
                          backRowOffsetZ: 0.12,
                        }
                      : getFurnitureTierProductAnchorParams(f.kind, ftier);
            const plankTopYs = anchorSpec.plankTopYs;
            if (slots.length > 0) {
              slots.forEach((sl, sIdx) => {
                if (!sl.productId || sl.count <= 0) return;
                const tierIdx = Math.floor(sIdx / anchorSpec.bayCentersX.length) % plankTopYs.length;
                const bayCenter = anchorSpec.bayCentersX[sIdx % anchorSpec.bayCentersX.length];
                const shown = Math.min(6, Math.max(1, Math.ceil(sl.count / 3)));
                for (let k = 0; k < shown; k++) {
                  const colIdx = k % 3;
                  const rowDepth = Math.floor(k / 3);
                  const staggerX = rowDepth === 1 ? 0.022 : 0;
                  const ix = bayCenter - anchorSpec.stepX + colIdx * anchorSpec.stepX + staggerX;
                  const iz = anchorSpec.frontZ - rowDepth * anchorSpec.backRowOffsetZ;
                  const iy = plankTopYs[tierIdx];
                  const yawJitter = (((k * 19 + sIdx * 11) % 9) - 4) * (Math.PI / 180);
                  this.addStandingProduct(grp, sl.productId, ix, iy, iz, 0.225, yawJitter, {
                    isBackRow: rowDepth > 0,
                    renderOrder: isFridge ? 10 : 4,
                  });
                }
              });
            } else if (total > 0 && pA) {
              const shown = Math.min(8, total);
              for (let k = 0; k < shown; k++) {
                this.addStandingProduct(
                  grp,
                  pA.id,
                  -0.45 + (k % 4) * 0.3,
                  plankTopYs[Math.floor(k / 4) % plankTopYs.length],
                  isFridge ? 0.16 : 0.27,
                  0.225,
                  0,
                  { renderOrder: isFridge ? 10 : 4 },
                );
              }
            }
          }
        }
      }

      const dims = getFurnitureRotatedAABB(f.kind, 0, f.id, ftier);
      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(1.4, dims.w), 1.8, Math.max(1.0, dims.d)),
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
            ? "🧾 كاشير"
            : f.kind === "storage_rack"
              ? "📦 المخزن"
              : f.kind === "stand_produce"
                ? "🥬 خضار وفواكه"
                : f.kind === "ice_cream_freezer"
                  ? "🍨 فريزر آيس كريم"
                  : f.kind === "bakery_rack"
                    ? "🥐 رف المخبوزات والعيش"
                    : f.kind === "coffee_station"
                      ? "☕ ركن القهوة والمشروبات"
                      : "🛒 رصّ المنتجات",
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
        vis.rig?.dispose();
        this.simCustomersGroup.remove(vis.group);
        this.simCustomerVisuals.delete(id);
      }
    }
    this.interactables = this.interactables.filter((o) => o.userData?.action !== "sim_customer");

    customers.forEach((c) => {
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

        const created: {
          id: string;
          group: THREE.Group;
          targetPos: THREE.Vector3;
          rig?: CharacterMeshRig;
          walkSpeedScale: number;
          bubble?: THREE.Sprite;
          lastBubble: string;
          lastState: string;
          patienceGroup?: THREE.Group;
          patienceFill?: THREE.Mesh;
        } = {
          id: c.id,
          group: grp,
          targetPos,
          walkSpeedScale: 1,
          bubble: undefined,
          lastBubble: "",
          lastState: c.state,
          patienceGroup,
          patienceFill: fill,
        };

        const spawned = spawnGlbCustomerRig(c.id, Boolean(c.isVip), (loaded) => {
          const topY = loaded.getNameTagY();
          patienceGroup.position.y = topY - 0.18;
          if (created.bubble) created.bubble.position.y = topY + 0.08;
        });
        created.rig = spawned.rig;
        created.walkSpeedScale = spawned.walkSpeedScale;
        patienceGroup.position.y = spawned.rig.getNameTagY() - 0.18;
        grp.add(spawned.rig);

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
        if (this.hasInitialCustomerSync) {
          audioManager.playDoorbell();
        }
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

      // Leaving particle bursts & floating 3D clay Emote Bubbles (`emote_*`)
      if (vis.lastState !== "leaving" && c.state === "leaving") {
        const unhappy =
          c.thoughtBubble.includes("💸") ||
          c.thoughtBubble.includes("❌") ||
          c.thoughtBubble.includes("غالي") ||
          c.thoughtBubble.includes("فاضي") ||
          c.thoughtBubble.includes("زهق") ||
          c.patience <= 0;
        if (unhappy) {
          this.spawnEmoteBubble("emote_angry", new THREE.Vector3(targetPos.x, 2.35, targetPos.z), 2.1, 0.78);
        } else {
          this.spawnEmoteBubble(c.isVip ? "emote_crown" : "emote_heart", new THREE.Vector3(targetPos.x, 2.35, targetPos.z), 2.1, 0.78);
        }
      }
      vis.lastState = c.state;

      const bubbleText =
        c.state === "leaving"
          ? ""
          : c.thoughtBubble ||
            (c.state === "checking_out"
              ? c.paymentMethod === "cash"
                ? "💵 يدفع كاش"
                : "💳 يدفع فيزا"
              : c.state === "queued"
                ? "⏳ في الطابور"
                : "🛒");
      if (vis.lastBubble !== bubbleText) {
        vis.lastBubble = bubbleText;
        if (vis.bubble) {
          vis.group.remove(vis.bubble);
          vis.bubble = undefined;
        }
        if (bubbleText) {
          const mappedEmote: EmoteKind | null = bubbleText.includes("خلص")
            ? "emote_empty_box"
            : bubbleText.includes("سكيورتي") || bubbleText.includes("قفشت")
              ? "emote_alert"
              : bubbleText.includes("غالي")
                ? "emote_angry"
                : bubbleText.includes("ممتاز")
                  ? "emote_heart"
                  : c.isVip
                    ? "emote_crown"
                    : null;
          if (mappedEmote) {
            this.spawnEmoteBubble(mappedEmote, new THREE.Vector3(targetPos.x, 2.45, targetPos.z), 1.9, 0.7);
          }
          const sp = createArabicLabelSprite({
            text: bubbleText,
            bgHex: c.isShoplifter ? "#9c2820" : c.isVip ? "#b8821d" : "#1F4B4F",
            fgHex: "#FFF6DF",
            worldHeight: 0.34,
            maxDistanceFade: { fadeStart: 10, fadeEnd: 20 },
          });
          sp.position.set(0, (vis.rig?.getNameTagY() ?? 2.18) + 0.08, 0);
          vis.group.add(sp);
          vis.bubble = sp;
        }
      }
    });
    this.hasInitialCustomerSync = true;
  }

  private syncInteriorTier(gridTier: number) {
    if (gridTier === this.lastGridTier) return;
    this.lastGridTier = gridTier;
    this.tierDetailGroup.clear();

    const { minX, maxX, minZ } = getShopFloorBoundsForGrid(getGridSizeForTier(gridTier));
    if (gridTier >= 2) {
      // Tier 2 (16x16): Mint-gold ceiling light rails + indoor expansion crest
      const railMat = new THREE.MeshStandardMaterial({ color: 0x7fbfb0, emissive: 0x2f7a68, emissiveIntensity: 0.35, roughness: 0.35 });
      for (const rz of [-9.5, -13.5]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(maxX - minX - 1.2, 0.08, 0.14), railMat);
        rail.position.set(0, 3.72, rz);
        this.tierDetailGroup.add(rail);
      }
      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(3.2, 0.62),
        new THREE.MeshBasicMaterial({ map: makeSignTexture("توسعة ١٦×١٦ ✨", "مساحة عرض مضاعفة", "#1F4B4F", "#7FBFB0") }),
      );
      banner.position.set(0, 3.22, minZ + 0.14);
      this.tierDetailGroup.add(banner);
    }
    if (gridTier >= 3) {
      // Tier 3 (24x24): Flagship gold side columns & luminous warm trim
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xe8b04b, emissive: 0x8f6215, emissiveIntensity: 0.25, metalness: 0.4, roughness: 0.35 });
      for (const px of [minX + 0.28, maxX - 0.28]) {
        for (const pz of [-8.2, -14.8]) {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 3.6, 12), goldMat);
          col.position.set(px, 1.8, pz);
          this.tierDetailGroup.add(col);
        }
      }
      const vipBanner = new THREE.Mesh(
        new THREE.PlaneGeometry(3.8, 0.7),
        new THREE.MeshBasicMaterial({ map: makeSignTexture("سوبر ماركت VIP ٢٤×٢٤ 👑", "أعلى فئة فخامة في الحي", "#5e3d0a", "#FFE9A8") }),
      );
      vipBanner.position.set(0, 3.22, minZ + 0.16);
      this.tierDetailGroup.add(vipBanner);
    }
  }

  private buildPlacedDecorMesh(propId: string): { mesh: THREE.Group; labelAr: string } {
    const g = new THREE.Group();
    if (propId === "potted_plant") {
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.2, 0.45, 12),
        new THREE.MeshStandardMaterial({ color: 0xc4623f, roughness: 0.75 }),
      );
      pot.position.y = 0.23;
      const leaf = new THREE.Mesh(
        new THREE.SphereGeometry(0.36, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0x4e9484, roughness: 0.55 }),
      );
      leaf.position.y = 0.68;
      g.add(pot, leaf);
      return { mesh: g, labelAr: "🪴 نبتة زينة" };
    }
    if (propId === "neon_open_sign") {
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(1.36, 0.44, 0.1),
        new THREE.MeshStandardMaterial({ color: 0x163336, roughness: 0.4 }),
      );
      const glow = new THREE.Mesh(
        new THREE.BoxGeometry(1.24, 0.32, 0.12),
        new THREE.MeshStandardMaterial({ color: 0x7fbfb0, emissive: 0x4ef0d0, emissiveIntensity: 0.95 }),
      );
      frame.position.y = 2.4;
      glow.position.y = 2.4;
      g.add(frame, glow);
      return { mesh: g, labelAr: "💡 يافطة نيون" };
    }
    if (propId === "welcome_mat") {
      const mat = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.04, 0.92),
        new THREE.MeshStandardMaterial({ color: 0xc4623f, roughness: 0.85 }),
      );
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(1.38, 0.045, 0.68),
        new THREE.MeshStandardMaterial({ color: 0xf2e4cb, roughness: 0.8 }),
      );
      mat.position.y = 0.025;
      stripe.position.y = 0.028;
      g.add(mat, stripe);
      return { mesh: g, labelAr: "🟫 سجادة ترحيب" };
    }
    if (propId === "wall_clock") {
      const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.36, 0.08, 18),
        new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.4 }),
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 2.2;
      const face = new THREE.Mesh(
        new THREE.CircleGeometry(0.28, 18),
        new THREE.MeshBasicMaterial({ color: 0xfff8eb }),
      );
      face.position.set(0, 2.2, 0.045);
      g.add(rim, face);
      return { mesh: g, labelAr: "🕰️ ساعة حائط" };
    }
    if (propId === "wall_poster") {
      const poster = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 1.0),
        new THREE.MeshBasicMaterial({ map: makeSignTexture("عروض اليوم 🔥", "أفضل أسعار الحي", "#F07A5B", "#FFF8EB"), side: THREE.DoubleSide }),
      );
      poster.position.y = 2.05;
      g.add(poster);
      return { mesh: g, labelAr: "🖼️ لوحة عروض" };
    }
    if (propId === "fairy_lights") {
      for (let i = -2; i <= 2; i++) {
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.08, 8, 8),
          new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffdf80 : 0xff9e7d }),
        );
        bulb.position.set(i * 0.45, 2.9 + Math.sin(i) * 0.1, 0);
        g.add(bulb);
      }
      return { mesh: g, labelAr: "✨ إضاءة زينة" };
    }
    if (propId === "fawry_kiosk") {
      const tealMat = new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.45 });
      const mustardMat = new THREE.MeshStandardMaterial({ color: 0xe8b04b, roughness: 0.38 });
      const screenMat = new THREE.MeshBasicMaterial({ color: 0x2d484d });
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.2, 0.68), tealMat);
      base.position.y = 0.1;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.32, 0.56), mustardMat);
      body.position.y = 0.84;
      body.castShadow = true;
      const sideTrim = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.58), tealMat);
      sideTrim.position.y = 0.56;
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.26, 0.68), mustardMat);
      hood.position.set(0, 1.58, 0.04);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.32), screenMat);
      scr.position.set(0, 1.24, 0.29);
      g.add(base, body, sideTrim, hood, scr);
      return { mesh: g, labelAr: "💳 ماكينة فواتير فوري" };
    }
    if (propId === "chalkboard_easel") {
      const woodMat = new THREE.MeshStandardMaterial({ color: 0xb67d4c, roughness: 0.75 });
      const frontBoard = new THREE.Mesh(new THREE.BoxGeometry(0.74, 1.02, 0.06), woodMat);
      frontBoard.position.set(0, 0.56, 0.14);
      frontBoard.rotation.x = -0.18;
      frontBoard.castShadow = true;
      const chalkFace = new THREE.Mesh(
        new THREE.PlaneGeometry(0.58, 0.78),
        new THREE.MeshBasicMaterial({ map: makeSignTexture("عروض السوبر ماركت", "خصومات يومية 🔥", "#293335", "#FFE9A8") }),
      );
      chalkFace.position.set(0, 0.58, 0.18);
      chalkFace.rotation.x = -0.18;
      const backLeg = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.98, 0.06), woodMat);
      backLeg.position.set(0, 0.52, -0.14);
      backLeg.rotation.x = 0.18;
      g.add(frontBoard, chalkFace, backLeg);
      return { mesh: g, labelAr: "🪧 سبورة عروض الشارع" };
    }
    if (propId === "convex_mirror") {
      const mountMat = new THREE.MeshStandardMaterial({ color: 0x5c666b, metalness: 0.5, roughness: 0.4 });
      const rimMat = new THREE.MeshStandardMaterial({ color: 0xe8b04b, roughness: 0.35 });
      const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xdff2f6, metalness: 0.85, roughness: 0.12 });
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.36, 8), mountMat);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(0, 2.3, -0.18);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.08, 18), rimMat);
      rim.rotation.x = Math.PI / 2 + 0.25;
      rim.position.set(0, 2.3, 0);
      const dish = new THREE.Mesh(new THREE.SphereGeometry(0.33, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.4), mirrorMat);
      dish.rotation.x = Math.PI / 2 + 0.25;
      dish.position.set(0, 2.3, 0.02);
      g.add(arm, rim, dish);
      return { mesh: g, labelAr: "🪞 مرآة أمان محدبة" };
    }
    if (propId === "pvc_curtain") {
      const mintMat = new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.45 });
      const stripMat = new THREE.MeshPhysicalMaterial({ color: 0xe2f6fa, transparent: true, opacity: 0.42, roughness: 0.15 });
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 0.14), mintMat);
      topBar.position.y = 2.45;
      for (const sx of [-0.82, 0.82]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.5, 0.14), mintMat);
        post.position.set(sx, 1.25, 0);
        g.add(post);
      }
      for (let p = -3; p <= 3; p++) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.28, 0.025), stripMat);
        strip.position.set(p * 0.21, 1.18, 0);
        g.add(strip);
      }
      g.add(topBar);
      return { mesh: g, labelAr: "🧊 ستارة عزل PVC" };
    }
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.26, 0.65, 12),
      new THREE.MeshStandardMaterial({ color: 0xe8b04b, roughness: 0.45 }),
    );
    base.position.y = 0.34;
    g.add(base);
    return { mesh: g, labelAr: "🎨 ديكور" };
  }

  private syncPlacedDecor(placedDecor: PlacedDecorRecord[]) {
    const sig = JSON.stringify(placedDecor);
    if (sig === this.lastPlacedDecorSig) return;
    this.lastPlacedDecorSig = sig;
    this.placedDecorGroup.clear();
    this.interactables = this.interactables.filter((o) => o.userData?.action !== "decor_slot");

    for (const d of placedDecor) {
      const { mesh, labelAr } = this.buildPlacedDecorMesh(d.propId);
      mesh.position.set(d.x, 0, d.z);
      mesh.rotation.y = d.rot;
      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 1.8, 0.95),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      hit.position.y = 0.9;
      hit.userData = {
        action: "decor_slot",
        decorId: d.id,
        propId: d.propId,
        decorX: d.x,
        decorZ: d.z,
        decorRot: d.rot,
        labelAr: `${labelAr} — تحريك / تدوير`,
      };
      mesh.add(hit);
      this.interactables.push(hit);
      this.placedDecorGroup.add(mesh);
    }
  }

  public setDecorPlacementPreview(
    propId: string | null,
    x: number,
    z: number,
    rot: number,
    valid: boolean,
  ) {
    if (!propId) {
      if (this.decorPlacementGhost) this.decorPlacementGhost.visible = false;
      return;
    }
    if (!this.decorPlacementGhost) {
      this.decorPlacementGhost = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.36, 0.48, 24),
        new THREE.MeshBasicMaterial({ color: 0x35c97a, transparent: true, opacity: 0.78, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      ring.name = "decor_ghost_ring";

      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 0.9, 14),
        new THREE.MeshBasicMaterial({ color: 0x7fbfb0, transparent: true, opacity: 0.42 }),
      );
      pillar.position.y = 0.48;
      pillar.name = "decor_ghost_body";

      const arrow = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 0.34, 10),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
      );
      arrow.rotation.x = Math.PI / 2;
      arrow.position.set(0, 0.25, 0.52);

      this.decorPlacementGhost.add(ring, pillar, arrow);
      this.root.add(this.decorPlacementGhost);
    }
    this.decorPlacementGhost.visible = true;
    this.decorPlacementGhost.position.set(x, 0, z);
    this.decorPlacementGhost.rotation.y = rot;
    const ringM = this.decorPlacementGhost.getObjectByName("decor_ghost_ring") as THREE.Mesh | undefined;
    const bodyM = this.decorPlacementGhost.getObjectByName("decor_ghost_body") as THREE.Mesh | undefined;
    if (ringM) (ringM.material as THREE.MeshBasicMaterial).color.setHex(valid ? 0x35c97a : 0xef5350);
    if (bodyM) (bodyM.material as THREE.MeshBasicMaterial).color.setHex(valid ? 0x7fbfb0 : 0xef5350);
  }

  public getCheckoutCameraTarget(): {
    pos: THREE.Vector3;
    rotY: number;
  } {
    const cx = this.counterGroup ? this.counterGroup.position.x : -4.2;
    const cz = this.counterGroup ? this.counterGroup.position.z : -9.2;
    const rotY = this.counterGroup ? this.counterGroup.rotation.y : 0;
    return { pos: new THREE.Vector3(cx, 0, cz), rotY };
  }

  private syncDecor(
    floorThemeId: string,
    wallThemeId: string,
    decorIds: string[],
    placedDecor: PlacedDecorRecord[] = [],
  ) {
    const sig = `${floorThemeId}|${wallThemeId}|${decorIds.join(",")}|${placedDecor.map((d) => d.propId).join(",")}`;
    if (sig === this.lastDecorSig) return;
    this.lastDecorSig = sig;

    const placedPropSet = new Set(placedDecor.map((d) => d.propId));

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
    if (decorIds.includes("potted_plant") && !placedPropSet.has("potted_plant")) {
      const potMat = new THREE.MeshStandardMaterial({ color: 0xc4623f, roughness: 0.75 });
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x4e9484, roughness: 0.55 });
      for (const [px, pz] of [
        [-6.2, -5.9],
        [6.2, -5.9],
      ]) {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.45, 12), potMat);
        pot.position.set(px, 0.24, pz);
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 10), leafMat);
        leaf.position.set(px, 0.68, pz);
        this.decorPropsGroup.add(pot, leaf);
      }
    }
    if (decorIds.includes("neon_open_sign") && !placedPropSet.has("neon_open_sign")) {
      const neon = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.42, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x7fbfb0, emissive: 0x4ef0d0, emissiveIntensity: 0.9 }),
      );
      neon.position.set(-3.4, 2.8, -5.1);
      this.decorPropsGroup.add(neon);
    }
    if (decorIds.includes("fairy_lights") && !placedPropSet.has("fairy_lights")) {
      for (let i = -4; i <= 4; i++) {
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.08, 8, 8),
          new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffdf80 : 0xff9e7d }),
        );
        bulb.position.set(i * 1.3, 3.62 + Math.sin(i) * 0.14, -9.2);
        this.decorPropsGroup.add(bulb);
      }
    }
    if (decorIds.includes("wall_poster") && !placedPropSet.has("wall_poster")) {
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

  public setPlacementPreview(
    kind: FurnitureKind | null,
    gx: number,
    gz: number,
    rot: number,
    valid: boolean,
    gridSize: number,
    excludeId?: string | null,
    wallFlush?: { left: boolean; right: boolean; back: boolean; front: boolean },
    tier = 1,
  ) {
    if (this.buildMovingExcludeId !== (excludeId || null)) {
      this.buildMovingExcludeId = excludeId || null;
      if (this.buildGridGroup.visible) this.refreshOccupiedPads();
    }

    if (!kind) {
      if (this.placementGhost) this.placementGhost.visible = false;
      this.buildWallFlushGroup.clear();
      return;
    }
    if (!this.placementGhost) {
      this.placementGhost = new THREE.Group();
      const pad = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ color: 0x35c97a, transparent: true, opacity: 0.44, side: THREE.DoubleSide, depthWrite: false }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = 0.048;
      pad.name = "ghost_pad";

      const borderGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.5, 0.055, -0.5),
        new THREE.Vector3(0.5, 0.055, -0.5),
        new THREE.Vector3(0.5, 0.055, 0.5),
        new THREE.Vector3(-0.5, 0.055, 0.5),
      ]);
      const border = new THREE.LineLoop(
        borderGeo,
        new THREE.LineBasicMaterial({ color: 0x16a34a }),
      );
      border.name = "ghost_border";

      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshBasicMaterial({ color: 0x4cc980, transparent: true, opacity: 0.4 }),
      );
      box.position.y = 0.7;
      box.name = "ghost_box";

      const frontArrow = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 0.46, 12),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.96 }),
      );
      frontArrow.rotation.x = Math.PI / 2;
      frontArrow.position.set(0, 0.3, 0.74);
      frontArrow.name = "ghost_arrow";

      this.placementGhost.add(pad, border, box, frontArrow);
      this.root.add(this.placementGhost);
    }

    const b = furnitureBounds(kind);
    const dims = getFurnitureRotatedAABB(kind, rot, excludeId || undefined, tier);
    const boxMesh = this.placementGhost.getObjectByName("ghost_box") as THREE.Mesh | undefined;
    const padMesh = this.placementGhost.getObjectByName("ghost_pad") as THREE.Mesh | undefined;
    const borderLoop = this.placementGhost.getObjectByName("ghost_border") as THREE.LineLoop | undefined;
    const arrowMesh = this.placementGhost.getObjectByName("ghost_arrow") as THREE.Mesh | undefined;
    if (boxMesh) {
      boxMesh.scale.set(dims.w, b.h, dims.d);
      boxMesh.position.y = b.h * 0.5;
    }
    if (padMesh) {
      padMesh.scale.set(dims.w, dims.d, 1);
    }
    if (borderLoop) {
      borderLoop.scale.set(dims.w, 1, dims.d);
    }
    if (arrowMesh) {
      arrowMesh.position.set(0, 0.3, dims.d * 0.5 + 0.28);
    }

    const pos =
      excludeId === "furn_counter_1" && Math.abs(gx - 2) < 0.01 && Math.abs(gz - 7) < 0.01
        ? { x: -4.2, z: -9.2 }
        : this.gridToWorld(gx, gz, gridSize);
    this.placementGhost.visible = true;
    this.placementGhost.position.set(pos.x, 0, pos.z);
    this.placementGhost.rotation.y = rot * (Math.PI / 2);

    const fillCol = valid ? 0x38cf7a : 0xef5350;
    const borderCol = valid ? 0x059669 : 0xdc2626;
    if (boxMesh) (boxMesh.material as THREE.MeshBasicMaterial).color.setHex(fillCol);
    if (padMesh) (padMesh.material as THREE.MeshBasicMaterial).color.setHex(fillCol);
    if (borderLoop) (borderLoop.material as THREE.LineBasicMaterial).color.setHex(borderCol);

    // Highlight glowing flush-wall strip whenever snapped edge-to-edge against a wall
    this.buildWallFlushGroup.clear();
    if (valid && wallFlush) {
      const glowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
      const { minX, maxX, minZ, maxZ } = getShopFloorBoundsForGrid(gridSize);
      if (wallFlush.back) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(dims.halfX * 2, 0.14), glowMat);
        bar.rotation.x = -Math.PI / 2;
        bar.position.set(pos.x, 0.052, minZ + 0.07);
        this.buildWallFlushGroup.add(bar);
      }
      if (wallFlush.front) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(dims.halfX * 2, 0.14), glowMat);
        bar.rotation.x = -Math.PI / 2;
        bar.position.set(pos.x, 0.052, maxZ - 0.07);
        this.buildWallFlushGroup.add(bar);
      }
      if (wallFlush.left) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.14, dims.halfZ * 2), glowMat);
        bar.rotation.x = -Math.PI / 2;
        bar.position.set(minX + 0.07, 0.052, pos.z);
        this.buildWallFlushGroup.add(bar);
      }
      if (wallFlush.right) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.14, dims.halfZ * 2), glowMat);
        bar.rotation.x = -Math.PI / 2;
        bar.position.set(maxX - 0.07, 0.052, pos.z);
        this.buildWallFlushGroup.add(bar);
      }
    }
  }
}

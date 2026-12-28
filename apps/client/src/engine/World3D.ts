import * as THREE from "three";
import {
  CITY_SUPERMARKET_LOTS,
  computeStoreBuildingFootprint,
  getShopFloorBoundsForGrid,
  resolveLotDef,
  snapShopWorldPosition,
  storeLocalToWorld,
  transformLocalBoxToWorld,
  validateFurniturePlacement,
  worldToStoreLocal,
  type CharacterSkinId,
  type CityStoreSummary,
  type SupermarketLotId,
} from "@mashro3/shared";
import type {
  CustomerOrder,
  CustomerSimSnapshot,
  FurnitureKind,
  PlacedDecorRecord,
  PlacedFurnitureRecord,
  PlotSnapshot,
  RoleId,
} from "@mashro3/shared/types";
import { StreetBuilder } from "./StreetBuilder";
import { SkySystem, type SkyPresetName } from "./SkySystem";
import { SupermarketBuilder } from "./SupermarketBuilder";
import type { CharacterRig } from "./modelLoader";
import { ALL_CHARACTER_PRESETS, type HeroCharacterRig } from "./HeroCharacter";
import { CharacterMeshRig } from "./CharacterMeshFactory";
import { SKIN_REGISTRY } from "./SkinRegistry";
import type { ShopMinimapBlueprint } from "../ui/MinimapRenderer";
import { createArabicLabelSprite, updateFloatingLabelsForCamera } from "./FloatingLabelFactory";
import { audioManager } from "../audio/AudioManager";
import { sfx } from "../audio/sfx";
import { GrandOpeningCinematic } from "./GrandOpeningCinematic";
import { LocalMoveThrottler, RemotePlayerSyncBuffer } from "../sync/PlayerSync";
import {
  createEmoteBubbleSprite,
  stepFloatingEmotes,
  type FloatingEmoteInstance,
} from "./InteractiveEvents";
import {
  CAMERA,
  GROUND_Y,
  QUALITY,
  SHOP_MOVEMENT,
  STREET_MOVEMENT,
  isMobileDevice,
} from "./config";
import {
  KinematicCharacter,
  type CollisionBox,
  type GroundSample,
  type MoveIntent,
} from "./character/KinematicCharacter";
import type { TouchInputSource } from "./input/TouchControls";

export interface WorldCallbacks {
  onSelectPlot: (plotId: string) => void;
  onEnterShop: (storeId?: string) => void;
  onExitShop?: () => void;
  onServeOrder: (orderId: string, itemId: string) => void;
  onRestockFromBox: () => void;
  onCleanSpill: () => void;
  onFixPower: () => void;
  onHoverPrompt: (promptAr: string) => void;
  onMoveSync?: (gridX: number, gridY: number, worldX?: number, worldZ?: number, yaw?: number) => void;
  onHud?: (state: HudState) => void;
  onOpenMarketPC?: () => void;
  onToggleShopOpen?: () => void;
  onToggleBoombox?: () => void;
  onSendEmote?: (emoteId: "bravo" | "laugh" | "hustle" | "box") => void;
  onPickupSidewalkBox?: (boxId?: string) => void;
  onDisposeDumpster?: () => void;
  onToggleHandTrolley?: () => void;
  onInteractFurniture?: (furnitureId: string, furnitureKind: string) => void;
  onOpenCashier?: (customerId?: string) => void;
  onCatchShoplifter?: (customerId: string) => void;
  onStealSidewalkBox?: (targetStoreId: string, boxId: string) => void;
  onStealShopBox?: (targetStoreId: string, furnitureId: string) => void;
  onCatchPlayerThief?: (thiefSessionId: string) => void;
  onFulfillFakka?: (requestId: string) => void;
  onPlaceFurnitureAt?: (kind: FurnitureKind, gx: number, gz: number, rot: number) => void;
  onMoveFurnitureAt?: (furnitureId: string, gx: number, gz: number, rot: number) => void;
  onSellFurniture?: (furnitureId: string) => void;
  onPlaceDecorAt?: (propId: string, x: number, z: number, rot: number) => void;
  onMoveDecorAt?: (decorId: string, x: number, z: number, rot: number) => void;
  onRemoveDecor?: (decorId: string) => void;
  onBuildModeChange?: (active: boolean) => void;
  onVisitorBlocked?: () => void;
  onBuildPlacementChange?: (info: {
    active: boolean;
    kind: FurnitureKind | null;
    decorPropId?: string | null;
    gridSnap?: boolean;
    rotDeg: number;
    valid: boolean;
    moving: boolean;
    selectedFurnitureId?: string | null;
    selectedFurnitureTier?: number;
  }) => void;
}

export interface HudState {
  mode: "street" | "shop";
  cameraMode: "first" | "third";
  player: { x: number; z: number; yaw: number };
  others: Array<{ x: number; z: number }>;
  npcs: Array<{ x: number; z: number }>;
  shopBlueprint?: ShopMinimapBlueprint;
}

interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY?: number;
}

interface CameraVolume {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * Slab-method ray/AABB intersection. Returns the entry distance, or null when
 * the ray misses (or the box is behind the origin).
 */
function rayBoxDistance(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: CameraVolume,
  maxDist: number,
): number | null {
  let tMin = 0;
  let tMax = maxDist;

  if (Math.abs(dx) < 1e-8) {
    if (ox < box.minX || ox > box.maxX) return null;
  } else {
    let t1 = (box.minX - ox) / dx;
    let t2 = (box.maxX - ox) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < box.minY || oy > box.maxY) return null;
  } else {
    let t1 = (box.minY - oy) / dy;
    let t2 = (box.maxY - oy) / dy;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dz) < 1e-8) {
    if (oz < box.minZ || oz > box.maxZ) return null;
  } else {
    let t1 = (box.minZ - oz) / dz;
    let t2 = (box.maxZ - oz) / dz;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  return tMin;
}

const ROLE_COLORS: Record<RoleId, number> = {
  manager: 0xc4623f,
  marketing: 0xf07a5b,
  ops: 0x7fbfb0,
  finance: 0xe8b04b,
};

export class World3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private street: StreetBuilder;
  private sky!: SkySystem;
  private market: SupermarketBuilder;
  private callbacks: WorldCallbacks;

  public mode: "street" | "shop" = "street";
  public cameraMode: "third" | "first" = "third";
  public menuView: "cafe" | "diorama" | "rent" | "none" = "cafe";
  public isoOverview = false;
  public activeStoreId = "store_lot_A";
  public myStoreId = "store_lot_A";
  public myLotId: SupermarketLotId = "lot_A";
  public thiefModeEnabled = false;
  private remoteInteractables: THREE.Object3D[] = [];
  private activeCityStores: CityStoreSummary[] = [];
  private menuOrbitAngle = 0.72;
  private isoRadius = 74;
  private isoHeight = 44;
  private rentFocusTarget = new THREE.Vector3(6, 1.5, 13);
  public holdingBox = false;
  public holdingTrolley = false;
  public heldBoxCount = 1;
  private streetObstacles: BoxCollider[] = [];
  private placementKind: FurnitureKind | null = null;
  private movingFurnitureId: string | null = null;
  private selectedBuildFurnitureId: string | null = null;
  private rafId = 0;
  private disposed = false;
  private placementDecorPropId: string | null = null;
  private movingDecorId: string | null = null;
  private decorSnapToGrid = true;
  private placementDecorX = 0;
  private placementDecorZ = -12.0;
  private placementDecorRot = 0;
  private placementDecorValid = true;
  private carryActionLockTimer = 0;
  public buildMode = false;
  private draggingFurniture = false;
  private buildCamHeight = 14.2;
  private buildOrbitAngle = 0;
  private buildPanX = 0;
  private buildPanZ = -12.0;
  private placementRot = 0;
  private placementGx = 4;
  private placementGz = 4;
  private placementRawX: number | null = null;
  private placementRawZ: number | null = null;
  private placementValid = true;
  private currentFurniture: PlacedFurnitureRecord[] = [];
  private currentGridSize = 10;
  private floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.02);
  private pendingDeliveryBoxes = 0;

  // Player Avatar & Third-Person Physics
  private playerGroup = new THREE.Group();
  private playerModelHolder = new THREE.Group();
  private playerRig: CharacterMeshRig | null = null;
  private playerRingMesh!: THREE.Mesh;
  private playerLabel!: THREE.Sprite;
  private clickMoveTarget: THREE.Vector3 | null = null;
  private clickMarkerMesh!: THREE.Mesh;
  private readonly char = new KinematicCharacter(SHOP_MOVEMENT, 0, GROUND_Y.shop, 1.5);
  private playerFacingYaw = Math.PI;
  private currentRole: RoleId = "manager";
  private currentSkin: CharacterSkinId | null = null;
  private lastDoorTransitionAt = 0;
  private readonly moveThrottler = new LocalMoveThrottler(58);
  private readonly remoteSyncBuffer = new RemotePlayerSyncBuffer();
  private floatingPlayerEmotes: FloatingEmoteInstance[] = [];
  private streetCamDist: number = CAMERA.streetDistance;
  private shopCamDist: number = CAMERA.shopDistance;
  private camInitialized = false;
  private camArmDist: number = CAMERA.streetDistance;
  private camBlocked = false;
  private isBackpedaling = false;
  private cameraVolumes: CameraVolume[] = [];
  private cameraVolumesDirty = true;
  private cameraVolumesMode: "street" | "shop" | null = null;

  // Unified input: keyboard/mouse live here, touch comes from TouchControls.
  private touch: TouchInputSource | null = null;
  private readonly moveIntent: MoveIntent = {
    dirX: 0,
    dirZ: 0,
    magnitude: 0,
    sprint: false,
    backpedal: false,
    speedScale: 1,
  };
  private readonly groundSample: GroundSample = { height: GROUND_Y.street, normalY: 1 };
  private readonly groundAt = (_x: number, _z: number): GroundSample => {
    this.groundSample.height = this.mode === "shop" ? GROUND_Y.shop : GROUND_Y.street;
    this.groundSample.normalY = 1;
    return this.groundSample;
  };
  private moveColliders: CollisionBox[] = [];
  private moveCollidersDirty = true;
  private moveCollidersMode: "street" | "shop" | null = null;
  private cinematic = new GrandOpeningCinematic();
  private footstepAcc = 0;

  // Camera scratch buffers (no allocations in the render loop).
  private readonly camTarget = new THREE.Vector3();
  private readonly camSmoothTarget = new THREE.Vector3(0, 1.2, -4);
  private readonly camDir = new THREE.Vector3();
  private readonly camRight = new THREE.Vector3();
  private readonly camDesired = new THREE.Vector3();
  private readonly camArmDir = new THREE.Vector3();
  private readonly camResolved = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpNdc = new THREE.Vector2();
  private readonly tmpGroundPt = new THREE.Vector3();
  private readonly frameColliders: CollisionBox[] = [];
  private shadowUpdateAccum = 0;
  private hudUpdateAccum = 0;
  private labelUpdateAccum = 0;
  private playerBoxArrow?: THREE.Group;
  private lastManualLookAt = -10000;
  private inputForwardness = 0;
  private camLift = 0;
  private cashierViewActive = false;
  private transitionOverlay: HTMLDivElement | null = null;

  // Static fixture collider inside Supermarket (store-local coords; transformed per lot!)
  private shopObstacles: BoxCollider[] = [
    { minX: -6.42, maxX: -5.45, minZ: -13.65, maxZ: -11.95 }, // MarketOS PC Desk
  ];

  // Camera & Input State
  private keys = new Set<string>();
  private yaw = 0;
  private pitch = -0.26;
  private isDraggingLook = false;
  private dragMoved = 0;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private pointerLocked = false;
  private hoveredInteractable: THREE.Object3D | null = null;
  private raycaster = new THREE.Raycaster();
  private clock = new THREE.Clock();

  // Remote co-op players + street NPC walkers
  private remotePlayers = new Map<string, THREE.Group>();
  private streetWalkers: Array<{ obj: CharacterMeshRig | HeroCharacterRig | CharacterRig; dir: number; speed: number }> = [];

  /** Authoritative position lives in the kinematic controller. */
  private get playerPos(): THREE.Vector3 {
    return this.char.position;
  }

  constructor(container: HTMLElement, callbacks: WorldCallbacks) {
    this.callbacks = callbacks;

    const mobile = isMobileDevice();
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, mobile ? QUALITY.mobilePixelRatio : QUALITY.desktopPixelRatio),
    );
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = mobile ? QUALITY.mobileShadows : QUALITY.desktopShadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(
      CAMERA.fov,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.1,
      240,
    );
    this.scene.add(this.camera);

    this.street = new StreetBuilder(this.scene);
    this.sky = new SkySystem(this.scene);
    this.market = new SupermarketBuilder(this.scene);
    this.streetObstacles = this.street.getStreetColliders();

    this.initPlayerAvatar();
    this.setMode("street");
    this.setMenuView("cafe");
    this.spawnStreetWalkers();
    this.bindInputs();
    this.animate();
  }

  private initPlayerAvatar() {
    this.playerGroup.position.copy(this.playerPos);

    // Role highlight ring + soft ground shadow disc
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.42, 20),
      new THREE.MeshBasicMaterial({ color: 0x102224, transparent: true, opacity: 0.28 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;

    this.playerRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.46, 28),
      new THREE.MeshBasicMaterial({
        color: ROLE_COLORS[this.currentRole],
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      }),
    );
    this.playerRingMesh.rotation.x = -Math.PI / 2;
    this.playerRingMesh.position.y = 0.03;

    // Compact "أنت" billboard anchored cleanly above the head/cap and always on top.
    this.playerLabel = createArabicLabelSprite({
      text: "أنت",
      bgHex: "#1F4B4F",
      fgHex: "#E8B04B",
      worldHeight: 0.34,
      alwaysOnTop: true,
    });
    this.playerLabel.position.set(0, 2.17, 0);

    this.playerGroup.add(shadow, this.playerRingMesh, this.playerModelHolder, this.playerLabel);

    // Directional guide arrow pointing to the nearest sidewalk delivery box when available
    const arrowGrp = new THREE.Group();
    const arrowHead = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.36, 8),
      new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.92 }),
    );
    arrowHead.rotation.x = Math.PI / 2;
    arrowHead.position.set(0, 0.22, 0.78);
    arrowGrp.add(arrowHead);
    arrowGrp.visible = false;
    this.playerBoxArrow = arrowGrp;
    this.playerGroup.add(arrowGrp);

    this.scene.add(this.playerGroup);

    // Attach held cardboard box to character's hands
    this.market.attachHeldBox(this.playerModelHolder, new THREE.Vector3(0, 0.85, 0.45));

    // Click-to-move ground destination ring
    this.clickMarkerMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.36, 24),
      new THREE.MeshBasicMaterial({ color: 0x7fbfb0, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    this.clickMarkerMesh.rotation.x = -Math.PI / 2;
    this.clickMarkerMesh.position.y = 0.05;
    this.clickMarkerMesh.visible = false;
    this.scene.add(this.clickMarkerMesh);

    this.setPlayerRole(this.currentRole);
  }

  public setPlayerSkin(skin: CharacterSkinId) {
    this.currentSkin = skin;
    this.setPlayerRole(this.currentRole);
  }

  public getPlayerWorldPosition(): { x: number; z: number; yaw: number } {
    return { x: this.playerPos.x, z: this.playerPos.z, yaw: this.playerFacingYaw };
  }

  public setPlayerRole(role: RoleId) {
    this.currentRole = role;
    if (this.playerRingMesh) {
      (this.playerRingMesh.material as THREE.MeshBasicMaterial).color.setHex(ROLE_COLORS[role]);
    }
    this.playerRig?.dispose();
    this.playerModelHolder.clear();
    const preset = this.currentSkin ?? role;
    const safeSkin = preset in SKIN_REGISTRY ? preset : role;
    const rig = new CharacterMeshRig(safeSkin, (loadedRig) => {
      if (this.playerRig === loadedRig && this.playerLabel) {
        this.playerLabel.position.y = loadedRig.getNameTagY();
      }
    });
    this.playerRig = rig;
    rig.play("idle", 0);
    rig.setHoldingBox(this.holdingBox && !this.holdingTrolley);
    rig.setPushingTrolley(this.holdingTrolley);
    if (this.playerLabel) {
      this.playerLabel.position.y = rig.getNameTagY();
    }
    this.playerModelHolder.add(rig);
    // Re-attach held cardboard box after building the hero character
    this.market.attachHeldBox(this.playerModelHolder, new THREE.Vector3(0, 0.86, 0.44));
    this.market.setHoldingBox(this.holdingBox);
  }

  private spawnStreetWalkers() {
    const walkerDefs = [
      { preset: ALL_CHARACTER_PRESETS[4], x: -18, z: -4.2, dir: 1, speed: 1.5, name: "كريم 🍰" },
      { preset: ALL_CHARACTER_PRESETS[5], x: 14, z: -4.6, dir: -1, speed: 1.3, name: "أحمد ☕" },
      { preset: ALL_CHARACTER_PRESETS[2], x: -10, z: 5.5, dir: 1, speed: 1.4, name: "عمر 🎮" },
      { preset: "ahmed_magdy", x: 11, z: 21.5, dir: -1, speed: 1.55, name: "أحمد مجدي" },
      { preset: "mr_hazem", x: -8, z: 31.0, dir: 1, speed: 1.45, name: "أستاذ حازم" },
      { preset: "abdelaty", x: 12, z: 31.2, dir: -1, speed: 1.35, name: "عبدالعاطي 💵" },
      { preset: "eyad_elmogy", x: -24, z: 14.0, dir: 1, speed: 1.42, name: "إياد الموجي" },
      { preset: "marwan_serry", x: 18, z: 14.5, dir: -1, speed: 1.40, name: "مروان سيري 🥪" },
      { preset: "abdo_elbalf", x: -16, z: 21.8, dir: 1, speed: 1.36, name: "عبدو البلف 🔧" },
    ];
    for (const w of walkerDefs) {
      const tag = createArabicLabelSprite({
        text: w.name,
        bgHex: "#1F4B4F",
        fgHex: "#F2E4CB",
        worldHeight: 0.34,
        alwaysOnTop: true,
        maxDistanceFade: { fadeStart: 16, fadeEnd: 34 },
      });
      const rig = new CharacterMeshRig(w.preset, (loaded) => {
        tag.position.y = loaded.getNameTagY();
      });
      rig.position.set(w.x, 0.04, w.z);
      rig.rotation.y = w.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      tag.position.set(0, rig.getNameTagY(), 0);
      rig.add(tag);
      this.scene.add(rig);
      this.streetWalkers.push({ obj: rig, dir: w.dir, speed: w.speed });
    }
  }

  public setMenuView(view: "cafe" | "diorama" | "rent" | "none") {
    this.menuView = view;
    this.camInitialized = false;
    if (view === "none") {
      this.isoOverview = false;
      this.street.setRentPinMode(false);
    } else if (view === "rent") {
      this.street.setRentPinMode(true);
      this.menuOrbitAngle = 0.68;
      this.isoRadius = 64;
      this.isoHeight = 42;
    } else {
      this.street.setRentPinMode(false);
    }
    this.updateCameraTransform(0, true);
  }

  public setRentSelection(plotId: string, focusX?: number, focusZ?: number) {
    this.street.setRentPinMode(this.menuView === "rent", plotId);
    if (typeof focusX === "number" && typeof focusZ === "number") {
      this.rentFocusTarget.set(focusX + 4, 1.5, focusZ);
    }
  }

  public toggleIsoOverview(): boolean {
    this.isoOverview = !this.isoOverview;
    this.camInitialized = false;
    this.updateCameraTransform(0, true);
    return this.isoOverview;
  }

  public get isVisitorMode(): boolean {
    return (
      this.mode === "shop" &&
      Boolean(this.activeStoreId && this.myStoreId && this.activeStoreId !== this.myStoreId)
    );
  }

  private positionMarketAtActiveLot() {
    const lot = this.getActiveLotDef();
    this.market.root.position.set(lot.originX, 0, lot.originZ);
    this.market.root.rotation.y = lot.rotY;
    this.floorPlane.constant = -(this.mode === "shop" ? GROUND_Y.shop : GROUND_Y.street);
    this.street.setActiveLiveLot(lot.id);
    this.street.setInteriorTopDownView(this.buildMode, this.mode === "shop");
    this.moveCollidersDirty = true;
    this.cameraVolumesDirty = true;
  }

  public syncCityStores(stores: CityStoreSummary[], myStoreId: string, viewingStoreId: string) {
    const prevLotId = this.getActiveLotDef().id;
    this.activeCityStores = stores;
    this.myStoreId = myStoreId || "store_lot_A";
    this.activeStoreId = viewingStoreId || this.myStoreId;
    const own = stores.find((s) => s.storeId === this.myStoreId);
    if (own) this.myLotId = own.lotId;
    if (this.isVisitorMode && this.buildMode) {
      this.toggleBuildMode(false);
    }
    this.street.syncCityStores(stores, this.myStoreId);
    const nextLot = this.getActiveLotDef();
    this.positionMarketAtActiveLot();
    if (this.mode === "shop" && nextLot.id !== prevLotId) {
      const fp = computeStoreBuildingFootprint(this.currentGridSize);
      const wp = storeLocalToWorld(fp.spawnLocalX, fp.spawnLocalZ, nextLot);
      this.char.teleport(wp.x, GROUND_Y.shop, wp.z);
      this.playerFacingYaw = nextLot.rotY === 0 ? Math.PI : 0;
      this.char.setFacing(this.playerFacingYaw);
      this.yaw = nextLot.rotY === 0 ? 0.15 : Math.PI + 0.15;
      this.updateCameraTransform(0, true);
    }
  }

  public setThiefModeEnabled(enabled: boolean) {
    this.thiefModeEnabled = Boolean(enabled);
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
    this.thiefModeEnabled = thiefModeEnabled;
    this.street.syncCitySidewalkBoxes(boxes, myStoreId, thiefModeEnabled);
  }

  public syncFakkaMarkers(
    requests: import("@mashro3/shared/types").FakkaRequestRecord[],
    mySessionId: string,
    myStoreId = "",
  ) {
    this.street.syncFakkaMarkers(requests, mySessionId, myStoreId);
  }

  public syncTrafficLightPhase(phase: string) {
    this.street.setTrafficLightPhase(phase);
  }

  private getActiveLotDef() {
    const viewing = this.activeCityStores.find((s) => s.storeId === this.activeStoreId);
    return resolveLotDef(viewing?.lotId || this.myLotId);
  }

  public setMode(mode: "street" | "shop", explicitLotId?: SupermarketLotId) {
    const changed = this.mode !== mode;
    if (changed) {
      this.clearRemotePlayers();
    }
    this.mode = mode;
    this.char.setTuning(mode === "shop" ? SHOP_MOVEMENT : STREET_MOVEMENT);
    this.moveCollidersDirty = true;
    this.cameraVolumesDirty = true;
    this.clickMoveTarget = null;
    if (this.clickMarkerMesh) this.clickMarkerMesh.visible = false;
    for (const grp of this.remotePlayers.values()) {
      this.scene.remove(grp);
    }
    this.remotePlayers.clear();
    this.lastDoorTransitionAt = performance.now();
    this.sky?.setIndoors(mode === "shop");
    if (mode === "street") {
      if (this.buildMode) {
        this.buildMode = false;
        this.draggingFurniture = false;
        this.market.setBuildTopDown(false);
        this.startFurniturePlacement(null, null);
        this.callbacks.onBuildModeChange?.(false);
      }
      this.street.setInteriorTopDownView(false, false);
      const lot = explicitLotId ? resolveLotDef(explicitLotId) : this.getActiveLotDef();
      this.char.teleport(lot.doorX, GROUND_Y.street, lot.doorZ);
      this.playerFacingYaw = lot.rotY === 0 ? Math.PI : 0;
      this.char.setFacing(this.playerFacingYaw);
      this.yaw = lot.rotY === 0 ? 0 : Math.PI;
      this.pitch = -0.22;
      this.streetCamDist = CAMERA.streetDistance;
    } else {
      this.isoOverview = false;
      this.positionMarketAtActiveLot();
      this.street.setInteriorTopDownView(this.buildMode, true);
      const lot = this.getActiveLotDef();
      const fp = computeStoreBuildingFootprint(this.currentGridSize);
      const wp = storeLocalToWorld(fp.spawnLocalX, fp.spawnLocalZ, lot);
      this.char.teleport(wp.x, GROUND_Y.shop, wp.z);
      this.playerFacingYaw = lot.rotY === 0 ? Math.PI : 0;
      this.char.setFacing(this.playerFacingYaw);
      this.yaw = lot.rotY === 0 ? 0.15 : Math.PI + 0.15;
      this.pitch = -0.22;
      this.shopCamDist = CAMERA.shopDistance;
    }
    this.camLift = 0;
    if (changed && this.menuView === "none") this.fadeTransition();
    this.updateCameraTransform(0, true);
  }

  public toggleCameraMode(): "third" | "first" {
    this.cameraMode = this.cameraMode === "third" ? "first" : "third";
    document.body.classList.toggle("fps-mode", this.cameraMode === "first");
    this.updateCameraTransform(0, true);
    return this.cameraMode;
  }

  public focusCheckout() {
    this.mode = "shop";
    this.positionMarketAtActiveLot();
    this.clickMoveTarget = null;
    if (this.clickMarkerMesh) this.clickMarkerMesh.visible = false;
    this.char.setTuning(SHOP_MOVEMENT);
    this.moveCollidersDirty = true;
    this.cameraVolumesDirty = true;
    const lot = this.getActiveLotDef();
    const wp = storeLocalToWorld(-4.2, -9.35, lot);
    this.char.teleport(wp.x, GROUND_Y.shop, wp.z);
    this.playerFacingYaw = lot.rotY;
    this.char.setFacing(this.playerFacingYaw);
    this.yaw = Math.PI + lot.rotY; // Camera looks over shoulder toward counter belt & customer!
    this.pitch = -0.34;
    this.shopCamDist = 3.2;
    this.updateCameraTransform(0, true);
  }

  public startGrandOpening(onComplete?: () => void) {
    this.setMode("shop");
    this.setMenuView("none");
    this.cinematic.start(
      this.playerPos,
      () => {
        this.updateCameraTransform(0, true);
        onComplete?.();
      },
      this.getActiveLotDef(),
    );
  }

  public skipGrandOpening() {
    this.cinematic.skip();
  }

  public setCashierView(active: boolean) {
    this.cashierViewActive = active;
    if (active) {
      this.focusCheckout();
    } else if (this.mode === "shop") {
      this.shopCamDist = CAMERA.shopDistance;
    }
  }

  public pulseCashierScan(scannedMask?: number[]) {
    this.market.pulseScannerLaser();
    if (scannedMask) {
      this.market.setCounterScannedState(scannedMask);
    }
  }

  public focusShelves() {
    this.mode = "shop";
    this.positionMarketAtActiveLot();
    this.char.setTuning(SHOP_MOVEMENT);
    this.moveCollidersDirty = true;
    this.cameraVolumesDirty = true;
    const lot = this.getActiveLotDef();
    const wp = storeLocalToWorld(-0.2, -10.8, lot);
    this.char.teleport(wp.x, GROUND_Y.shop, wp.z);
    this.playerFacingYaw = Math.PI / 2 + lot.rotY;
    this.char.setFacing(this.playerFacingYaw);
    this.yaw = -Math.PI / 2 + lot.rotY;
    this.pitch = -0.2;
    this.updateCameraTransform(0, true);
  }

  /** Injected by the UI layer; keeps the engine independent of touch markup. */
  public attachTouchInput(source: TouchInputSource | null) {
    this.touch = source;
  }

  /** Public so the mobile interact button can reuse the exact same logic as "E". */
  public interact() {
    this.interactNearestOrRaycast();
  }

  public setCameraDistance(distance: number) {
    if (this.mode === "shop") {
      this.shopCamDist = THREE.MathUtils.clamp(distance, CAMERA.minDistance, CAMERA.maxDistanceShop);
    } else {
      this.streetCamDist = THREE.MathUtils.clamp(distance, CAMERA.minDistance, CAMERA.maxDistanceStreet);
    }
  }

  public setCameraFov(fov: number) {
    this.camera.fov = THREE.MathUtils.clamp(fov, 35, 85);
    this.camera.updateProjectionMatrix();
  }

  public getCameraDistance(): number {
    return this.mode === "shop" ? this.shopCamDist : this.streetCamDist;
  }

  public togglePointerLock() {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    } else {
      this.renderer.domElement.requestPointerLock?.();
    }
  }

  public addDeliveryBox() {
    this.pendingDeliveryBoxes += 1;
    this.street.spawnDeliveryBoxes(this.pendingDeliveryBoxes);
  }

  public dispatchDeliveryVan(lotId: SupermarketLotId, boxCount: number) {
    this.street.deliverySystem.dispatchForLot(lotId, boxCount);
  }

  public setHoldingBox(holding: boolean, holdingTrolley = this.holdingTrolley, boxCount = this.heldBoxCount) {
    if (this.holdingBox !== holding) {
      this.carryActionLockTimer = 0.4;
      if (holding) audioManager.playPickupBox();
    }
    this.holdingBox = holding;
    this.holdingTrolley = holdingTrolley;
    this.heldBoxCount = boxCount;
    this.playerRig?.setHoldingBox(holding && !holdingTrolley);
    this.playerRig?.setPushingTrolley(holdingTrolley);
    this.market.setHoldingBox(holding, holdingTrolley, boxCount);
  }

  public syncStreetPlots(plots: Record<string, PlotSnapshot>, myGroupId?: string) {
    this.street.syncPlots(plots, myGroupId);
  }

  public getMapRects() {
    return this.street.getMapRects();
  }

  public triggerSecurityAlarm() {
    sfx.playAlert();
    this.market.triggerSecurityAlarm();
  }

  public triggerLevelUpCelebration() {
    audioManager.playFanfare();
    this.market.spawnEmoteBubble("emote_crown", new THREE.Vector3(this.playerPos.x, 2.3, this.playerPos.z), 2.8, 0.95);
    this.market.spawnEmoteBubble("emote_coin", new THREE.Vector3(this.playerPos.x + 0.65, 2.1, this.playerPos.z), 2.4, 0.72);
  }

  public triggerTaskClaimedEmote() {
    audioManager.playTaskComplete();
    this.market.spawnEmoteBubble("emote_check", new THREE.Vector3(this.playerPos.x, 2.25, this.playerPos.z), 2.0, 0.75);
    this.market.spawnEmoteBubble("emote_coin", new THREE.Vector3(this.playerPos.x - 0.5, 2.05, this.playerPos.z), 2.0, 0.68);
  }

  public triggerFurnitureUpgradeEffect(localX: number, localZ: number, tier: number) {
    audioManager.playUpgradeFanfare();
    this.market.spawnUpgradeSparkleBurst(new THREE.Vector3(localX, 0.1, localZ), tier);
  }

  public selectBuildFurniture(furnitureId: string | null) {
    this.selectedBuildFurnitureId = furnitureId;
    this.notifyPlacementChange();
  }

  public resetToMainMenu() {
    audioManager.setShopMusicActive(false);
    audioManager.setDucked(false);
    this.cashierViewActive = false;
    this.selectedBuildFurnitureId = null;
    this.buildMode = false;
    this.draggingFurniture = false;
    this.market.setBuildTopDown(false);
    this.street.setInteriorTopDownView(false);
    this.startFurniturePlacement(null, null);
    this.startDecorPlacement(null, null);
    this.clearRemotePlayers();
    this.street.deliverySystem.clear();
    this.setMode("street");
    this.setMenuView("cafe");
  }

  public dispose() {
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    audioManager.setShopMusicActive(false);
    this.clearRemotePlayers();
    this.playerRig?.dispose();
    this.renderer.dispose();
  }

  public animateDumpster(lotId?: SupermarketLotId) {
    this.street.animateDumpsterDispose(lotId || this.getActiveLotDef().id);
    audioManager.playDumpsterClank();
  }

  public syncMarketState(opts: {
    stock: number;
    cleanliness: number;
    cameraInstalled: boolean;
    antiTheftGatesInstalled?: boolean;
    acUnitInstalled?: boolean;
    powerOutage: boolean;
    electricityCutOff?: boolean;
    nonEssentialPowerOn?: boolean;
    orders: CustomerOrder[];
    shopOpen?: boolean;
    isClosing?: boolean;
    boomboxTrack?: number;
    emptyBoxesOnFloor?: number;
    furniture?: PlacedFurnitureRecord[];
    gridSize?: number;
    gridTier?: number;
    shopLevel?: number;
    shopName?: string;
    rating?: number;
    customers?: CustomerSimSnapshot[];
    sidewalkBoxes?: Array<{ id: string; productId: string; labelAr: string; emoji: string; units: number; maxUnits: number }>;
    playerHoldingBox?: boolean;
    playerHoldingTrolley?: boolean;
    playerBoxCount?: number;
    prices?: Record<string, number>;
    floorTheme?: string;
    wallTheme?: string;
    decorProps?: string[];
    placedDecor?: PlacedDecorRecord[];
    dayClockMinutes?: number;
    storageBoxesByProduct?: Array<{ id: string; count: number }>;
    warehousePorterHired?: boolean;
    porterStatus?: "idle" | "carrying" | "returning";
    storeCleanerHired?: boolean;
    cleanerStatus?: "idle" | "cleaning" | "returning";
  }) {
    if (typeof opts.dayClockMinutes === "number") {
      this.sky.syncFromClockMinutes(opts.dayClockMinutes);
    }
    if (typeof opts.shopOpen === "boolean" || typeof opts.isClosing === "boolean") {
      this.street.setShopOpenSign(Boolean(opts.shopOpen), Boolean(opts.isClosing));
    }
    if (typeof opts.boomboxTrack === "number") {
      this.market.setBoomboxTrack(opts.boomboxTrack);
      audioManager.setBoomboxTrack(opts.boomboxTrack);
    }
    if (typeof opts.acUnitInstalled === "boolean") {
      this.street.setAcUnitInstalled(opts.acUnitInstalled);
    }
    if (opts.shopName || typeof opts.shopLevel === "number" || typeof opts.gridTier === "number") {
      this.street.syncHeroFacade({
        shopName: opts.shopName,
        shopLevel: opts.shopLevel,
        gridTier: opts.gridTier,
        rating: opts.rating,
        acUnitInstalled: opts.acUnitInstalled,
      });
    }
    if (opts.sidewalkBoxes) {
      this.street.syncSidewalkBoxes(opts.sidewalkBoxes, this.activeStoreId === this.myStoreId);
    }
    if (typeof opts.playerHoldingBox === "boolean" || typeof opts.playerHoldingTrolley === "boolean") {
      this.setHoldingBox(
        opts.playerHoldingBox ?? this.holdingBox,
        opts.playerHoldingTrolley ?? this.holdingTrolley,
        opts.playerBoxCount ?? 1,
      );
    }
    if (opts.furniture) {
      this.currentFurniture = opts.furniture;
      this.cameraVolumesDirty = true;
      this.moveCollidersDirty = true;
    }
    if (opts.gridSize) {
      this.currentGridSize = opts.gridSize;
      this.cameraVolumesDirty = true;
      this.moveCollidersDirty = true;
    }
    this.streetObstacles = this.street.getStreetColliders(this.currentGridSize);
    this.market.syncState(opts);
  }

  private notifyPlacementChange() {
    const activeDecor = Boolean(this.placementDecorPropId);
    const rotDeg = activeDecor
      ? Math.round((((this.placementDecorRot * 180) / Math.PI) % 360 + 360) % 360)
      : Math.round(((this.placementRot % 4 + 4) % 4) * 90);
    const selectedFurn = this.selectedBuildFurnitureId
      ? this.currentFurniture.find((f) => f.id === this.selectedBuildFurnitureId)
      : undefined;
    this.callbacks.onBuildPlacementChange?.({
      active: Boolean(this.placementKind || this.placementDecorPropId),
      kind: this.placementKind,
      decorPropId: this.placementDecorPropId,
      gridSnap: this.decorSnapToGrid,
      rotDeg,
      valid: activeDecor ? this.placementDecorValid : this.placementValid,
      moving: Boolean(this.movingFurnitureId || this.movingDecorId),
      selectedFurnitureId: selectedFurn?.id ?? null,
      selectedFurnitureTier: selectedFurn?.tier ?? 1,
    });
  }

  public toggleDecorGridSnap(): boolean {
    this.decorSnapToGrid = !this.decorSnapToGrid;
    sfx.playPop();
    if (this.placementDecorPropId) {
      this.updateDecorGhostAt(0, 0, true);
    } else {
      this.notifyPlacementChange();
    }
    return this.decorSnapToGrid;
  }

  public rotatePlacement(deltaStep = 1) {
    if (this.placementDecorPropId) {
      const decorStep = Math.abs(deltaStep) >= 1 ? Math.sign(deltaStep) * 0.5 : deltaStep;
      this.placementDecorRot += decorStep * (Math.PI / 4);
      sfx.playPop();
      this.updateDecorGhostAt(0, 0, true);
      this.notifyPlacementChange();
      return;
    }
    if (!this.placementKind) return;
    const step = Math.abs(deltaStep) >= 1 ? Math.round(deltaStep) : deltaStep >= 0 ? 1 : -1;
    this.placementRot = ((Math.round(this.placementRot + step) % 4) + 4) % 4;
    sfx.playPop();
    this.updatePlacementGhostAt(0, 0, true);
    this.notifyPlacementChange();
  }

  public setSkyPreset(name: SkyPresetName) {
    this.sky.setPreset(name);
  }

  public sellHeldFurniture(): boolean {
    if (this.movingDecorId) {
      const decorId = this.movingDecorId;
      this.startDecorPlacement(null, null);
      sfx.playPop();
      this.callbacks.onRemoveDecor?.(decorId);
      return true;
    }
    if (!this.movingFurnitureId) return false;
    const id = this.movingFurnitureId;
    this.startFurniturePlacement(null, null);
    sfx.playPop();
    this.callbacks.onSellFurniture?.(id);
    return true;
  }

  public startDecorPlacement(
    propId: string | null,
    movingId: string | null = null,
    initPos?: { x: number; z: number; rot: number },
  ) {
    if (propId && this.isVisitorMode) {
      this.callbacks.onVisitorBlocked?.();
      return;
    }
    if (propId && this.placementKind) {
      this.placementKind = null;
      this.movingFurnitureId = null;
      this.market.setPlacementPreview(null, 0, 0, 0, true, this.currentGridSize, null);
    }
    this.placementDecorPropId = propId;
    this.movingDecorId = movingId;
    if (initPos) {
      this.placementDecorX = initPos.x;
      this.placementDecorZ = initPos.z;
      this.placementDecorRot = initPos.rot;
    }
    if (propId && this.mode === "shop" && !this.buildMode) {
      this.buildMode = true;
      this.market.setBuildTopDown(true);
      this.street.setInteriorTopDownView(true);
      this.callbacks.onBuildModeChange?.(true);
    }
    if (!propId) {
      this.draggingFurniture = false;
      this.market.setDecorPlacementPreview(null, 0, 0, 0, true);
      this.callbacks.onHoverPrompt(
        this.buildMode ? "🏗️ اسحب أي أثاث أو ديكور بالماوس · [G] محاذاة الشبكة · [B] للخروج" : "",
      );
      this.notifyPlacementChange();
    } else {
      this.updateDecorGhostAt(0, 0, true);
    }
  }

  public startFurniturePlacement(kind: FurnitureKind | null, movingId: string | null = null) {
    if (kind && this.isVisitorMode) {
      this.callbacks.onVisitorBlocked?.();
      return;
    }
    if (kind && this.placementDecorPropId) {
      this.placementDecorPropId = null;
      this.movingDecorId = null;
      this.market.setDecorPlacementPreview(null, 0, 0, 0, true);
    }
    this.placementKind = kind;
    this.movingFurnitureId = movingId;
    this.placementRot = 0;
    this.placementRawX = null;
    this.placementRawZ = null;
    if (kind && this.mode === "shop" && !this.buildMode) {
      this.buildMode = true;
      this.market.setBuildTopDown(true);
      this.street.setInteriorTopDownView(true);
      this.callbacks.onBuildModeChange?.(true);
    }
    if (!kind) {
      this.draggingFurniture = false;
      this.market.setPlacementPreview(null, 0, 0, 0, true, this.currentGridSize, null);
      this.callbacks.onHoverPrompt(
        this.buildMode ? "🏗️ اسحب أي قطعة أثاث بالماوس لتحريكها · [Wheel/R/Q] لف الزاوية · [B] للخروج" : "",
      );
      this.notifyPlacementChange();
    } else {
      const deg = Math.round(((this.placementRot % 4 + 4) % 4) * 90);
      this.callbacks.onHoverPrompt(`📐 اسحب بالماوس على الأرض · زاوية ${deg}° ([Wheel/R/Q] لف 45°) · اضغط للوضع`);
      this.notifyPlacementChange();
    }
  }

  public toggleBuildMode(force?: boolean): boolean {
    if (this.mode !== "shop") return false;
    if ((force !== false) && this.isVisitorMode) {
      this.callbacks.onVisitorBlocked?.();
      return false;
    }
    this.buildMode = typeof force === "boolean" ? force : !this.buildMode;
    this.market.setBuildTopDown(this.buildMode);
    this.street.setInteriorTopDownView(this.buildMode, this.mode === "shop");
    if (!this.buildMode) {
      this.draggingFurniture = false;
      this.selectedBuildFurnitureId = null;
      this.startFurniturePlacement(null, null);
      this.startDecorPlacement(null, null);
      this.camInitialized = false;
    } else {
      this.buildPanX = 0;
      this.buildPanZ = -12.0;
      this.buildCamHeight = 14.2;
      this.buildOrbitAngle = 0;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
      this.callbacks.onHoverPrompt("🏗️ فيو التعديل من فوق — امسك أي رف أو كاشير أو ثلاجة بالماوس وحركه ([Wheel/R/Q] لف 45°)");
    }
    this.callbacks.onBuildModeChange?.(this.buildMode);
    this.updateCameraTransform(0, true);
    return this.buildMode;
  }

  public syncRemotePlayers(
    players: Array<{
      sessionId: string;
      userId?: string;
      name: string;
      x: number;
      y: number;
      yaw?: number;
      holdingBox?: boolean;
      selectedSkin?: string;
      isThief?: boolean;
      thiefTargetStoreId?: string;
      requestingFakka?: boolean;
      fakkaAmount?: number;
      storeId?: string;
    }>,
    selfId?: string,
    isWorldCoords = false,
  ) {
    const seen = new Set<string>();
    this.remoteInteractables.length = 0;
    for (const p of players) {
      if (p.sessionId === selfId) continue;
      seen.add(p.sessionId);

      // Remove any older stale session mesh belonging to the same canonical userId (prevents duplicate friend clones)
      if (p.userId) {
        for (const [oldSid, oldGrp] of Array.from(this.remotePlayers.entries())) {
          if (oldSid !== p.sessionId && oldGrp.userData.userId === p.userId) {
            this.despawnRemotePlayer(oldSid);
          }
        }
      }

      const targetPos = isWorldCoords
        ? new THREE.Vector3(p.x, 0.04, p.y)
        : new THREE.Vector3((p.x - 18) * 1.4, 0.04, (p.y - 18) * 1.4 - 4);
      this.remoteSyncBuffer.pushSnapshot(p.sessionId, targetPos.x, targetPos.z, p.yaw);

      let grp = this.remotePlayers.get(p.sessionId);
      const fallbackSkinSeed = p.userId || p.name || p.sessionId;
      const fallbackSkin =
        ALL_CHARACTER_PRESETS[
          fallbackSkinSeed.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) %
            ALL_CHARACTER_PRESETS.length
        ];
      const wantedSkin =
        p.selectedSkin && p.selectedSkin in SKIN_REGISTRY ? p.selectedSkin : fallbackSkin;
      if (!grp || grp.userData.selectedSkin !== wantedSkin) {
        if (grp) {
          this.despawnRemotePlayer(p.sessionId);
        }
        grp = new THREE.Group();
        grp.position.copy(targetPos);
        const tag = createArabicLabelSprite({
          text: p.name.slice(0, 14),
          bgHex: "#7FBFB0",
          fgHex: "#0F2E30",
          worldHeight: 0.36,
          alwaysOnTop: true,
        });
        const rig = new CharacterMeshRig(wantedSkin, (loaded) => {
          tag.position.y = loaded.getNameTagY();
        });
        grp.userData.rig = rig;
        grp.userData.selectedSkin = wantedSkin;
        grp.userData.userId = p.userId || "";
        grp.userData.targetPos = targetPos.clone();
        grp.add(rig);
        tag.position.set(0, rig.getNameTagY(), 0);
        const heldBoxMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.46, 0.34, 0.4),
          new THREE.MeshStandardMaterial({ color: 0xd99e63, roughness: 0.78 }),
        );
        heldBoxMesh.position.set(0, 1.02, 0.42);
        heldBoxMesh.castShadow = true;
        heldBoxMesh.visible = false;
        grp.userData.heldBoxMesh = heldBoxMesh;

        const thiefRing = new THREE.Mesh(
          new THREE.RingGeometry(0.5, 0.68, 24),
          new THREE.MeshBasicMaterial({
            color: 0xff2b2b,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9,
          }),
        );
        thiefRing.rotation.x = -Math.PI / 2;
        thiefRing.position.y = 0.05;
        thiefRing.visible = false;
        grp.userData.thiefRing = thiefRing;

        const thiefBadge = createArabicLabelSprite({
          text: "🚨 حرامي!",
          bgHex: "#b5201a",
          fgHex: "#FFF8EB",
          worldHeight: 0.34,
          alwaysOnTop: true,
        });
        thiefBadge.position.set(0, 2.52, 0);
        thiefBadge.visible = false;
        grp.userData.thiefBadge = thiefBadge;

        const fakkaBadge = createArabicLabelSprite({
          text: "🪙 عايز فكة",
          bgHex: "#b3730e",
          fgHex: "#FFF8EB",
          worldHeight: 0.32,
          alwaysOnTop: true,
        });
        fakkaBadge.position.set(0, 2.48, 0);
        fakkaBadge.visible = false;
        grp.userData.fakkaBadge = fakkaBadge;

        const actionHit = new THREE.Mesh(
          new THREE.CylinderGeometry(0.58, 0.58, 1.9, 10),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        actionHit.position.set(0, 0.95, 0);
        grp.userData.actionHit = actionHit;

        grp.add(tag, heldBoxMesh, thiefRing, thiefBadge, fakkaBadge, actionHit);
        this.scene.add(grp);
        this.remotePlayers.set(p.sessionId, grp);
      }

      const heldBoxMesh = grp.userData.heldBoxMesh as THREE.Mesh | undefined;
      if (heldBoxMesh) heldBoxMesh.visible = Boolean(p.holdingBox || p.isThief);
      (grp.userData.rig as CharacterMeshRig | HeroCharacterRig | undefined)?.setHoldingBox?.(
        Boolean(p.holdingBox || p.isThief),
      );

      const thiefRing = grp.userData.thiefRing as THREE.Mesh | undefined;
      const thiefBadge = grp.userData.thiefBadge as THREE.Sprite | undefined;
      const fakkaBadge = grp.userData.fakkaBadge as THREE.Sprite | undefined;
      const actionHit = grp.userData.actionHit as THREE.Mesh | undefined;
      if (thiefRing) thiefRing.visible = Boolean(p.isThief);
      if (thiefBadge) thiefBadge.visible = Boolean(p.isThief);
      if (fakkaBadge) fakkaBadge.visible = Boolean(p.requestingFakka && !p.isThief);

      if (actionHit) {
        if (p.isThief) {
          actionHit.userData = {
            action: "catch_player_thief",
            thiefSessionId: p.sessionId,
            labelAr: `🚓 امسك الحرامي (${p.name})!`,
          };
          this.remoteInteractables.push(actionHit);
        } else if (p.requestingFakka && (!this.myStoreId || !p.storeId || p.storeId !== this.myStoreId)) {
          actionHit.userData = {
            action: "fulfill_fakka",
            requestId: "",
            labelAr: `🪙 فكّ ${p.fakkaAmount || 100} ج.م لـ ${p.name}!`,
          };
          this.remoteInteractables.push(actionHit);
        } else {
          actionHit.userData = {};
        }
      }

      grp.userData.userId = p.userId || grp.userData.userId || "";
      grp.userData.targetPos = targetPos.clone();
      // Snap only if teleported across a large distance (> 8.0 world units)
      if (grp.position.distanceTo(targetPos) > 8.0) {
        grp.position.copy(targetPos);
      }
    }
    this.remoteSyncBuffer.pruneExcept(seen);
    for (const [id] of this.remotePlayers.entries()) {
      if (!seen.has(id)) {
        this.despawnRemotePlayer(id);
      }
    }
  }

  /** Cleanly disposes a disconnected player's Three.js rig, mixer, sprite badge & group. */
  public despawnRemotePlayer(sessionId: string) {
    const grp = this.remotePlayers.get(sessionId);
    if (!grp) return;
    (grp.userData.rig as CharacterMeshRig | undefined)?.dispose?.();
    const domLabel = grp.userData.domLabel as HTMLElement | undefined;
    domLabel?.remove();
    grp.traverse((obj) => {
      const mesh = obj as THREE.Mesh | THREE.Sprite;
      const mat = mesh.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else if (mat && (obj as THREE.Sprite).isSprite) {
        (mat as THREE.SpriteMaterial).map?.dispose();
        mat.dispose();
      }
    });
    this.scene.remove(grp);
    this.remotePlayers.delete(sessionId);
  }

  public clearRemotePlayers() {
    this.remoteSyncBuffer.clear();
    for (const id of [...this.remotePlayers.keys()]) {
      this.despawnRemotePlayer(id);
    }
  }

  public showPlayerEmote(sessionId: string, emoteId: string, isSelf = false, worldX?: number, worldZ?: number) {
    const sprite = createEmoteBubbleSprite(emoteId);
    let anchor: THREE.Object3D = this.playerGroup;
    if (!isSelf) {
      const remote = this.remotePlayers.get(sessionId);
      if (remote) {
        anchor = remote;
      } else if (typeof worldX === "number" && typeof worldZ === "number") {
        sprite.position.set(worldX, 2.35, worldZ);
        this.scene.add(sprite);
        this.floatingPlayerEmotes.push({ sprite, baseY: 2.35, age: 0, duration: 2.3 });
        audioManager.playEmotePop();
        return;
      }
    }
    const baseY = 2.42;
    sprite.position.set(0, baseY, 0);
    anchor.add(sprite);
    this.floatingPlayerEmotes.push({ sprite, baseY, age: 0, duration: 2.3 });
    audioManager.playEmotePop();
  }

  public triggerSpillMopEffect() {
    audioManager.playMopClean();
    this.market.triggerSpillCleanBurst();
  }

  public triggerVipCashBurst() {
    audioManager.playVipChime();
    this.market.triggerVipCounterBurst();
  }

  public getGridDirectionArrow(
    gx: number,
    gz: number,
  ): { arrow: string; labelAr: string; offScreen: boolean } {
    const lot = this.getActiveLotDef();
    const local = this.market.gridToWorld(gx, gz, this.currentGridSize);
    const world = storeLocalToWorld(local.x, local.z, lot);
    const targetVec = new THREE.Vector3(world.x, 1.1, world.z);
    const projected = targetVec.clone().project(this.camera);
    const offScreen =
      projected.z > 1 || Math.abs(projected.x) > 0.92 || Math.abs(projected.y) > 0.92;

    const dx = world.x - this.playerPos.x;
    const dz = world.z - this.playerPos.z;
    const camYaw = this.cameraMode === "first" ? this.yaw : this.yaw;
    // Camera forward vector projected onto XZ plane
    const fwdX = -Math.sin(camYaw);
    const fwdZ = -Math.cos(camYaw);
    const rightX = Math.cos(camYaw);
    const rightZ = -Math.sin(camYaw);
    const f = dx * fwdX + dz * fwdZ;
    const r = dx * rightX + dz * rightZ;
    const ang = Math.atan2(r, f); // 0 = front, +PI/2 = right, -PI/2 = left

    const sectors = [
      { arrow: "⬆️", labelAr: "أمامك" },
      { arrow: "↗️", labelAr: "أمام يمين" },
      { arrow: "➡️", labelAr: "يمينك" },
      { arrow: "↘️", labelAr: "خلف يمين" },
      { arrow: "⬇️", labelAr: "خلفك" },
      { arrow: "↙️", labelAr: "خلف يسار" },
      { arrow: "⬅️", labelAr: "يسارك" },
      { arrow: "↖️", labelAr: "أمام يسار" },
    ];
    const idx = ((Math.round((ang / (Math.PI * 2)) * 8) % 8) + 8) % 8;
    return { ...sectors[idx], offScreen };
  }

  private bindInputs() {
    const dom = this.renderer.domElement;

    window.addEventListener("resize", () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      const mobile = isMobileDevice();
      this.renderer.setPixelRatio(
        Math.min(window.devicePixelRatio, mobile ? QUALITY.mobilePixelRatio : QUALITY.desktopPixelRatio),
      );
    });

    window.addEventListener("keydown", (e) => {
      if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "SELECT") return;
      this.keys.add(e.code);
      if (e.code === "KeyF" && this.mode === "shop") {
        const front = this.market.getFrontOrder();
        if (front) {
          sfx.playCash();
          this.callbacks.onServeOrder(front.orderId, front.itemId);
        }
      }
      if (e.code === "KeyE" && !e.repeat && this.menuView === "none") {
        this.interactNearestOrRaycast();
      }
      if (!e.repeat && this.menuView === "none" && this.callbacks.onSendEmote) {
        if (e.code === "Digit1") this.callbacks.onSendEmote("bravo");
        else if (e.code === "Digit2") this.callbacks.onSendEmote("laugh");
        else if (e.code === "Digit3") this.callbacks.onSendEmote("hustle");
        else if (e.code === "Digit4") this.callbacks.onSendEmote("box");
      }
      if (e.code === "KeyV") {
        this.toggleCameraMode();
        sfx.playPop();
      }
      if (e.code === "KeyI" && this.menuView === "none" && this.mode === "street") {
        this.toggleIsoOverview();
        sfx.playPop();
      }
      if (e.code === "KeyL" && this.menuView === "none") {
        this.togglePointerLock();
        sfx.playPop();
      }
      if (e.code === "KeyB" && this.mode === "shop" && this.menuView === "none") {
        this.toggleBuildMode();
        sfx.playPop();
      }
      if (e.code === "KeyG" && this.buildMode && this.mode === "shop") {
        this.toggleDecorGridSnap();
      }
      if (e.code === "KeyR" && (this.placementKind || this.placementDecorPropId)) {
        this.rotatePlacement(1);
      }
      if (e.code === "KeyQ" && (this.placementKind || this.placementDecorPropId)) {
        this.rotatePlacement(-1);
      }
      if (this.placementDecorPropId && (e.code === "ArrowLeft" || e.code === "ArrowRight" || e.code === "ArrowUp" || e.code === "ArrowDown")) {
        e.preventDefault();
        const step = 0.15;
        if (e.code === "ArrowLeft") this.placementDecorX -= step;
        if (e.code === "ArrowRight") this.placementDecorX += step;
        if (e.code === "ArrowUp") this.placementDecorZ -= step;
        if (e.code === "ArrowDown") this.placementDecorZ += step;
        this.updateDecorGhostAt(0, 0, true);
      }
      if (e.code === "Escape" && (this.placementKind || this.placementDecorPropId || this.buildMode)) {
        if (this.placementDecorPropId) {
          this.startDecorPlacement(null, null);
        } else if (this.placementKind) {
          this.startFurniturePlacement(null, null);
        } else {
          this.toggleBuildMode(false);
        }
      }
    });

    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.isDraggingLook = false;
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.keys.clear();
        this.isDraggingLook = false;
      }
    });

    document.addEventListener("pointerlockchange", () => {
      this.pointerLocked = document.pointerLockElement === dom;
    });

    dom.addEventListener("contextmenu", (e) => e.preventDefault());

    dom.addEventListener("mousedown", (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      this.dragMoved = 0;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;

      // In Top-Down Build Mode, left-mouse directly grabs & drags furniture or decor!
      if (this.buildMode && this.mode === "shop" && e.button === 0 && !this.placementKind && !this.placementDecorPropId) {
        const ndcX = (e.clientX / window.innerWidth) * 2 - 1;
        const ndcY = -(e.clientY / window.innerHeight) * 2 + 1;
        this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
        const hits = this.raycaster.intersectObjects(this.getActiveInteractables(), false);
        const decorHit = hits.find((h) => h.object.userData?.action === "decor_slot" && h.distance <= 140);
        if (decorHit) {
          const decorId = decorHit.object.userData.decorId as string;
          const propId = decorHit.object.userData.propId as string;
          sfx.playPop();
          this.startDecorPlacement(propId, decorId, {
            x: Number(decorHit.object.userData.decorX ?? 0),
            z: Number(decorHit.object.userData.decorZ ?? -12),
            rot: Number(decorHit.object.userData.decorRot ?? 0),
          });
          this.draggingFurniture = true;
          this.updateDecorGhostAt(ndcX, ndcY);
          this.notifyPlacementChange();
          return;
        }
        const hit = hits.find((h) => h.object.userData?.action === "furniture_slot" && h.distance <= 140);
        if (hit) {
          const id = hit.object.userData.furnitureId as string;
          const kind = hit.object.userData.furnitureKind as FurnitureKind;
          const existing = this.currentFurniture.find((f) => f.id === id);
          sfx.playPop();
          this.selectedBuildFurnitureId = id;
          this.startFurniturePlacement(kind, id);
          if (existing) this.placementRot = existing.rot;
          this.draggingFurniture = true;
          this.updatePlacementGhostAt(ndcX, ndcY);
          this.notifyPlacementChange();
          return;
        }
        if (this.selectedBuildFurnitureId) {
          this.selectedBuildFurnitureId = null;
          this.notifyPlacementChange();
        }
      }

      if (this.buildMode && this.mode === "shop" && (this.placementKind || this.placementDecorPropId) && e.button === 0) {
        return; // Clicking drops placed piece cleanly on mouseup
      }

      this.isDraggingLook = true;
    });

    window.addEventListener("mousemove", (e) => {
      if (this.draggingFurniture && (this.placementKind || this.placementDecorPropId) && this.mode === "shop") {
        this.dragMoved += Math.abs(e.clientX - this.lastMouseX) + Math.abs(e.clientY - this.lastMouseY);
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        const ndcX = (e.clientX / window.innerWidth) * 2 - 1;
        const ndcY = -(e.clientY / window.innerHeight) * 2 + 1;
        if (this.placementDecorPropId) {
          this.updateDecorGhostAt(ndcX, ndcY);
        } else {
          this.updatePlacementGhostAt(ndcX, ndcY);
        }
        return;
      }

      if (this.pointerLocked) {
        this.yaw -= e.movementX * CAMERA.pointerLockSensitivity;
        this.pitch = THREE.MathUtils.clamp(
          this.pitch - e.movementY * CAMERA.pointerLockSensitivity,
          CAMERA.minPitch,
          CAMERA.maxPitch,
        );
        this.lastManualLookAt = performance.now();
        this.updateHoverPrompt(0, 0);
        return;
      }

      if (this.isDraggingLook) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.dragMoved += Math.abs(dx) + Math.abs(dy);
        this.lastManualLookAt = performance.now();
        if (
          this.menuView === "diorama" ||
          this.menuView === "rent" ||
          (this.menuView === "none" && this.isoOverview && this.mode === "street")
        ) {
          this.menuOrbitAngle -= dx * 0.0055;
          this.isoHeight = THREE.MathUtils.clamp(this.isoHeight + dy * 0.14, 22, 68);
        } else if (this.buildMode && this.mode === "shop") {
          this.buildOrbitAngle = THREE.MathUtils.clamp(this.buildOrbitAngle - dx * 0.006, -1.2, 1.2);
          this.buildPanZ = THREE.MathUtils.clamp(this.buildPanZ - dy * 0.015, -16.5, -7.5);
        } else {
          this.yaw -= dx * CAMERA.mouseSensitivity;
          this.pitch = THREE.MathUtils.clamp(
            this.pitch - dy * CAMERA.mouseSensitivity * 0.8,
            CAMERA.minPitch,
            CAMERA.maxPitch,
          );
        }
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      } else {
        const ndcX = (e.clientX / window.innerWidth) * 2 - 1;
        const ndcY = -(e.clientY / window.innerHeight) * 2 + 1;
        if (this.placementDecorPropId) {
          this.updateDecorGhostAt(ndcX, ndcY);
        } else if (this.placementKind) {
          this.updatePlacementGhostAt(ndcX, ndcY);
        } else {
          this.updateHoverPrompt(ndcX, ndcY);
        }
      }
    });

    window.addEventListener("mouseup", (e) => {
      if (this.draggingFurniture) {
        this.draggingFurniture = false;
        // True drag (>= 12px) drops right at release; short click keeps piece selected for Upgrade Card & rotation
        if (this.dragMoved >= 12 && (this.placementKind || this.placementDecorPropId)) {
          const ndcX = (e.clientX / window.innerWidth) * 2 - 1;
          const ndcY = -(e.clientY / window.innerHeight) * 2 + 1;
          this.performRaycastClick(ndcX, ndcY);
        } else if (this.placementKind && this.movingFurnitureId) {
          this.selectedBuildFurnitureId = this.movingFurnitureId;
          this.startFurniturePlacement(null, null);
        }
        return;
      }

      if (this.buildMode && this.mode === "shop" && (this.placementKind || this.placementDecorPropId)) {
        if (e.target !== this.renderer.domElement) return;
        if (e.button === 0 && !this.isDraggingLook) {
          const ndcX = (e.clientX / window.innerWidth) * 2 - 1;
          const ndcY = -(e.clientY / window.innerHeight) * 2 + 1;
          this.performRaycastClick(ndcX, ndcY);
          return;
        }
        if (e.button === 2 && this.dragMoved < 8) {
          this.isDraggingLook = false;
          this.rotatePlacement(1);
          return;
        }
      }

      if (!this.isDraggingLook) return;
      this.isDraggingLook = false;
      if (this.dragMoved < 8 && e.button === 0) {
        if (this.pointerLocked) {
          this.performRaycastClick(0, 0);
        } else {
          const ndcX = (e.clientX / window.innerWidth) * 2 - 1;
          const ndcY = -(e.clientY / window.innerHeight) * 2 + 1;
          this.performRaycastClick(ndcX, ndcY);
        }
      }
    });

    dom.addEventListener(
      "wheel",
      (e) => {
        if (document.body.classList.contains("modal-open")) return;
        const target = e.target as HTMLElement | null;
        if (
          target?.closest?.(
            ".modal-backdrop, .mos-backdrop, .cui-backdrop, .competition-backdrop, .hub-canvas, .gate-backdrop, .auth-canvas, .clay-modal-scroll, .mos-scroll-body, .mm-scroll-body, .side-panel, .hud-settings-popover, .scrollable-panel",
          )
        ) {
          return;
        }
        if ((this.placementKind || this.placementDecorPropId) && this.mode === "shop") {
          this.rotatePlacement(e.deltaY > 0 ? 1 : -1);
          return;
        }
        if (this.buildMode && this.mode === "shop") {
          this.buildCamHeight = THREE.MathUtils.clamp(this.buildCamHeight + e.deltaY * 0.012, 8.5, 22.0);
          return;
        }
        if (
          this.menuView === "diorama" ||
          this.menuView === "rent" ||
          (this.menuView === "none" && this.isoOverview && this.mode === "street")
        ) {
          this.isoRadius = THREE.MathUtils.clamp(this.isoRadius + e.deltaY * 0.035, 34, 112);
          return;
        }
        if (this.cameraMode === "third") {
          const step = e.deltaY * CAMERA.wheelZoom;
          this.setCameraDistance(this.getCameraDistance() + step);
        }
      },
      { passive: true },
    );
  }

  /**
   * Camera-only collision geometry. It is rebuilt only when the shop layout or
   * the active mode changes, so the spring arm can cast every frame cheaply.
   */
  private rebuildCameraVolumesIfNeeded() {
    if (!this.cameraVolumesDirty && this.cameraVolumesMode === this.mode) return;
    this.cameraVolumesDirty = false;
    this.cameraVolumesMode = this.mode;

    const volumes: CameraVolume[] = [];
    const add = (minX: number, maxX: number, minZ: number, maxZ: number, minY: number, maxY: number) => {
      volumes.push({ minX, maxX, minZ, maxZ, minY, maxY });
    };

    const fpCam = computeStoreBuildingFootprint(this.currentGridSize);
    const bounds = fpCam.floorBounds;
    if (this.mode === "shop") {
      const lot = this.getActiveLotDef();
      const addStoreBox = (minX: number, maxX: number, minZ: number, maxZ: number, minY: number, maxY: number) => {
        const w = transformLocalBoxToWorld({ minX, maxX, minZ, maxZ }, lot);
        add(w.minX, w.maxX, w.minZ, w.maxZ, minY, maxY);
      };
      const fz = fpCam.frontWallZ;
      // Shop shell with open front doorway AND open Backroom Storage doorway (x: 3.2..5.0).
      addStoreBox(bounds.minX - 0.33, 3.2, bounds.minZ - 0.44, bounds.minZ - 0.02, 0, 4.35);
      addStoreBox(5.0, bounds.maxX + 0.33, bounds.minZ - 0.44, bounds.minZ - 0.02, 0, 4.35);
      addStoreBox(3.2, 5.0, bounds.minZ - 0.44, bounds.minZ - 0.02, 2.65, 4.35);
      addStoreBox(bounds.minX - 0.33, bounds.minX + 0.01, bounds.minZ - 0.44, fz + 0.15, 0, 4.35);
      addStoreBox(bounds.maxX - 0.01, bounds.maxX + 0.33, bounds.minZ - 0.44, fz + 0.15, 0, 4.35);
      addStoreBox(bounds.minX - 0.33, -1.95, fz - 0.25, fz + 0.18, 0, 4.35);
      addStoreBox(1.95, bounds.maxX + 0.33, fz - 0.25, fz + 0.18, 0, 4.35);
      addStoreBox(bounds.minX - 0.33, bounds.maxX + 0.33, bounds.minZ - 0.44, fz + 0.18, 4.02, 4.45);
      // Spacious Brick-Clad Walk-In Backroom Storage Room shell (shifts smoothly with back wall)
      addStoreBox(fpCam.backroomMinX - 0.16, fpCam.backroomMinX + 0.12, fpCam.backroomMinZ, fpCam.backroomMaxZ, 0, 4.35);
      addStoreBox(fpCam.backroomMaxX - 0.12, fpCam.backroomMaxX + 0.16, fpCam.backroomMinZ, fpCam.backroomMaxZ, 0, 4.35);
      addStoreBox(fpCam.backroomMinX - 0.16, fpCam.backroomMaxX + 0.16, fpCam.backroomMinZ - 0.1, fpCam.backroomMinZ + 0.18, 0, 4.35);
      addStoreBox(fpCam.backroomMinX - 0.16, fpCam.backroomMaxX + 0.16, fpCam.backroomMinZ, fpCam.backroomMaxZ, 4.02, 4.45);

      // Fixed MarketOS PC desk along expanded left wall
      addStoreBox(bounds.minX + 0.35, bounds.minX + 1.45, -13.65, -11.95, 0, 1.5);
      for (const b of this.shopObstacles) {
        addStoreBox(b.minX, b.maxX, b.minZ, b.maxZ, 0, 2.25);
      }

      // Bought / moved furniture follows the live grid, so the camera reacts
      // immediately when a shelf is placed in front of the player.
      for (const b of this.market.getFurnitureColliders()) {
        addStoreBox(b.minX - 0.06, b.maxX + 0.06, b.minZ - 0.06, b.maxZ + 0.06, b.minY, b.maxY);
      }
    } else {
      for (const b of this.streetObstacles) {
        add(b.minX, b.maxX, b.minZ, b.maxZ, 0, b.maxY ?? 10);
      }

      // Standalone Hero supermarket perimeter seen from the street
      const fz = fpCam.frontWallZ;
      add(bounds.minX - 0.5, -2.0, fz - 0.25, fz + 0.18, 0, 6);
      add(2.0, bounds.maxX + 0.5, fz - 0.25, fz + 0.18, 0, 6);
      add(bounds.minX - 0.5, bounds.minX - 0.17, bounds.minZ - 0.49, fz + 0.18, 0, 6);
      add(bounds.maxX + 0.17, bounds.maxX + 0.5, bounds.minZ - 0.49, fz + 0.18, 0, 6);
      add(bounds.minX - 0.5, bounds.maxX + 0.5, bounds.minZ - 0.49, bounds.minZ - 0.12, 0, 6);
    }

    this.cameraVolumes = volumes;
  }

  private castCameraRay(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number {
    let nearest = maxDist;
    for (const box of this.cameraVolumes) {
      const hit = rayBoxDistance(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, box, maxDist);
      if (hit !== null && hit > 0.03 && hit < nearest) nearest = hit;
    }
    return nearest;
  }

  private updateCameraTransform(dt = 0, immediate = false) {
    const inMenu = this.menuView !== "none";
    this.playerGroup.visible = !inMenu && this.cameraMode === "third";
    this.playerLabel.visible = !inMenu && this.cameraMode === "third";
    this.playerModelHolder.visible = !inMenu && this.cameraMode === "third";

    if (this.menuView === "cafe") {
      // Sunlit cobblestone cafe alley vista (Image 2 Main Menu backdrop!)
      const t = performance.now() * 0.00045;
      const desired = new THREE.Vector3(-29.5 + Math.sin(t) * 0.4, 2.35 + Math.cos(t * 1.3) * 0.08, -19.8);
      const look = new THREE.Vector3(-29.5 + Math.sin(t * 0.7) * 0.3, 2.25, -2.5);
      if (immediate || !this.camInitialized) {
        this.camera.position.copy(desired);
        this.camInitialized = true;
      } else {
        this.camera.position.lerp(desired, 1 - Math.exp(-dt * 4));
      }
      this.camera.lookAt(look);
      return;
    }

    if (
      this.menuView === "diorama" ||
      this.menuView === "rent" ||
      (this.isoOverview && this.mode === "street")
    ) {
      // Iconic 45-degree isometric city diorama overview (Images 1 & 4!)
      if (!this.isDraggingLook && this.menuView === "diorama") {
        this.menuOrbitAngle += dt * 0.06;
      }
      const center = this.menuView === "rent" ? this.rentFocusTarget : new THREE.Vector3(0, 2.0, 13.0);
      const desired = new THREE.Vector3(
        center.x + Math.sin(this.menuOrbitAngle) * this.isoRadius,
        this.isoHeight,
        center.z + Math.cos(this.menuOrbitAngle) * this.isoRadius,
      );
      if (immediate || !this.camInitialized) {
        this.camera.position.copy(desired);
        this.camInitialized = true;
      } else {
        this.camera.position.lerp(desired, 1 - Math.exp(-dt * 6));
      }
      this.camera.lookAt(center);
      return;
    }

    if (this.buildMode && this.mode === "shop" && this.menuView === "none") {
      // Overhead tabletop architectural view anchored cleanly at whichever lot the store occupies!
      const lot = this.getActiveLotDef();
      const fw = storeLocalToWorld(this.buildPanX, this.buildPanZ, lot);
      const focus = new THREE.Vector3(fw.x, 0.35, fw.z);
      const radius = this.buildCamHeight * 0.44;
      const orb = this.buildOrbitAngle + lot.rotY;
      const desired = new THREE.Vector3(
        focus.x + Math.sin(orb) * radius,
        this.buildCamHeight,
        focus.z + Math.cos(orb) * radius,
      );
      if (immediate || !this.camInitialized) {
        this.camera.position.copy(desired);
        this.camInitialized = true;
      } else {
        this.camera.position.lerp(desired, 1 - Math.exp(-dt * 8));
      }
      this.camera.lookAt(focus);
      return;
    }

    if (this.cameraMode === "first") {
      this.camera.position.set(this.playerPos.x, 1.62, this.playerPos.z);
      this.camera.rotation.order = "YXZ";
      this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
      this.camInitialized = true;
      return;
    }

    // Smooth third-person over-the-shoulder camera. The look target sits at
    // chest height so the full character stays framed and clearly readable.
    const dist = this.mode === "street" ? this.streetCamDist : this.shopCamDist;
    const shoulder = this.mode === "shop" ? CAMERA.shoulderShop : CAMERA.shoulderStreet;

    // Obstruction lift: when a wall/shelf squeezes the arm onto the player, the
    // camera rises a little so the avatar (and what he faces) stays visible.
    const squeezed = this.camBlocked && this.camArmDist < 1.5;
    const liftTarget = squeezed ? CAMERA.obstructionLift : 0;
    this.camLift += (liftTarget - this.camLift) * (immediate ? 1 : 1 - Math.exp(-dt * 7));

    this.camTarget.set(this.playerPos.x, this.playerPos.y + CAMERA.targetHeight + this.camLift, this.playerPos.z);
    if (immediate || !this.camInitialized) {
      this.camSmoothTarget.copy(this.camTarget);
    } else {
      this.camSmoothTarget.lerp(this.camTarget, 1 - Math.exp(-dt * 24));
    }
    const target = this.camSmoothTarget;

    const cp = Math.cos(this.pitch);
    this.camDir.set(Math.sin(this.yaw) * cp, -Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    this.camRight.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    this.camDesired
      .copy(target)
      .addScaledVector(this.camDir, dist)
      .addScaledVector(this.camRight, shoulder);
    this.camDesired.y = Math.max(0.6, this.camDesired.y);
    this.camLook.copy(target).addScaledVector(this.camRight, shoulder * 0.3);

    // Spring arm: cast from the player's chest to the ideal camera spot and
    // pull the camera in front of any wall / shelf / fridge it would hit.
    this.rebuildCameraVolumesIfNeeded();

    this.camArmDir.copy(this.camDesired).sub(target);
    const fullDist = this.camArmDir.length();
    if (fullDist > 1e-4) this.camArmDir.divideScalar(fullDist);
    else this.camArmDir.copy(this.camDir);
    const hitDist = fullDist > 1e-4 ? this.castCameraRay(target, this.camArmDir, fullDist) : fullDist;
    const allowed =
      hitDist < fullDist
        ? Math.max(CAMERA.minArm, Math.min(hitDist - CAMERA.collisionPadding, hitDist * 0.92))
        : fullDist;
    this.camBlocked = allowed < fullDist - 0.001;

    if (immediate || !this.camInitialized) {
      this.camArmDist = allowed;
    } else if (allowed < this.camArmDist) {
      // Snap inward instantly: easing through a wall would expose its back face.
      this.camArmDist = allowed;
    } else {
      this.camArmDist += (allowed - this.camArmDist) * (1 - Math.exp(-dt * 9));
    }

    const camDist = Math.min(this.camArmDist, fullDist);
    this.camResolved.copy(target).addScaledVector(this.camArmDir, camDist);
    this.camResolved.y = Math.max(0.32, this.camResolved.y);

    // When a wall/shelf forces the camera almost onto the player's head, hide
    // the avatar instead of showing the inside of its mesh.
    this.playerModelHolder.visible = camDist > CAMERA.hideAvatarBelow;
    this.playerLabel.visible = !this.cashierViewActive && camDist > Math.max(CAMERA.hideLabelBelow, 1.8);

    const currentCamDist = this.camera.position.distanceTo(target);
    const mustSnap =
      immediate || !this.camInitialized || (this.camBlocked && currentCamDist > camDist + 0.05);

    if (mustSnap) {
      this.camera.position.copy(this.camResolved);
      this.camInitialized = true;
    } else {
      this.camera.position.lerp(this.camResolved, 1 - Math.exp(-dt * CAMERA.followSharpness));
    }

    this.camera.lookAt(this.camLook);
  }

  /**
   * Conservative auto-recenter: only while the player is actively running
   * forward, only after the player stopped touching the camera, and always at a
   * limited rate so it can never fight manual look input.
   */
  private updateCameraRecenter(dt: number) {
    const rc = CAMERA.recenter;
    if (!rc.enabled || this.cameraMode !== "third" || this.menuView !== "none" || this.isoOverview) return;
    if (this.isDraggingLook || this.pointerLocked || this.placementKind) return;
    if (!this.char.moving || this.char.backpedaling) return;
    if (this.inputForwardness < 0.55) return;
    if (performance.now() - this.lastManualLookAt < rc.delayMs) return;

    let diff = this.playerFacingYaw + Math.PI - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) < rc.minError || Math.abs(diff) > rc.maxError) return;

    const step = Math.min(Math.abs(diff), rc.rate * dt);
    this.yaw += Math.sign(diff) * step;
  }

  private applyLookInput() {
    const touch = this.touch;
    if (!touch) return;
    const delta = touch.consumeLook();
    if (delta.x === 0 && delta.y === 0) return;
    this.lastManualLookAt = performance.now();

    if (
      this.menuView === "diorama" ||
      this.menuView === "rent" ||
      (this.menuView === "none" && this.isoOverview && this.mode === "street")
    ) {
      this.menuOrbitAngle -= delta.x * 0.0055;
      this.isoHeight = THREE.MathUtils.clamp(this.isoHeight + delta.y * 0.14, 22, 68);
      return;
    }

    this.yaw -= delta.x * CAMERA.touchSensitivity;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch - delta.y * CAMERA.touchSensitivity,
      CAMERA.minPitch,
      CAMERA.maxPitch,
    );
  }

  private fadeTransition() {
    if (!this.transitionOverlay) {
      this.transitionOverlay = document.createElement("div");
      this.transitionOverlay.id = "scene-fade";
      document.body.appendChild(this.transitionOverlay);
    }
    const el = this.transitionOverlay;
    el.classList.add("on");
    window.setTimeout(() => el.classList.remove("on"), 90);
  }

  private readonly activeInteractables: THREE.Object3D[] = [];
  private readonly interactablePos = new THREE.Vector3();

  /** Reuses one array/vector: this runs every frame from the movement update. */
  private getActiveInteractables(): THREE.Object3D[] {
    const list = this.activeInteractables;
    list.length = 0;
    if (this.mode === "street") {
      const streetObjs = this.street.getStreetInteractables();
      for (let i = 0; i < streetObjs.length; i++) list.push(streetObjs[i]);
    } else {
      for (let i = 0; i < this.market.interactables.length; i++) list.push(this.market.interactables[i]);
    }
    for (let i = 0; i < this.remoteInteractables.length; i++) list.push(this.remoteInteractables[i]);
    return list;
  }

  private getInteractablePriority(obj: THREE.Object3D): { maxRange: number; bias: number } {
    const data = obj.userData;
    const action = String(data?.action || "");
    if (action === "catch_player_thief") return { maxRange: 4.4, bias: -2.4 };
    if (action === "fulfill_fakka") return { maxRange: 3.8, bias: -1.4 };
    if (this.mode === "shop") {
      if (action === "sim_customer") {
        const custState = String(data?.state || "");
        const atCashier = custState === "checking_out" || custState === "queued" || data?.isShoplifter;
        return { maxRange: 3.1, bias: atCashier ? -1.6 : -0.4 };
      }
      if (action === "scan_item" || action === "finish_checkout") {
        return { maxRange: 3.0, bias: -1.4 };
      }
      if (action === "furniture_slot") {
        const isCounter = data?.furnitureKind === "counter_coral";
        return { maxRange: 3.0, bias: isCounter ? -1.1 : -0.35 };
      }
      return { maxRange: 2.8, bias: 0 };
    }
    // Street mode
    if (action === "steal_sidewalk_box") return { maxRange: 3.4, bias: -1.25 };
    if (action === "pickup_box") return { maxRange: 3.0, bias: -1.0 };
    if (action === "dispose_dumpster") return { maxRange: 3.2, bias: this.holdingBox ? -1.2 : 0.0 };
    if (action === "enter_shop" || action === "enter_store_lot") return { maxRange: 2.35, bias: 0.45 };
    return { maxRange: 3.0, bias: 0 };
  }

  private findClosestInteractable(): THREE.Object3D | null {
    const worldPos = this.interactablePos;
    let best: THREE.Object3D | null = null;
    let bestScore = Infinity;

    for (const obj of this.getActiveInteractables()) {
      if (!obj.parent) continue;
      if (!obj.visible && obj.userData?.action === "clean_spill") continue;
      obj.getWorldPosition(worldPos);
      const d = worldPos.distanceTo(this.playerPos);
      const { maxRange, bias } = this.getInteractablePriority(obj);
      if (d < maxRange) {
        const score = d + bias;
        if (score < bestScore) {
          bestScore = score;
          best = obj;
        }
      }
    }
    return best;
  }

  private formatInteractLabel(obj: THREE.Object3D): string {
    if (obj.userData?.action === "dispose_dumpster") {
      return this.holdingBox
        ? "رمي الكرتونة 🗑️"
        : "🗑️ صندوق الكراتين (احمل كرتونة فاضية لرميها)";
    }
    if (
      this.isVisitorMode &&
      this.thiefModeEnabled &&
      ((obj.userData?.action === "furniture_slot" && obj.userData?.furnitureKind !== "counter_coral") ||
        obj.userData?.action === "open_backroom_storage")
    ) {
      return "🕵️ اسرق كرتونة بضاعة من محل صاحبك!";
    }
    return String(obj.userData?.labelAr || "");
  }

  private isPlayerAtShopExitDoor(): boolean {
    if (this.mode !== "shop") return false;
    const lot = this.getActiveLotDef();
    const fpDoor = computeStoreBuildingFootprint(this.currentGridSize);
    const local = worldToStoreLocal(this.playerPos.x, this.playerPos.z, lot);
    return Math.abs(local.x) < 1.85 && local.z >= fpDoor.frontWallZ - 1.5;
  }

  private updateHoverPrompt(ndcX: number, ndcY: number) {
    this.tmpNdc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.tmpNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.getActiveInteractables(), false);
    const hit = this.buildMode
      ? hits.find(
        (h) =>
          h.distance < 130 &&
          (h.object.userData?.action === "furniture_slot" || h.object.userData?.action === "decor_slot"),
      )
      : hits.find((h) => h.distance < 6.5);
    const near = this.findClosestInteractable();
    if (this.buildMode && hit?.object?.userData?.labelAr) {
      this.hoveredInteractable = hit.object;
      if (hit.object.userData.action === "decor_slot") {
        this.callbacks.onHoverPrompt(`🎨 اضغط لتحريك وتدوير (${hit.object.userData.labelAr}) · [G] شبكة · [B] خروج`);
      } else {
        const k = hit.object.userData.furnitureKind;
        const nameAr = k === "counter_coral" ? "الكاشير" : k === "fridge_double" ? "الثلاجة" : k === "storage_rack" ? "ستاند المخزن" : "الرف";
        this.callbacks.onHoverPrompt(`🏗️ اضغط لتحريك وتدوير (${nameAr}) · [B] للخروج`);
      }
      return;
    }

    const chosen = near || hit?.object || null;
    this.hoveredInteractable = chosen;
    if (this.buildMode) {
      this.callbacks.onHoverPrompt("🏗️ وضع التعديل نشط — اضغط على أي رف أو ثلاجة أو كاشير لتحريكه ([B] للخروج)");
      return;
    }
    if (this.isPlayerAtShopExitDoor() && chosen?.userData?.action !== "catch_player_thief") {
      this.callbacks.onHoverPrompt("[E] 🚪 الخروج إلى شارع النصر");
      return;
    }
    if (chosen?.userData?.labelAr) {
      const canStealInside =
        this.isVisitorMode &&
        this.thiefModeEnabled &&
        ((chosen.userData.action === "furniture_slot" && chosen.userData.furnitureKind !== "counter_coral") ||
          chosen.userData.action === "open_backroom_storage");
      const allowedInVisitor =
        chosen.userData.action === "catch_player_thief" ||
        chosen.userData.action === "fulfill_fakka" ||
        chosen.userData.action === "furniture_slot";
      this.callbacks.onHoverPrompt(
        canStealInside
          ? "[E] 🕵️ اسرق كرتونة بضاعة من محل صاحبك!"
          : this.isVisitorMode && !allowedInVisitor
            ? "👀 وضع الزيارة — للمشاهدة فقط"
            : this.isVisitorMode && chosen.userData.action === "furniture_slot"
              ? "👀 اضغط [E] لعرض الأسعار والمنتجات (للمشاهدة فقط)"
              : `[E] ${this.formatInteractLabel(chosen)}`,
      );
    } else {
      this.callbacks.onHoverPrompt("");
    }
  }

  private interactNearestOrRaycast() {
    const near = this.findClosestInteractable();
    if (this.isPlayerAtShopExitDoor() && near?.userData?.action !== "catch_player_thief") {
      this.callbacks.onExitShop?.();
      return;
    }
    if (near) {
      this.triggerInteractable(near);
      return;
    }
    this.tmpNdc.set(0, 0);
    this.raycaster.setFromCamera(this.tmpNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.getActiveInteractables(), false);
    const hit = hits.find((h) => h.distance < 3.6);
    if (hit?.object) {
      this.triggerInteractable(hit.object);
    }
  }

  private updateDecorGhostAt(ndcX: number, ndcY: number, keepCoords = false) {
    if (!this.placementDecorPropId) return;
    if (!keepCoords) {
      this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
      const hitPt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.floorPlane, hitPt)) {
        const local = worldToStoreLocal(hitPt.x, hitPt.z, this.getActiveLotDef());
        this.placementDecorX = local.x;
        this.placementDecorZ = local.z;
      }
    }
    const { minX, maxX, minZ, maxZ } = getShopFloorBoundsForGrid(this.currentGridSize);
    let x = THREE.MathUtils.clamp(this.placementDecorX, minX + 0.35, maxX - 0.35);
    let z = THREE.MathUtils.clamp(this.placementDecorZ, minZ + 0.35, maxZ - 0.35);
    if (this.decorSnapToGrid) {
      x = Math.round(x * 2) / 2;
      z = Math.round(z * 2) / 2;
    } else {
      x = Math.round(x * 50) / 50;
      z = Math.round(z * 50) / 50;
    }
    this.placementDecorX = x;
    this.placementDecorZ = z;
    // Block doorway center strip
    const blocksDoor = Math.abs(x) < 1.3 && z > maxZ - 1.1;
    this.placementDecorValid = !blocksDoor;
    this.market.setDecorPlacementPreview(
      this.placementDecorPropId,
      x,
      z,
      this.placementDecorRot,
      this.placementDecorValid,
    );
    const deg = Math.round((((this.placementDecorRot * 180) / Math.PI) % 360 + 360) % 360);
    this.callbacks.onHoverPrompt(
      this.placementDecorValid
        ? `🎨 [G] شبكة: ${this.decorSnapToGrid ? "تشغيل" : "حر"} · أسهم للضبط الدقيق · زاوية ${deg}° ([Wheel/R/Q]) · اضغط للوضع`
        : "⛔ هذا المكان يغلق مدخل المحل!",
    );
    this.notifyPlacementChange();
  }

  private updatePlacementGhostAt(ndcX: number, ndcY: number, keepCoords = false) {
    if (!this.placementKind) return;
    if (!keepCoords) {
      this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
      const hitPt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.floorPlane, hitPt)) {
        const local = worldToStoreLocal(hitPt.x, hitPt.z, this.getActiveLotDef());
        this.placementRawX = local.x;
        this.placementRawZ = local.z;
      }
    }
    if (this.placementRawX === null || this.placementRawZ === null) {
      const p = this.market.gridToWorld(this.placementGx, this.placementGz, this.currentGridSize);
      this.placementRawX = p.x;
      this.placementRawZ = p.z;
    }

    const movingTier = this.movingFurnitureId
      ? this.currentFurniture.find((f) => f.id === this.movingFurnitureId)?.tier || 1
      : 1;
    const snap = snapShopWorldPosition(
      this.placementRawX,
      this.placementRawZ,
      this.placementKind,
      this.placementRot,
      this.currentGridSize,
      this.movingFurnitureId ?? undefined,
      movingTier,
    );
    this.placementGx = snap.gx;
    this.placementGz = snap.gz;

    const check = validateFurniturePlacement(
      this.currentFurniture,
      this.currentGridSize,
      this.placementGx,
      this.placementGz,
      this.movingFurnitureId ?? undefined,
      this.placementKind,
      this.placementRot,
      movingTier,
    );
    this.placementValid = check.valid;
    this.market.setPlacementPreview(
      this.placementKind,
      this.placementGx,
      this.placementGz,
      this.placementRot,
      this.placementValid,
      this.currentGridSize,
      this.movingFurnitureId,
      snap.wallFlush,
      movingTier,
    );

    const flushSide = snap.wallFlush.back || snap.wallFlush.left || snap.wallFlush.right || snap.wallFlush.front;
    const deg = Math.round(((this.placementRot % 4 + 4) % 4) * 90);
    if (!check.valid) {
      this.callbacks.onHoverPrompt(`⛔ ${check.reasonAr || "المكان ده غير متاح"} · المساحة ${snap.cellSpan.cols}×${snap.cellSpan.rows}`);
    } else if (flushSide) {
      this.callbacks.onHoverPrompt(`🧱 ملاصق للحيطة (${snap.cellSpan.cols}×${snap.cellSpan.rows} مربعات · ${deg}°) · اضغط للوضع`);
    } else {
      this.callbacks.onHoverPrompt(`📐 المساحة ${snap.cellSpan.cols}×${snap.cellSpan.rows} مربعات · زاوية ${deg}° ([Wheel/R/Q] لف) · اضغط للوضع`);
    }
    this.notifyPlacementChange();
  }

  private performRaycastClick(ndcX: number, ndcY: number) {
    if (this.placementDecorPropId && this.mode === "shop") {
      this.updateDecorGhostAt(ndcX, ndcY);
      if (this.placementDecorValid) {
        sfx.playSuccess();
        const propId = this.placementDecorPropId;
        const moveId = this.movingDecorId;
        const x = this.placementDecorX;
        const z = this.placementDecorZ;
        const rot = Number(this.placementDecorRot.toFixed(3));
        this.startDecorPlacement(null, null);
        if (moveId) {
          this.callbacks.onMoveDecorAt?.(moveId, x, z, rot);
        } else {
          this.callbacks.onPlaceDecorAt?.(propId, x, z, rot);
        }
      } else {
        sfx.playAlert();
      }
      return;
    }
    if (this.placementKind && this.mode === "shop") {
      this.updatePlacementGhostAt(ndcX, ndcY);
      if (this.placementValid) {
        sfx.playSuccess();
        const kind = this.placementKind;
        const moveId = this.movingFurnitureId;
        const rot = this.placementRot;
        const gx = this.placementGx;
        const gz = this.placementGz;
        this.startFurniturePlacement(null, null);
        if (moveId) {
          this.callbacks.onMoveFurnitureAt?.(moveId, gx, gz, rot);
        } else {
          this.callbacks.onPlaceFurnitureAt?.(kind, gx, gz, rot);
        }
      } else {
        sfx.playAlert();
      }
      return;
    }
    this.tmpNdc.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.tmpNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.getActiveInteractables(), false);
    const hit = this.buildMode
      ? hits.find(
        (h) =>
          h.object.userData?.action === "furniture_slot" || h.object.userData?.action === "decor_slot",
      )
      : hits[0];
    if (hit && hit.distance <= 140) {
      this.triggerInteractable(hit.object);
      return;
    }

    // Click-to-move on walkable floor/ground when clicking empty space
    if (this.menuView === "none") {
      if (this.raycaster.ray.intersectPlane(this.floorPlane, this.tmpGroundPt)) {
        if (this.mode === "shop") {
          const lot = this.getActiveLotDef();
          const b = computeStoreBuildingFootprint(this.currentGridSize);
          const local = worldToStoreLocal(this.tmpGroundPt.x, this.tmpGroundPt.z, lot);
          const lx = THREE.MathUtils.clamp(local.x, b.floorBounds.minX + 0.4, b.floorBounds.maxX - 0.4);
          const lz = THREE.MathUtils.clamp(local.z, b.backroomMinZ + 0.45, b.frontWallZ + 1.0);
          const wp = storeLocalToWorld(lx, lz, lot);
          this.tmpGroundPt.set(wp.x, 0.04, wp.z);
        } else {
          this.tmpGroundPt.x = THREE.MathUtils.clamp(this.tmpGroundPt.x, -66, 66);
          this.tmpGroundPt.z = THREE.MathUtils.clamp(this.tmpGroundPt.z, -39, 66);
          this.tmpGroundPt.y = 0.14;
        }
        if (!this.clickMoveTarget) this.clickMoveTarget = new THREE.Vector3();
        this.clickMoveTarget.copy(this.tmpGroundPt);
        this.clickMarkerMesh.position.set(this.tmpGroundPt.x, this.tmpGroundPt.y + 0.02, this.tmpGroundPt.z);
        this.clickMarkerMesh.visible = true;
      }
    }
  }

  private triggerInteractable(obj: THREE.Object3D) {
    const data = obj.userData;
    if (!data?.action) return;

    if (
      this.isVisitorMode &&
      data.action !== "enter_shop" &&
      data.action !== "enter_store_lot" &&
      data.action !== "select_plot" &&
      data.action !== "furniture_slot" &&
      data.action !== "catch_player_thief" &&
      data.action !== "fulfill_fakka" &&
      !(this.thiefModeEnabled && data.action === "open_backroom_storage")
    ) {
      sfx.playPop();
      this.callbacks.onVisitorBlocked?.();
      return;
    }

    if (data.action === "catch_player_thief" && data.thiefSessionId) {
      sfx.playSuccess();
      this.callbacks.onCatchPlayerThief?.(String(data.thiefSessionId));
      return;
    }
    if (data.action === "fulfill_fakka") {
      sfx.playPop();
      this.callbacks.onFulfillFakka?.(String(data.requestId || ""));
      return;
    }
    if (data.action === "steal_sidewalk_box" && data.targetStoreId) {
      sfx.playPop();
      this.callbacks.onStealSidewalkBox?.(String(data.targetStoreId), String(data.boxId || ""));
      return;
    }

    if (data.action === "select_plot" && data.plotId) {
      sfx.playPop();
      this.callbacks.onSelectPlot(data.plotId);
    } else if (data.action === "enter_shop") {
      sfx.playPop();
      this.callbacks.onEnterShop("store_lot_A");
    } else if (data.action === "enter_store_lot" && data.storeId) {
      sfx.playPop();
      this.callbacks.onEnterShop(String(data.storeId));
    } else if (data.action === "toggle_open") {
      sfx.playPop();
      this.callbacks.onToggleShopOpen?.();
    } else if (data.action === "open_pc") {
      sfx.playPop();
      this.callbacks.onOpenMarketPC?.();
    } else if (data.action === "dispose_dumpster") {
      sfx.playPop();
      this.callbacks.onDisposeDumpster?.();
    } else if (data.action === "pickup_box") {
      sfx.playPop();
      if (this.callbacks.onPickupSidewalkBox) {
        this.callbacks.onPickupSidewalkBox(data.boxId);
      } else if (this.pendingDeliveryBoxes > 0) {
        this.pendingDeliveryBoxes -= 1;
        this.street.spawnDeliveryBoxes(this.pendingDeliveryBoxes);
        this.setHoldingBox(true);
      }
    } else if (data.action === "decor_slot" && data.decorId) {
      if (this.buildMode) {
        sfx.playPop();
        this.startDecorPlacement(data.propId, data.decorId, {
          x: Number(data.decorX ?? 0),
          z: Number(data.decorZ ?? -12),
          rot: Number(data.decorRot ?? 0),
        });
      }
    } else if (data.action === "furniture_slot" && data.furnitureId) {
      if (this.buildMode && data.furnitureKind) {
        sfx.playPop();
        const existing = this.currentFurniture.find((f) => f.id === data.furnitureId);
        this.startFurniturePlacement(data.furnitureKind as FurnitureKind, data.furnitureId);
        if (existing) this.placementRot = existing.rot;
        return;
      }
      sfx.playPop();
      if (this.isVisitorMode && this.thiefModeEnabled && data.furnitureKind !== "counter_coral") {
        this.callbacks.onStealShopBox?.(this.activeStoreId, String(data.furnitureId));
        return;
      }
      this.callbacks.onInteractFurniture?.(data.furnitureId, data.furnitureKind);
    } else if (data.action === "open_backroom_storage") {
      sfx.playPop();
      if (this.isVisitorMode && this.thiefModeEnabled) {
        this.callbacks.onStealShopBox?.(this.activeStoreId, "__backroom__");
        return;
      }
      this.callbacks.onInteractFurniture?.("__backroom__", "storage_rack");
    } else if (data.action === "toggle_hand_trolley") {
      sfx.playPop();
      this.callbacks.onToggleHandTrolley?.();
    } else if (data.action === "sim_customer" && data.customerId) {
      if (data.isShoplifter) {
        sfx.playSuccess();
        this.callbacks.onCatchShoplifter?.(data.customerId);
      } else {
        sfx.playPop();
        this.callbacks.onOpenCashier?.(data.customerId);
      }
    } else if (data.action === "interact_shelf") {
      if (this.holdingBox) {
        sfx.playRestock();
        this.callbacks.onRestockFromBox();
      } else {
        sfx.playPop();
      }
    } else if (data.action === "scan_item") {
      if (data.isSimOrder) {
        sfx.playBeep();
        this.market.pulseScannerLaser();
        this.callbacks.onOpenCashier?.(data.customerId);
        return;
      }
      sfx.playBeep();
      const res = this.market.scanCounterItem(data.scanIdx);
      if (res?.readyToPay) {
        setTimeout(() => {
          sfx.playCash();
          this.callbacks.onServeOrder(res.orderId, res.itemId);
        }, 220);
      }
    } else if (data.action === "finish_checkout") {
      if (this.callbacks.onOpenCashier) {
        sfx.playPop();
        this.callbacks.onOpenCashier();
      } else {
        const front = this.market.getFrontOrder();
        if (front) {
          sfx.playCash();
          this.callbacks.onServeOrder(front.orderId, front.itemId);
        }
      }
    } else if (data.action === "clean_spill") {
      this.triggerSpillMopEffect();
      this.callbacks.onCleanSpill();
    } else if (data.action === "toggle_boombox") {
      sfx.playPop();
      this.callbacks.onToggleBoombox?.();
    } else if (data.action === "fix_power") {
      sfx.playSuccess();
      this.callbacks.onFixPower();
    }
  }

  private rebuildMoveCollidersIfNeeded() {
    if (!this.moveCollidersDirty && this.moveCollidersMode === this.mode) return;
    this.moveCollidersDirty = false;
    this.moveCollidersMode = this.mode;
    const list = this.moveColliders;
    list.length = 0;

    const fp = computeStoreBuildingFootprint(this.currentGridSize);
    const bounds = fp.floorBounds;
    if (this.mode === "shop") {
      const lot = this.getActiveLotDef();
      const pushStoreCol = (col: BoxCollider) => {
        const w = transformLocalBoxToWorld(col, lot);
        list.push({ ...w, maxY: col.maxY });
      };
      const wallTop = 4.4;
      const fz = fp.frontWallZ;
      // Back wall split around Walk-In Storage Doorway (x: 3.2..5.0)
      pushStoreCol({ minX: bounds.minX - 0.33, maxX: 3.2, minZ: bounds.minZ - 0.42, maxZ: bounds.minZ - 0.04, maxY: wallTop });
      pushStoreCol({ minX: 5.0, maxX: bounds.maxX + 0.33, minZ: bounds.minZ - 0.42, maxZ: bounds.minZ - 0.04, maxY: wallTop });
      pushStoreCol({ minX: bounds.minX - 0.33, maxX: bounds.minX - 0.01, minZ: bounds.minZ - 0.42, maxZ: fz + 0.16, maxY: wallTop }); // left wall
      pushStoreCol({ minX: bounds.maxX + 0.01, maxX: bounds.maxX + 0.33, minZ: bounds.minZ - 0.42, maxZ: fz + 0.16, maxY: wallTop }); // right wall
      pushStoreCol({ minX: bounds.minX - 0.33, maxX: -1.95, minZ: fz - 0.25, maxZ: fz + 0.18, maxY: wallTop }); // front + door gap
      pushStoreCol({ minX: 1.95, maxX: bounds.maxX + 0.33, minZ: fz - 0.25, maxZ: fz + 0.18, maxY: wallTop });

      // Fixed MarketOS PC desk collider on left wall (always tracks expanded wall)
      pushStoreCol({ minX: bounds.minX + 0.32, maxX: bounds.minX + 1.48, minZ: -13.68, maxZ: -11.92, maxY: 1.5 });

      // Spacious Walk-In Backroom Storage Room bounds + 5 Warehouse Racks (10.6m x 3.8m)
      pushStoreCol({ minX: fp.backroomMinX - 0.18, maxX: fp.backroomMinX + 0.12, minZ: fp.backroomMinZ, maxZ: fp.backroomMaxZ, maxY: wallTop });
      pushStoreCol({ minX: fp.backroomMaxX - 0.12, maxX: fp.backroomMaxX + 0.18, minZ: fp.backroomMinZ, maxZ: fp.backroomMaxZ, maxY: wallTop });
      pushStoreCol({ minX: fp.backroomMinX - 0.18, maxX: fp.backroomMaxX + 0.18, minZ: fp.backroomMinZ - 0.1, maxZ: fp.backroomMinZ + 0.18, maxY: wallTop });
      // 3 rear racks along back wall (-1.2, 1.6, 4.4)
      pushStoreCol({ minX: -2.15, maxX: 5.35, minZ: fp.backroomMinZ + 0.18, maxZ: fp.backroomMinZ + 0.88, maxY: 2.2 });
      // Left & right side racks with wide walkable clearance in between
      pushStoreCol({ minX: fp.backroomMinX + 0.2, maxX: fp.backroomMinX + 0.92, minZ: fp.backroomCenterZ - 0.72, maxZ: fp.backroomCenterZ + 0.92, maxY: 2.2 });
      pushStoreCol({ minX: fp.backroomMaxX - 0.92, maxX: fp.backroomMaxX - 0.2, minZ: fp.backroomCenterZ - 0.72, maxZ: fp.backroomCenterZ + 0.92, maxY: 2.2 });

      for (const b of this.shopObstacles) pushStoreCol({ ...b, maxY: 2.2 });

      // Furniture colliders come from the builder so meshes, rotation and grid
      // tier always match what the player can bump into.
      for (const b of this.market.getFurnitureColliders()) pushStoreCol(b);
    } else {
      for (const b of this.streetObstacles) list.push({ ...b });

      // Standalone Hero supermarket perimeter seen from the street (open doorway at X:-2..2)
      const fz = fp.frontWallZ;
      list.push({ minX: bounds.minX - 0.4, maxX: -2.0, minZ: fz - 0.22, maxZ: fz + 0.22, maxY: 6 });
      list.push({ minX: 2.0, maxX: bounds.maxX + 0.4, minZ: fz - 0.22, maxZ: fz + 0.22, maxY: 6 });
      list.push({ minX: bounds.minX - 0.4, maxX: bounds.minX - 0.12, minZ: bounds.minZ - 0.42, maxZ: fz + 0.18, maxY: 6 });
      list.push({ minX: bounds.maxX + 0.12, maxX: bounds.maxX + 0.4, minZ: bounds.minZ - 0.42, maxZ: fz + 0.18, maxY: 6 });
      list.push({ minX: bounds.minX - 0.4, maxX: bounds.maxX + 0.4, minZ: bounds.minZ - 0.42, maxZ: bounds.minZ - 0.12, maxY: 6 });
    }
  }

  private updateMovement(dt: number, elapsed: number) {
    if (this.menuView !== "none" || this.cinematic.active) return;

    // Top-Down Build Mode: WASD/Arrows pan the architectural camera cleanly over the floor.
    if (this.buildMode && this.mode === "shop") {
      let px = 0;
      let pz = 0;
      if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) pz -= 1;
      if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) pz += 1;
      if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) px += 1;
      if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) px -= 1;
      if (px !== 0 || pz !== 0) {
        const len = Math.hypot(px, pz);
        const speed = 7.5 * dt;
        const c = Math.cos(this.buildOrbitAngle);
        const s = Math.sin(this.buildOrbitAngle);
        this.buildPanX = THREE.MathUtils.clamp(
          this.buildPanX + ((px * c + pz * s) / len) * speed,
          -9,
          9,
        );
        this.buildPanZ = THREE.MathUtils.clamp(
          this.buildPanZ + ((-px * s + pz * c) / len) * speed,
          -20,
          -6,
        );
      }
      return;
    }

    // Derive the horizontal basis from the ACTUAL camera so WASD/joystick
    // always match screen directions in 1st person, 3rd person and iso view.
    const forward = this.tmpForward;
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 1e-5) {
      forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    } else {
      forward.normalize();
    }
    const right = this.tmpRight.set(-forward.z, 0, forward.x);

    let kx = 0;
    let kz = 0;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) kz += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) kz -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) kx += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) kx -= 1;

    const intent = this.moveIntent;
    intent.dirX = right.x * kx + forward.x * kz;
    intent.dirZ = right.z * kx + forward.z * kz;
    let magnitude = Math.min(1, Math.hypot(kx, kz));

    // Blend the analog joystick in; both sources share one normalized vector,
    // so holding keys and the stick together can never exceed full speed.
    const touch = this.touch;
    if (touch) {
      const tm = Math.min(1, touch.magnitude);
      if (tm > 0.02) {
        intent.dirX += right.x * touch.moveX + forward.x * touch.moveY;
        intent.dirZ += right.z * touch.moveX + forward.z * touch.moveY;
        magnitude = Math.max(magnitude, tm);
      }
    }

    let length = Math.hypot(intent.dirX, intent.dirZ);
    let hasInput = length > 1e-4 && magnitude > 0.02;

    if (hasInput && this.clickMoveTarget) {
      this.clickMoveTarget = null;
      this.clickMarkerMesh.visible = false;
    }

    if (!hasInput && this.clickMoveTarget) {
      const dx = this.clickMoveTarget.x - this.playerPos.x;
      const dz = this.clickMoveTarget.z - this.playerPos.z;
      if (Math.hypot(dx, dz) <= 0.35) {
        this.clickMoveTarget = null;
        this.clickMarkerMesh.visible = false;
      } else {
        intent.dirX = dx;
        intent.dirZ = dz;
        length = Math.hypot(dx, dz);
        magnitude = 1;
        hasInput = true;
      }
    }

    if (this.clickMarkerMesh.visible) {
      const pulse = 1 + Math.sin(elapsed * 7) * 0.14;
      this.clickMarkerMesh.scale.set(pulse, pulse, 1);
    }

    if (hasInput && length > 1e-4) {
      intent.dirX /= length;
      intent.dirZ /= length;
      intent.magnitude = magnitude;
    } else {
      intent.dirX = 0;
      intent.dirZ = 0;
      intent.magnitude = 0;
    }

    // Backpedal: in 1st-person mode keep looking straight while walking back;
    // in 3rd-person, let the character turn naturally toward S instead of moonwalking.
    intent.backpedal =
      this.cameraMode === "first" &&
      intent.magnitude > 0.02 &&
      intent.dirX * forward.x + intent.dirZ * forward.z < -0.45;
    intent.sprint =
      this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || Boolean(touch?.sprint);
    if (this.carryActionLockTimer > 0) {
      this.carryActionLockTimer = Math.max(0, this.carryActionLockTimer - dt);
    }
    if (this.cashierViewActive) {
      intent.dirX = 0;
      intent.dirZ = 0;
      intent.magnitude = 0;
    }
    intent.speedScale = this.carryActionLockTimer > 0 ? 0.12 : this.holdingBox && !this.holdingTrolley ? 0.65 : 1;

    this.inputForwardness =
      intent.magnitude > 0.02
        ? intent.dirX * Math.sin(this.playerFacingYaw) + intent.dirZ * Math.cos(this.playerFacingYaw)
        : 0;

    this.rebuildMoveCollidersIfNeeded();
    this.frameColliders.length = 0;
    for (let i = 0; i < this.moveColliders.length; i++) {
      this.frameColliders.push(this.moveColliders[i]);
    }
    if (this.mode === "street") {
      const dyn = this.street.getDynamicVehicleColliders();
      for (let i = 0; i < dyn.length; i++) {
        this.frameColliders.push(dyn[i]);
      }
    }
    this.char.update(dt, intent, this.frameColliders, this.groundAt);
    this.playerFacingYaw = this.char.facingYaw;
    this.isBackpedaling = this.char.backpedaling;

    const speed = this.char.speed;
    const isMoving = this.char.moving;
    const now = performance.now();

    if (isMoving) {
      if (speed > 0.35) {
        this.footstepAcc += dt * (speed / 2.3);
        if (this.footstepAcc >= 1) {
          this.footstepAcc = 0;
          audioManager.playFootstep(this.mode === "shop" ? "tile" : "sidewalk");
        }
      }
      if (this.mode === "shop") {
        // Auto-exit to the street when walking out through the active lot's glass door.
        const lot = this.getActiveLotDef();
        const fpDoor = computeStoreBuildingFootprint(this.currentGridSize);
        const local = worldToStoreLocal(this.playerPos.x, this.playerPos.z, lot);
        if (local.z > fpDoor.frontWallZ + 0.65 && now - this.lastDoorTransitionAt > 1400) {
          this.lastDoorTransitionAt = now;
          this.callbacks.onExitShop?.();
        }
      } else if (now - this.lastDoorTransitionAt > 1400) {
        const fpDoor = computeStoreBuildingFootprint(10);
        const lotA = resolveLotDef("lot_A");
        const localA = worldToStoreLocal(this.playerPos.x, this.playerPos.z, lotA);
        if (
          Math.abs(localA.x) < 1.9 &&
          localA.z < fpDoor.frontWallZ + 0.15 &&
          localA.z > fpDoor.floorBounds.minZ
        ) {
          this.lastDoorTransitionAt = now;
          this.callbacks.onEnterShop("store_lot_A");
        } else {
          for (const st of this.activeCityStores) {
            if (st.lotId === "lot_A") continue;
            const lot = CITY_SUPERMARKET_LOTS.find((l) => l.id === st.lotId);
            if (!lot) continue;
            const localSt = worldToStoreLocal(this.playerPos.x, this.playerPos.z, lot);
            if (
              Math.abs(localSt.x) < 1.85 &&
              localSt.z < fpDoor.frontWallZ + 0.15 &&
              localSt.z > fpDoor.floorBounds.minZ
            ) {
              this.lastDoorTransitionAt = now;
              this.callbacks.onEnterShop(st.storeId);
              break;
            }
          }
        }
      }

      if (
        this.callbacks.onMoveSync &&
        this.moveThrottler.shouldSend(this.playerPos.x, this.playerPos.z, this.playerFacingYaw, this.mode === "street")
      ) {
        const gx = Math.round(this.playerPos.x / 1.4 + 18);
        const gy = Math.round((this.playerPos.z + 4) / 1.4 + 18);
        this.callbacks.onMoveSync(
          gx,
          gy,
          Number(this.playerPos.x.toFixed(2)),
          Number(this.playerPos.z.toFixed(2)),
          Number(this.playerFacingYaw.toFixed(3)),
        );
      }
    }

    // Apply character group position + real skinned animation
    this.playerGroup.position.copy(this.playerPos);
    this.playerModelHolder.rotation.y = this.playerFacingYaw;
    this.playerModelHolder.position.y = 0;
    this.playerModelHolder.rotation.z = 0;

    if (this.playerRig) {
      const tuning = this.mode === "shop" ? SHOP_MOVEMENT : STREET_MOVEMENT;
      this.playerRig.playLocomotion(
        speed,
        tuning.jogSpeed * 1.06,
        this.isBackpedaling,
        tuning.walkSpeed * 1.02,
      );
    }

    if (!isMoving) {
      // Subtle idle breathing pulse on role ring
      const s = 1 + Math.sin(elapsed * 3) * 0.04;
      this.playerRingMesh.scale.set(s, s, 1);
    } else if (intent.sprint && speed > STREET_MOVEMENT.jogSpeed * 0.9) {
      this.playerRingMesh.scale.set(1.08, 1.08, 1);
    } else {
      this.playerRingMesh.scale.set(1, 1, 1);
    }

    // Update proximity prompt as character walks around
    if (!this.isDraggingLook) {
      const near = this.findClosestInteractable();
      if (near && near.userData?.labelAr) {
        this.hoveredInteractable = near;
        this.callbacks.onHoverPrompt(`[E] ${this.formatInteractLabel(near)}`);
      } else if (this.mode === "shop") {
        const lot = this.getActiveLotDef();
        const fpDoor = computeStoreBuildingFootprint(this.currentGridSize);
        const local = worldToStoreLocal(this.playerPos.x, this.playerPos.z, lot);
        if (Math.abs(local.x) < 1.85 && local.z >= fpDoor.frontWallZ - 1.5) {
          this.hoveredInteractable = null;
          this.callbacks.onHoverPrompt("[E] 🚪 اضغط للخروج للشارع");
        } else if (this.hoveredInteractable && !this.pointerLocked) {
          if (!this.hoveredInteractable.parent) {
            this.hoveredInteractable = null;
            this.callbacks.onHoverPrompt("");
          } else {
            this.hoveredInteractable.getWorldPosition(this.tmpVec);
            if (this.tmpVec.distanceTo(this.playerPos) > 10) {
              this.hoveredInteractable = null;
              this.callbacks.onHoverPrompt("");
            }
          }
        } else {
          this.callbacks.onHoverPrompt("");
        }
      } else if (this.hoveredInteractable && !this.pointerLocked) {
        if (!this.hoveredInteractable.parent) {
          this.hoveredInteractable = null;
          this.callbacks.onHoverPrompt("");
        } else {
          // Keep mouse hover if any, else clear when walking away
          this.hoveredInteractable.getWorldPosition(this.tmpVec);
          if (this.tmpVec.distanceTo(this.playerPos) > 10) {
            this.hoveredInteractable = null;
            this.callbacks.onHoverPrompt("");
          }
        }
      }
    }
  }

  private animate = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    this.applyLookInput();
    this.updateCameraRecenter(dt);
    const runningCin = this.cinematic.update(dt, this.camera, this.market);
    this.updateMovement(dt, elapsed);
    if (!runningCin) {
      this.updateCameraTransform(dt);
    }
    if (this.playerBoxArrow) {
      if (!this.holdingBox && this.menuView === "none" && this.street.getNearestBoxWorldPos(this.playerPos, this.tmpVec)) {
        const dx = this.tmpVec.x - this.playerPos.x;
        const dz = this.tmpVec.z - this.playerPos.z;
        if (dx * dx + dz * dz > 1.2) {
          this.playerBoxArrow.visible = true;
          this.playerBoxArrow.rotation.y = Math.atan2(dx, dz);
        } else {
          this.playerBoxArrow.visible = false;
        }
      } else {
        this.playerBoxArrow.visible = false;
      }
    }

    this.sky.update(dt, this.camera.position, this.street.sunLight, this.street.hemiLight);
    this.street.update(
      dt,
      elapsed,
      this.menuView === "none" ? this.playerPos : undefined,
      this.menuView === "none" && this.mode === "street",
    );
    this.market.update(dt, elapsed);

    // Street sidewalk NPCs walking across the expanded city (waiting at red crosswalks)
    const canCrossNS = this.street.canPedestrianCross("ns");
    for (const w of this.streetWalkers) {
      const wx = w.obj.position.x;
      const waitingAtCurb =
        !canCrossNS &&
        ((w.dir > 0 && ((wx >= -22.6 && wx <= -21.2) || (wx >= 12.4 && wx <= 13.8))) ||
          (w.dir < 0 && ((wx >= -13.8 && wx <= -12.4) || (wx >= 21.2 && wx <= 22.6))));
      w.obj.position.y = 0.13;
      if (waitingAtCurb) {
        w.obj.play("idle", 0.25);
        continue;
      }
      w.obj.position.x += w.dir * w.speed * dt;
      if (w.obj.position.x > 62) {
        w.dir = -1;
        w.obj.rotation.y = -Math.PI / 2;
      } else if (w.obj.position.x < -62) {
        w.dir = 1;
        w.obj.rotation.y = Math.PI / 2;
      }
      w.obj.play("walk", 0.2, THREE.MathUtils.clamp(w.speed / 1.4, 0.9, 1.3));
    }

    // Advance every animated character rig in the scene (player, walkers, remotes)
    this.playerRig?.update(dt);
    for (const w of this.streetWalkers) {
      const dx = w.obj.position.x - this.playerPos.x;
      const dz = w.obj.position.z - this.playerPos.z;
      if (dx * dx + dz * dz <= 1444) {
        w.obj.update(dt);
      }
    }
    // Smooth ~90ms buffered remote player interpolation & locomotion animation
    const frameNow = performance.now();
    const yawLerp = 1 - Math.exp(-14 * Math.min(dt, 0.05));
    for (const [sid, grp] of this.remotePlayers.entries()) {
      const rr = grp.userData.rig as CharacterMeshRig | HeroCharacterRig | CharacterRig | undefined;
      const targetPos = grp.userData.targetPos as THREE.Vector3 | undefined;
      if (targetPos) {
        const sampled = this.remoteSyncBuffer.sample(sid, frameNow, {
          x: targetPos.x,
          z: targetPos.z,
          yaw: grp.rotation.y,
        });
        const beforeX = grp.position.x;
        const beforeZ = grp.position.z;
        grp.position.set(sampled.x, 0.04, sampled.z);
        const stepDist = Math.hypot(sampled.x - beforeX, sampled.z - beforeZ);
        const smoothSpeed = dt > 0 ? stepDist / dt : 0;

        let diff = sampled.yaw - grp.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        grp.rotation.y += diff * yawLerp;

        rr?.playLocomotion(smoothSpeed > 0.12 ? Math.min(smoothSpeed, 5.2) : 0, 4.6);
      }
      rr?.update(dt);
    }
    if (this.floatingPlayerEmotes.length > 0) {
      stepFloatingEmotes(this.floatingPlayerEmotes, dt);
    }

    this.shadowUpdateAccum += dt;
    if (this.renderer.shadowMap.enabled && this.shadowUpdateAccum >= 0.25) {
      this.shadowUpdateAccum = 0;
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.hudUpdateAccum += dt;
    if (this.hudUpdateAccum >= 0.085) {
      this.hudUpdateAccum = 0;
      this.callbacks.onHud?.(this.getHudState());
    }

    this.labelUpdateAccum += dt;
    if (this.labelUpdateAccum >= 0.1) {
      this.labelUpdateAccum = 0;
      updateFloatingLabelsForCamera(this.camera);
    }
    this.renderer.render(this.scene, this.camera);
  };

  public getHudState(): HudState {
    const lot = this.getActiveLotDef();
    const isShop = this.mode === "shop";
    const others: Array<{ x: number; z: number }> = [];
    for (const grp of this.remotePlayers.values()) {
      if (isShop) {
        const lp = worldToStoreLocal(grp.position.x, grp.position.z, lot);
        others.push({ x: lp.x, z: lp.z });
      } else {
        others.push({ x: grp.position.x, z: grp.position.z });
      }
    }
    const npcs: Array<{ x: number; z: number }> = [];
    for (const w of this.streetWalkers) npcs.push({ x: w.obj.position.x, z: w.obj.position.z });
    const playerLocal = isShop
      ? worldToStoreLocal(this.playerPos.x, this.playerPos.z, lot)
      : { x: this.playerPos.x, z: this.playerPos.z };
    const rawYaw = this.cameraMode === "first" ? this.yaw : this.playerFacingYaw;
    return {
      mode: this.mode,
      cameraMode: this.cameraMode,
      player: {
        x: playerLocal.x,
        z: playerLocal.z,
        yaw: isShop ? rawYaw - lot.rotY : rawYaw,
      },
      others,
      npcs,
      shopBlueprint: this.mode === "shop" ? this.market.getMinimapBlueprint() : undefined,
    };
  }

  /** Dev helper: lets us inspect real transforms instead of guessing from screenshots. */
  public debugSnapshot() {
    const box = new THREE.Box3().setFromObject(this.playerModelHolder);
    const project = (x: number, y: number, z: number) => {
      const v = new THREE.Vector3(x, y, z).project(this.camera);
      const size = new THREE.Vector2();
      this.renderer.getSize(size);
      return [Math.round((v.x * 0.5 + 0.5) * size.x), Math.round((-v.y * 0.5 + 0.5) * size.y), +v.z.toFixed(3)];
    };
    return {
      mode: this.mode,
      cameraMode: this.cameraMode,
      fov: this.camera.fov,
      camera: this.camera.position.toArray().map((n) => +n.toFixed(2)),
      camArmDist: +this.camArmDist.toFixed(2),
      camBlocked: this.camBlocked,
      camVolumes: this.cameraVolumes.length,
      backpedal: this.isBackpedaling,
      camRot: [this.camera.rotation.x, this.camera.rotation.y, this.camera.rotation.z].map((n) => +n.toFixed(3)),
      player: this.playerPos.toArray().map((n) => +n.toFixed(2)),
      groupPos: this.playerGroup.position.toArray().map((n) => +n.toFixed(2)),
      groupVisible: this.playerGroup.visible,
      holderPos: this.playerModelHolder.position.toArray().map((n) => +n.toFixed(2)),
      holderScale: this.playerModelHolder.scale.toArray().map((n) => +n.toFixed(2)),
      modelMin: box.min.toArray().map((n) => +n.toFixed(2)),
      modelMax: box.max.toArray().map((n) => +n.toFixed(2)),
      children: this.playerModelHolder.children.length,
      screenFeet: project(this.playerPos.x, this.playerPos.y, this.playerPos.z),
      screenHead: project(this.playerPos.x, this.playerPos.y + 1.72, this.playerPos.z),
      screenLabel: project(this.playerGroup.position.x, this.playerGroup.position.y + 2.35, this.playerGroup.position.z),
    };
  }
}

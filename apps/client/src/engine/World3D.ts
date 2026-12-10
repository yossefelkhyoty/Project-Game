import * as THREE from "three";
import type { CustomerOrder, PlotSnapshot, RoleId } from "@mashro3/shared/types";
import { StreetBuilder } from "./StreetBuilder";
import { SupermarketBuilder } from "./SupermarketBuilder";
import { models, type CharacterRig } from "./modelLoader";
import { makeLabelSprite } from "./textures";
import { sfx } from "../audio/sfx";

export interface WorldCallbacks {
  onSelectPlot: (plotId: string) => void;
  onEnterShop: () => void;
  onExitShop?: () => void;
  onServeOrder: (orderId: string, itemId: string) => void;
  onRestockFromBox: () => void;
  onCleanSpill: () => void;
  onFixPower: () => void;
  onHoverPrompt: (promptAr: string) => void;
  onMoveSync?: (gridX: number, gridY: number) => void;
  onHud?: (state: HudState) => void;
}

export interface HudState {
  mode: "street" | "shop";
  cameraMode: "first" | "third";
  player: { x: number; z: number; yaw: number };
  others: Array<{ x: number; z: number }>;
  npcs: Array<{ x: number; z: number }>;
}

interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const ROLE_MODELS: Record<RoleId, string> = {
  manager: "mini-characters_character-male-b.glb",
  marketing: "mini-characters_character-female-a.glb",
  ops: "mini-characters_character-worker.glb",
  finance: "mini-characters_character-male-a.glb",
};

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
  private market: SupermarketBuilder;
  private callbacks: WorldCallbacks;

  public mode: "street" | "shop" = "street";
  public cameraMode: "third" | "first" = "third";
  public holdingBox = false;
  private pendingDeliveryBoxes = 0;

  // Player Avatar & Third-Person Physics
  private playerGroup = new THREE.Group();
  private playerModelHolder = new THREE.Group();
  private playerRig: CharacterRig | null = null;
  private playerRingMesh!: THREE.Mesh;
  private playerLabel!: THREE.Sprite;
  private playerPos = new THREE.Vector3(0, 0.04, 1.5);
  private playerFacingYaw = Math.PI;
  private currentRole: RoleId = "manager";
  private lastDoorTransitionAt = 0;
  private lastMoveSyncAt = 0;
  private streetCamDist = 6.2;
  private shopCamDist = 4.1;
  private camInitialized = false;

  // Colliders inside Supermarket (counter & aisles)
  private shopObstacles: BoxCollider[] = [
    { minX: -5.9, maxX: -2.5, minZ: -9.9, maxZ: -8.5 }, // Checkout counter
    { minX: 0.9, maxX: 2.7, minZ: -13.1, maxZ: -11.3 }, // Shelf 1
    { minX: 0.9, maxX: 2.7, minZ: -15.7, maxZ: -13.9 }, // Shelf 2
    { minX: 4.1, maxX: 5.7, minZ: -15.9, maxZ: -8.6 },  // Right displays
    { minX: -4.2, maxX: 1.2, minZ: -17.6, maxZ: -16.1 }, // Back freezers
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
  private streetWalkers: Array<{ obj: CharacterRig; dir: number; speed: number }> = [];

  constructor(container: HTMLElement, callbacks: WorldCallbacks) {
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcfe9f7);
    this.scene.fog = new THREE.FogExp2(0xe9dec9, 0.0095);

    this.camera = new THREE.PerspectiveCamera(
      60,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.1,
      160,
    );
    this.scene.add(this.camera);

    this.street = new StreetBuilder(this.scene);
    this.market = new SupermarketBuilder(this.scene);

    this.initPlayerAvatar();
    this.setMode("street");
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

    // Immediate crisp stylized fallback mesh while the GLB loads
    const fallback = new THREE.Group();
    const torso = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.22, 0.5, 6, 12),
      new THREE.MeshStandardMaterial({ color: ROLE_COLORS[this.currentRole], roughness: 0.5 }),
    );
    torso.position.y = 0.82;
    torso.castShadow = true;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xe3a87d, roughness: 0.6 }),
    );
    head.position.y = 1.45;
    head.castShadow = true;
    fallback.add(torso, head);
    this.playerModelHolder.add(fallback);

    // "أنت" billboard so the player always knows which character is theirs.
    this.playerLabel = makeLabelSprite("أنت", "#1F4B4F", "#E8B04B", 1.5);
    this.playerLabel.position.set(0, 2.25, 0);

    this.playerGroup.add(shadow, this.playerRingMesh, this.playerModelHolder, this.playerLabel);
    this.scene.add(this.playerGroup);

    // Attach held cardboard box to character's hands
    this.market.attachHeldBox(this.playerModelHolder, new THREE.Vector3(0, 0.85, 0.45));

    this.setPlayerRole(this.currentRole);
  }

  public setPlayerRole(role: RoleId) {
    this.currentRole = role;
    if (this.playerRingMesh) {
      (this.playerRingMesh.material as THREE.MeshBasicMaterial).color.setHex(ROLE_COLORS[role]);
    }
    const file = ROLE_MODELS[role] || ROLE_MODELS.manager;
    this.playerModelHolder.clear();
    this.playerRig = null;
    models.spawnCharacter(this.playerModelHolder, file, { height: 1.72 }).then((rig) => {
      if (!rig) return;
      this.playerRig = rig;
      rig.play("idle", 0);
      // Re-attach held cardboard box after rebuilding the character
      this.market.attachHeldBox(this.playerModelHolder, new THREE.Vector3(0, 0.86, 0.44));
      this.market.setHoldingBox(this.holdingBox);
    });
  }

  private spawnStreetWalkers() {
    const walkerDefs = [
      { file: "mini-characters_character-male-a.glb", x: -18, z: -4.2, dir: 1, speed: 1.5 },
      { file: "mini-characters_character-female-a.glb", x: 14, z: -4.6, dir: -1, speed: 1.3 },
      { file: "mini-characters_character-male-b.glb", x: -10, z: 7.4, dir: 1, speed: 1.4 },
      { file: "mini-characters_character-female-b.glb", x: 19, z: 7.2, dir: -1, speed: 1.6 },
    ];
    for (const w of walkerDefs) {
      models.spawnCharacter(this.scene, w.file, {
        x: w.x,
        y: 0.04,
        z: w.z,
        rotY: w.dir > 0 ? Math.PI / 2 : -Math.PI / 2,
        height: 1.72,
      }).then((rig) => {
        if (!rig) return;
        const tag = makeLabelSprite("جار", "#1F4B4F", "#F2E4CB", 1.3);
        tag.position.set(0, 2.25, 0);
        rig.add(tag);
        this.streetWalkers.push({ obj: rig, dir: w.dir, speed: w.speed });
      });
    }
  }

  public setMode(mode: "street" | "shop") {
    this.mode = mode;
    this.lastDoorTransitionAt = performance.now();
    if (mode === "street") {
      this.playerPos.set(0, 0.04, -4.0);
      this.playerFacingYaw = Math.PI; // Face the shop
      this.yaw = 0; // Camera sits in the street, looking at the shop
      this.pitch = -0.22;
      this.setHoldingBox(false);
    } else {
      this.playerPos.set(0, 0.04, -7.8);
      this.playerFacingYaw = Math.PI;
      this.yaw = 0.15;
      this.pitch = -0.22;
    }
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
    this.playerPos.set(-4.2, 0.04, -10.5);
    this.playerFacingYaw = 0;
    this.yaw = Math.PI; // Camera looks over shoulder toward counter belt & customer!
    this.pitch = -0.3;
    this.updateCameraTransform(0, true);
  }

  public focusShelves() {
    this.mode = "shop";
    this.playerPos.set(-0.2, 0.04, -12.0);
    this.playerFacingYaw = Math.PI / 2;
    this.yaw = -Math.PI / 2;
    this.pitch = -0.2;
    this.updateCameraTransform(0, true);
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

  public setHoldingBox(holding: boolean) {
    this.holdingBox = holding;
    this.market.setHoldingBox(holding);
  }

  public syncStreetPlots(plots: Record<string, PlotSnapshot>, myGroupId?: string) {
    this.street.syncPlots(plots, myGroupId);
  }

  public getMapRects() {
    return this.street.getMapRects();
  }

  public syncMarketState(opts: {
    stock: number;
    cleanliness: number;
    cameraInstalled: boolean;
    powerOutage: boolean;
    orders: CustomerOrder[];
  }) {
    this.market.syncState(opts);
  }

  public syncRemotePlayers(players: Array<{ sessionId: string; name: string; x: number; y: number }>, selfId?: string) {
    const seen = new Set<string>();
    for (const p of players) {
      if (p.sessionId === selfId) continue;
      seen.add(p.sessionId);
      let grp = this.remotePlayers.get(p.sessionId);
      if (!grp) {
        grp = new THREE.Group();
        grp.position.set(0, 0.04, 0);
        models.spawnCharacter(grp, "mini-characters_character-worker.glb", { height: 1.72 }).then((rig) => {
          if (rig && grp) grp.userData.rig = rig;
        });
        const tag = makeLabelSprite(p.name.slice(0, 10), "#7FBFB0", "#0F2E30", 1.7);
        tag.position.set(0, 2.35, 0);
        grp.add(tag);
        this.scene.add(grp);
        this.remotePlayers.set(p.sessionId, grp);
      }
      const targetPos = new THREE.Vector3((p.x - 18) * 1.4, 0.04, (p.y - 18) * 1.4 - 4);
      const prevTarget = grp.userData.targetPos as THREE.Vector3 | undefined;
      const movedDist = prevTarget ? targetPos.distanceTo(prevTarget) : 0;
      grp.userData.targetPos = targetPos.clone();

      const rig = grp.userData.rig as CharacterRig | undefined;
      rig?.playLocomotion(movedDist > 0.03 ? 3.2 : 0, 4.6);

      if (movedDist > 0.03 && prevTarget) {
        const dir = targetPos.clone().sub(prevTarget);
        grp.rotation.y = Math.atan2(dir.x, dir.z);
      }

      grp.position.lerp(targetPos, 0.35);
    }
    for (const [id, grp] of this.remotePlayers.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(grp);
        this.remotePlayers.delete(id);
      }
    }
  }

  private bindInputs() {
    const dom = this.renderer.domElement;

    window.addEventListener("resize", () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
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
      if (e.code === "KeyE") {
        this.interactNearestOrRaycast();
      }
      if (e.code === "KeyV") {
        this.toggleCameraMode();
        sfx.playPop();
      }
    });

    window.addEventListener("keyup", (e) => this.keys.delete(e.code));

    document.addEventListener("pointerlockchange", () => {
      this.pointerLocked = document.pointerLockElement === dom;
    });

    dom.addEventListener("mousedown", (e) => {
      this.isDraggingLook = true;
      this.dragMoved = 0;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    });

    window.addEventListener("mousemove", (e) => {
      if (this.pointerLocked) {
        this.yaw -= e.movementX * 0.0024;
        this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.0024, -0.85, 0.28);
        this.updateHoverPrompt(0, 0);
        return;
      }

      if (this.isDraggingLook) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.dragMoved += Math.abs(dx) + Math.abs(dy);
        this.yaw -= dx * 0.004;
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0034, -0.85, 0.28);
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      } else {
        const ndcX = (e.clientX / window.innerWidth) * 2 - 1;
        const ndcY = -(e.clientY / window.innerHeight) * 2 + 1;
        this.updateHoverPrompt(ndcX, ndcY);
      }
    });

    window.addEventListener("mouseup", (e) => {
      if (!this.isDraggingLook) return;
      this.isDraggingLook = false;
      if (this.dragMoved < 8) {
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
        if (this.cameraMode === "third") {
          if (this.mode === "street") {
            this.streetCamDist = THREE.MathUtils.clamp(this.streetCamDist + e.deltaY * 0.004, 3.2, 12.0);
          } else {
            this.shopCamDist = THREE.MathUtils.clamp(this.shopCamDist + e.deltaY * 0.003, 2.6, 6.0);
          }
        }
      },
      { passive: true },
    );
  }

  private updateCameraTransform(dt = 0, immediate = false) {
    this.playerGroup.visible = this.cameraMode === "third";
    this.playerLabel.visible = this.cameraMode === "third";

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
    const shoulder = this.mode === "shop" ? 0.32 : 0.18;
    const target = new THREE.Vector3(this.playerPos.x, this.playerPos.y + 1.05, this.playerPos.z);

    const cp = Math.cos(this.pitch);
    const dir = new THREE.Vector3(
      Math.sin(this.yaw) * cp,
      -Math.sin(this.pitch),
      Math.cos(this.yaw) * cp,
    );
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const desired = target
      .clone()
      .addScaledVector(dir, dist)
      .addScaledVector(right, shoulder);
    desired.y = Math.max(0.6, desired.y);

    if (this.mode === "shop") {
      desired.z = THREE.MathUtils.clamp(desired.z, -17.7, -4.9);
      desired.x = THREE.MathUtils.clamp(desired.x, -6.6, 6.6);
    }

    if (immediate || !this.camInitialized) {
      this.camera.position.copy(desired);
      this.camInitialized = true;
    } else {
      const k = 1 - Math.exp(-dt * 16);
      this.camera.position.lerp(desired, k);
    }

    const look = target.clone().addScaledVector(right, shoulder * 0.3);
    this.camera.lookAt(look);
  }

  private getActiveInteractables(): THREE.Object3D[] {
    return [...this.street.interactables, ...this.market.interactables];
  }

  private findClosestInteractable(): THREE.Object3D | null {
    const worldPos = new THREE.Vector3();
    let best: THREE.Object3D | null = null;
    let bestDist = 2.9;

    for (const obj of this.getActiveInteractables()) {
      if (!obj.visible && (obj.userData?.action === "clean_spill")) continue;
      obj.getWorldPosition(worldPos);
      const d = worldPos.distanceTo(this.playerPos);
      if (d < bestDist) {
        bestDist = d;
        best = obj;
      }
    }
    return best;
  }

  private updateHoverPrompt(ndcX: number, ndcY: number) {
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(this.getActiveInteractables(), false);
    const hit = hits.find((h) => h.distance < 38);
    if (hit?.object?.userData?.labelAr) {
      this.hoveredInteractable = hit.object;
      this.callbacks.onHoverPrompt(hit.object.userData.labelAr);
      return;
    }

    const near = this.findClosestInteractable();
    this.hoveredInteractable = near;
    this.callbacks.onHoverPrompt(near?.userData?.labelAr ? `[E] ${near.userData.labelAr}` : "");
  }

  private interactNearestOrRaycast() {
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const hits = this.raycaster.intersectObjects(this.getActiveInteractables(), false);
    const hit = hits.find((h) => h.distance < 8);
    if (hit?.object) {
      this.triggerInteractable(hit.object);
      return;
    }
    const near = this.hoveredInteractable || this.findClosestInteractable();
    if (near) {
      this.triggerInteractable(near);
    }
  }

  private performRaycastClick(ndcX: number, ndcY: number) {
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(this.getActiveInteractables(), false);
    const hit = hits[0];
    if (!hit || hit.distance > 42) return;
    this.triggerInteractable(hit.object);
  }

  private triggerInteractable(obj: THREE.Object3D) {
    const data = obj.userData;
    if (!data?.action) return;

    if (data.action === "select_plot" && data.plotId) {
      sfx.playPop();
      this.callbacks.onSelectPlot(data.plotId);
    } else if (data.action === "enter_shop") {
      sfx.playPop();
      this.callbacks.onEnterShop();
    } else if (data.action === "pickup_box") {
      if (this.pendingDeliveryBoxes > 0) {
        this.pendingDeliveryBoxes -= 1;
        this.street.spawnDeliveryBoxes(this.pendingDeliveryBoxes);
        this.setHoldingBox(true);
        sfx.playPop();
      }
    } else if (data.action === "interact_shelf") {
      if (this.holdingBox) {
        this.setHoldingBox(false);
        sfx.playRestock();
        this.callbacks.onRestockFromBox();
      } else {
        sfx.playPop();
      }
    } else if (data.action === "scan_item") {
      sfx.playBeep();
      const res = this.market.scanCounterItem(data.scanIdx);
      if (res?.readyToPay) {
        setTimeout(() => {
          sfx.playCash();
          this.callbacks.onServeOrder(res.orderId, res.itemId);
        }, 220);
      }
    } else if (data.action === "finish_checkout") {
      const front = this.market.getFrontOrder();
      if (front) {
        sfx.playCash();
        this.callbacks.onServeOrder(front.orderId, front.itemId);
      }
    } else if (data.action === "clean_spill") {
      sfx.playSuccess();
      this.callbacks.onCleanSpill();
    } else if (data.action === "fix_power") {
      sfx.playSuccess();
      this.callbacks.onFixPower();
    }
  }

  private resolveShopCollisions(pos: THREE.Vector3) {
    const r = 0.36;
    for (const box of this.shopObstacles) {
      if (pos.x + r > box.minX && pos.x - r < box.maxX && pos.z + r > box.minZ && pos.z - r < box.maxZ) {
        const dLeft = Math.abs(pos.x + r - box.minX);
        const dRight = Math.abs(box.maxX - (pos.x - r));
        const dTop = Math.abs(pos.z + r - box.minZ);
        const dBot = Math.abs(box.maxZ - (pos.z - r));
        const minD = Math.min(dLeft, dRight, dTop, dBot);
        if (minD === dLeft) pos.x = box.minX - r;
        else if (minD === dRight) pos.x = box.maxX + r;
        else if (minD === dTop) pos.z = box.minZ - r;
        else pos.z = box.maxZ + r;
      }
    }
  }

  private updateMovement(dt: number, elapsed: number) {
    const baseSpeed = this.mode === "shop" ? 4.4 : 6.4;
    const isRunning = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
    const speed = isRunning ? baseSpeed * 1.55 : baseSpeed;
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const move = new THREE.Vector3();

    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) move.add(forward);
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) move.sub(forward);
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) move.add(right);
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) move.sub(right);

    const isMoving = move.lengthSq() > 0;
    if (isMoving) {
      move.normalize().multiplyScalar(speed * dt);
      this.playerPos.add(move);

      // Rotate character smoothly toward movement direction
      const targetAngle = Math.atan2(move.x, move.z);
      let diff = targetAngle - this.playerFacingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerFacingYaw += diff * Math.min(1, dt * 12);

      const now = performance.now();
      if (this.mode === "shop") {
        this.playerPos.x = THREE.MathUtils.clamp(this.playerPos.x, -6.4, 6.4);
        // Allow walking out through front doorway (|x| < 2.1)
        const maxZ = Math.abs(this.playerPos.x) < 2.1 ? -4.5 : -6.6;
        this.playerPos.z = THREE.MathUtils.clamp(this.playerPos.z, -17.3, maxZ);
        this.resolveShopCollisions(this.playerPos);

        // Auto-exit to Street when walking out the glass door
        if (this.playerPos.z > -5.3 && now - this.lastDoorTransitionAt > 1400) {
          this.lastDoorTransitionAt = now;
          this.callbacks.onExitShop?.();
        }
      } else {
        this.playerPos.x = THREE.MathUtils.clamp(this.playerPos.x, -34, 34);
        this.playerPos.z = THREE.MathUtils.clamp(this.playerPos.z, -20, 22);

        // Keep outside hero building walls unless entering through the glass door (|x| < 2.0)
        if (
          this.playerPos.x > -7.3 &&
          this.playerPos.x < 7.3 &&
          this.playerPos.z < -5.8 &&
          this.playerPos.z > -18.5
        ) {
          if (Math.abs(this.playerPos.x) < 2.0 && now - this.lastDoorTransitionAt > 1400) {
            this.lastDoorTransitionAt = now;
            this.callbacks.onEnterShop();
          } else {
            this.playerPos.z = -5.8;
          }
        }
      }

      // Sync grid coords to Colyseus StreetRoom
      if (this.callbacks.onMoveSync && now - this.lastMoveSyncAt > 180) {
        this.lastMoveSyncAt = now;
        const gx = Math.round(this.playerPos.x / 1.4 + 18);
        const gy = Math.round((this.playerPos.z + 4) / 1.4 + 18);
        this.callbacks.onMoveSync(gx, gy);
      }
    }

    // Apply character group position + real skinned animation
    this.playerGroup.position.copy(this.playerPos);
    this.playerModelHolder.rotation.y = this.playerFacingYaw;
    this.playerModelHolder.position.y = 0;
    this.playerModelHolder.rotation.z = 0;

    if (this.playerRig) {
      this.playerRig.playLocomotion(isMoving ? speed : 0, baseSpeed * 1.4);
    }

    if (!isMoving) {
      // Subtle idle breathing pulse on role ring
      const s = 1 + Math.sin(elapsed * 3) * 0.04;
      this.playerRingMesh.scale.set(s, s, 1);
    } else if (isRunning) {
      this.playerRingMesh.scale.set(1.08, 1.08, 1);
    } else {
      this.playerRingMesh.scale.set(1, 1, 1);
    }

    // Update proximity prompt as character walks around
    if (!this.isDraggingLook) {
      const near = this.findClosestInteractable();
      if (near && near.userData?.labelAr) {
        this.hoveredInteractable = near;
        this.callbacks.onHoverPrompt(`[E] ${near.userData.labelAr}`);
      } else if (this.hoveredInteractable && !this.pointerLocked) {
        // Keep mouse hover if any, else clear when walking away
        const wp = new THREE.Vector3();
        this.hoveredInteractable.getWorldPosition(wp);
        if (wp.distanceTo(this.playerPos) > 10) {
          this.hoveredInteractable = null;
          this.callbacks.onHoverPrompt("");
        }
      }
    }
  }

  private animate = () => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    this.updateMovement(dt, elapsed);
    this.updateCameraTransform(dt);
    this.street.update(dt, elapsed);
    this.market.update(dt, elapsed);

    // Street sidewalk NPCs walking
    for (const w of this.streetWalkers) {
      w.obj.position.x += w.dir * w.speed * dt;
      w.obj.position.y = 0.04;
      if (w.obj.position.x > 30) {
        w.dir = -1;
        w.obj.rotation.y = -Math.PI / 2;
      } else if (w.obj.position.x < -30) {
        w.dir = 1;
        w.obj.rotation.y = Math.PI / 2;
      }
      w.obj.play("walk", 0.2, THREE.MathUtils.clamp(w.speed / 1.4, 0.9, 1.3));
    }

    // Advance every animated character rig in the scene (player, NPCs, remotes)
    this.scene.traverse((o) => {
      const rig = o as CharacterRig;
      if (rig.mixer) rig.update(dt);
    });

    this.callbacks.onHud?.(this.getHudState());
    this.renderer.render(this.scene, this.camera);
  };

  public getHudState(): HudState {
    const others: Array<{ x: number; z: number }> = [];
    for (const grp of this.remotePlayers.values()) {
      others.push({ x: grp.position.x, z: grp.position.z });
    }
    const npcs: Array<{ x: number; z: number }> = [];
    for (const w of this.streetWalkers) npcs.push({ x: w.obj.position.x, z: w.obj.position.z });
    return {
      mode: this.mode,
      cameraMode: this.cameraMode,
      player: {
        x: this.playerPos.x,
        z: this.playerPos.z,
        yaw: this.cameraMode === "first" ? this.yaw : this.playerFacingYaw,
      },
      others,
      npcs,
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

import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import { HeroCharacterRig } from "./HeroCharacter";
import { resolveSkinDef, type CharacterSkinModelDef, type PlayableSkinKey } from "./SkinRegistry";

export type ClipState = "Idle" | "Walk" | "CarryBox" | "PushTrolley";

export interface CharacterVisualVariation {
  clothingTintHex?: number;
  tintStrength?: number;
  heightScale?: number;
}

const NON_TINTABLE_PART_RE = /skin|head|face|hair|curl|eye|brow|lash|beard|mustache|stubble|mouth|teeth|lip|nose|ear|glass|rim|frame|hand|arm|neck/i;
const CLOTHING_PART_RE = /shirt|jacket|hoodie|overshirt|coat|polo|tee|vest|apron|pant|trouser|jean|chino|short|shoe|boot|sneaker|cap|beanie|hat|belt|tie|collar|suspender|cloth|outfit/i;

interface CachedCharacterGlb {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  normalizedScale: number;
  centerOffset: THREE.Vector3;
  normalizedHeight: number;
}

/**
 * Shared Three.js GLTF character cache & factory supporting Draco, Meshopt,
 * material sharing (for 60fps multi-instance rendering), and clay PBR tuning.
 */
export class CharacterMeshFactory {
  private static instance: CharacterMeshFactory | null = null;
  private loader: GLTFLoader;
  private templateCache = new Map<string, Promise<CachedCharacterGlb | null>>();

  private constructor() {
    this.loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.7/");
    this.loader.setDRACOLoader(draco);
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  public static getInstance(): CharacterMeshFactory {
    if (!CharacterMeshFactory.instance) {
      CharacterMeshFactory.instance = new CharacterMeshFactory();
    }
    return CharacterMeshFactory.instance;
  }

  public loadSkinTemplate(def: CharacterSkinModelDef): Promise<CachedCharacterGlb | null> {
    if (!def.glbUrl) return Promise.resolve(null);
    const cacheKey = `${def.glbUrl}@${def.targetHeight.toFixed(2)}`;
    const existing = this.templateCache.get(cacheKey);
    if (existing) return existing;

    const promise = (async (): Promise<CachedCharacterGlb | null> => {
      try {
        const resp = await fetch(def.glbUrl!);
        if (!resp.ok) return null;
        const ctype = resp.headers.get("content-type") ?? "";
        if (ctype.includes("text/html")) return null;
        const buf = await resp.arrayBuffer();
        if (buf.byteLength < 12 || new DataView(buf, 0, 4).getUint32(0, true) !== 0x46546c67) {
          return null;
        }

        const gltf = await new Promise<GLTF>((resolve, reject) => {
          this.loader.parse(buf, def.glbUrl!.slice(0, def.glbUrl!.lastIndexOf("/") + 1), resolve, reject);
        });

        gltf.scene.updateMatrixWorld(true);
        const rawBox = new THREE.Box3().setFromObject(gltf.scene);
        if (rawBox.isEmpty()) return null;

        // Share tuned PBR clay materials across all cloned character instances
        const sharedMaterials = new Map<THREE.Material, THREE.Material>();
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.receiveShadow = true;

          const tuneMat = (orig: THREE.Material): THREE.Material => {
            const cached = sharedMaterials.get(orig);
            if (cached) return cached;
            const std = orig.clone() as THREE.MeshStandardMaterial;
            if (std.map) {
              std.map.colorSpace = THREE.SRGBColorSpace;
              std.map.needsUpdate = true;
            }
            if (std.emissiveMap) {
              std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
              std.emissiveMap.needsUpdate = true;
            }
            if (typeof std.roughness === "number") std.roughness = 0.68;
            if (typeof std.metalness === "number") std.metalness = Math.min(std.metalness, 0.08);
            std.envMapIntensity = 0.85;
            sharedMaterials.set(orig, std);
            return std;
          };

          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map(tuneMat);
          } else if (mesh.material) {
            mesh.material = tuneMat(mesh.material);
          }
        });

        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        rawBox.getSize(size);
        rawBox.getCenter(center);

        const normalizedScale = def.targetHeight / Math.max(0.01, size.y);
        const centerOffset = new THREE.Vector3(
          -center.x * normalizedScale,
          -rawBox.min.y * normalizedScale,
          -center.z * normalizedScale,
        );

        return {
          scene: gltf.scene,
          animations: gltf.animations ?? [],
          normalizedScale,
          centerOffset,
          normalizedHeight: size.y * normalizedScale,
        };
      } catch (err) {
        console.warn(`[CharacterMeshFactory] Failed to load "${def.glbUrl}", falling back to HeroCharacterRig:`, err);
        return null;
      }
    })();

    this.templateCache.set(cacheKey, promise);
    return promise;
  }
}

/**
 * Playable & NPC character rig controller backed by sculpted `.GLB` models
 * registered in `SkinRegistry.ts` with seamless `HeroCharacterRig` fallback.
 *
 * Keeps its internal `AnimationMixer` private so `World3D.animate()` does not
 * double-tick `.mixer` when traversing the scene.
 */
export class CharacterMeshRig extends THREE.Group {
  public readonly skinDef: CharacterSkinModelDef;
  private fallbackRig: HeroCharacterRig | null = null;
  private motionRoot = new THREE.Group();
  private internalMixer: THREE.AnimationMixer | null = null;
  private actions = new Map<ClipState, THREE.AnimationAction>();
  private currentClip: ClipState | null = null;
  private stowableMeshes: THREE.Object3D[] = [];

  private isMoving = false;
  private holdingBox = false;
  private holdingBag = false;
  private pushingTrolley = false;
  private animSpeed = 1;
  private animPhase = 0;
  private isRiggedGlb = false;
  private hasGlb = false;
  private nameTagY = 2.08;
  private disposed = false;
  private readonly variation?: CharacterVisualVariation;
  private readonly heightScale: number;

  private readonly tmpRootWorld = new THREE.Vector3();

  constructor(
    skinOrPreset: PlayableSkinKey | string,
    onReady?: (rig: CharacterMeshRig) => void,
    variation?: CharacterVisualVariation,
  ) {
    super();
    this.variation = variation;
    this.heightScale = variation?.heightScale ?? 1;
    this.skinDef = resolveSkinDef(skinOrPreset);
    const fallbackTop = (this.skinDef.fallbackPreset === "director" ? 1.80 : 1.75) * this.heightScale;
    this.nameTagY = fallbackTop + 0.42;
    this.motionRoot.scale.setScalar(this.heightScale);
    this.add(this.motionRoot);

    // Mount fallback immediately so characters appear cleanly with zero pop-in gap
    const fallback = new HeroCharacterRig(this.skinDef.fallbackPreset);
    this.fallbackRig = fallback;
    this.motionRoot.add(fallback);

    if (this.skinDef.glbUrl) {
      void CharacterMeshFactory.getInstance()
        .loadSkinTemplate(this.skinDef)
        .then((tpl) => {
          if (!tpl || this.disposed) return;
          this.mountGlbTemplate(tpl);
          onReady?.(this);
        });
    }
  }

  private mountGlbTemplate(tpl: CachedCharacterGlb): void {
    const cloned = cloneSkeleton(tpl.scene) as THREE.Group;
    const pivotWrap = new THREE.Group();
    cloned.scale.setScalar(tpl.normalizedScale);
    cloned.position.copy(tpl.centerOffset);
    pivotWrap.add(cloned);
    if (this.skinDef.facingOffsetY) {
      pivotWrap.rotation.y = this.skinDef.facingOffsetY;
    }

    // Locate stowable props (`clipboard`, etc.) and apply optional subtle clothing tints
    const propSet = new Set(this.skinDef.stowablePropNames.map((n) => n.toLowerCase()));
    this.stowableMeshes = [];
    const tintHex = this.variation?.clothingTintHex;
    const tintStrength = THREE.MathUtils.clamp(this.variation?.tintStrength ?? 0.24, 0, 0.45);
    const tintColor = tintHex !== undefined ? new THREE.Color(tintHex) : null;

    cloned.traverse((obj) => {
      const low = obj.name.toLowerCase();
      if (propSet.has(low) || [...propSet].some((p) => low.includes(p))) {
        this.stowableMeshes.push(obj);
      }
      if (tintColor && (obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const applySafeTint = (mat: THREE.Material): THREE.Material => {
          const matLabel = `${low} ${(mat.name || "").toLowerCase()}`;
          if (NON_TINTABLE_PART_RE.test(matLabel) || !CLOTHING_PART_RE.test(matLabel)) {
            return mat;
          }
          const clonedMat = mat.clone() as THREE.MeshStandardMaterial;
          if (clonedMat.color) {
            clonedMat.color.lerp(tintColor, tintStrength);
          }
          return clonedMat;
        };
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map(applySafeTint);
        } else if (mesh.material) {
          mesh.material = applySafeTint(mesh.material);
        }
      }
    });

    if (this.fallbackRig) {
      this.motionRoot.remove(this.fallbackRig);
      this.fallbackRig = null;
    }

    this.motionRoot.add(pivotWrap);
    this.hasGlb = true;
    this.updateMatrixWorld(true);
    this.recomputeNameTagY(pivotWrap, tpl.normalizedHeight * this.heightScale);

    if (tpl.animations.length > 0) {
      this.isRiggedGlb = true;
      this.internalMixer = new THREE.AnimationMixer(cloned);
      const findClip = (re: RegExp) => tpl.animations.find((c) => re.test(c.name));
      const idleClip = findClip(/^idle$/i) ?? findClip(/idle|stand/i) ?? tpl.animations[0];
      const walkClip = findClip(/^walk$/i) ?? findClip(/walk|jog|run|move/i) ?? idleClip;
      const carryClip = findClip(/carrybox|carry/i) ?? walkClip;
      const trolleyClip = findClip(/pushtrolley|trolley|push/i) ?? carryClip;

      this.actions.set("Idle", this.internalMixer.clipAction(idleClip));
      this.actions.set("Walk", this.internalMixer.clipAction(walkClip));
      this.actions.set("CarryBox", this.internalMixer.clipAction(carryClip));
      this.actions.set("PushTrolley", this.internalMixer.clipAction(trolleyClip));

      this.syncAnimationState(0);
    }

    this.syncStowableProps();
  }

  private recomputeNameTagY(modelRoot: THREE.Object3D, fallbackHeight: number): void {
    const box = new THREE.Box3().setFromObject(modelRoot);
    this.getWorldPosition(this.tmpRootWorld);
    const localMaxY = box.isEmpty() ? 0 : box.max.y - this.tmpRootWorld.y;
    const headTopY = Math.max(fallbackHeight, Number.isFinite(localMaxY) ? localMaxY : 0);
    this.nameTagY = headTopY + 0.42;
  }

  private syncStowableProps(): void {
    const showProps = !this.holdingBox && !this.pushingTrolley;
    for (const m of this.stowableMeshes) {
      m.visible = showProps;
    }
  }

  public getNameTagY(): number {
    return this.nameTagY;
  }

  public setHoldingBox(holding: boolean): void {
    this.holdingBox = holding;
    this.fallbackRig?.setHoldingBox(holding);
    this.syncStowableProps();
    if (this.isRiggedGlb) {
      this.syncAnimationState(0.15);
    }
  }

  public setHoldingBag(carrying: boolean): void {
    if (this.holdingBag === carrying) return;
    this.holdingBag = carrying;
    this.fallbackRig?.setHoldingBox(carrying);
    if (this.isRiggedGlb) {
      this.syncAnimationState(0.15);
    }
  }

  public setPushingTrolley(pushing: boolean): void {
    this.pushingTrolley = pushing;
    this.syncStowableProps();
    if (this.isRiggedGlb) {
      this.syncAnimationState(0.15);
    }
  }

  public play(clipName: string, fade = 0.15, timeScale = 1): void {
    const low = clipName.toLowerCase();
    this.isMoving = low === "walk" || low === "jog" || low === "sprint";
    this.animSpeed = timeScale;

    if (this.fallbackRig) {
      this.fallbackRig.play(clipName, fade, timeScale);
      return;
    }
    if (this.isRiggedGlb) {
      this.syncAnimationState(fade);
    }
  }

  public playLocomotion(
    speed: number,
    runThreshold = 4.6,
    backpedal = false,
    walkThreshold = runThreshold * 0.55,
  ): void {
    if (speed < 0.22) {
      this.play("idle", 0.18, 1);
    } else if (backpedal) {
      this.play("walk", 0.15, -THREE.MathUtils.clamp(speed / 3.4, 0.8, 1.35));
    } else if (speed >= runThreshold) {
      this.play("sprint", 0.15, THREE.MathUtils.clamp(speed / 7.5, 0.9, 1.4));
    } else if (speed >= walkThreshold * 1.35) {
      this.play("jog", 0.15, THREE.MathUtils.clamp(speed / (walkThreshold * 1.65), 0.88, 1.3));
    } else {
      this.play("walk", 0.15, THREE.MathUtils.clamp(speed / (walkThreshold * 1.25), 0.82, 1.15));
    }
  }

  private resolveDesiredClip(): ClipState {
    if (this.pushingTrolley) return "PushTrolley";
    if (this.holdingBox || this.holdingBag) return "CarryBox";
    return this.isMoving ? "Walk" : "Idle";
  }

  private syncAnimationState(fadeDuration = 0.15): void {
    if (!this.internalMixer) return;
    const target = this.resolveDesiredClip();
    const next = this.actions.get(target) ?? this.actions.get("Idle");
    if (!next) return;

    const playbackRate =
      target === "Idle"
        ? 1
        : this.isMoving
          ? this.animSpeed
          : 0.001; // Hold carrying arms steady in CarryBox / PushTrolley pose when standing still
    next.setEffectiveTimeScale(playbackRate);

    if (this.currentClip === target) return;

    const prev = this.currentClip ? this.actions.get(this.currentClip) : undefined;
    next.reset().setEffectiveWeight(1).play();
    if (prev && prev !== next && fadeDuration > 0) {
      prev.crossFadeTo(next, fadeDuration, true);
    } else if (prev && prev !== next) {
      prev.stop();
    }
    this.currentClip = target;
  }

  public update(dt: number): void {
    if (this.fallbackRig) {
      this.fallbackRig.update(dt);
      return;
    }
    if (!this.hasGlb) return;

    if (this.isRiggedGlb && this.internalMixer) {
      this.internalMixer.update(dt);
      return;
    }

    // Procedural fallback for unrigged static GLB models
    if (!this.isMoving) {
      this.animPhase += dt * 2.4;
      const b = Math.sin(this.animPhase);
      this.motionRoot.scale.set(1 + b * 0.012, 1 - b * 0.012, 1 + b * 0.012);
      this.motionRoot.position.y = THREE.MathUtils.lerp(this.motionRoot.position.y, 0, Math.min(1, dt * 10));
      this.motionRoot.rotation.z = THREE.MathUtils.lerp(this.motionRoot.rotation.z, 0, Math.min(1, dt * 10));
      this.motionRoot.rotation.x = THREE.MathUtils.lerp(this.motionRoot.rotation.x, 0, Math.min(1, dt * 10));
      return;
    }

    this.animPhase += dt * 8.4 * this.animSpeed;
    this.motionRoot.position.y = Math.abs(Math.cos(this.animPhase)) * 0.045;
    this.motionRoot.rotation.z = Math.sin(this.animPhase) * THREE.MathUtils.degToRad(5);
    this.motionRoot.rotation.x = THREE.MathUtils.lerp(
      this.motionRoot.rotation.x,
      (this.holdingBox || this.pushingTrolley ? 0.1 : 0.05) * Math.sign(this.animSpeed || 1),
      Math.min(1, dt * 10),
    );
  }

  public dispose(): void {
    this.disposed = true;
    this.internalMixer?.stopAllAction();
  }
}

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";

interface CachedModel {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
}

/**
 * A character instance: a plain Group that owns a skinned model clone plus its
 * own AnimationMixer. Every character needs its own skeleton, otherwise they
 * all share bones and disappear / deform.
 */
export class CharacterRig extends THREE.Group {
  public mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private currentName = "";
  public readonly modelHeight: number;

  constructor(clips: THREE.AnimationClip[], modelHeight: number) {
    super();
    this.modelHeight = modelHeight;
    if (clips.length) {
      this.mixer = new THREE.AnimationMixer(this);
      for (const clip of clips) {
        this.actions.set(clip.name, this.mixer.clipAction(clip));
      }
    }
  }

  public has(clipName: string): boolean {
    return this.actions.has(clipName);
  }

  /** Cross-fades to a clip by name; falls back to idle, then to nothing. */
  public play(clipName: string, fade = 0.18, timeScale = 1) {
    const action = this.actions.get(clipName) ?? this.actions.get("idle");
    if (!action) return;
    const name = action.getClip().name;
    if (this.currentName === name) {
      action.setEffectiveTimeScale(timeScale);
      return;
    }
    const previous = this.actions.get(this.currentName);
    action.reset();
    action.setEffectiveTimeScale(timeScale);
    action.setEffectiveWeight(1);
    action.fadeIn(fade).play();
    if (previous && previous !== action) previous.fadeOut(fade);
    this.currentName = name;
  }

  public update(dt: number) {
    this.mixer?.update(dt);
  }

  /**
   * Picks idle / walk / jog / sprint from the current speed.
   * GLB packs only ship walk + sprint clips, so jog reuses the walk clip at a
   * higher playback rate (that is what makes the stride read as a jog).
   * `backpedal` reverses the walk clip so the feet match backwards travel.
   */
  public playLocomotion(
    speed: number,
    runThreshold = 4.6,
    backpedal = false,
    walkThreshold = runThreshold * 0.55,
  ) {
    if (speed < 0.22) {
      this.play("idle", 0.25);
    } else if (backpedal) {
      this.play("walk", 0.2, -THREE.MathUtils.clamp(speed / 3.4, 0.8, 1.35));
    } else if (speed >= runThreshold) {
      this.play("sprint", 0.16, THREE.MathUtils.clamp(speed / 7.5, 0.9, 1.5));
    } else if (speed >= walkThreshold * 1.35) {
      this.play("walk", 0.18, THREE.MathUtils.clamp(speed / (walkThreshold * 1.55), 1.1, 1.65));
    } else {
      this.play("walk", 0.16, THREE.MathUtils.clamp(speed / (walkThreshold * 1.15), 0.8, 1.1));
    }
  }
}

class ModelRegistry {
  private loader = new GLTFLoader();
  private cache = new Map<string, Promise<CachedModel | null>>();

  constructor() {
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  private async loadCached(fileName: string): Promise<CachedModel | null> {
    if (!this.cache.has(fileName)) {
      const promise = new Promise<CachedModel | null>((resolve) => {
        this.loader.load(
          `/assets/models/${fileName}`,
          (gltf) => {
            gltf.scene.traverse((obj) => {
              const mesh = obj as THREE.Mesh;
              if (mesh.isMesh) {
                mesh.castShadow = true;
                mesh.receiveShadow = true;
              }
            });
            resolve({ scene: gltf.scene, clips: gltf.animations ?? [] });
          },
          undefined,
          () => resolve(null),
        );
      });
      this.cache.set(fileName, promise);
    }
    return this.cache.get(fileName)!;
  }

  /** Static prop: a cheap clone is enough (no skinning). */
  public async load(fileName: string): Promise<THREE.Group | null> {
    const cached = await this.loadCached(fileName);
    return cached ? cached.scene.clone(true) : null;
  }

  /**
   * Normalizes any model so that its feet sit exactly on y=0 and its total
   * height equals `height`. Models come from different packs with wildly
   * different origins/scales, so this is what keeps characters from sinking
   * into the floor.
   */
  public fitToHeight(model: THREE.Object3D, height: number) {
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    box.getSize(size);
    const factor = height / Math.max(size.y, 0.0001);
    model.scale.multiplyScalar(factor);

    model.updateMatrixWorld(true);
    const box2 = new THREE.Box3().setFromObject(model);
    model.position.x -= (box2.min.x + box2.max.x) / 2;
    model.position.z -= (box2.min.z + box2.max.z) / 2;
    model.position.y -= box2.min.y;
  }

  /** Static prop placement (cars, trees, furniture). */
  public async spawnInto(
    parent: THREE.Object3D,
    fileName: string,
    opts: {
      x?: number;
      y?: number;
      z?: number;
      rotY?: number;
      scale?: number;
      fitHeight?: number;
    } = {},
  ): Promise<THREE.Group | null> {
    const model = await this.load(fileName);
    if (!model) return null;

    // Wrap in a holder so placement and model-centering never fight.
    const holder = new THREE.Group();
    holder.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
    if (opts.rotY) holder.rotation.y = opts.rotY;
    if (opts.scale) holder.scale.setScalar(opts.scale);
    if (opts.fitHeight) this.fitToHeight(model, opts.fitHeight);

    holder.add(model);
    parent.add(holder);
    return holder;
  }

  /**
   * Animated character placement. Clones the skeleton properly and returns a
   * rig whose `play()` / `playLocomotion()` drive the real GLB animations.
   */
  public async spawnCharacter(
    parent: THREE.Object3D,
    fileName: string,
    opts: {
      x?: number;
      y?: number;
      z?: number;
      rotY?: number;
      height?: number;
      scale?: number;
      idle?: string;
    } = {},
  ): Promise<CharacterRig | null> {
    const cached = await this.loadCached(fileName);
    if (!cached) return null;

    const height = opts.height ?? 1.72;
    const rig = new CharacterRig(cached.clips, height);
    rig.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
    if (opts.rotY) rig.rotation.y = opts.rotY;

    const model = cloneSkeleton(cached.scene) as THREE.Group;
    model.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    const holder = new THREE.Group();
    if (opts.scale) holder.scale.setScalar(opts.scale);
    else this.fitToHeight(model, height);
    holder.add(model);
    rig.add(holder);

    if (cached.clips.length) rig.play(opts.idle ?? "idle", 0);

    parent.add(rig);
    return rig;
  }
}

export const models = new ModelRegistry();

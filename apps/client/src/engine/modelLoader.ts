import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

class ModelRegistry {
  private loader = new GLTFLoader();
  private cache = new Map<string, Promise<THREE.Group | null>>();

  constructor() {
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  public async load(fileName: string): Promise<THREE.Group | null> {
    if (!this.cache.has(fileName)) {
      const p = new Promise<THREE.Group | null>((resolve) => {
        this.loader.load(
          `/assets/models/${fileName}`,
          (gltf) => {
            gltf.scene.traverse((obj) => {
              if ((obj as THREE.Mesh).isMesh) {
                const m = obj as THREE.Mesh;
                m.castShadow = true;
                m.receiveShadow = true;
              }
            });
            resolve(gltf.scene);
          },
          undefined,
          () => resolve(null),
        );
      });
      this.cache.set(fileName, p);
    }
    const base = await this.cache.get(fileName)!;
    return base ? base.clone(true) : null;
  }

  public async spawnInto(
    parent: THREE.Object3D,
    fileName: string,
    opts: {
      x?: number;
      y?: number;
      z?: number;
      rotY?: number;
      scale?: number;
    } = {},
  ): Promise<THREE.Group | null> {
    const model = await this.load(fileName);
    if (!model) return null;
    model.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
    if (opts.rotY) model.rotation.y = opts.rotY;
    if (opts.scale) model.scale.setScalar(opts.scale);
    parent.add(model);
    return model;
  }
}

export const models = new ModelRegistry();

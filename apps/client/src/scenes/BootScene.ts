/**
 * Phaser 3 BootScene Asset Loader & Supermarket Texture Atlas Manifest.
 * Preloads the packed Texture Atlas (`public/assets/supermarket_atlas.png` + `.json`)
 * and binds fallback sprites when used alongside Three.js UI/WebGL views.
 */

export interface PhaserSceneLike {
  load: {
    atlas(key: string, textureURL: string, atlasURL: string): void;
    image(key: string, url: string): void;
  };
  scene: {
    start(key: string): void;
  };
}

export const SUPERMARKET_ATLAS_KEY = "supermarket_atlas";
export const SUPERMARKET_ATLAS_PNG = "/assets/supermarket_atlas.png";
export const SUPERMARKET_ATLAS_JSON = "/assets/supermarket_atlas.json";

export class BootScene {
  public readonly key = "BootScene";

  preload(scene: PhaserSceneLike): void {
    scene.load.atlas(SUPERMARKET_ATLAS_KEY, SUPERMARKET_ATLAS_PNG, SUPERMARKET_ATLAS_JSON);
  }

  create(scene: PhaserSceneLike): void {
    scene.scene.start("SupermarketScene");
  }
}

export interface AtlasFrameEntry {
  frame: { x: number; y: number; w: number; h: number };
  sourceSize: { w: number; h: number };
}

export async function loadSupermarketAtlasManifest(): Promise<Record<string, AtlasFrameEntry>> {
  const res = await fetch(SUPERMARKET_ATLAS_JSON);
  if (!res.ok) return {};
  const data = (await res.json()) as { frames?: Record<string, AtlasFrameEntry> };
  return data.frames ?? {};
}


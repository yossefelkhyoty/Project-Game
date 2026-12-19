import { getShopFloorBoundsForGrid } from "./supermarket";

export interface StoreBuildingFootprint {
  gridSize: number;
  floorBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  shellWidth: number;
  shellDepth: number;
  centerZ: number;
  frontWallZ: number;
  backWallZ: number;
  backroomWidth: number;
  backroomDepth: number;
  backroomCenterX: number;
  backroomCenterZ: number;
  backroomMinX: number;
  backroomMaxX: number;
  backroomMinZ: number;
  backroomMaxZ: number;
  doorGapHalfWidth: number;
  spawnLocalX: number;
  spawnLocalZ: number;
}

/**
 * Single authoritative 3D lot architectural layout shared by `lot_A`..`lot_D`.
 * Setbacks keep BOTH the main shop floor AND the enlarged (~2x area / 3.8m deep)
 * storage room cleanly inside each lot's sidewalk boundary (`Z >= -19.86` at max tier)
 * with zero overlap onto rear streets or crosswalks.
 */
export function computeStoreBuildingFootprint(gridSize = 10): StoreBuildingFootprint {
  const gs = Math.max(10, Math.round(gridSize));
  const floorBounds = getShopFloorBoundsForGrid(gs);
  const shellWidth = floorBounds.maxX - floorBounds.minX + 0.56;
  const shellDepth = floorBounds.maxZ - floorBounds.minZ + 0.56;
  const centerZ = (floorBounds.minZ + floorBounds.maxZ) / 2;
  const frontWallZ = -4.65;
  const backWallZ = floorBounds.minZ - 0.24;

  // Spacious (~2x area: 10.6m x 3.8m) brick-clad backroom strictly inside rear curb (-20.2)
  const backroomWidth = 10.6;
  const backroomDepth = 3.8;
  const backroomCenterX = 1.6;
  const backroomMaxZ = floorBounds.minZ - 0.14;
  const backroomMinZ = backroomMaxZ - backroomDepth;
  const backroomCenterZ = (backroomMinZ + backroomMaxZ) * 0.5;

  return {
    gridSize: gs,
    floorBounds,
    shellWidth,
    shellDepth,
    centerZ,
    frontWallZ,
    backWallZ,
    backroomWidth,
    backroomDepth,
    backroomCenterX,
    backroomCenterZ,
    backroomMinX: backroomCenterX - backroomWidth * 0.5,
    backroomMaxX: backroomCenterX + backroomWidth * 0.5,
    backroomMinZ,
    backroomMaxZ,
    doorGapHalfWidth: 2.0,
    spawnLocalX: 0,
    spawnLocalZ: -6.1,
  };
}

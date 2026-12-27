import type { FurnitureKind, PlacedFurnitureRecord } from "./types";
import {
  checkRotatedFootprintPlacement,
  findGridPath,
  getFurnitureRotatedAABB,
  getFurnitureWorldCenter,
  getShopFloorBoundsForGrid,
  shopGridToWorld,
  worldToShopGrid,
} from "./supermarket";

export type RotationIndex = 0 | 1 | 2 | 3;

export const ROTATION_ASSET_KEYS: Record<string, string> = {
  counter_coral: "counter_coral",
  shelf_mint: "shelf_mint",
  fridge_double: "fridge_double",
  stand_produce: "stand_produce",
  storage_rack: "storage_rack",
  pc_desk: "pc_desk",
  dept_produce_scale: "dept_produce_scale",
  dept_bakery_oven: "dept_bakery_oven",
  dept_deli_cheese: "dept_deli_cheese",
  dept_coffee_slushie: "dept_coffee_slushie",
  dept_butcher_fish: "fridge_double",
  ice_cream_freezer: "ice_cream_freezer",
  bakery_rack: "bakery_rack",
  coffee_station: "coffee_station",
};

export function normalizeRotationIndex(rot: number): RotationIndex {
  return (((Math.round(Number(rot) || 0) % 4) + 4) % 4) as RotationIndex;
}

export function getDirectionalSpriteKey(kind: FurnitureKind | string, rot: number): string {
  const assetKey = ROTATION_ASSET_KEYS[kind] ?? kind;
  return `${assetKey}_dir${normalizeRotationIndex(rot)}`;
}

export function getRotatedFootprint(kind: FurnitureKind, rot: number): { w: number; d: number } {
  const base: Record<FurnitureKind, { w: number; d: number }> = {
    shelf_mint: { w: 2, d: 1 },
    fridge_double: { w: 2, d: 1 },
    stand_produce: { w: 2, d: 1 },
    counter_coral: { w: 3, d: 1 },
    storage_rack: { w: 2, d: 1 },
    dept_produce_scale: { w: 3, d: 2 },
    dept_bakery_oven: { w: 3, d: 2 },
    dept_deli_cheese: { w: 3, d: 2 },
    dept_coffee_slushie: { w: 3, d: 2 },
    dept_butcher_fish: { w: 3, d: 2 },
    ice_cream_freezer: { w: 2, d: 1 },
    bakery_rack: { w: 2, d: 1 },
    coffee_station: { w: 2, d: 1 },
  };
  const b = base[kind] ?? { w: 1, d: 1 };
  return ((rot % 4) + 4) % 4 % 2 === 1 ? { w: b.d, d: b.w } : b;
}

/**
 * Returns the interactive front-access tile adjacent to rotated furniture.
 */
export function getFurnitureAccessTile(
  gx: number,
  gz: number,
  rot: number,
  gridSize: number,
): { gx: number; gz: number } {
  const r = Math.round(((rot % 4) + 4) % 4);
  const dx = r === 1 ? 1 : r === 3 ? -1 : 0;
  const dz = r === 0 ? 1 : r === 2 ? -1 : 0;
  return {
    gx: Math.max(0, Math.min(gridSize - 1, Math.round(gx) + dx)),
    gz: Math.max(0, Math.min(gridSize - 1, Math.round(gz) + dz)),
  };
}

function furnitureTileSpan(
  cx: number,
  cz: number,
  kind: FurnitureKind | string,
  rot: number,
  gridSize: number,
  furnitureId?: string,
  tier = 1,
): { minTx: number; maxTx: number; minTz: number; maxTz: number } {
  const gs = Math.max(4, gridSize);
  const bounds = getShopFloorBoundsForGrid(gs);
  const totalW = bounds.maxX - bounds.minX;
  const totalD = bounds.maxZ - bounds.minZ;
  const cellW = totalW / gs;
  const cellD = totalD / gs;
  const aabb = getFurnitureRotatedAABB(kind, rot, furnitureId, tier);
  const pad = 0.08;
  const toTileX = (wx: number) => Math.max(0, Math.min(gs - 1, Math.floor((wx - bounds.minX) / cellW)));
  const toTileZ = (wz: number) => Math.max(0, Math.min(gs - 1, Math.floor((wz - bounds.minZ) / cellD)));
  return {
    minTx: toTileX(cx - Math.max(0.15, aabb.halfX - pad)),
    maxTx: toTileX(cx + Math.max(0.15, aabb.halfX - pad)),
    minTz: toTileZ(cz - Math.max(0.15, aabb.halfZ - pad)),
    maxTz: toTileZ(cz + Math.max(0.15, aabb.halfZ - pad)),
  };
}

/**
 * Builds an integer tile obstacle set from physical rotated furniture positions
 * for A* pathfinding in ShopRoom and placement validation.
 */
export function buildBlockedTilesSet(furniture: PlacedFurnitureRecord[], gridSize: number): Set<string> {
  const blocked = new Set<string>();
  for (const f of furniture) {
    const c = getFurnitureWorldCenter(f, gridSize);
    const span = furnitureTileSpan(c.x, c.z, f.kind, f.rot, gridSize, f.id, f.tier || 1);
    for (let tx = span.minTx; tx <= span.maxTx; tx++) {
      for (let tz = span.minTz; tz <= span.maxTz; tz++) {
        blocked.add(`${tx},${tz}`);
      }
    }
  }
  // Mark fixed MarketOS PC Desk tiles on left wall as non-walkable
  const gs = Math.max(4, gridSize);
  const bounds = getShopFloorBoundsForGrid(gs);
  const pcSpan = furnitureTileSpan(bounds.minX + 0.9, -14.0, "storage_rack", 1, gs);
  for (let tx = pcSpan.minTx; tx <= pcSpan.maxTx; tx++) {
    for (let tz = pcSpan.minTz; tz <= pcSpan.maxTz; tz++) {
      blocked.add(`${tx},${tz}`);
    }
  }
  return blocked;
}

/**
 * Generates a server-authoritative boolean walkable grid (`grid[z][x]`).
 */
export function getWalkableGrid(furniture: PlacedFurnitureRecord[], gridSize: number): boolean[][] {
  const gs = Math.max(4, gridSize);
  const blocked = buildBlockedTilesSet(furniture, gs);
  const doorX = Math.floor(gs / 2);
  blocked.delete(`${doorX},${gs - 1}`);

  const grid: boolean[][] = [];
  for (let z = 0; z < gs; z++) {
    const row: boolean[] = [];
    for (let x = 0; x < gs; x++) {
      row.push(!blocked.has(`${x},${z}`));
    }
    grid.push(row);
  }
  return grid;
}

/**
 * Returns an open, non-colliding floor anchor tile strictly OUTSIDE and in front
 * of a shelf, fridge, or specialty counter so customers never clip inside meshes.
 */
export function getFurnitureInteractionAnchor(
  f: PlacedFurnitureRecord,
  gridSize: number,
  blocked: Set<string>,
): { gx: number; gz: number } {
  const gs = Math.max(4, gridSize);
  const c = getFurnitureWorldCenter(f, gs);
  const aabb = getFurnitureRotatedAABB(f.kind, f.rot, f.id, f.tier || 1);

  // Try front, back, right, left standoffs strictly outside the rotated bounding box
  const candidates = [
    {
      wx: c.x + Math.sin(aabb.theta) * (aabb.d * 0.5 + 0.72),
      wz: c.z + Math.cos(aabb.theta) * (aabb.d * 0.5 + 0.72),
    },
    {
      wx: c.x - Math.sin(aabb.theta) * (aabb.d * 0.5 + 0.72),
      wz: c.z - Math.cos(aabb.theta) * (aabb.d * 0.5 + 0.72),
    },
    {
      wx: c.x + Math.cos(aabb.theta) * (aabb.w * 0.5 + 0.72),
      wz: c.z - Math.sin(aabb.theta) * (aabb.w * 0.5 + 0.72),
    },
    {
      wx: c.x - Math.cos(aabb.theta) * (aabb.w * 0.5 + 0.72),
      wz: c.z + Math.sin(aabb.theta) * (aabb.w * 0.5 + 0.72),
    },
  ];

  const bounds = getShopFloorBoundsForGrid(gs);
  for (const pt of candidates) {
    if (
      pt.wx < bounds.minX + 0.25 ||
      pt.wx > bounds.maxX - 0.25 ||
      pt.wz < bounds.minZ + 0.25 ||
      pt.wz > bounds.maxZ - 0.25
    ) {
      continue;
    }
    const tile = worldToShopGrid(pt.wx, pt.wz, gs);
    const tx = Math.max(0, Math.min(gs - 1, Math.round(tile.gx)));
    const tz = Math.max(0, Math.min(gs - 1, Math.round(tile.gz)));
    if (!blocked.has(`${tx},${tz}`)) {
      return { gx: tx, gz: tz };
    }
  }

  // Fallback: ring search around occupied span
  const span = furnitureTileSpan(c.x, c.z, f.kind, f.rot, gs, f.id, f.tier || 1);
  for (let tx = Math.max(0, span.minTx - 1); tx <= Math.min(gs - 1, span.maxTx + 1); tx++) {
    for (let tz = Math.max(0, span.minTz - 1); tz <= Math.min(gs - 1, span.maxTz + 1); tz++) {
      if (!blocked.has(`${tx},${tz}`)) {
        return { gx: tx, gz: tz };
      }
    }
  }
  return { gx: Math.floor(gs / 2), gz: gs - 2 };
}

/**
 * Generates ordered, non-overlapping queue anchor tiles strictly in front of a checkout counter.
 */
export function getCheckoutQueueAnchors(
  counter: PlacedFurnitureRecord,
  gridSize: number,
  slotsCount: number,
  blocked: Set<string>,
): Array<{ gx: number; gz: number }> {
  const gs = Math.max(4, gridSize);
  const c = getFurnitureWorldCenter(counter, gs);
  const aabb = getFurnitureRotatedAABB(counter.kind, counter.rot, counter.id);
  const fwdX = Math.sin(aabb.theta);
  const fwdZ = Math.cos(aabb.theta);
  const baseDist = aabb.d * 0.5 + 0.75;

  const out: Array<{ gx: number; gz: number }> = [];
  for (let i = 0; i < slotsCount; i++) {
    const wx = c.x + fwdX * (baseDist + i * 0.85);
    const wz = c.z + fwdZ * (baseDist + i * 0.85);
    const tile = worldToShopGrid(wx, wz, gs);
    let tx = Math.max(0, Math.min(gs - 1, Math.round(tile.gx)));
    let tz = Math.max(0, Math.min(gs - 1, Math.round(tile.gz)));
    if (blocked.has(`${tx},${tz}`)) {
      // Nudge sideways along floor to stay off counter collider
      for (const ox of [1, -1, 2, -2]) {
        const cx = Math.max(0, Math.min(gs - 1, tx + ox));
        if (!blocked.has(`${cx},${tz}`)) {
          tx = cx;
          break;
        }
      }
    }
    out.push({ gx: tx, gz: tz });
  }
  return out;
}

/**
 * Computes the customer/player interaction anchor (`frontTile`) strictly in front
 * of a furniture entity's current 4-direction rotation (`0, 1, 2, 3`).
 */
export function getFurnitureFrontTile(
  f: Pick<PlacedFurnitureRecord, "id" | "kind" | "gx" | "gz" | "rot" | "tier">,
  gridSize: number,
  blocked?: Set<string>,
): { gx: number; gz: number; frontDirX: number; frontDirZ: number } {
  const r = normalizeRotationIndex(f.rot);
  const frontDirX = r === 1 ? 1 : r === 3 ? -1 : 0;
  const frontDirZ = r === 0 ? 1 : r === 2 ? -1 : 0;
  const gs = Math.max(4, gridSize);
  const c = getFurnitureWorldCenter(f, gs);
  const aabb = getFurnitureRotatedAABB(f.kind, r, f.id, f.tier || 1);
  const fwdDist = (r % 2 === 1 ? aabb.w : aabb.d) * 0.5 + 0.72;
  const bounds = getShopFloorBoundsForGrid(gs);
  const frontWx = Math.max(bounds.minX + 0.25, Math.min(bounds.maxX - 0.25, c.x + frontDirX * fwdDist));
  const frontWz = Math.max(bounds.minZ + 0.25, Math.min(bounds.maxZ - 0.25, c.z + frontDirZ * fwdDist));
  const tile = worldToShopGrid(frontWx, frontWz, gs);
  const tx = Math.max(0, Math.min(gs - 1, Math.round(tile.gx)));
  const tz = Math.max(0, Math.min(gs - 1, Math.round(tile.gz)));

  if (!blocked || !blocked.has(`${tx},${tz}`)) {
    return { gx: tx, gz: tz, frontDirX, frontDirZ };
  }
  const fallback = getFurnitureInteractionAnchor(
    { ...f, productA: "", countA: 0, productB: "", countB: 0 },
    gs,
    blocked,
  );
  return { gx: fallback.gx, gz: fallback.gz, frontDirX, frontDirZ };
}

/**
 * Server-side & client-side placement validator:
 * checks exact wall bounds, doorway/PC desk exclusions, rotated OBB furniture overlap,
 * AND runs A* reachability from the shop entrance so players cannot seal aisles.
 */
export function validateFurniturePlacement(
  furniture: PlacedFurnitureRecord[],
  gridSize: number,
  gx: number,
  gz: number,
  excludeId?: string,
  kind: FurnitureKind | string = "shelf_mint",
  rot = 0,
  tier = 1,
): { valid: boolean; reasonAr?: string; conflictId?: string } {
  const footprintCheck = checkRotatedFootprintPlacement(furniture, gridSize, gx, gz, excludeId, kind, rot, tier);
  if (!footprintCheck.valid) {
    return footprintCheck;
  }

  // Simulate layout with candidate object placed at (gx, gz, rot, tier)
  const testList: PlacedFurnitureRecord[] = [];
  let replaced = false;
  for (const f of furniture) {
    if (excludeId && f.id === excludeId) {
      testList.push({ ...f, gx, gz, rot, tier });
      replaced = true;
    } else {
      testList.push(f);
    }
  }
  if (!replaced) {
    testList.push({
      id: excludeId || "__candidate__",
      kind: (kind as FurnitureKind) || "shelf_mint",
      gx,
      gz,
      rot,
      tier,
      productA: "",
      countA: 0,
      productB: "",
      countB: 0,
    });
  }

  const blocked = buildBlockedTilesSet(testList, gridSize);
  const door = { x: Math.floor(gridSize / 2), z: gridSize - 1 };
  // Never mark the entrance doorway tile itself as impassable
  blocked.delete(`${door.x},${door.z}`);

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  // Every active shelf, fridge & checkout counter must remain reachable from the door via at least 1 neighbor tile
  for (const f of testList) {
    if (f.kind === "storage_rack") continue;
    const c =
      f.id === excludeId && !(f.id === "furn_counter_1" && Math.abs(f.gx - 2) < 0.01 && Math.abs(f.gz - 7) < 0.01)
        ? shopGridToWorld(f.gx, f.gz, gridSize)
        : getFurnitureWorldCenter(f, gridSize);
    const span = furnitureTileSpan(c.x, c.z, f.kind, f.rot, gridSize, f.id, f.tier || 1);
    let reachable = false;
    for (let tx = span.minTx; tx <= span.maxTx && !reachable; tx++) {
      for (let tz = span.minTz; tz <= span.maxTz && !reachable; tz++) {
        for (const [dx, dz] of dirs) {
          const nx = tx + dx;
          const nz = tz + dz;
          if (nx < 0 || nz < 0 || nx >= gridSize || nz >= gridSize) continue;
          if (blocked.has(`${nx},${nz}`)) continue;
          const path = findGridPath(gridSize, blocked, door, { x: nx, z: nz });
          if (path.length > 0 || (nx === door.x && nz === door.z)) {
            reachable = true;
            break;
          }
        }
      }
    }
    if (!reachable) {
      return { valid: false, reasonAr: "الوضع ده هيقفل الممر على الزباين!" };
    }
  }

  return { valid: true };
}

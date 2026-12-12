import type { FurnitureKind, PlacedFurnitureRecord } from "./types";
import { findGridPath, isValidGridPlacement } from "./supermarket";

export function getRotatedFootprint(kind: FurnitureKind, rot: number): { w: number; d: number } {
  const base: Record<FurnitureKind, { w: number; d: number }> = {
    shelf_mint: { w: 1, d: 1 },
    fridge_double: { w: 1, d: 1 },
    counter_coral: { w: 1, d: 1 },
    storage_rack: { w: 1, d: 1 },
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
  const r = ((rot % 4) + 4) % 4;
  const dx = r === 1 ? 1 : r === 3 ? -1 : 0;
  const dz = r === 0 ? 1 : r === 2 ? -1 : 0;
  return {
    gx: Math.max(0, Math.min(gridSize - 1, gx + dx)),
    gz: Math.max(0, Math.min(gridSize - 1, gz + dz)),
  };
}

/**
 * Server-side & client-side placement validator:
 * checks grid bounds, entrance doorway clearance, overlap, AND runs A* reachability
 * from the shop entrance so players cannot trap customers or seal aisles.
 */
export function validateFurniturePlacement(
  furniture: PlacedFurnitureRecord[],
  gridSize: number,
  gx: number,
  gz: number,
  excludeId?: string,
): { valid: boolean; reasonAr?: string } {
  if (!isValidGridPlacement(furniture, gridSize, gx, gz, excludeId)) {
    return { valid: false, reasonAr: "المكان ده مسدود أو أمام باب المحل مباشرة!" };
  }

  // Simulate layout with candidate object placed at (gx, gz)
  const blocked = new Set<string>();
  const testList: PlacedFurnitureRecord[] = [];
  for (const f of furniture) {
    if (excludeId && f.id === excludeId) {
      testList.push({ ...f, gx, gz });
      blocked.add(`${gx},${gz}`);
    } else {
      testList.push(f);
      blocked.add(`${f.gx},${f.gz}`);
    }
  }
  if (!excludeId) {
    blocked.add(`${gx},${gz}`);
  }

  const door = { x: Math.floor(gridSize / 2), z: gridSize - 1 };
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  // Every active shelf, fridge & checkout counter must remain reachable from the door via at least 1 neighbor tile
  for (const f of testList) {
    if (f.kind === "storage_rack") continue;
    let reachable = false;
    for (const [dx, dz] of dirs) {
      const nx = f.gx + dx;
      const nz = f.gz + dz;
      if (nx < 0 || nz < 0 || nx >= gridSize || nz >= gridSize) continue;
      if (blocked.has(`${nx},${nz}`)) continue;
      const path = findGridPath(gridSize, blocked, door, { x: nx, z: nz });
      if (path.length > 0 || (nx === door.x && nz === door.z)) {
        reachable = true;
        break;
      }
    }
    if (!reachable) {
      return { valid: false, reasonAr: "الوضع ده هيقفل الممر على الزباين!" };
    }
  }

  return { valid: true };
}

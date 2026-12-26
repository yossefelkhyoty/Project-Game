import { CharacterMeshRig } from "./CharacterMeshFactory";
import type { PlayableSkinKey } from "./SkinRegistry";

/**
 * Verified, rigged, and textured 3D `.GLB` character pool served from `/models/*.glb`.
 * All NPC supermarket customers spawn exclusively from this finalized `.GLB` roster.
 */
export const CUSTOMER_GLB_POOL: ReadonlyArray<PlayableSkinKey> = [
  "mr_hazem",
  "abdelaty",
  "abdo_elbalf",
  "ahmed_magdy",
  "eyad_elmogy",
  "marwan_serry",
];

const SAFE_CLOTHING_TINTS: ReadonlyArray<number | undefined> = [
  undefined,
  0x7fbfb0,
  0xf07a5b,
  0xe8b04b,
  0x4e86a8,
  0xc4623f,
  0x5f9d8c,
];

function hashCustomerId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export interface SpawnedCustomerRig {
  rig: CharacterMeshRig;
  walkSpeedScale: number;
  skinKey: PlayableSkinKey;
}

/**
 * Spawns a finalized `.GLB` NPC customer character rig with subtle clothing tinting,
 * slight uniform height scaling (0.94–1.04), and varied walking speed.
 */
export function spawnGlbCustomerRig(
  customerId: string,
  isVip: boolean,
  onReady?: (rig: CharacterMeshRig) => void,
): SpawnedCustomerRig {
  const hash = hashCustomerId(customerId);
  const skinKey: PlayableSkinKey = isVip
    ? hash % 2 === 0
      ? "abdelaty"
      : "mr_hazem"
    : CUSTOMER_GLB_POOL[hash % CUSTOMER_GLB_POOL.length];

  const clothingTintHex = isVip
    ? 0xe8b04b
    : SAFE_CLOTHING_TINTS[(hash >> 3) % SAFE_CLOTHING_TINTS.length];
  const heightScale = Number((0.94 + ((hash >> 6) % 11) * 0.01).toFixed(2));
  const walkSpeedScale = Number((0.92 + ((hash >> 10) % 11) * 0.02).toFixed(2));

  const rig = new CharacterMeshRig(skinKey, onReady, {
    clothingTintHex,
    tintStrength: 0.24,
    heightScale,
  });

  return { rig, walkSpeedScale, skinKey };
}

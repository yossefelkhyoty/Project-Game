import type { CharacterSkinId } from "@mashro3/shared";
import { characterSpriteUrl } from "../assets/supermarketSprites";
import type { CharacterPresetId } from "./HeroCharacter";

export type PlayableSkinKey =
  | CharacterSkinId
  | "mr_hazem"
  | "abdelaty"
  | "karim_play"
  | "eyad_elmogy"
  | "ahmed_magdy"
  | "marwan_serry"
  | "abdo_elbalf";

export interface CharacterSkinModelDef {
  id: PlayableSkinKey;
  displayNameAr: string;
  /** Preview thumbnail URL for skin selector cards. */
  previewThumbnail: string;
  /** Optional sculpted .GLB path served from `apps/client/public/`. */
  glbUrl?: string;
  /** Fallback procedural HeroCharacterRig preset when no .GLB is registered or still loading. */
  fallbackPreset: CharacterPresetId;
  /** Target world height in Three.js units. */
  targetHeight: number;
  /** Y-axis rotation offset to ensure front faces +Z. */
  facingOffsetY?: number;
  /** Bone name to anchor floating name tag above (`Head` bone + nameTagBoneOffsetY). */
  headBoneName: string;
  /** Offset above Head bone world Y for the player name badge. */
  nameTagBoneOffsetY: number;
  /** Child mesh names hidden automatically while carrying boxes or pushing a trolley. */
  stowablePropNames: string[];
}

export const SKIN_REGISTRY: Record<PlayableSkinKey, CharacterSkinModelDef> = {
  mr_hazem: {
    id: "mr_hazem",
    displayNameAr: "أستاذ حازم",
    previewThumbnail: characterSpriteUrl("mr_hazem"),
    glbUrl: "/models/mr_hazem.glb",
    fallbackPreset: "manager",
    targetHeight: 1.75,
    facingOffsetY: 0,
    headBoneName: "Head",
    nameTagBoneOffsetY: 0.35,
    stowablePropNames: ["clipboard"],
  },
  abdelaty: {
    id: "abdelaty",
    displayNameAr: "عبدالعاطي",
    previewThumbnail: characterSpriteUrl("abdelaty"),
    glbUrl: "/models/abdelaty.glb",
    fallbackPreset: "finance",
    targetHeight: 1.76,
    facingOffsetY: 0,
    headBoneName: "Head",
    nameTagBoneOffsetY: 0.36,
    stowablePropNames: ["cash_stack", "cash"],
  },
  karim_play: {
    id: "karim_play",
    displayNameAr: "كريم يلعب",
    previewThumbnail: characterSpriteUrl("karim_play"),
    fallbackPreset: "ops",
    targetHeight: 1.75,
    facingOffsetY: 0,
    headBoneName: "Head",
    nameTagBoneOffsetY: 0.35,
    stowablePropNames: ["gamepad"],
  },
  eyad_elmogy: {
    id: "eyad_elmogy",
    displayNameAr: "إياد الموجي",
    previewThumbnail: characterSpriteUrl("eyad_elmogy"),
    glbUrl: "/models/eyad_elmogy.glb",
    fallbackPreset: "marketing",
    targetHeight: 1.75,
    facingOffsetY: 0,
    headBoneName: "Head",
    nameTagBoneOffsetY: 0.35,
    stowablePropNames: [],
  },
  ahmed_magdy: {
    id: "ahmed_magdy",
    displayNameAr: "أحمد مجدي",
    previewThumbnail: characterSpriteUrl("ahmed_magdy"),
    glbUrl: "/models/ahmed_magdy.glb",
    fallbackPreset: "director",
    targetHeight: 1.80,
    facingOffsetY: 0,
    headBoneName: "Head",
    nameTagBoneOffsetY: 0.36,
    stowablePropNames: [],
  },
  marwan_serry: {
    id: "marwan_serry",
    displayNameAr: "مروان سيري",
    previewThumbnail: characterSpriteUrl("marwan_serry"),
    glbUrl: "/models/marwan_serry.glb",
    fallbackPreset: "cake_cap",
    targetHeight: 1.76,
    facingOffsetY: 0,
    headBoneName: "Head",
    nameTagBoneOffsetY: 0.35,
    stowablePropNames: ["sandwich"],
  },
  abdo_elbalf: {
    id: "abdo_elbalf",
    displayNameAr: "عبدو البلف",
    previewThumbnail: characterSpriteUrl("abdo_elbalf"),
    glbUrl: "/models/abdo_elbalf.glb",
    fallbackPreset: "drink_cap",
    targetHeight: 1.76,
    facingOffsetY: 0,
    headBoneName: "Head",
    nameTagBoneOffsetY: 0.36,
    stowablePropNames: ["cane"],
  },
  manager: {
    id: "manager",
    displayNameAr: "أستاذ حازم",
    previewThumbnail: characterSpriteUrl("manager"),
    glbUrl: "/models/mr_hazem.glb",
    fallbackPreset: "manager",
    targetHeight: 1.75,
    facingOffsetY: 0,
    headBoneName: "Head",
    nameTagBoneOffsetY: 0.35,
    stowablePropNames: ["clipboard"],
  },
  marketing: {
    id: "marketing",
    displayNameAr: "إياد الموجي",
    previewThumbnail: characterSpriteUrl("marketing"),
    glbUrl: "/models/eyad_elmogy.glb",
    fallbackPreset: "marketing",
    targetHeight: 1.75,
    facingOffsetY: 0,
    headBoneName: "Head",
    nameTagBoneOffsetY: 0.35,
    stowablePropNames: [],
  },
  ops: {
    id: "ops",
    displayNameAr: "كريم جيمر",
    previewThumbnail: characterSpriteUrl("ops"),
    fallbackPreset: "ops",
    targetHeight: 1.75,
    headBoneName: "Head",
    nameTagBoneOffsetY: 0.35,
    stowablePropNames: ["gamepad"],
  },
  finance: {
    id: "finance",
    displayNameAr: "الريس كاش",
    previewThumbnail: characterSpriteUrl("finance"),
    fallbackPreset: "finance",
    targetHeight: 1.75,
    headBoneName: "Head",
    nameTagBoneOffsetY: 0.35,
    stowablePropNames: ["cash"],
  },
  cake_cap: {
    id: "cake_cap",
    displayNameAr: "باسم شيف",
    previewThumbnail: characterSpriteUrl("cake_cap"),
    fallbackPreset: "cake_cap",
    targetHeight: 1.75,
    headBoneName: "Head",
    nameTagBoneOffsetY: 0.35,
    stowablePropNames: ["cake"],
  },
  drink_cap: {
    id: "drink_cap",
    displayNameAr: "أحمد كافيه",
    previewThumbnail: characterSpriteUrl("drink_cap"),
    fallbackPreset: "drink_cap",
    targetHeight: 1.75,
    headBoneName: "Head",
    nameTagBoneOffsetY: 0.35,
    stowablePropNames: ["cup"],
  },
  director: {
    id: "director",
    displayNameAr: "أحمد مجدي",
    previewThumbnail: characterSpriteUrl("director"),
    glbUrl: "/models/ahmed_magdy.glb",
    fallbackPreset: "director",
    targetHeight: 1.80,
    facingOffsetY: 0,
    headBoneName: "Head",
    nameTagBoneOffsetY: 0.36,
    stowablePropNames: [],
  },
};

export function resolveSkinDef(skinOrPreset: string | null | undefined): CharacterSkinModelDef {
  if (skinOrPreset && skinOrPreset in SKIN_REGISTRY) {
    return SKIN_REGISTRY[skinOrPreset as PlayableSkinKey];
  }
  return SKIN_REGISTRY.mr_hazem;
}

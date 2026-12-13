import type { BusinessType, RoleId } from "./types";

export const MAX_PROJECTS_PER_USER = 3;
export const MAX_PLAYERS_PER_PROJECT = 4;

export type CharacterSkinId =
  | "manager"
  | "marketing"
  | "ops"
  | "finance"
  | "cake_cap"
  | "drink_cap"
  | "director";

export interface CharacterSkinDef {
  id: CharacterSkinId;
  nameAr: string;
  roleHintAr: string;
  badgeEmoji: string;
  accentHex: string;
  unlockedByDefault: boolean;
}

export const CHARACTER_SKINS: CharacterSkinDef[] = [
  {
    id: "manager",
    nameAr: "أستاذ حازم",
    roleHintAr: "ستايل المدير الكلاسيك",
    badgeEmoji: "👔",
    accentHex: "#C4623F",
    unlockedByDefault: true,
  },
  {
    id: "marketing",
    nameAr: "يوسف ترند",
    roleHintAr: "ستايل السوشيال والمؤثرين",
    badgeEmoji: "📣",
    accentHex: "#F07A5B",
    unlockedByDefault: true,
  },
  {
    id: "ops",
    nameAr: "كريم جيمر",
    roleHintAr: "هودي نعناعي وسماعات",
    badgeEmoji: "📦",
    accentHex: "#7FBFB0",
    unlockedByDefault: true,
  },
  {
    id: "finance",
    nameAr: "الريس كاش",
    roleHintAr: "كاب أزرق وساعة ذهب",
    badgeEmoji: "💰",
    accentHex: "#E8B04B",
    unlockedByDefault: true,
  },
  {
    id: "cake_cap",
    nameAr: "باسم شيف",
    roleHintAr: "كاب كريمي وتي-شيرت خوخي",
    badgeEmoji: "🍰",
    accentHex: "#F08B69",
    unlockedByDefault: true,
  },
  {
    id: "drink_cap",
    nameAr: "طارق موكا",
    roleHintAr: "كاب مستردة وآيس كوفي",
    badgeEmoji: "🧋",
    accentHex: "#E2AD4C",
    unlockedByDefault: true,
  },
  {
    id: "director",
    nameAr: "المخرج زياد",
    roleHintAr: "جاكيت بومبر وكاميرا",
    badgeEmoji: "🎬",
    accentHex: "#ED7F5C",
    unlockedByDefault: true,
  },
];

export const CHARACTER_SKIN_MAP: Record<string, CharacterSkinDef> = Object.fromEntries(
  CHARACTER_SKINS.map((s) => [s.id, s]),
);

export interface PlayerProfile {
  userId: string;
  displayName: string;
  selectedSkin: CharacterSkinId;
  unlockedSkins: CharacterSkinId[];
  isGuest: boolean;
  email?: string;
  createdAt: string;
}

export interface ProjectMemberSummary {
  userId: string;
  displayName: string;
  selectedSkin: CharacterSkinId;
  role: RoleId;
  joinedAt: string;
}

export interface ProjectSummary {
  id: string;
  groupId: string;
  ownerId: string;
  shopName: string;
  businessType: Exclude<BusinessType, "empty">;
  inviteCode: string;
  shopLevel: number;
  shopXp: number;
  groupCash: number;
  reputation: number;
  hype: number;
  floorTier: number;
  lastPlayedAt: string;
  myRole: RoleId;
  members: ProjectMemberSummary[];
}

export interface AuthSessionInfo {
  token: string;
  profile: PlayerProfile;
  projects: ProjectSummary[];
  supabaseConfigured?: boolean;
}

export interface CreateProjectPayload {
  userId: string;
  shopName: string;
  role: RoleId;
  businessType?: Exclude<BusinessType, "empty">;
}

export interface JoinInvitePayload {
  userId: string;
  inviteCode: string;
  role: RoleId;
}

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateProjectInviteCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += INVITE_ALPHABET[Math.floor(Math.random() * INVITE_ALPHABET.length)];
  }
  return code;
}

export function normalizeInviteCode(raw: string): string {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);
}

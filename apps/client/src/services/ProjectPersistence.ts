import {
  MAX_PROJECTS_PER_USER,
  type FriendSummary,
  type GlobalLeaderboardSort,
  type GlobalProjectLeaderboardEntry,
  type ProjectSummary,
} from "@mashro3/shared";
import type { LiveTaskRecord, PlacedDecorRecord, PlacedFurnitureRecord } from "@mashro3/shared/types";

export const SAVED_PROJECTS_STORAGE_KEY = "el_mashro3_saved_projects";
export const FRIENDS_CACHE_STORAGE_KEY = "el_mashro3_friends_cache";

export interface SavedProjectSnapshotData {
  furniture?: PlacedFurnitureRecord[];
  placedDecor?: PlacedDecorRecord[];
  retailPrices?: Record<string, number>;
  storageBoxes?: Record<string, number>;
  shelfStockMap?: Record<string, number>;
  liveTasks?: LiveTaskRecord[];
  onboardingSteps?: Record<string, boolean>;
  floorTheme?: string;
  wallTheme?: string;
}

export interface SavedProjectCacheEntry extends ProjectSummary {
  snapshot?: SavedProjectSnapshotData;
}

function sortAndCap(list: SavedProjectCacheEntry[]): SavedProjectCacheEntry[] {
  const dedup = new Map<string, SavedProjectCacheEntry>();
  for (const item of list) {
    if (!item || !item.id) continue;
    const prev = dedup.get(item.id);
    if (!prev || new Date(item.lastPlayedAt).getTime() >= new Date(prev.lastPlayedAt).getTime()) {
      dedup.set(item.id, {
        ...prev,
        ...item,
        snapshot: item.snapshot ?? prev?.snapshot,
      });
    }
  }
  return Array.from(dedup.values())
    .sort((a, b) => new Date(b.lastPlayedAt).getTime() - new Date(a.lastPlayedAt).getTime())
    .slice(0, MAX_PROJECTS_PER_USER);
}

export function loadSavedProjectsCache(): SavedProjectCacheEntry[] {
  try {
    const raw = localStorage.getItem(SAVED_PROJECTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortAndCap(parsed as SavedProjectCacheEntry[]);
  } catch {
    return [];
  }
}

export function writeSavedProjectsCache(list: SavedProjectCacheEntry[]): SavedProjectCacheEntry[] {
  const capped = sortAndCap(list);
  try {
    localStorage.setItem(SAVED_PROJECTS_STORAGE_KEY, JSON.stringify(capped));
  } catch {
    // ignore storage quota errors
  }
  return capped;
}

export function upsertSavedProjectCache(entry: SavedProjectCacheEntry): SavedProjectCacheEntry[] {
  const existing = loadSavedProjectsCache();
  return writeSavedProjectsCache([entry, ...existing]);
}

export function removeSavedProjectCache(projectId: string): SavedProjectCacheEntry[] {
  const remaining = loadSavedProjectsCache().filter((p) => p.id !== projectId);
  return writeSavedProjectsCache(remaining);
}

export function mergeServerAndLocalProjects(serverProjects: ProjectSummary[]): SavedProjectCacheEntry[] {
  const local = loadSavedProjectsCache();
  const localById = new Map(local.map((p) => [p.id, p]));
  if (serverProjects.length === 0) return local;
  const merged = serverProjects.map((sp) => {
    const cached = localById.get(sp.id);
    return {
      ...sp,
      snapshot: cached?.snapshot,
    };
  });
  return writeSavedProjectsCache(merged);
}

export function buildProjectCacheEntry(opts: {
  project?: ProjectSummary | null;
  groupId: string;
  shopName: string;
  inviteCode: string;
  ownerId: string;
  shopLevel: number;
  shopXP: number;
  groupCash: number;
  reputation: number;
  hype: number;
  floorTier: number;
  myRole: ProjectSummary["myRole"];
  snapshot?: SavedProjectSnapshotData;
}): SavedProjectCacheEntry {
  const projId = opts.project?.id || opts.groupId;
  return {
    id: projId,
    groupId: opts.project?.groupId || opts.groupId,
    ownerId: opts.project?.ownerId || opts.ownerId,
    shopName: opts.shopName || opts.project?.shopName || "سوبر ماركت المشروع",
    businessType: opts.project?.businessType || "supermarket",
    inviteCode: opts.inviteCode || opts.project?.inviteCode || "MASH33",
    cityRoomKey: opts.project?.cityRoomKey,
    lotId: opts.project?.lotId,
    joinMode: opts.project?.joinMode,
    shopLevel: Math.max(1, opts.shopLevel || 1),
    shopXp: Math.max(0, opts.shopXP || 0),
    groupCash: Math.round(opts.groupCash || 0),
    reputation: Math.round(opts.reputation || 0),
    hype: Math.round(opts.hype || 0),
    floorTier: Math.max(1, opts.floorTier || 1),
    lastPlayedAt: new Date().toISOString(),
    myRole: opts.myRole || opts.project?.myRole || "manager",
    members: opts.project?.members || [],
    snapshot: opts.snapshot,
  };
}

export function loadLocalFriendsCache(): FriendSummary[] {
  try {
    const raw = localStorage.getItem(FRIENDS_CACHE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FriendSummary[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalFriendsCache(list: FriendSummary[]): FriendSummary[] {
  try {
    localStorage.setItem(FRIENDS_CACHE_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
  return list;
}

export function computeLocalLeaderboardFallback(
  sort: GlobalLeaderboardSort,
  ownerId?: string,
  ownerName = "أنت",
): GlobalProjectLeaderboardEntry[] {
  const cached = loadSavedProjectsCache();
  const entries: GlobalProjectLeaderboardEntry[] = cached.map((p) => {
    const estStar = Math.max(1, Math.min(5, Number((2.6 + (p.reputation || 20) / 40).toFixed(1))));
    return {
      rank: 0,
      projectId: p.id,
      groupId: p.groupId,
      ownerId: p.ownerId,
      ownerName: p.members?.[0]?.displayName || ownerName,
      shopName: p.shopName,
      inviteCode: p.inviteCode,
      shopLevel: p.shopLevel || 1,
      shopXp: p.shopXp || 0,
      groupCash: Math.round(p.groupCash || 5000),
      starRating: estStar,
      teamSize: Math.max(1, p.members?.length || 1),
      lastPlayedAt: p.lastPlayedAt,
      isMine: Boolean(!ownerId || p.ownerId === ownerId),
    };
  });
  entries.sort((a, b) => {
    if (sort === "rating") return b.starRating - a.starRating || b.groupCash - a.groupCash;
    if (sort === "level") return b.shopLevel - a.shopLevel || b.shopXp - a.shopXp;
    return b.groupCash - a.groupCash;
  });
  return entries.map((e, i) => ({ ...e, rank: i + 1 }));
}

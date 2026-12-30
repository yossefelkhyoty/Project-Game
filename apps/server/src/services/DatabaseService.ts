import crypto from "node:crypto";
import {
  CHARACTER_SKIN_MAP,
  MAX_PLAYERS_PER_PROJECT,
  MAX_PROJECTS_PER_USER,
  OWNER_LOT_ID,
  generateFriendCode,
  getShopLevelInfo,
  normalizeInviteCode,
  pickNonRepetitiveTasks,
  resolveLotDef,
  type CharacterSkinId,
  type FriendRelationStatus,
  type FriendSummary,
  type GlobalLeaderboardSort,
  type GlobalProjectLeaderboardEntry,
  type MultiplayerJoinMode,
  type PlayerProfile,
  type ProjectJoinAlternative,
  type ProjectMemberSummary,
  type ProjectSummary,
  type SupermarketLotId,
} from "@mashro3/shared";
import type {
  FurnitureKind,
  LedgerEntry,
  LiveTaskRecord,
  PlacedDecorRecord,
  PlacedFurnitureRecord,
  RoleId,
  ShelfSlotRecord,
  ShiftSummary,
} from "@mashro3/shared/types";
import { getSupabaseAdmin, isSupabaseReady } from "../db/supabaseClient";
import type { StoreState } from "../rooms/StoreSchemas";
import { createDefaultSupermarketData, ensureSupermarketData, gameStore, type GroupRecord } from "../store";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAVE_DEBOUNCE_MS = 30_000;

export function isValidUuid(id?: string | null): boolean {
  return Boolean(id && UUID_RE.test(id));
}

export class ProjectFullError extends Error {
  public readonly code = "PROJECT_FULL";
  constructor(
    message: string,
    public readonly alternatives: ProjectJoinAlternative[] = [],
  ) {
    super(message);
    this.name = "ProjectFullError";
  }
}

export interface UpsertPlayerInput {
  id?: string;
  authUserId?: string | null;
  playerCode?: string;
  displayName: string;
  selectedSkin?: string;
  unlockedSkins?: CharacterSkinId[];
  isGuest?: boolean;
  email?: string;
  passwordHash?: string;
}

export interface LoadedProjectState {
  projectId: string;
  ownerId: string;
  inviteCode: string;
  cityRoomKey?: string;
  lotId: SupermarketLotId;
  joinMode: MultiplayerJoinMode;
  shopName: string;
  shopLevel: number;
  shopXp: number;
  groupCash: number;
  starRating: number;
  reputation: number;
  hype: number;
  floorTier: number;
  currentElectricityBill: number;
  unpaidElectricityBill: number;
  customersServedTotal: number;
  isOpen: boolean;
  furniture: PlacedFurnitureRecord[];
  quests: LiveTaskRecord[];
  completedQuestIds: string[];
  unlockedCategories: string[];
  hiredCleaner: boolean;
  currentDay: number;
  claimedQuestIds: string[];
  storeMeta: Record<string, unknown>;
}

export interface SaveProjectExtras {
  liveTasks?: LiveTaskRecord[];
  completedTaskIds?: string[];
  claimedQuestIds?: string[];
  previousDayQuestIds?: string[];
  unlockedCategories?: string[];
  currentDay?: number;
  placedDecor?: PlacedDecorRecord[];
  deptLevels?: Record<string, number>;
  retailPrices?: Record<string, number>;
  storageBoxes?: Record<string, number>;
  cityRoomKey?: string;
  joinMode?: MultiplayerJoinMode;
}

interface MemoryProjectRow {
  id: string;
  owner_id: string;
  invite_code: string;
  city_room_key?: string;
  shop_name: string;
  business_type: "supermarket";
  lot_id: SupermarketLotId;
  join_mode: MultiplayerJoinMode;
  shop_level: number;
  shop_xp: number;
  group_cash: number;
  star_rating: number;
  reputation: number;
  hype: number;
  floor_tier: number;
  current_electricity_bill: number;
  unpaid_electricity_bill: number;
  customers_served_total: number;
  is_open: boolean;
  unlocked_categories: string[];
  hired_cleaner: boolean;
  current_day: number;
  completed_quest_ids: string[];
  claimed_quest_ids: string[];
  store_meta: Record<string, unknown>;
  updated_at: string;
  created_at: string;
}

interface MemoryMemberRow {
  project_id: string;
  player_id: string;
  role: RoleId;
  joined_at: string;
}

interface MemoryFriendRow {
  player_id: string;
  friend_id: string;
  status: "pending" | "accepted";
  created_at: string;
}

export class DatabaseService {
  private memoryOnlyForTests: boolean;
  // In-memory store strictly for isolated unit tests ({ memoryOnlyForTests: true })
  private memPlayers = new Map<string, PlayerProfile & { email?: string; passwordHash?: string; authUserId?: string | null }>();
  private memPlayersByCode = new Map<string, string>();
  private memPlayersByEmail = new Map<string, string>();
  private memProjects = new Map<string, MemoryProjectRow>();
  private memMembers = new Map<string, MemoryMemberRow[]>(); // projectId -> members
  private memFurniture = new Map<string, PlacedFurnitureRecord[]>(); // projectId -> furniture
  private memQuests = new Map<string, LiveTaskRecord[]>(); // projectId -> quests
  private memFriends: MemoryFriendRow[] = [];

  private pendingSaveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private pendingPayloads = new Map<string, { snapshot: ReturnType<DatabaseService["extractStoreSnapshot"]> }>();

  constructor(opts?: { memoryOnlyForTests?: boolean }) {
    this.memoryOnlyForTests = Boolean(opts?.memoryOnlyForTests);
  }

  private client() {
    if (this.memoryOnlyForTests) return null;
    return getSupabaseAdmin();
  }

  public isConfigured(): boolean {
    if (this.memoryOnlyForTests) return false;
    return isSupabaseReady();
  }

  private sanitizeSkin(skin?: string): CharacterSkinId {
    return skin && CHARACTER_SKIN_MAP[skin] ? (skin as CharacterSkinId) : "mr_hazem";
  }

  private allocateMemoryPlayerCode(): string {
    let code = generateFriendCode();
    while (this.memPlayersByCode.has(code)) {
      code = generateFriendCode();
    }
    return code;
  }

  private mapPlayerRow(row: Record<string, unknown>): PlayerProfile {
    const skins = Array.isArray(row.unlocked_skins)
      ? (row.unlocked_skins as CharacterSkinId[])
      : (["mr_hazem", "abdelaty", "abdo_elbalf", "eyad_elmogy", "ahmed_magdy", "marwan_serry", "manager", "marketing", "ops", "finance"] as CharacterSkinId[]);
    return {
      userId: String(row.id),
      friendCode: String(row.player_code || ""),
      displayName: String(row.display_name || "شريك"),
      selectedSkin: this.sanitizeSkin(String(row.selected_skin || "mr_hazem")),
      unlockedSkins: skins,
      isGuest: row.is_guest !== false,
      email: row.email ? String(row.email) : undefined,
      createdAt: String(row.created_at || new Date().toISOString()),
    };
  }

  // ------------------------------------------------------------------
  // Players
  // ------------------------------------------------------------------
  public async getNextGuestDisplayName(): Promise<string> {
    let maxNum = 0;
    const scanName = (raw: string) => {
      const m = /^(?:Guest|زائر)\s+(\d+)$/i.exec(raw.trim());
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    };
    for (const p of this.memPlayers.values()) {
      scanName(p.displayName);
    }
    const sb = this.client();
    if (sb) {
      try {
        const { data } = await sb
          .from("players")
          .select("display_name")
          .ilike("display_name", "Guest %")
          .limit(500);
        for (const row of data || []) {
          scanName(String((row as { display_name?: string }).display_name || ""));
        }
      } catch {
        // ignore query error and fall back to memory counter
      }
    }
    return `Guest ${maxNum + 1}`;
  }

  public async upsertPlayer(input: UpsertPlayerInput): Promise<PlayerProfile> {
    const id = isValidUuid(input.id) ? input.id! : crypto.randomUUID();
    const existingMem = this.memPlayers.get(id);
    const code = normalizeInviteCode(input.playerCode || existingMem?.friendCode || "") || this.allocateMemoryPlayerCode();
    const cleanName = String(input.displayName || existingMem?.displayName || "شريك").trim().slice(0, 24) || "شريك";
    const selectedSkin = this.sanitizeSkin(input.selectedSkin || existingMem?.selectedSkin);
    const unlockedSkins: CharacterSkinId[] = input.unlockedSkins || existingMem?.unlockedSkins || [
      "mr_hazem",
      "abdelaty",
      "abdo_elbalf",
      "eyad_elmogy",
      "ahmed_magdy",
      "marwan_serry",
      "manager",
      "marketing",
      "ops",
      "finance",
    ];
    const nowIso = new Date().toISOString();

    const profile: PlayerProfile & { email?: string; passwordHash?: string; authUserId?: string | null } = {
      userId: id,
      friendCode: code,
      displayName: cleanName,
      selectedSkin,
      unlockedSkins,
      isGuest: input.isGuest ?? existingMem?.isGuest ?? true,
      email: input.email ?? existingMem?.email,
      passwordHash: input.passwordHash ?? existingMem?.passwordHash,
      authUserId: input.authUserId ?? existingMem?.authUserId ?? null,
      createdAt: existingMem?.createdAt || nowIso,
    };

    this.memPlayers.set(id, profile);
    this.memPlayersByCode.set(code, id);
    if (profile.email) {
      this.memPlayersByEmail.set(profile.email.toLowerCase(), id);
    }

    const sb = this.client();
    if (sb) {
      const payload: Record<string, unknown> = {
        id,
        player_code: code,
        display_name: cleanName,
        selected_skin: selectedSkin,
        unlocked_skins: unlockedSkins,
        is_guest: profile.isGuest,
        last_seen_at: nowIso,
      };
      if (profile.authUserId) payload.auth_user_id = profile.authUserId;
      if (profile.email) payload.email = profile.email.toLowerCase();
      if (profile.passwordHash) payload.password_hash = profile.passwordHash;

      const { data, error } = await sb
        .from("players")
        .upsert(payload, { onConflict: "id" })
        .select("*")
        .single();
      if (error) {
        throw new Error(`Supabase players upsert failed: ${error.message}`);
      }
      if (data) {
        const mapped = this.mapPlayerRow(data as Record<string, unknown>);
        this.memPlayers.set(mapped.userId, { ...profile, ...mapped });
        if (mapped.friendCode) this.memPlayersByCode.set(mapped.friendCode, mapped.userId);
        return mapped;
      }
    }

    return {
      userId: profile.userId,
      friendCode: profile.friendCode,
      displayName: profile.displayName,
      selectedSkin: profile.selectedSkin,
      unlockedSkins: profile.unlockedSkins,
      isGuest: profile.isGuest,
      email: profile.email,
      createdAt: profile.createdAt,
    };
  }

  public async getPlayerById(playerId?: string): Promise<PlayerProfile | null> {
    if (!playerId) return null;
    const sb = this.client();
    if (sb && isValidUuid(playerId)) {
      const { data, error } = await sb.from("players").select("*").eq("id", playerId).maybeSingle();
      if (!error && data) {
        const mapped = this.mapPlayerRow(data as Record<string, unknown>);
        this.memPlayers.set(mapped.userId, { ...mapped });
        if (mapped.friendCode) this.memPlayersByCode.set(mapped.friendCode, mapped.userId);
        return mapped;
      }
    }
    const mem = this.memPlayers.get(playerId);
    if (!mem) return null;
    const { passwordHash: _ph, authUserId: _au, ...safe } = mem;
    return safe;
  }

  public async getPlayerByCode(code: string): Promise<PlayerProfile | null> {
    const clean = normalizeInviteCode(code);
    if (!clean) return null;
    const sb = this.client();
    if (sb) {
      const { data, error } = await sb
        .from("players")
        .select("*")
        .ilike("player_code", clean)
        .maybeSingle();
      if (!error && data) {
        const mapped = this.mapPlayerRow(data as Record<string, unknown>);
        this.memPlayers.set(mapped.userId, { ...mapped });
        if (mapped.friendCode) this.memPlayersByCode.set(mapped.friendCode, mapped.userId);
        return mapped;
      }
    }
    const memId = this.memPlayersByCode.get(clean);
    if (memId) return this.getPlayerById(memId);
    for (const p of this.memPlayers.values()) {
      if (p.displayName.toLowerCase() === code.trim().toLowerCase()) {
        const { passwordHash: _ph, authUserId: _au, ...safe } = p;
        return safe;
      }
    }
    return null;
  }

  public async getPlayerWithCredentialsById(
    playerId: string,
  ): Promise<{ profile: PlayerProfile; passwordHash?: string } | null> {
    if (!playerId) return null;
    const sb = this.client();
    if (sb && isValidUuid(playerId)) {
      const { data, error } = await sb.from("players").select("*").eq("id", playerId).maybeSingle();
      if (!error && data) {
        const row = data as Record<string, unknown>;
        const profile = this.mapPlayerRow(row);
        const pwHash = row.password_hash ? String(row.password_hash) : undefined;
        this.memPlayers.set(profile.userId, { ...profile, passwordHash: pwHash });
        if (profile.email) this.memPlayersByEmail.set(profile.email.toLowerCase(), profile.userId);
        return { profile, passwordHash: pwHash };
      }
    }
    const mem = this.memPlayers.get(playerId);
    if (!mem) return null;
    const { passwordHash, authUserId: _au, ...safe } = mem;
    return { profile: safe, passwordHash };
  }

  public async updatePlayerPassword(playerId: string, passwordHash: string): Promise<PlayerProfile> {
    const creds = await this.getPlayerWithCredentialsById(playerId);
    if (!creds) throw new Error("المستخدم غير موجود.");
    const { profile } = creds;
    const updated = await this.upsertPlayer({
      id: profile.userId,
      playerCode: profile.friendCode,
      displayName: profile.displayName,
      selectedSkin: profile.selectedSkin,
      unlockedSkins: profile.unlockedSkins,
      isGuest: false,
      email: profile.email,
      passwordHash,
    });
    const mem = this.memPlayers.get(playerId);
    if (mem) {
      this.memPlayers.set(playerId, { ...mem, passwordHash, isGuest: false, email: profile.email });
    }
    return updated;
  }

  public async getPlayerWithCredentialsByEmail(
    emailRaw: string,
  ): Promise<{ profile: PlayerProfile; passwordHash?: string } | null> {
    const email = String(emailRaw || "").trim().toLowerCase();
    if (!email) return null;
    const sb = this.client();
    if (sb) {
      const { data, error } = await sb.from("players").select("*").eq("email", email).maybeSingle();
      if (!error && data) {
        const row = data as Record<string, unknown>;
        const profile = this.mapPlayerRow(row);
        const pwHash = row.password_hash ? String(row.password_hash) : undefined;
        this.memPlayers.set(profile.userId, { ...profile, passwordHash: pwHash });
        this.memPlayersByEmail.set(email, profile.userId);
        return { profile, passwordHash: pwHash };
      }
    }
    const memId = this.memPlayersByEmail.get(email);
    const mem = memId ? this.memPlayers.get(memId) : undefined;
    if (!mem) return null;
    const { passwordHash, authUserId: _au, ...safe } = mem;
    return { profile: safe, passwordHash };
  }

  // ------------------------------------------------------------------
  // Projects (Up to 3 Save Slots per Player)
  // ------------------------------------------------------------------
  private buildSummaryFromRow(
    row: MemoryProjectRow,
    members: MemoryMemberRow[],
    viewerPlayerId: string,
  ): ProjectSummary {
    const memberSummaries: ProjectMemberSummary[] = members.map((m) => {
      const prof = this.memPlayers.get(m.player_id);
      return {
        userId: m.player_id,
        displayName: prof?.displayName || "شريك",
        selectedSkin: prof?.selectedSkin || "mr_hazem",
        role: m.role,
        joinedAt: m.joined_at,
      };
    });
    const mine = members.find((m) => m.player_id === viewerPlayerId);
    const grp = gameStore.getGroup(row.id);
    return {
      id: row.id,
      groupId: row.id,
      ownerId: row.owner_id,
      shopName: grp?.name || row.shop_name,
      businessType: row.business_type || "supermarket",
      inviteCode: row.invite_code,
      cityRoomKey: row.city_room_key,
      lotId: row.lot_id || OWNER_LOT_ID,
      joinMode: row.join_mode || "coop",
      shopLevel: Math.max(1, getShopLevelInfo(grp?.xp ?? row.shop_xp).level),
      shopXp: grp?.xp ?? row.shop_xp,
      groupCash: Math.round(grp?.cash ?? row.group_cash),
      reputation: Math.round(grp?.reputation ?? row.reputation),
      hype: Math.round(grp?.hype ?? row.hype),
      floorTier: Math.max(1, grp?.supermarket?.gridTier ?? row.floor_tier),
      lastPlayedAt: row.updated_at || row.created_at,
      myRole: mine?.role || "manager",
      members: memberSummaries,
    };
  }

  public async listPlayerProjects(playerId: string): Promise<ProjectSummary[]> {
    if (!playerId) return [];
    const sb = this.client();
    if (sb && isValidUuid(playerId)) {
      try {
        const { data: memberRows } = await sb
          .from("project_members")
          .select("project_id")
          .eq("player_id", playerId);

        const memberProjectIds = (memberRows || []).map((r: { project_id: string }) => r.project_id);
        let query = sb.from("projects").select("*").order("updated_at", { ascending: false }).limit(MAX_PROJECTS_PER_USER);
        if (memberProjectIds.length > 0) {
          query = query.or(`owner_id.eq.${playerId},id.in.(${memberProjectIds.join(",")})`);
        } else {
          query = query.eq("owner_id", playerId);
        }

        const { data: projRows, error } = await query;
        if (!error && Array.isArray(projRows)) {
          const projectIds = projRows.map((p: Record<string, unknown>) => String(p.id));
          const allMembers = new Map<string, MemoryMemberRow[]>();

          if (projectIds.length > 0) {
            const { data: memData } = await sb
              .from("project_members")
              .select("project_id, player_id, role, joined_at")
              .in("project_id", projectIds);
            const playerIdsToLoad = new Set<string>();
            for (const m of (memData || []) as Array<Record<string, unknown>>) {
              const pid = String(m.project_id);
              const uid = String(m.player_id);
              playerIdsToLoad.add(uid);
              const arr = allMembers.get(pid) || [];
              arr.push({
                project_id: pid,
                player_id: uid,
                role: (String(m.role || "manager") as RoleId),
                joined_at: String(m.joined_at || new Date().toISOString()),
              });
              allMembers.set(pid, arr);
            }
            if (playerIdsToLoad.size > 0) {
              const { data: profs } = await sb
                .from("players")
                .select("*")
                .in("id", Array.from(playerIdsToLoad));
              for (const pr of (profs || []) as Array<Record<string, unknown>>) {
                const mapped = this.mapPlayerRow(pr);
                this.memPlayers.set(mapped.userId, { ...mapped });
              }
            }
          }

          return projRows.slice(0, MAX_PROJECTS_PER_USER).map((raw: Record<string, unknown>) => {
            const row = this.normalizeProjectRow(raw);
            this.memProjects.set(row.id, row);
            const mems = allMembers.get(row.id) || [];
            this.memMembers.set(row.id, mems);
            return this.buildSummaryFromRow(row, mems, playerId);
          });
        }
        return [];
      } catch (err) {
        console.warn("[DatabaseService] listPlayerProjects Supabase error:", (err as Error).message);
        return [];
      }
    }

    const out: ProjectSummary[] = [];
    for (const row of this.memProjects.values()) {
      const mems = this.memMembers.get(row.id) || [];
      if (row.owner_id === playerId || mems.some((m) => m.player_id === playerId)) {
        out.push(this.buildSummaryFromRow(row, mems, playerId));
      }
    }
    return out
      .sort((a, b) => Date.parse(b.lastPlayedAt) - Date.parse(a.lastPlayedAt))
      .slice(0, MAX_PROJECTS_PER_USER);
  }

  private normalizeProjectRow(raw: Record<string, unknown>): MemoryProjectRow {
    return {
      id: String(raw.id),
      owner_id: String(raw.owner_id || ""),
      invite_code: String(raw.invite_code || "MASH33"),
      city_room_key: raw.city_room_key ? String(raw.city_room_key) : undefined,
      shop_name: String(raw.shop_name || "سوبر ماركت"),
      business_type: "supermarket",
      lot_id: (resolveLotDef(raw.lot_id ? String(raw.lot_id) : OWNER_LOT_ID).id),
      join_mode: raw.join_mode === "competitive" ? "competitive" : "coop",
      shop_level: Math.max(1, Number(raw.shop_level ?? 1)),
      shop_xp: Math.max(0, Number(raw.shop_xp ?? 0)),
      group_cash: Number(raw.group_cash ?? 5000),
      star_rating: Number(raw.star_rating ?? 3.0),
      reputation: Number(raw.reputation ?? 25),
      hype: Number(raw.hype ?? 15),
      floor_tier: Math.max(1, Number(raw.floor_tier ?? 1)),
      current_electricity_bill: Number(raw.current_electricity_bill ?? 0),
      unpaid_electricity_bill: Number(raw.unpaid_electricity_bill ?? 0),
      customers_served_total: Number(raw.customers_served_total ?? 0),
      is_open: Boolean(raw.is_open),
      unlocked_categories: Array.isArray(raw.unlocked_categories)
        ? (raw.unlocked_categories as string[])
        : ["dairy_drinks", "snacks_grocery"],
      hired_cleaner: Boolean(raw.hired_cleaner),
      current_day: Math.max(1, Number(raw.current_day ?? 1)),
      completed_quest_ids: Array.isArray(raw.completed_quest_ids) ? (raw.completed_quest_ids as string[]) : [],
      claimed_quest_ids: Array.isArray(raw.claimed_quest_ids) ? (raw.claimed_quest_ids as string[]) : [],
      store_meta: (raw.store_meta && typeof raw.store_meta === "object"
        ? (raw.store_meta as Record<string, unknown>)
        : {}),
      updated_at: String(raw.updated_at || new Date().toISOString()),
      created_at: String(raw.created_at || new Date().toISOString()),
    };
  }

  public async createProject(
    ownerId: string,
    shopName: string,
    inviteCode: string,
    opts?: {
      role?: RoleId;
      cityRoomKey?: string;
      lotId?: SupermarketLotId;
      joinMode?: MultiplayerJoinMode;
    },
  ): Promise<ProjectSummary> {
    const existing = await this.listPlayerProjects(ownerId);
    if (existing.length >= MAX_PROJECTS_PER_USER) {
      throw new Error(
        `MAX_PROJECTS_REACHED: وصلت للحد الأقصى (${MAX_PROJECTS_PER_USER} مشاريع). احذف مشروعاً لفتح خانة جديدة.`,
      );
    }

    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const cleanInvite = normalizeInviteCode(inviteCode) || "MASH33";
    const ownerProf = await this.getPlayerById(ownerId);
    const cleanShopName = String(shopName || "").trim().slice(0, 36) || `سوبر ماركت ${ownerProf?.displayName || "الصحاب"}`;
    const defaultSm = createDefaultSupermarketData();
    const role: RoleId = opts?.role || "manager";

    const row: MemoryProjectRow = {
      id,
      owner_id: ownerId,
      invite_code: cleanInvite,
      city_room_key: opts?.cityRoomKey,
      shop_name: cleanShopName,
      business_type: "supermarket",
      lot_id: opts?.lotId || OWNER_LOT_ID,
      join_mode: opts?.joinMode || "coop",
      shop_level: 1,
      shop_xp: 0,
      group_cash: 5000,
      star_rating: 3.0,
      reputation: 25,
      hype: 15,
      floor_tier: 1,
      current_electricity_bill: 0,
      unpaid_electricity_bill: 0,
      customers_served_total: 0,
      is_open: false,
      unlocked_categories: ["dairy_drinks", "snacks_grocery"],
      hired_cleaner: false,
      current_day: 1,
      completed_quest_ids: [],
      claimed_quest_ids: [],
      store_meta: {
        retailPrices: defaultSm.retailPrices,
        storageBoxes: defaultSm.storageBoxes,
        departmentLevels: defaultSm.departmentLevels,
        floorTheme: defaultSm.floorTheme,
        wallTheme: defaultSm.wallTheme,
        decorProps: defaultSm.decorProps,
        placedDecor: defaultSm.placedDecor,
        completedTaskIds: [],
        onboardingSteps: defaultSm.onboardingSteps,
        onboardingClaimed: false,
        onboardingSkipped: false,
      },
      updated_at: nowIso,
      created_at: nowIso,
    };

    const members: MemoryMemberRow[] = [
      { project_id: id, player_id: ownerId, role, joined_at: nowIso },
    ];

    this.memProjects.set(id, row);
    this.memMembers.set(id, members);
    this.memFurniture.set(id, defaultSm.furniture);
    this.memQuests.set(id, defaultSm.liveTasks || pickNonRepetitiveTasks(3));

    // Seed matching GroupRecord in gameStore RAM
    const grp = gameStore.createGroup(cleanShopName, id, cleanInvite);
    grp.supermarket = defaultSm;

    const sb = this.client();
    if (sb && isValidUuid(ownerId)) {
      const { error: projErr } = await sb.from("projects").insert({
        id: row.id,
        owner_id: row.owner_id,
        invite_code: row.invite_code,
        city_room_key: row.city_room_key || null,
        shop_name: row.shop_name,
        business_type: row.business_type,
        lot_id: row.lot_id,
        join_mode: row.join_mode,
        shop_level: row.shop_level,
        shop_xp: row.shop_xp,
        group_cash: row.group_cash,
        star_rating: row.star_rating,
        reputation: row.reputation,
        hype: row.hype,
        floor_tier: row.floor_tier,
        current_electricity_bill: row.current_electricity_bill,
        unpaid_electricity_bill: row.unpaid_electricity_bill,
        customers_served_total: row.customers_served_total,
        is_open: row.is_open,
        unlocked_categories: row.unlocked_categories,
        hired_cleaner: row.hired_cleaner,
        current_day: row.current_day,
        completed_quest_ids: row.completed_quest_ids,
        claimed_quest_ids: row.claimed_quest_ids,
        store_meta: row.store_meta,
      });
      if (projErr) {
        this.memProjects.delete(id);
        this.memMembers.delete(id);
        throw new Error(projErr.message);
      }

      await sb.from("project_members").upsert(
        { project_id: id, player_id: ownerId, role },
        { onConflict: "project_id,player_id" },
      );

      if (defaultSm.furniture.length > 0) {
        await sb.from("project_furniture").upsert(
          defaultSm.furniture.map((f) => this.toFurnitureDbRow(id, f)),
          { onConflict: "project_id,furniture_uid" },
        );
      }
      const starterQuests = this.memQuests.get(id) || [];
      if (starterQuests.length > 0) {
        await sb.from("project_quests").upsert(
          starterQuests.map((q) => this.toQuestDbRow(id, q)),
          { onConflict: "project_id,quest_id,day_number" },
        );
      }
    }

    return this.buildSummaryFromRow(row, members, ownerId);
  }

  public async joinProjectMember(inviteCodeRaw: string, playerId: string, role: RoleId = "ops"): Promise<ProjectSummary> {
    const cleanCode = normalizeInviteCode(inviteCodeRaw);
    if (cleanCode.length < 4) throw new Error("اكتب كود الدعوة المكون من 6 حروف.");

    let row = Array.from(this.memProjects.values()).find((p) => p.invite_code === cleanCode);
    const sb = this.client();
    if (!row && sb) {
      const { data } = await sb.from("projects").select("*").eq("invite_code", cleanCode).maybeSingle();
      if (data) {
        row = this.normalizeProjectRow(data as Record<string, unknown>);
        this.memProjects.set(row.id, row);
      }
    }
    if (!row) {
      throw new Error("INVITE_NOT_FOUND: كود الدعوة غير موجود أو تم حذف المشروع.");
    }

    let members = this.memMembers.get(row.id) || [];
    if (sb && isValidUuid(row.id)) {
      const { data: dbMems } = await sb
        .from("project_members")
        .select("project_id, player_id, role, joined_at")
        .eq("project_id", row.id);
      if (Array.isArray(dbMems)) {
        members = dbMems.map((m: Record<string, unknown>) => ({
          project_id: String(m.project_id),
          player_id: String(m.player_id),
          role: String(m.role || "ops") as RoleId,
          joined_at: String(m.joined_at || new Date().toISOString()),
        }));
      }
    }

    const existing = members.find((m) => m.player_id === playerId);
    if (!existing) {
      // The owner always has a seat in their own project, even on legacy rows missing the owner member row.
      const isOwner = row.owner_id === playerId;
      if (!isOwner) {
        const currentProjects = await this.listPlayerProjects(playerId);
        if (currentProjects.length >= MAX_PROJECTS_PER_USER) {
          throw new Error(`MAX_PROJECTS_REACHED: لديك بالفعل ${MAX_PROJECTS_PER_USER} مشاريع نشطة. احذف مشروعاً للانضمام.`);
        }
        if (this.countEffectiveTeamMembers(row, members) >= MAX_PLAYERS_PER_PROJECT) {
          const alternatives = await this.findJoinAlternatives(row, row.id);
          throw new ProjectFullError(
            `PROJECT_FULL: هذا المشروع وصل للحد الأقصى (${MAX_PLAYERS_PER_PROJECT} لاعبين).`,
            alternatives,
          );
        }
      }
      const entry: MemoryMemberRow = {
        project_id: row.id,
        player_id: playerId,
        role,
        joined_at: new Date().toISOString(),
      };
      members.push(entry);
      if (sb && isValidUuid(row.id) && isValidUuid(playerId)) {
        const { error } = await sb.from("project_members").insert({
          project_id: row.id,
          player_id: playerId,
          role,
        });
        if (error) throw new Error(error.message);
      }
    } else if (role) {
      existing.role = role;
      if (sb && isValidUuid(row.id) && isValidUuid(playerId)) {
        await sb
          .from("project_members")
          .update({ role })
          .eq("project_id", row.id)
          .eq("player_id", playerId);
      }
    }

    row.updated_at = new Date().toISOString();
    this.memMembers.set(row.id, members);
    return this.buildSummaryFromRow(row, members, playerId);
  }

  /**
   * Owner always occupies one of the 4 team slots. Legacy rows created before the
   * owner member row existed still count the owner so those teams can't exceed 4.
   */
  private countEffectiveTeamMembers(row: MemoryProjectRow, members: MemoryMemberRow[]): number {
    const ids = new Set(members.map((m) => m.player_id));
    if (row.owner_id) ids.add(row.owner_id);
    return ids.size;
  }

  private async loadProjectWithMembers(
    projectId: string,
  ): Promise<{ row: MemoryProjectRow; members: MemoryMemberRow[] } | null> {
    let row = this.memProjects.get(projectId);
    const sb = this.client();
    if (!row && sb && isValidUuid(projectId)) {
      const { data } = await sb.from("projects").select("*").eq("id", projectId).maybeSingle();
      if (data) {
        row = this.normalizeProjectRow(data as Record<string, unknown>);
        this.memProjects.set(row.id, row);
      }
    }
    if (!row) return null;
    let members = this.memMembers.get(row.id) || [];
    if (sb && isValidUuid(row.id)) {
      const { data: dbMems } = await sb
        .from("project_members")
        .select("project_id, player_id, role, joined_at")
        .eq("project_id", row.id);
      if (Array.isArray(dbMems)) {
        members = dbMems.map((m: Record<string, unknown>) => ({
          project_id: String(m.project_id),
          player_id: String(m.player_id),
          role: String(m.role || "ops") as RoleId,
          joined_at: String(m.joined_at || new Date().toISOString()),
        }));
        this.memMembers.set(row.id, members);
      }
    }
    return { row, members };
  }

  private async findJoinAlternatives(
    fullRow: MemoryProjectRow,
    excludeProjectId: string,
  ): Promise<ProjectJoinAlternative[]> {
    const cityKey = normalizeInviteCode(fullRow.city_room_key || fullRow.invite_code);
    if (!cityKey) return [];
    const candidates: Array<{ row: MemoryProjectRow; members: MemoryMemberRow[] }> = [];
    const sb = this.client();
    if (sb) {
      try {
        const { data: rows } = await sb
          .from("projects")
          .select("*")
          .or(`invite_code.eq.${cityKey},city_room_key.eq.${cityKey}`);
        const dbRows = (rows || []) as Array<Record<string, unknown>>;
        if (dbRows.length > 0) {
          const ids = dbRows.map((r) => String(r.id));
          const { data: memRows } = await sb
            .from("project_members")
            .select("project_id, player_id, role, joined_at")
            .in("project_id", ids);
          const byProject = new Map<string, MemoryMemberRow[]>();
          for (const m of (memRows || []) as Array<Record<string, unknown>>) {
            const pid = String(m.project_id);
            const arr = byProject.get(pid) || [];
            arr.push({
              project_id: pid,
              player_id: String(m.player_id),
              role: String(m.role || "ops") as RoleId,
              joined_at: String(m.joined_at || new Date().toISOString()),
            });
            byProject.set(pid, arr);
          }
          for (const raw of dbRows) {
            const r = this.normalizeProjectRow(raw);
            const belongs =
              normalizeInviteCode(r.invite_code) === cityKey ||
              normalizeInviteCode(r.city_room_key || "") === cityKey;
            if (belongs) candidates.push({ row: r, members: byProject.get(r.id) || [] });
          }
        }
      } catch {
        // fall through to cached rows
      }
    }
    if (candidates.length === 0) {
      for (const r of this.memProjects.values()) {
        const belongs =
          normalizeInviteCode(r.invite_code) === cityKey ||
          normalizeInviteCode(r.city_room_key || "") === cityKey;
        if (belongs) candidates.push({ row: r, members: this.memMembers.get(r.id) || [] });
      }
    }
    const alternatives: ProjectJoinAlternative[] = [];
    for (const c of candidates) {
      if (c.row.id === excludeProjectId) continue;
      const memberCount = this.countEffectiveTeamMembers(c.row, c.members);
      if (memberCount >= MAX_PLAYERS_PER_PROJECT) continue;
      alternatives.push({
        projectId: c.row.id,
        shopName: gameStore.getGroup(c.row.id)?.name || c.row.shop_name,
        inviteCode: c.row.invite_code,
        ownerName: this.memPlayers.get(c.row.owner_id)?.displayName,
        memberCount,
        maxMembers: MAX_PLAYERS_PER_PROJECT,
        freeSlots: MAX_PLAYERS_PER_PROJECT - memberCount,
      });
    }
    return alternatives.sort((a, b) => b.freeSlots - a.freeSlots).slice(0, 5);
  }

  private async removeProjectMemberRow(projectId: string, playerId: string): Promise<void> {
    const members = this.memMembers.get(projectId) || [];
    this.memMembers.set(projectId, members.filter((m) => m.player_id !== playerId));
    const sb = this.client();
    if (sb && isValidUuid(projectId) && isValidUuid(playerId)) {
      await sb.from("project_members").delete().eq("project_id", projectId).eq("player_id", playerId);
    }
  }

  /** Frees the player's seat in a project (a member can re-join later if a seat is free). */
  public async leaveProjectMember(projectId: string, playerId: string): Promise<void> {
    const loaded = await this.loadProjectWithMembers(projectId);
    if (!loaded) throw new Error("المشروع غير موجود.");
    if (loaded.row.owner_id === playerId) {
      throw new Error("OWNER_CANNOT_LEAVE: أنت مالك المشروع — احذف المشروع بدلاً من مغادرته.");
    }
    if (!loaded.members.some((m) => m.player_id === playerId)) {
      throw new Error("أنت لست عضواً في هذا الفريق.");
    }
    await this.removeProjectMemberRow(projectId, playerId);
  }

  /** Owner-only kick: removes another member's row and frees a seat. */
  public async kickProjectMember(
    projectId: string,
    ownerId: string,
    targetPlayerId: string,
  ): Promise<ProjectSummary> {
    const loaded = await this.loadProjectWithMembers(projectId);
    if (!loaded) throw new Error("المشروع غير موجود.");
    const { row, members } = loaded;
    if (row.owner_id !== ownerId) throw new Error("فقط مالك المشروع يمكنه طرد الأعضاء.");
    if (!targetPlayerId || targetPlayerId === ownerId || targetPlayerId === row.owner_id) {
      throw new Error("لا يمكن للمالك طرد نفسه.");
    }
    if (!members.some((m) => m.player_id === targetPlayerId)) {
      throw new Error("العضو غير موجود في الفريق.");
    }
    await this.removeProjectMemberRow(projectId, targetPlayerId);
    const remaining = members.filter((m) => m.player_id !== targetPlayerId);
    this.memMembers.set(projectId, remaining);
    return this.buildSummaryFromRow(row, remaining, ownerId);
  }

  public async deleteProject(projectId: string, ownerId: string): Promise<void> {
    const timer = this.pendingSaveTimers.get(projectId);
    if (timer) {
      clearTimeout(timer);
      this.pendingSaveTimers.delete(projectId);
    }
    this.pendingPayloads.delete(projectId);

    let row = this.memProjects.get(projectId);
    const sb = this.client();
    if (!row && sb && isValidUuid(projectId)) {
      const { data } = await sb.from("projects").select("*").eq("id", projectId).maybeSingle();
      if (data) row = this.normalizeProjectRow(data as Record<string, unknown>);
    }
    if (!row) throw new Error("المشروع غير موجود.");

    const members = this.memMembers.get(projectId) || [];
    if (row.owner_id === ownerId || members.length <= 1) {
      this.memProjects.delete(projectId);
      this.memMembers.delete(projectId);
      this.memFurniture.delete(projectId);
      this.memQuests.delete(projectId);
      if (sb && isValidUuid(projectId)) {
        await sb.from("projects").delete().eq("id", projectId);
      }
    } else {
      const remaining = members.filter((m) => m.player_id !== ownerId);
      this.memMembers.set(projectId, remaining);
      if (sb && isValidUuid(projectId) && isValidUuid(ownerId)) {
        await sb
          .from("project_members")
          .delete()
          .eq("project_id", projectId)
          .eq("player_id", ownerId);
      }
    }
  }

  /**
   * Migrates projects & co-op memberships from a temporary guest player UUID
   * to a newly authenticated player UUID (respecting the 3-slot limit).
   */
  public async migratePlayerOwnership(fromGuestId: string, toPlayerId: string): Promise<number> {
    if (!fromGuestId || !toPlayerId || fromGuestId === toPlayerId) return 0;
    const targetExisting = await this.listPlayerProjects(toPlayerId);
    let remainingSlots = Math.max(0, MAX_PROJECTS_PER_USER - targetExisting.length);
    if (remainingSlots <= 0) return 0;

    let migrated = 0;
    const sb = this.client();
    if (sb && isValidUuid(fromGuestId) && isValidUuid(toPlayerId)) {
      const { data: guestProjs } = await sb
        .from("projects")
        .select("id")
        .eq("owner_id", fromGuestId)
        .order("updated_at", { ascending: false });
      for (const row of (guestProjs || []) as Array<{ id: string }>) {
        if (remainingSlots <= 0) break;
        const { error: upErr } = await sb
          .from("projects")
          .update({ owner_id: toPlayerId })
          .eq("id", row.id);
        if (!upErr) {
          await sb
            .from("project_members")
            .update({ player_id: toPlayerId })
            .eq("project_id", row.id)
            .eq("player_id", fromGuestId);
          migrated += 1;
          remainingSlots -= 1;
        }
      }
      return migrated;
    }

    for (const proj of this.memProjects.values()) {
      if (remainingSlots <= 0) break;
      if (proj.owner_id === fromGuestId) {
        proj.owner_id = toPlayerId;
        const mems = this.memMembers.get(proj.id) || [];
        for (const m of mems) {
          if (m.player_id === fromGuestId) m.player_id = toPlayerId;
        }
        migrated += 1;
        remainingSlots -= 1;
      }
    }
    return migrated;
  }

  // ------------------------------------------------------------------
  // Project Hydration & Debounced/Immediate Persistence
  // ------------------------------------------------------------------
  public async loadProjectState(projectId: string): Promise<LoadedProjectState | null> {
    if (!projectId) return null;
    const sb = this.client();
    if (sb && isValidUuid(projectId)) {
      try {
        const [{ data: projRaw }, { data: furnRows }, { data: questRows }] = await Promise.all([
          sb.from("projects").select("*").eq("id", projectId).maybeSingle(),
          sb.from("project_furniture").select("*").eq("project_id", projectId),
          sb.from("project_quests").select("*").eq("project_id", projectId),
        ]);
        if (projRaw) {
          const row = this.normalizeProjectRow(projRaw as Record<string, unknown>);
          const furniture: PlacedFurnitureRecord[] = Array.isArray(furnRows)
            ? furnRows.map((r: Record<string, unknown>) => this.fromFurnitureDbRow(r))
            : [];
          const quests: LiveTaskRecord[] = [];
          const completedQuestIds: string[] = [];
          const dbClaimedKeys: string[] = [];
          if (Array.isArray(questRows)) {
            for (const q of questRows as Array<Record<string, unknown>>) {
              const qData = (q.quest_data && typeof q.quest_data === "object"
                ? (q.quest_data as Record<string, unknown>)
                : {});
              const completed = Boolean(q.completed);
              const claimed = Boolean(q.claimed);
              const dayNum = Math.max(1, Number(q.day_number ?? qData.dayNumber ?? row.current_day ?? 1));
              const qId = String(q.quest_id);
              const mId = qData.milestoneId ? String(qData.milestoneId) : undefined;
              const isDaily = Boolean(qData.daily);
              if (completed && !isDaily) completedQuestIds.push(mId || qId);
              if (claimed) dbClaimedKeys.push(`day_${dayNum}:${mId || qId}`);
              if (qData.titleAr && dayNum === row.current_day) {
                quests.push({
                  id: qId,
                  milestoneId: mId,
                  kind: String(qData.kind || "stock_items") as LiveTaskRecord["kind"],
                  titleAr: String(qData.titleAr),
                  emoji: String(qData.emoji || "🎯"),
                  target: Number(qData.target ?? 1),
                  progress: Number(q.progress ?? 0),
                  rewardCash: Number(qData.rewardCash ?? 200),
                  rewardXp: Number(qData.rewardXp ?? 100),
                  perkTextAr: qData.perkTextAr ? String(qData.perkTextAr) : undefined,
                  completed,
                  claimed,
                  dayNumber: dayNum,
                  daily: isDaily || undefined,
                  requiredCategory: qData.requiredCategory ? String(qData.requiredCategory) : undefined,
                });
              }
            }
          }

          this.memProjects.set(projectId, row);
          if (furniture.length > 0) this.memFurniture.set(projectId, furniture);
          if (quests.length > 0) this.memQuests.set(projectId, quests);

          const metaIds = Array.isArray(row.store_meta.completedTaskIds)
            ? (row.store_meta.completedTaskIds as string[])
            : [];
          const mergedCompleted = Array.from(new Set([...row.completed_quest_ids, ...metaIds, ...completedQuestIds]));
          const metaClaimed = Array.isArray(row.store_meta.claimedQuestIds)
            ? (row.store_meta.claimedQuestIds as string[])
            : [];
          const mergedClaimed = Array.from(new Set([...row.claimed_quest_ids, ...metaClaimed, ...dbClaimedKeys]));
          row.completed_quest_ids = mergedCompleted;
          row.claimed_quest_ids = mergedClaimed;

          // Sync loaded DB snapshot straight into gameStore group so StoreController hydrates identically
          this.applyLoadedSnapshotToGroup(row, furniture, quests, mergedCompleted);

          return {
            projectId: row.id,
            ownerId: row.owner_id,
            inviteCode: row.invite_code,
            cityRoomKey: row.city_room_key,
            lotId: row.lot_id,
            joinMode: row.join_mode,
            shopName: row.shop_name,
            shopLevel: row.shop_level,
            shopXp: row.shop_xp,
            groupCash: row.group_cash,
            starRating: row.star_rating,
            reputation: row.reputation,
            hype: row.hype,
            floorTier: row.floor_tier,
            currentElectricityBill: row.current_electricity_bill,
            unpaidElectricityBill: row.unpaid_electricity_bill,
            customersServedTotal: row.customers_served_total,
            isOpen: row.is_open,
            furniture,
            quests,
            completedQuestIds: mergedCompleted,
            unlockedCategories: row.unlocked_categories,
            hiredCleaner: row.hired_cleaner,
            currentDay: row.current_day,
            claimedQuestIds: mergedClaimed,
            storeMeta: row.store_meta,
          };
        }
      } catch (err) {
        console.warn("[DatabaseService] loadProjectState fallback to memory:", (err as Error).message);
      }
    }

    const memRow = this.memProjects.get(projectId);
    if (!memRow) return null;
    const furniture = this.memFurniture.get(projectId) || [];
    const quests = this.memQuests.get(projectId) || [];
    const metaCompleted = Array.isArray(memRow.store_meta.completedTaskIds)
      ? (memRow.store_meta.completedTaskIds as string[])
      : [];
    this.applyLoadedSnapshotToGroup(memRow, furniture, quests, metaCompleted);
    return {
      projectId: memRow.id,
      ownerId: memRow.owner_id,
      inviteCode: memRow.invite_code,
      cityRoomKey: memRow.city_room_key,
      lotId: memRow.lot_id,
      joinMode: memRow.join_mode,
      shopName: memRow.shop_name,
      shopLevel: memRow.shop_level,
      shopXp: memRow.shop_xp,
      groupCash: memRow.group_cash,
      starRating: memRow.star_rating,
      reputation: memRow.reputation,
      hype: memRow.hype,
      floorTier: memRow.floor_tier,
      currentElectricityBill: memRow.current_electricity_bill,
      unpaidElectricityBill: memRow.unpaid_electricity_bill,
      customersServedTotal: memRow.customers_served_total,
      isOpen: memRow.is_open,
      furniture,
      quests,
      completedQuestIds: metaCompleted,
      unlockedCategories: memRow.unlocked_categories,
      hiredCleaner: memRow.hired_cleaner,
      currentDay: memRow.current_day,
      claimedQuestIds: memRow.claimed_quest_ids,
      storeMeta: memRow.store_meta,
    };
  }

  private applyLoadedSnapshotToGroup(
    row: MemoryProjectRow,
    furniture: PlacedFurnitureRecord[],
    quests: LiveTaskRecord[],
    completedTaskIds: string[],
  ) {
    let grp: GroupRecord | undefined = gameStore.getGroup(row.id) || gameStore.getGroupByInvite(row.invite_code);
    if (!grp) {
      grp = gameStore.createGroup(row.shop_name, row.id, row.invite_code);
    }
    grp.name = row.shop_name;
    grp.inviteCode = row.invite_code;
    grp.cash = Number(row.group_cash);
    grp.xp = Number(row.shop_xp);
    grp.reputation = Number(row.reputation);
    grp.hype = Number(row.hype);
    const sm = ensureSupermarketData(grp);
    sm.gridTier = Math.max(1, Math.min(4, Number(row.floor_tier || 1)));
    sm.starRating = Number(row.star_rating ?? 3.0);
    sm.currentElectricityBill = Number(row.current_electricity_bill ?? 0);
    sm.unpaidElectricityBill = Number(row.unpaid_electricity_bill ?? 0);
    if (furniture.length > 0) sm.furniture = furniture;
    if (quests.length > 0) sm.liveTasks = quests;
    if (completedTaskIds.length > 0) sm.completedTaskIds = completedTaskIds;
    if (Array.isArray(row.unlocked_categories) && row.unlocked_categories.length > 0) {
      sm.unlockedCategories = [...row.unlocked_categories];
    }
    if (row.hired_cleaner) sm.storeCleanerHired = true;
    sm.currentDay = Math.max(1, Number(row.current_day || 1));
    if (Array.isArray(row.claimed_quest_ids)) {
      sm.claimedQuestIds = [...row.claimed_quest_ids];
    }

    const meta = row.store_meta || {};
    if (meta.retailPrices && typeof meta.retailPrices === "object") {
      sm.retailPrices = meta.retailPrices as Record<string, number>;
    }
    if (meta.storageBoxes && typeof meta.storageBoxes === "object") {
      sm.storageBoxes = meta.storageBoxes as Record<string, number>;
    }
    if (meta.departmentLevels && typeof meta.departmentLevels === "object") {
      sm.departmentLevels = meta.departmentLevels as Record<string, number>;
    }
    if (typeof meta.floorTheme === "string") sm.floorTheme = meta.floorTheme;
    if (typeof meta.wallTheme === "string") sm.wallTheme = meta.wallTheme;
    if (Array.isArray(meta.weeklyQuests)) {
      sm.weeklyQuests = meta.weeklyQuests as typeof sm.weeklyQuests;
    }
    if (Array.isArray(meta.claimedWeeklyQuestIds)) {
      sm.claimedWeeklyQuestIds = meta.claimedWeeklyQuestIds as string[];
    }
    if (Array.isArray(meta.missingComments)) {
      sm.missingComments = meta.missingComments as typeof sm.missingComments;
    }
    if (typeof meta.theftOffenseCount === "number") sm.theftOffenseCount = meta.theftOffenseCount;
    if (typeof meta.orderBanShiftsLeft === "number") sm.orderBanShiftsLeft = meta.orderBanShiftsLeft;
    if (typeof meta.fakkaCompletedCount === "number") sm.fakkaCompletedCount = meta.fakkaCompletedCount;
    if (Array.isArray(meta.decorProps)) sm.decorProps = meta.decorProps as string[];
    if (Array.isArray(meta.placedDecor)) sm.placedDecor = meta.placedDecor as PlacedDecorRecord[];
    if (Array.isArray(meta.ledger)) sm.ledger = meta.ledger as LedgerEntry[];
    if (Array.isArray(meta.shiftHistory)) sm.shiftHistory = meta.shiftHistory as ShiftSummary[];
    if (meta.onboardingSteps && typeof meta.onboardingSteps === "object") {
      sm.onboardingSteps = meta.onboardingSteps as Record<string, boolean>;
    }
    if (typeof meta.onboardingClaimed === "boolean") sm.onboardingClaimed = meta.onboardingClaimed;
    if (typeof meta.onboardingSkipped === "boolean") sm.onboardingSkipped = meta.onboardingSkipped;
    if (typeof meta.aiCashierHired === "boolean") sm.aiCashierHired = meta.aiCashierHired;
    if (typeof meta.warehousePorterHired === "boolean") sm.warehousePorterHired = meta.warehousePorterHired;
    if (typeof meta.storeCleanerHired === "boolean") sm.storeCleanerHired = meta.storeCleanerHired;
    if (typeof meta.antiTheftGatesInstalled === "boolean") sm.antiTheftGatesInstalled = meta.antiTheftGatesInstalled;
    if (typeof meta.acUnitInstalled === "boolean") sm.acUnitInstalled = meta.acUnitInstalled;
    gameStore.updateGroupProgress(grp);
  }

  private toFurnitureDbRow(projectId: string, f: PlacedFurnitureRecord) {
    const stockedItems: Record<string, unknown> = {
      slots: f.slots || [],
      productA: f.productA || "",
      countA: f.countA || 0,
      productB: f.productB || "",
      countB: f.countB || 0,
    };
    return {
      project_id: projectId,
      furniture_uid: f.id,
      type: f.kind,
      tier: Math.max(1, Number(f.tier || 1)),
      pos_x: Number(f.gx),
      pos_z: Number(f.gz),
      rotation_y: Number(f.rot),
      stocked_items: stockedItems,
      updated_at: new Date().toISOString(),
    };
  }

  private fromFurnitureDbRow(row: Record<string, unknown>): PlacedFurnitureRecord {
    const stocked = row.stocked_items;
    let slots: ShelfSlotRecord[] = [];
    let productA = "";
    let countA = 0;
    let productB = "";
    let countB = 0;

    if (Array.isArray(stocked)) {
      slots = stocked as ShelfSlotRecord[];
    } else if (stocked && typeof stocked === "object") {
      const obj = stocked as Record<string, unknown>;
      if (Array.isArray(obj.slots)) slots = obj.slots as ShelfSlotRecord[];
      productA = String(obj.productA || "");
      countA = Number(obj.countA || 0);
      productB = String(obj.productB || "");
      countB = Number(obj.countB || 0);
    }
    return {
      id: String(row.furniture_uid),
      kind: String(row.type || "shelf_mint") as FurnitureKind,
      gx: Number(row.pos_x ?? 0),
      gz: Number(row.pos_z ?? 0),
      rot: Number(row.rotation_y ?? 0),
      tier: Math.max(1, Number(row.tier ?? 1)),
      productA,
      countA,
      productB,
      countB,
      slots,
    };
  }

  private toQuestDbRow(projectId: string, q: LiveTaskRecord) {
    return {
      project_id: projectId,
      quest_id: q.id,
      day_number: Math.max(1, Number(q.dayNumber ?? 1)),
      progress: Math.round(q.progress || 0),
      completed: Boolean(q.completed),
      claimed: Boolean(q.claimed),
      claimed_at: q.claimed ? new Date().toISOString() : null,
      quest_data: q,
      updated_at: new Date().toISOString(),
    };
  }

  public async markQuestClaimed(projectId: string, questId: string, dayNumber: number): Promise<void> {
    if (!projectId || !questId) return;
    const safeDay = Math.max(1, Math.floor(dayNumber || 1));
    const nowIso = new Date().toISOString();

    const memList = this.memQuests.get(projectId);
    if (memList) {
      for (const q of memList) {
        if (q.id === questId) {
          q.claimed = true;
          q.completed = true;
        }
      }
    }

    const sb = this.client();
    if (sb && isValidUuid(projectId)) {
      try {
        await sb
          .from("project_quests")
          .update({
            claimed: true,
            claimed_at: nowIso,
            completed: true,
            updated_at: nowIso,
          })
          .eq("project_id", projectId)
          .eq("quest_id", questId)
          .eq("day_number", safeDay);
      } catch (err) {
        console.warn("[DatabaseService] markQuestClaimed warning:", (err as Error).message);
      }
    }
  }

  private extractStoreSnapshot(storeState: StoreState, extras?: SaveProjectExtras) {
    const projectId = storeState.projectId || storeState.groupId;
    const furniture: PlacedFurnitureRecord[] = [];
    storeState.furniture.forEach((f) => {
      let parsedSlots: ShelfSlotRecord[] = [];
      try {
        parsedSlots = JSON.parse(String(f.slotsJson || "[]")) as ShelfSlotRecord[];
      } catch {
        parsedSlots = [];
      }
      furniture.push({
        id: f.id,
        kind: f.kind as FurnitureKind,
        gx: f.gx,
        gz: f.gz,
        rot: f.rot,
        tier: f.tier || 1,
        productA: f.productA,
        countA: f.countA,
        productB: f.productB,
        countB: f.countB,
        slots: parsedSlots,
      });
    });

    const retailPrices: Record<string, number> = { ...(extras?.retailPrices || {}) };
    const storageBoxes: Record<string, number> = { ...(extras?.storageBoxes || {}) };
    storeState.products.forEach((p) => {
      retailPrices[p.id] = p.retailPrice;
      storageBoxes[p.id] = p.storageBoxes;
    });

    let liveTasks: LiveTaskRecord[] = extras?.liveTasks || [];
    if (liveTasks.length === 0) {
      try {
        liveTasks = JSON.parse(storeState.meta.liveTasksJson || "[]") as LiveTaskRecord[];
      } catch {
        liveTasks = [];
      }
    }
    let placedDecor: PlacedDecorRecord[] = extras?.placedDecor || [];
    if (placedDecor.length === 0) {
      try {
        placedDecor = JSON.parse(storeState.meta.placedDecorJson || "[]") as PlacedDecorRecord[];
      } catch {
        placedDecor = [];
      }
    }
    let deptLevels: Record<string, number> = extras?.deptLevels || {};
    if (Object.keys(deptLevels).length === 0) {
      try {
        deptLevels = JSON.parse(storeState.meta.departmentsJson || "{}") as Record<string, number>;
      } catch {
        deptLevels = { essentials: 1 };
      }
    }

    let onboardingSteps: Record<string, boolean> = {};
    try {
      onboardingSteps = JSON.parse(storeState.meta.onboardingStepsJson || "{}") as Record<string, boolean>;
    } catch {
      onboardingSteps = {};
    }
    let ledger: LedgerEntry[] = [];
    try {
      ledger = JSON.parse(storeState.meta.ledgerJson || "[]") as LedgerEntry[];
    } catch {
      ledger = [];
    }
    let shiftHistory: ShiftSummary[] = [];
    try {
      shiftHistory = JSON.parse(storeState.meta.shiftHistoryJson || "[]") as ShiftSummary[];
    } catch {
      shiftHistory = [];
    }

    let unlockedCategories = extras?.unlockedCategories || [];
    if (unlockedCategories.length === 0) {
      try {
        unlockedCategories = JSON.parse(storeState.meta.unlockedCategoriesJson || "[]") as string[];
      } catch {
        unlockedCategories = ["dairy_drinks", "snacks_grocery"];
      }
    }
    let claimedQuestIds = extras?.claimedQuestIds || [];
    if (claimedQuestIds.length === 0) {
      try {
        claimedQuestIds = JSON.parse(storeState.meta.claimedQuestIdsJson || "[]") as string[];
      } catch {
        claimedQuestIds = [];
      }
    }
    const currentDay = Math.max(1, Number(extras?.currentDay ?? storeState.meta.currentDay ?? 1));

    let weeklyQuests: unknown[] = [];
    try {
      const parsed = JSON.parse(storeState.meta.weeklyQuestsJson || "[]");
      if (Array.isArray(parsed)) weeklyQuests = parsed;
    } catch {
      weeklyQuests = [];
    }
    let claimedWeeklyQuestIds: string[] = [];
    try {
      const parsed = JSON.parse(storeState.meta.claimedWeeklyQuestIdsJson || "[]");
      if (Array.isArray(parsed)) claimedWeeklyQuestIds = parsed;
    } catch {
      claimedWeeklyQuestIds = [];
    }
    let missingComments: unknown[] = [];
    try {
      const parsed = JSON.parse(storeState.meta.missingCommentsJson || "[]");
      if (Array.isArray(parsed)) missingComments = parsed;
    } catch {
      missingComments = [];
    }

    const storeMeta: Record<string, unknown> = {
      retailPrices,
      storageBoxes,
      departmentLevels: deptLevels,
      unlockedCategories,
      currentDay,
      claimedQuestIds,
      previousDayQuestIds: extras?.previousDayQuestIds || [],
      weeklyQuests,
      claimedWeeklyQuestIds,
      missingComments: missingComments.slice(0, 25),
      theftOffenseCount: Number(storeState.meta.theftOffenseCount || 0),
      orderBanShiftsLeft: Number(storeState.meta.orderBanShiftsLeft || 0),
      fakkaCompletedCount: Number(storeState.meta.fakkaCompletedCount || 0),
      floorTheme: storeState.meta.floorTheme,
      wallTheme: storeState.meta.wallTheme,
      decorProps: Array.from(storeState.meta.decorProps).filter(Boolean),
      placedDecor,
      completedTaskIds: extras?.completedTaskIds || [],
      onboardingSteps,
      onboardingClaimed: storeState.meta.onboardingClaimed,
      onboardingSkipped: storeState.meta.onboardingSkipped,
      aiCashierHired: storeState.meta.aiCashierHired,
      warehousePorterHired: storeState.meta.warehousePorterHired,
      storeCleanerHired: storeState.meta.storeCleanerHired,
      antiTheftGatesInstalled: storeState.meta.antiTheftGatesInstalled,
      acUnitInstalled: storeState.meta.acUnitInstalled,
      ledger: ledger.slice(0, 60),
      shiftHistory: shiftHistory.slice(0, 30),
    };

    const existingMem = this.memProjects.get(projectId);
    const shopLevel = Math.max(1, getShopLevelInfo(storeState.xp).level);

    return {
      projectId,
      row: {
        id: projectId,
        owner_id: storeState.meta.ownerId || existingMem?.owner_id || "",
        invite_code: storeState.inviteCode || existingMem?.invite_code || "MASH33",
        city_room_key: extras?.cityRoomKey ?? existingMem?.city_room_key,
        shop_name: storeState.shopName || storeState.groupName || existingMem?.shop_name || "سوبر ماركت",
        business_type: "supermarket" as const,
        lot_id: resolveLotDef(storeState.lotId || existingMem?.lot_id).id,
        join_mode: extras?.joinMode ?? existingMem?.join_mode ?? ((storeState.lotId && storeState.lotId !== OWNER_LOT_ID) ? "competitive" : "coop"),
        shop_level: shopLevel,
        shop_xp: Math.round(storeState.xp || 0),
        group_cash: Math.round(storeState.cash || 0),
        star_rating: Number((storeState.meta.starRating || 3.2).toFixed(1)),
        reputation: Math.round(storeState.reputation || 25),
        hype: Math.round(storeState.hype || 15),
        floor_tier: Math.max(1, Math.round(storeState.gridTier || 1)),
        current_electricity_bill: Math.round(storeState.meta.currentElectricityBill || 0),
        unpaid_electricity_bill: Math.round(storeState.meta.unpaidElectricityBill || 0),
        customers_served_total: Math.round(storeState.customersServed || 0),
        is_open: Boolean(storeState.shopOpen),
        unlocked_categories: unlockedCategories,
        hired_cleaner: Boolean(storeState.meta.storeCleanerHired),
        current_day: currentDay,
        completed_quest_ids: extras?.completedTaskIds || [],
        claimed_quest_ids: claimedQuestIds,
        store_meta: storeMeta,
        updated_at: new Date().toISOString(),
        created_at: existingMem?.created_at || new Date().toISOString(),
      } satisfies MemoryProjectRow,
      furniture,
      quests: liveTasks,
    };
  }

  /**
   * Saves Colyseus StoreState to Supabase.
   * - immediate = false: debounced auto-save every 30 seconds
   * - immediate = true: immediate flush (purchase/upgrade/placement, shift end, onLeave, onDispose)
   */
  public async saveProjectState(
    storeState: StoreState,
    opts?: { immediate?: boolean } & SaveProjectExtras,
  ): Promise<void> {
    const snap = this.extractStoreSnapshot(storeState, opts);
    if (!snap.projectId) return;

    // Keep RAM state fresh immediately
    this.memProjects.set(snap.projectId, snap.row);
    this.memFurniture.set(snap.projectId, snap.furniture);
    this.memQuests.set(snap.projectId, snap.quests);

    if (opts?.immediate) {
      const existingTimer = this.pendingSaveTimers.get(snap.projectId);
      if (existingTimer) {
        clearTimeout(existingTimer);
        this.pendingSaveTimers.delete(snap.projectId);
      }
      this.pendingPayloads.delete(snap.projectId);
      await this.flushSnapshotToSupabase(snap);
      return;
    }

    // 30-second debounced save
    this.pendingPayloads.set(snap.projectId, { snapshot: snap });
    if (this.pendingSaveTimers.has(snap.projectId)) return;
    const timer = setTimeout(() => {
      this.pendingSaveTimers.delete(snap.projectId);
      const pending = this.pendingPayloads.get(snap.projectId);
      this.pendingPayloads.delete(snap.projectId);
      if (pending) {
        void this.flushSnapshotToSupabase(pending.snapshot);
      }
    }, SAVE_DEBOUNCE_MS);
    if (typeof timer.unref === "function") timer.unref();
    this.pendingSaveTimers.set(snap.projectId, timer);
  }

  private async flushSnapshotToSupabase(snap: ReturnType<DatabaseService["extractStoreSnapshot"]>) {
    const sb = this.client();
    if (!sb || !isValidUuid(snap.projectId)) return;

    try {
      await sb
        .from("projects")
        .update({
          shop_name: snap.row.shop_name,
          lot_id: snap.row.lot_id,
          city_room_key: snap.row.city_room_key || null,
          join_mode: snap.row.join_mode,
          shop_level: snap.row.shop_level,
          shop_xp: snap.row.shop_xp,
          group_cash: snap.row.group_cash,
          star_rating: snap.row.star_rating,
          reputation: snap.row.reputation,
          hype: snap.row.hype,
          floor_tier: snap.row.floor_tier,
          current_electricity_bill: snap.row.current_electricity_bill,
          unpaid_electricity_bill: snap.row.unpaid_electricity_bill,
          customers_served_total: snap.row.customers_served_total,
          is_open: snap.row.is_open,
          unlocked_categories: snap.row.unlocked_categories,
          hired_cleaner: snap.row.hired_cleaner,
          current_day: snap.row.current_day,
          completed_quest_ids: snap.row.completed_quest_ids,
          claimed_quest_ids: snap.row.claimed_quest_ids,
          store_meta: snap.row.store_meta,
          updated_at: snap.row.updated_at,
        })
        .eq("id", snap.projectId);

      // Sync project_furniture (upsert current units, remove deleted ones)
      if (snap.furniture.length > 0) {
        await sb.from("project_furniture").upsert(
          snap.furniture.map((f) => this.toFurnitureDbRow(snap.projectId, f)),
          { onConflict: "project_id,furniture_uid" },
        );
      }
      const { data: existingFurnRows } = await sb
        .from("project_furniture")
        .select("furniture_uid")
        .eq("project_id", snap.projectId);
      if (Array.isArray(existingFurnRows)) {
        const keepIds = new Set(snap.furniture.map((f) => f.id));
        const toDelete = existingFurnRows
          .map((r: { furniture_uid: string }) => r.furniture_uid)
          .filter((uid: string) => !keepIds.has(uid));
        if (toDelete.length > 0) {
          await sb
            .from("project_furniture")
            .delete()
            .eq("project_id", snap.projectId)
            .in("furniture_uid", toDelete);
        }
      }

      if (snap.quests.length > 0) {
        await sb.from("project_quests").upsert(
          snap.quests.map((q) => this.toQuestDbRow(snap.projectId, q)),
          { onConflict: "project_id,quest_id,day_number" },
        );
      }
    } catch (err) {
      console.warn("[DatabaseService] flushSnapshotToSupabase warning:", (err as Error).message);
    }
  }

  // ------------------------------------------------------------------
  // Global Real Projects Leaderboard
  // ------------------------------------------------------------------
  public async getGlobalLeaderboard(
    sortBy: GlobalLeaderboardSort = "cash",
    limit = 20,
    viewerPlayerId?: string,
  ): Promise<GlobalProjectLeaderboardEntry[]> {
    const sb = this.client();
    const byId = new Map<string, GlobalProjectLeaderboardEntry>();

    if (sb) {
      try {
        const orderCol =
          sortBy === "rating" ? "star_rating" : sortBy === "level" ? "shop_level" : "group_cash";
        const { data: rows, error } = await sb
          .from("projects")
          .select("*")
          .order(orderCol, { ascending: false })
          .limit(limit);

        if (!error && Array.isArray(rows)) {
          const ownerIds = Array.from(new Set(rows.map((r: Record<string, unknown>) => String(r.owner_id))));
          const ownerMap = new Map<string, PlayerProfile>();
          if (ownerIds.length > 0) {
            const { data: owners } = await sb.from("players").select("*").in("id", ownerIds);
            for (const o of (owners || []) as Array<Record<string, unknown>>) {
              const p = this.mapPlayerRow(o);
              ownerMap.set(p.userId, p);
            }
          }

            for (const raw of rows as Array<Record<string, unknown>>) {
              const r = this.normalizeProjectRow(raw);
              const ownerProf = ownerMap.get(r.owner_id);
              byId.set(r.id, {
                rank: 0,
                projectId: r.id,
                groupId: r.id,
                ownerId: r.owner_id,
                ownerName: ownerProf?.displayName || "شريك",
                shopName: r.shop_name,
                inviteCode: r.invite_code,
                shopLevel: r.shop_level,
                shopXp: r.shop_xp,
                groupCash: Math.round(r.group_cash),
                starRating: Number(r.star_rating.toFixed(1)),
                teamSize: 1,
                lastPlayedAt: r.updated_at,
                isMine: Boolean(viewerPlayerId && r.owner_id === viewerPlayerId),
              });
            }
          }
          // Strictly use Supabase rows when Supabase is active
          const dbSorted = Array.from(byId.values()).sort((a, b) => {
            if (sortBy === "rating") {
              if (b.starRating !== a.starRating) return b.starRating - a.starRating;
              return b.groupCash - a.groupCash;
            }
            if (sortBy === "level") {
              if (b.shopLevel !== a.shopLevel) return b.shopLevel - a.shopLevel;
              if (b.shopXp !== a.shopXp) return b.shopXp - a.shopXp;
              return b.groupCash - a.groupCash;
            }
            if (b.groupCash !== a.groupCash) return b.groupCash - a.groupCash;
            return b.shopLevel - a.shopLevel;
          });
          return dbSorted.slice(0, limit).map((e, idx) => ({ ...e, rank: idx + 1 }));
        } catch (err) {
          console.warn("[DatabaseService] getGlobalLeaderboard Supabase error:", (err as Error).message);
          return [];
        }
      }

    // Merge in-memory live projects (ensuring local/test entries appear immediately)
    for (const r of this.memProjects.values()) {
      const grp = gameStore.getGroup(r.id);
      const ownerProf = this.memPlayers.get(r.owner_id);
      const members = this.memMembers.get(r.id) || [];
      const cash = Math.round(grp?.cash ?? r.group_cash);
      const xp = grp?.xp ?? r.shop_xp;
      const lvl = Math.max(1, getShopLevelInfo(xp).level);
      const star = Number((grp?.supermarket?.starRating ?? r.star_rating ?? 3.0).toFixed(1));
      byId.set(r.id, {
        rank: 0,
        projectId: r.id,
        groupId: r.id,
        ownerId: r.owner_id,
        ownerName: ownerProf?.displayName || "شريك",
        shopName: grp?.name || r.shop_name,
        inviteCode: r.invite_code,
        shopLevel: lvl,
        shopXp: xp,
        groupCash: cash,
        starRating: star,
        teamSize: Math.max(1, members.length),
        lastPlayedAt: r.updated_at,
        isMine: Boolean(viewerPlayerId && (r.owner_id === viewerPlayerId || members.some((m) => m.player_id === viewerPlayerId))),
      });
    }

    const sorted = Array.from(byId.values()).sort((a, b) => {
      if (sortBy === "rating") {
        if (b.starRating !== a.starRating) return b.starRating - a.starRating;
        return b.groupCash - a.groupCash;
      }
      if (sortBy === "level") {
        if (b.shopLevel !== a.shopLevel) return b.shopLevel - a.shopLevel;
        if (b.shopXp !== a.shopXp) return b.shopXp - a.shopXp;
        return b.groupCash - a.groupCash;
      }
      if (b.groupCash !== a.groupCash) return b.groupCash - a.groupCash;
      return b.shopLevel - a.shopLevel;
    });

    return sorted.slice(0, limit).map((e, idx) => ({ ...e, rank: idx + 1 }));
  }

  // ------------------------------------------------------------------
  // Friends
  // ------------------------------------------------------------------
  public async addFriend(
    playerId: string,
    friendCode: string,
  ): Promise<{ status: FriendRelationStatus; friend: FriendSummary }> {
    const target = await this.getPlayerByCode(friendCode);
    if (!target) throw new Error("لم يتم العثور على لاعب بهذا الكود.");
    if (target.userId === playerId) throw new Error("لا يمكنك إضافة نفسك!");

    const sb = this.client();
    if (sb && isValidUuid(playerId) && isValidUuid(target.userId)) {
      const { data: existingRows } = await sb
        .from("friends")
        .select("*")
        .or(
          `and(player_id.eq.${playerId},friend_id.eq.${target.userId}),and(player_id.eq.${target.userId},friend_id.eq.${playerId})`,
        );

      const incoming = (existingRows || []).find(
        (r: { player_id: string; friend_id: string }) => r.player_id === target.userId && r.friend_id === playerId,
      );
      const outgoing = (existingRows || []).find(
        (r: { player_id: string; friend_id: string }) => r.player_id === playerId && r.friend_id === target.userId,
      );

      if (incoming) {
        await sb
          .from("friends")
          .update({ status: "accepted" })
          .eq("player_id", target.userId)
          .eq("friend_id", playerId);
        await sb
          .from("friends")
          .upsert({ player_id: playerId, friend_id: target.userId, status: "accepted" }, { onConflict: "player_id,friend_id" });
        return {
          status: "accepted",
          friend: {
            userId: target.userId,
            friendCode: target.friendCode || "",
            displayName: target.displayName,
            selectedSkin: target.selectedSkin,
            status: "accepted",
            isOnline: false,
          },
        };
      }

      if (outgoing && (outgoing as { status: string }).status === "accepted") {
        throw new Error("هذا اللاعب صديقك بالفعل.");
      }

      if (!outgoing) {
        await sb.from("friends").insert({
          player_id: playerId,
          friend_id: target.userId,
          status: "pending",
        });
      }
      return {
        status: "pending_out",
        friend: {
          userId: target.userId,
          friendCode: target.friendCode || "",
          displayName: target.displayName,
          selectedSkin: target.selectedSkin,
          status: "pending_out",
          isOnline: false,
        },
      };
    }

    // Memory fallback
    const incoming = this.memFriends.find((r) => r.player_id === target.userId && r.friend_id === playerId);
    const outgoing = this.memFriends.find((r) => r.player_id === playerId && r.friend_id === target.userId);
    if (incoming) {
      incoming.status = "accepted";
      if (!outgoing) {
        this.memFriends.push({ player_id: playerId, friend_id: target.userId, status: "accepted", created_at: new Date().toISOString() });
      } else {
        outgoing.status = "accepted";
      }
      return {
        status: "accepted",
        friend: {
          userId: target.userId,
          friendCode: target.friendCode || "",
          displayName: target.displayName,
          selectedSkin: target.selectedSkin,
          status: "accepted",
          isOnline: false,
        },
      };
    }
    if (outgoing) {
      if (outgoing.status === "accepted") throw new Error("هذا اللاعب صديقك بالفعل.");
      throw new Error("تم إرسال طلب الصداقة مسبقاً.");
    }
    this.memFriends.push({
      player_id: playerId,
      friend_id: target.userId,
      status: "pending",
      created_at: new Date().toISOString(),
    });
    return {
      status: "pending_out",
      friend: {
        userId: target.userId,
        friendCode: target.friendCode || "",
        displayName: target.displayName,
        selectedSkin: target.selectedSkin,
        status: "pending_out",
        isOnline: false,
      },
    };
  }

  public async acceptFriend(playerId: string, friendId: string): Promise<void> {
    const sb = this.client();
    if (sb && isValidUuid(playerId) && isValidUuid(friendId)) {
      await sb
        .from("friends")
        .update({ status: "accepted" })
        .eq("player_id", friendId)
        .eq("friend_id", playerId);
      await sb
        .from("friends")
        .upsert({ player_id: playerId, friend_id: friendId, status: "accepted" }, { onConflict: "player_id,friend_id" });
      return;
    }

    const incoming = this.memFriends.find((r) => r.player_id === friendId && r.friend_id === playerId);
    if (incoming) incoming.status = "accepted";
    const outgoing = this.memFriends.find((r) => r.player_id === playerId && r.friend_id === friendId);
    if (!outgoing) {
      this.memFriends.push({ player_id: playerId, friend_id: friendId, status: "accepted", created_at: new Date().toISOString() });
    } else {
      outgoing.status = "accepted";
    }
  }

  public async removeOrRejectFriend(playerId: string, friendId: string): Promise<void> {
    const sb = this.client();
    if (sb && isValidUuid(playerId) && isValidUuid(friendId)) {
      await sb
        .from("friends")
        .delete()
        .or(`and(player_id.eq.${playerId},friend_id.eq.${friendId}),and(player_id.eq.${friendId},friend_id.eq.${playerId})`);
      return;
    }
    this.memFriends = this.memFriends.filter(
      (r) => !(
        (r.player_id === playerId && r.friend_id === friendId) ||
        (r.player_id === friendId && r.friend_id === playerId)
      ),
    );
  }

  public async getFriends(
    playerId: string,
    presenceLookup?: (userId: string) => { online: boolean; shopName?: string; inviteCode?: string; cityRoomKey?: string },
  ): Promise<FriendSummary[]> {
    if (!playerId) return [];
    const byFriendId = new Map<string, FriendRelationStatus>();
    const sb = this.client();

    if (sb && isValidUuid(playerId)) {
      const { data: rows } = await sb
        .from("friends")
        .select("*")
        .or(`player_id.eq.${playerId},friend_id.eq.${playerId}`);
      for (const r of (rows || []) as Array<{ player_id: string; friend_id: string; status: string }>) {
        if (r.player_id === playerId) {
          byFriendId.set(r.friend_id, r.status === "accepted" ? "accepted" : "pending_out");
        } else if (r.friend_id === playerId) {
          if (r.status === "accepted") byFriendId.set(r.player_id, "accepted");
          else if (!byFriendId.has(r.player_id)) byFriendId.set(r.player_id, "pending_in");
        }
      }
      if (byFriendId.size > 0) {
        const { data: profs } = await sb.from("players").select("*").in("id", Array.from(byFriendId.keys()));
        for (const p of (profs || []) as Array<Record<string, unknown>>) {
          const mapped = this.mapPlayerRow(p);
          this.memPlayers.set(mapped.userId, { ...mapped });
        }
      }
    } else {
      for (const r of this.memFriends) {
        if (r.player_id === playerId) {
          byFriendId.set(r.friend_id, r.status === "accepted" ? "accepted" : "pending_out");
        } else if (r.friend_id === playerId) {
          if (r.status === "accepted") byFriendId.set(r.player_id, "accepted");
          else if (!byFriendId.has(r.player_id)) byFriendId.set(r.player_id, "pending_in");
        }
      }
    }

    const list: FriendSummary[] = [];
    for (const [fid, status] of byFriendId.entries()) {
      const prof = await this.getPlayerById(fid);
      if (!prof) continue;
      const pres = presenceLookup ? presenceLookup(fid) : { online: false };
      list.push({
        userId: prof.userId,
        friendCode: prof.friendCode || "",
        displayName: prof.displayName,
        selectedSkin: prof.selectedSkin,
        status,
        isOnline: pres.online,
        activeShopName: pres.shopName,
        activeInviteCode: pres.inviteCode,
        cityRoomKey: pres.cityRoomKey,
      });
    }

    list.sort((a, b) => {
      if (a.status !== b.status) {
        if (a.status === "pending_in") return -1;
        if (b.status === "pending_in") return 1;
        if (a.status === "accepted") return -1;
        if (b.status === "accepted") return 1;
      }
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return a.displayName.localeCompare(b.displayName, "ar");
    });

    return list;
  }

  public getCachedProjectRow(projectId: string): MemoryProjectRow | undefined {
    return this.memProjects.get(projectId);
  }

  public async findProjectsForCityCode(codeRaw: string): Promise<LoadedProjectState[]> {
    const clean = normalizeInviteCode(codeRaw);
    if (!clean) return [];
    const sb = this.client();
    if (sb) {
      try {
        const { data: rows } = await sb
          .from("projects")
          .select("id")
          .or(`invite_code.eq.${clean},city_room_key.eq.${clean}`);
        if (Array.isArray(rows) && rows.length > 0) {
          const loaded = await Promise.all(rows.map((r: { id: string }) => this.loadProjectState(String(r.id))));
          return loaded.filter((x): x is LoadedProjectState => Boolean(x));
        }
      } catch {
        // ignore and return cached
      }
    }
    const out: LoadedProjectState[] = [];
    for (const row of this.memProjects.values()) {
      if (normalizeInviteCode(row.invite_code) === clean || normalizeInviteCode(row.city_room_key || "") === clean) {
        const loaded = await this.loadProjectState(row.id);
        if (loaded) out.push(loaded);
      }
    }
    return out;
  }
}

export const databaseService = new DatabaseService();

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  CHARACTER_SKIN_MAP,
  CITY_SUPERMARKET_LOTS,
  MAX_PLAYERS_PER_PROJECT,
  MAX_PROJECTS_PER_USER,
  OWNER_LOT_ID,
  RIVAL_LOT_IDS,
  generateFriendCode,
  generateProjectInviteCode,
  getShopLevelInfo,
  isRivalLotId,
  normalizeInviteCode,
  resolveLotDef,
  type AuthSessionInfo,
  type CharacterSkinId,
  type CityStoreSummary,
  type CreateProjectPayload,
  type FriendRelationStatus,
  type FriendSummary,
  type GlobalLeaderboardSort,
  type GlobalProjectLeaderboardEntry,
  type JoinInvitePayload,
  type MultiplayerJoinMode,
  type PlayerProfile,
  type ProjectMemberSummary,
  type ProjectSummary,
  type SupermarketLotId,
} from "@mashro3/shared";
import type { BusinessType, RoleId } from "@mashro3/shared/types";
import { ensureSupermarketData, gameStore, type GroupRecord } from "../store";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../../../data");
const PROJECTS_FILE = path.join(DATA_DIR, "mashro3-projects.json");

interface StoredCredential {
  email: string;
  passwordHash: string;
  userId: string;
}

interface StoredProjectMember {
  userId: string;
  role: RoleId;
  joinedAt: string;
}

interface StoredProjectRecord {
  id: string;
  groupId: string;
  ownerId: string;
  shopName: string;
  businessType: Exclude<BusinessType, "empty">;
  inviteCode: string;
  cityRoomKey?: string;
  lotId?: SupermarketLotId;
  joinMode?: MultiplayerJoinMode;
  lastPlayedAt: string;
  members: StoredProjectMember[];
}

export interface StoredCityLotBinding {
  lotId: SupermarketLotId;
  projectId: string;
  groupId: string;
  ownerId: string;
  ownerName: string;
  shopName: string;
  boundAt: string;
}

interface StoredFriendLink {
  friendId: string;
  status: FriendRelationStatus;
  createdAt: string;
}

interface PersistedAuthAndProjects {
  profiles: Record<string, PlayerProfile>;
  credentials: Record<string, StoredCredential>;
  tokens: Record<string, string>;
  projects: Record<string, StoredProjectRecord>;
  friends: Record<string, StoredFriendLink[]>;
  cityLots: Record<string, Partial<Record<SupermarketLotId, StoredCityLotBinding>>>;
}

interface LivePresenceEntry {
  online: boolean;
  lastSeenAt: number;
  shopName?: string;
  inviteCode?: string;
  cityRoomKey?: string;
}

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "") || "";
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || "";

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(12).toString("hex");
  const derived = crypto.scryptSync(password, salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, expected] = stored.split(":");
  if (!salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 32).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expected, "hex"));
}

function makeUuidLike(): string {
  return crypto.randomUUID();
}

export class ProjectService {
  private store: PersistedAuthAndProjects;
  private presence = new Map<string, LivePresenceEntry>();

  constructor() {
    this.store = this.loadOrInit();
    let migrated = false;
    for (const prof of Object.values(this.store.profiles)) {
      if (!prof.friendCode) {
        prof.friendCode = this.allocateFriendCode();
        migrated = true;
      }
    }
    if (migrated) this.save();
  }

  private allocateFriendCode(): string {
    const used = new Set(Object.values(this.store.profiles).map((p) => p.friendCode).filter(Boolean));
    let code = generateFriendCode();
    while (used.has(code)) {
      code = generateFriendCode();
    }
    return code;
  }

  public isSupabaseConfigured(): boolean {
    return Boolean(SUPABASE_URL && SUPABASE_KEY);
  }

  private loadOrInit(): PersistedAuthAndProjects {
    try {
      if (fs.existsSync(PROJECTS_FILE)) {
        const raw = fs.readFileSync(PROJECTS_FILE, "utf8");
        const parsed = JSON.parse(raw) as PersistedAuthAndProjects;
        if (parsed && parsed.profiles && parsed.projects) {
          return {
            profiles: parsed.profiles || {},
            credentials: parsed.credentials || {},
            tokens: parsed.tokens || {},
            projects: parsed.projects || {},
            friends: parsed.friends || {},
            cityLots: parsed.cityLots || {},
          };
        }
      }
    } catch {
      // recreate clean store if unreadable
    }
    const fresh: PersistedAuthAndProjects = {
      profiles: {},
      credentials: {},
      tokens: {},
      projects: {},
      friends: {},
      cityLots: {},
    };
    this.save(fresh);
    return fresh;
  }

  private save(data: PersistedAuthAndProjects = this.store) {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(PROJECTS_FILE, JSON.stringify(data, null, 2));
    } catch {
      // non-fatal
    }
  }

  private issueToken(userId: string): string {
    const token = `msh_${crypto.randomBytes(20).toString("hex")}`;
    this.store.tokens[token] = userId;
    this.save();
    return token;
  }

  private sanitizeSkin(skin?: string): CharacterSkinId {
    return skin && CHARACTER_SKIN_MAP[skin] ? (skin as CharacterSkinId) : "manager";
  }

  public getProfile(userId?: string): PlayerProfile | null {
    if (!userId) return null;
    return this.store.profiles[userId] || null;
  }

  public getSessionByToken(token?: string): AuthSessionInfo | null {
    if (!token) return null;
    const uid = this.store.tokens[token];
    if (!uid) return null;
    const profile = this.store.profiles[uid];
    if (!profile) return null;
    return {
      token,
      profile,
      projects: this.getProjectsForUser(uid),
      supabaseConfigured: this.isSupabaseConfigured(),
    };
  }

  public async loginGuest(displayName?: string, selectedSkin?: string): Promise<AuthSessionInfo> {
    const userId = makeUuidLike();
    const cleanName = String(displayName || "").trim().slice(0, 24) || "لاعب ضيف";
    const profile: PlayerProfile = {
      userId,
      friendCode: this.allocateFriendCode(),
      displayName: cleanName,
      selectedSkin: this.sanitizeSkin(selectedSkin),
      unlockedSkins: ["manager", "marketing", "ops", "finance", "cake_cap", "drink_cap", "director"],
      isGuest: true,
      createdAt: new Date().toISOString(),
    };
    this.store.profiles[userId] = profile;
    const token = this.issueToken(userId);
    void this.mirrorProfileToSupabase(profile);
    return {
      token,
      profile,
      projects: [],
      supabaseConfigured: this.isSupabaseConfigured(),
    };
  }

  public async loginWithEmail(opts: {
    email: string;
    password?: string;
    mode: "login" | "register" | "google";
    displayName?: string;
    selectedSkin?: string;
  }): Promise<AuthSessionInfo> {
    const email = String(opts.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      throw new Error("برجاء إدخال بريد إلكتروني صحيح.");
    }

    const existing = this.store.credentials[email];
    if (opts.mode === "login") {
      if (!existing) {
        throw new Error("الحساب غير موجود — اختر إنشاء حساب أو الدخول السريع.");
      }
      if (!opts.password || !verifyPassword(opts.password, existing.passwordHash)) {
        throw new Error("كلمة المرور غير صحيحة.");
      }
      const profile = this.store.profiles[existing.userId];
      if (!profile) {
        throw new Error("بيانات البروفايل غير متوفرة.");
      }
      const token = this.issueToken(profile.userId);
      return {
        token,
        profile,
        projects: this.getProjectsForUser(profile.userId),
        supabaseConfigured: this.isSupabaseConfigured(),
      };
    }

    if (opts.mode === "register" && existing) {
      throw new Error("هذا البريد مسجل بالفعل — استخدم تسجيل الدخول.");
    }

    if (existing && opts.mode === "google") {
      const profile = this.store.profiles[existing.userId];
      const token = this.issueToken(profile.userId);
      return {
        token,
        profile,
        projects: this.getProjectsForUser(profile.userId),
        supabaseConfigured: this.isSupabaseConfigured(),
      };
    }

    const password = String(opts.password || (opts.mode === "google" ? crypto.randomBytes(16).toString("hex") : ""));
    if (password.length < 4) {
      throw new Error("كلمة المرور يجب أن تكون 4 حروف على الأقل.");
    }

    const userId = makeUuidLike();
    const fallbackName = email.split("@")[0].slice(0, 20) || "شريك";
    const profile: PlayerProfile = {
      userId,
      friendCode: this.allocateFriendCode(),
      displayName: String(opts.displayName || "").trim().slice(0, 24) || fallbackName,
      selectedSkin: this.sanitizeSkin(opts.selectedSkin),
      unlockedSkins: ["manager", "marketing", "ops", "finance", "cake_cap", "drink_cap", "director"],
      isGuest: false,
      email,
      createdAt: new Date().toISOString(),
    };
    this.store.profiles[userId] = profile;
    this.store.credentials[email] = {
      email,
      passwordHash: hashPassword(password),
      userId,
    };
    const token = this.issueToken(userId);
    void this.mirrorProfileToSupabase(profile);
    return {
      token,
      profile,
      projects: [],
      supabaseConfigured: this.isSupabaseConfigured(),
    };
  }

  public async linkGuestAccount(userId: string, emailRaw: string, password: string): Promise<PlayerProfile> {
    const profile = this.store.profiles[userId];
    if (!profile) throw new Error("المستخدم غير موجود.");
    const email = String(emailRaw || "").trim().toLowerCase();
    if (!email || !email.includes("@")) throw new Error("بريد إلكتروني غير صالح.");
    if (this.store.credentials[email] && this.store.credentials[email].userId !== userId) {
      throw new Error("هذا البريد مستخدم لحساب آخر.");
    }
    if (!password || password.length < 4) throw new Error("كلمة المرور يجب أن تكون 4 حروف على الأقل.");

    this.store.credentials[email] = {
      email,
      passwordHash: hashPassword(password),
      userId,
    };
    profile.isGuest = false;
    profile.email = email;
    this.save();
    void this.mirrorProfileToSupabase(profile);
    return profile;
  }

  public updateProfile(userId: string, displayName: string, selectedSkin: string): PlayerProfile {
    let profile = this.store.profiles[userId];
    if (!profile) {
      profile = {
        userId,
        friendCode: this.allocateFriendCode(),
        displayName: "شريك",
        selectedSkin: "manager",
        unlockedSkins: ["manager", "marketing", "ops", "finance", "cake_cap", "drink_cap", "director"],
        isGuest: true,
        createdAt: new Date().toISOString(),
      };
      this.store.profiles[userId] = profile;
    } else if (!profile.friendCode) {
      profile.friendCode = this.allocateFriendCode();
    }
    const clean = String(displayName || "").trim().slice(0, 24);
    if (clean) profile.displayName = clean;
    profile.selectedSkin = this.sanitizeSkin(selectedSkin);
    this.save();
    void this.mirrorProfileToSupabase(profile);
    return profile;
  }

  private buildSummary(proj: StoredProjectRecord, viewerUserId: string): ProjectSummary {
    const grp = gameStore.getGroup(proj.groupId);
    const levelInfo = getShopLevelInfo(grp?.xp ?? 0);
    const sm = grp ? ensureSupermarketData(grp) : undefined;
    const members: ProjectMemberSummary[] = proj.members.map((m) => {
      const p = this.store.profiles[m.userId];
      return {
        userId: m.userId,
        displayName: p?.displayName || "شريك",
        selectedSkin: p?.selectedSkin || "manager",
        role: m.role,
        joinedAt: m.joinedAt,
      };
    });
    const mine = proj.members.find((m) => m.userId === viewerUserId);
    return {
      id: proj.id,
      groupId: proj.groupId,
      ownerId: proj.ownerId,
      shopName: grp?.name || proj.shopName,
      businessType: proj.businessType,
      inviteCode: proj.inviteCode,
      cityRoomKey: proj.cityRoomKey,
      lotId: proj.lotId,
      joinMode: proj.joinMode,
      shopLevel: levelInfo.level,
      shopXp: grp?.xp ?? 0,
      groupCash: grp?.cash ?? 5000,
      reputation: grp?.reputation ?? 25,
      hype: grp?.hype ?? 15,
      floorTier: sm?.gridTier ?? 1,
      lastPlayedAt: proj.lastPlayedAt,
      myRole: mine?.role || "manager",
      members,
    };
  }

  public getProjectsForUser(userId: string): ProjectSummary[] {
    return Object.values(this.store.projects)
      .filter((p) => p.members.some((m) => m.userId === userId))
      .sort((a, b) => Date.parse(b.lastPlayedAt) - Date.parse(a.lastPlayedAt))
      .map((p) => this.buildSummary(p, userId));
  }

  public createProject(payload: CreateProjectPayload): ProjectSummary {
    const profile = this.store.profiles[payload.userId];
    if (!profile) throw new Error("برجاء تسجيل الدخول أولاً.");

    const existingCount = this.getProjectsForUser(payload.userId).length;
    if (existingCount >= MAX_PROJECTS_PER_USER) {
      throw new Error(`MAX_PROJECTS_REACHED: وصلت للحد الأقصى (${MAX_PROJECTS_PER_USER} مشاريع). احذف مشروعاً لفتح خانة جديدة.`);
    }

    const shopName = String(payload.shopName || "").trim().slice(0, 36) || `سوبر ماركت ${profile.displayName}`;
    const businessType = payload.businessType || "supermarket";
    const group = gameStore.createGroup(shopName);

    let inviteCode = generateProjectInviteCode();
    const usedCodes = new Set(Object.values(this.store.projects).map((p) => p.inviteCode));
    while (usedCodes.has(inviteCode) || (gameStore.getGroupByInvite(inviteCode) && gameStore.getGroupByInvite(inviteCode)?.id !== group.id)) {
      inviteCode = generateProjectInviteCode();
    }
    group.inviteCode = inviteCode;
    gameStore.registerGroupInviteCode(group.id, inviteCode);
    gameStore.updateGroupProgress(group);

    const proj: StoredProjectRecord = {
      id: `proj_${crypto.randomBytes(6).toString("hex")}`,
      groupId: group.id,
      ownerId: payload.userId,
      shopName,
      businessType,
      inviteCode,
      lastPlayedAt: new Date().toISOString(),
      members: [
        {
          userId: payload.userId,
          role: payload.role || "manager",
          joinedAt: new Date().toISOString(),
        },
      ],
    };
    this.store.projects[proj.id] = proj;
    this.save();
    void this.mirrorProjectToSupabase(proj, group);
    return this.buildSummary(proj, payload.userId);
  }

  public joinProjectByCode(payload: JoinInvitePayload): ProjectSummary {
    const profile = this.store.profiles[payload.userId];
    if (!profile) throw new Error("برجاء تسجيل الدخول أولاً.");

    const cleanCode = normalizeInviteCode(payload.inviteCode);
    if (cleanCode.length < 4) {
      throw new Error("اكتب كود الدعوة المكون من 6 حروف.");
    }

    let proj = Object.values(this.store.projects).find((p) => p.inviteCode === cleanCode);
    // Backward compatibility with legacy demo code MASH33 or street groups
    if (!proj) {
      const legacyGroup = gameStore.getGroupByInvite(cleanCode);
      if (legacyGroup) {
        proj = {
          id: `proj_${legacyGroup.id}`,
          groupId: legacyGroup.id,
          ownerId: payload.userId,
          shopName: legacyGroup.name,
          businessType: "supermarket",
          inviteCode: legacyGroup.inviteCode,
          lastPlayedAt: new Date().toISOString(),
          members: [],
        };
        this.store.projects[proj.id] = proj;
      }
    }
    if (!proj) {
      throw new Error("INVITE_NOT_FOUND: كود الدعوة غير موجود أو تم حذف المشروع.");
    }

    const existingMember = proj.members.find((m) => m.userId === payload.userId);
    if (!existingMember) {
      const userCount = this.getProjectsForUser(payload.userId).length;
      if (userCount >= MAX_PROJECTS_PER_USER) {
        throw new Error(`MAX_PROJECTS_REACHED: لديك بالفعل ${MAX_PROJECTS_PER_USER} مشاريع نشطة. احذف مشروعاً للانضمام.`);
      }
      if (proj.members.length >= MAX_PLAYERS_PER_PROJECT) {
        throw new Error(`PROJECT_FULL: هذا المشروع وصل للحد الأقصى (${MAX_PLAYERS_PER_PROJECT} لاعبين).`);
      }
      proj.members.push({
        userId: payload.userId,
        role: payload.role || "ops",
        joinedAt: new Date().toISOString(),
      });
    } else if (payload.role) {
      existingMember.role = payload.role;
    }

    proj.lastPlayedAt = new Date().toISOString();
    this.save();
    const grp = gameStore.getGroup(proj.groupId);
    if (grp) void this.mirrorProjectToSupabase(proj, grp);
    return this.buildSummary(proj, payload.userId);
  }

  public deleteProject(projectId: string, userId: string): void {
    const proj = this.store.projects[projectId];
    if (!proj) throw new Error("المشروع غير موجود.");
    if (proj.ownerId === userId || proj.members.length <= 1) {
      delete this.store.projects[projectId];
      for (const lotsByKey of Object.values(this.store.cityLots)) {
        for (const lotKey of Object.keys(lotsByKey) as SupermarketLotId[]) {
          if (lotsByKey[lotKey]?.projectId === projectId) {
            delete lotsByKey[lotKey];
          }
        }
      }
      void this.deleteProjectInSupabase(projectId);
    } else {
      proj.members = proj.members.filter((m) => m.userId !== userId);
    }
    this.save();
  }

  private normalizeCityKey(raw?: string): string {
    const clean = normalizeInviteCode(raw || "");
    return clean || String(raw || "").trim().toUpperCase();
  }

  public resolveCityHostProject(
    cityRoomKeyOrCode: string,
    fallbackProjectId?: string,
    fallbackGroupId?: string,
  ): {
    projectId: string;
    group: GroupRecord;
    ownerId: string;
    ownerName: string;
    shopName: string;
    inviteCode: string;
  } {
    const cityKey = this.normalizeCityKey(cityRoomKeyOrCode);
    const boundLotA = cityKey ? this.store.cityLots[cityKey]?.[OWNER_LOT_ID] : undefined;
    if (boundLotA && this.store.projects[boundLotA.projectId]) {
      const p = this.store.projects[boundLotA.projectId];
      const resolved = this.resolveRoomGroup(p.id, p.groupId);
      const ownerProf = this.store.profiles[p.ownerId];
      return {
        projectId: resolved.projectId,
        group: resolved.group,
        ownerId: p.ownerId,
        ownerName: ownerProf?.displayName || boundLotA.ownerName || p.shopName,
        shopName: resolved.group.name || p.shopName,
        inviteCode: p.inviteCode,
      };
    }

    const hostProj = cityKey
      ? Object.values(this.store.projects).find(
          (p) => normalizeInviteCode(p.inviteCode) === cityKey && (!p.lotId || p.lotId === OWNER_LOT_ID),
        ) ||
        Object.values(this.store.projects).find((p) => normalizeInviteCode(p.inviteCode) === cityKey)
      : undefined;
    if (hostProj) {
      const resolved = this.resolveRoomGroup(hostProj.id, hostProj.groupId);
      const ownerProf = this.store.profiles[hostProj.ownerId];
      return {
        projectId: resolved.projectId,
        group: resolved.group,
        ownerId: hostProj.ownerId,
        ownerName: ownerProf?.displayName || hostProj.shopName,
        shopName: resolved.group.name || hostProj.shopName,
        inviteCode: hostProj.inviteCode,
      };
    }

    const byInviteGroup = cityKey ? gameStore.getGroupByInvite(cityKey) : undefined;
    if (byInviteGroup) {
      const linked = Object.values(this.store.projects).find((p) => p.groupId === byInviteGroup.id);
      const ownerProf = linked ? this.store.profiles[linked.ownerId] : undefined;
      return {
        projectId: linked?.id || byInviteGroup.id,
        group: byInviteGroup,
        ownerId: linked?.ownerId || "",
        ownerName: ownerProf?.displayName || byInviteGroup.name,
        shopName: byInviteGroup.name,
        inviteCode: byInviteGroup.inviteCode,
      };
    }

    const fallback = this.resolveRoomGroup(fallbackProjectId, fallbackGroupId);
    const linked = this.store.projects[fallback.projectId];
    const ownerProf = linked ? this.store.profiles[linked.ownerId] : undefined;
    return {
      projectId: fallback.projectId,
      group: fallback.group,
      ownerId: linked?.ownerId || "",
      ownerName: ownerProf?.displayName || fallback.group.name,
      shopName: fallback.group.name,
      inviteCode: fallback.group.inviteCode,
    };
  }

  public findBoundLotInCity(
    cityRoomKey: string,
    userId?: string,
    projectId?: string,
  ): StoredCityLotBinding | null {
    const cityKey = this.normalizeCityKey(cityRoomKey);
    if (!cityKey) return null;
    const lotsMap = this.store.cityLots[cityKey];
    if (lotsMap) {
      if (projectId) {
        for (const lotId of CITY_SUPERMARKET_LOTS.map((l) => l.id)) {
          const b = lotsMap[lotId];
          if (b && b.projectId === projectId) return b;
        }
      }
      if (userId) {
        // Check rival lots first so a user with a rival shop keeps their rival zone
        for (const lotId of RIVAL_LOT_IDS) {
          const b = lotsMap[lotId];
          if (b && b.ownerId === userId) return b;
        }
        const hostBinding = lotsMap[OWNER_LOT_ID];
        if (hostBinding && hostBinding.ownerId === userId) return hostBinding;
      }
    }
    if (projectId && this.store.projects[projectId]) {
      const p = this.store.projects[projectId];
      if (p.cityRoomKey && this.normalizeCityKey(p.cityRoomKey) === cityKey && p.lotId) {
        const grp = gameStore.getGroup(p.groupId);
        const ownerProf = this.store.profiles[p.ownerId];
        return {
          lotId: p.lotId,
          projectId: p.id,
          groupId: p.groupId,
          ownerId: p.ownerId,
          ownerName: ownerProf?.displayName || "شريك",
          shopName: grp?.name || p.shopName,
          boundAt: p.lastPlayedAt,
        };
      }
    }
    return null;
  }

  public bindProjectToCityLot(opts: {
    cityRoomKey: string;
    lotId: SupermarketLotId;
    projectId: string;
    groupId: string;
    ownerId: string;
    ownerName: string;
    shopName: string;
  }): SupermarketLotId {
    const cityKey = this.normalizeCityKey(opts.cityRoomKey);
    if (!cityKey) return opts.lotId;
    if (!this.store.cityLots[cityKey]) {
      this.store.cityLots[cityKey] = {};
    }
    const cityMap = this.store.cityLots[cityKey];

    // If this owner already has a locked lot in this city (either owner lot_A or a rival lot_B..D), keep it permanent!
    if (opts.lotId !== OWNER_LOT_ID) {
      const existingRival = RIVAL_LOT_IDS.map((id) => cityMap[id]).find(
        (b) => b && (b.projectId === opts.projectId || (opts.ownerId && b.ownerId === opts.ownerId)),
      );
      if (existingRival) {
        existingRival.shopName = opts.shopName || existingRival.shopName;
        existingRival.ownerName = opts.ownerName || existingRival.ownerName;
        const proj = this.store.projects[opts.projectId];
        if (proj) {
          proj.cityRoomKey = cityKey;
          proj.lotId = existingRival.lotId;
          proj.joinMode = "competitive";
        }
        this.save();
        return existingRival.lotId;
      }
    }

    const assignedLot =
      opts.lotId === OWNER_LOT_ID
        ? OWNER_LOT_ID
        : isRivalLotId(opts.lotId) && !cityMap[opts.lotId]
          ? opts.lotId
          : RIVAL_LOT_IDS.find((id) => !cityMap[id]) || opts.lotId;

    cityMap[assignedLot] = {
      lotId: assignedLot,
      projectId: opts.projectId,
      groupId: opts.groupId,
      ownerId: opts.ownerId,
      ownerName: opts.ownerName,
      shopName: opts.shopName,
      boundAt: new Date().toISOString(),
    };

    const proj = this.store.projects[opts.projectId];
    if (proj) {
      proj.cityRoomKey = cityKey;
      proj.lotId = assignedLot;
      proj.joinMode = assignedLot === OWNER_LOT_ID ? "coop" : "competitive";
      const grp = gameStore.getGroup(proj.groupId);
      if (grp) void this.mirrorProjectToSupabase(proj, grp);
    }
    this.save();
    return assignedLot;
  }

  public getCityLotBindings(cityRoomKey: string): StoredCityLotBinding[] {
    const cityKey = this.normalizeCityKey(cityRoomKey);
    if (!cityKey) return [];
    const cityMap = this.store.cityLots[cityKey];
    if (!cityMap) return [];
    return CITY_SUPERMARKET_LOTS.map((l) => cityMap[l.id]).filter(
      (b): b is StoredCityLotBinding => Boolean(b),
    );
  }

  public getCityRoomDirectorySnapshot(codeOrKey: string): {
    cityRoomKey: string;
    inviteCode: string;
    cityName: string;
    stores: CityStoreSummary[];
    availableLots: SupermarketLotId[];
  } | null {
    const cityKey = this.normalizeCityKey(codeOrKey);
    if (!cityKey) return null;
    const hostProj = Object.values(this.store.projects).find(
      (p) => normalizeInviteCode(p.inviteCode) === cityKey,
    );
    const legacyGroup = gameStore.getGroupByInvite(cityKey);
    const hasBindings = Boolean(this.store.cityLots[cityKey]);
    if (!hostProj && !legacyGroup && !hasBindings) return null;

    const host = this.resolveCityHostProject(cityKey);
    const bindings = new Map<SupermarketLotId, StoredCityLotBinding>();
    for (const b of this.getCityLotBindings(cityKey)) {
      bindings.set(b.lotId, b);
    }
    if (!bindings.has(OWNER_LOT_ID)) {
      bindings.set(OWNER_LOT_ID, {
        lotId: OWNER_LOT_ID,
        projectId: host.projectId,
        groupId: host.group.id,
        ownerId: host.ownerId,
        ownerName: host.ownerName || "المضيف",
        shopName: host.shopName,
        boundAt: new Date().toISOString(),
      });
    }

    const stores: CityStoreSummary[] = [];
    const usedRivalLots = new Set<SupermarketLotId>();
    for (const lot of CITY_SUPERMARKET_LOTS) {
      const b = bindings.get(lot.id);
      if (!b) continue;
      if (lot.id !== OWNER_LOT_ID) usedRivalLots.add(lot.id);
      const grp = gameStore.getGroup(b.groupId) || host.group;
      const sm = ensureSupermarketData(grp);
      const lvl = getShopLevelInfo(grp.xp).level;
      const teamTag = lot.id === "lot_A" ? "أ" : lot.id === "lot_B" ? "ب" : lot.id === "lot_C" ? "ج" : "د";
      stores.push({
        storeId: `store_${lot.id}`,
        lotId: lot.id,
        projectId: b.projectId,
        groupId: b.groupId,
        shopName: grp.name || b.shopName,
        ownerId: b.ownerId,
        ownerName: b.ownerName || "شريك",
        teamTag,
        cash: grp.cash,
        shiftRevenue: 0,
        starRating: sm.starRating ?? 3.2,
        shopLevel: lvl,
        shopXP: grp.xp,
        customersServed: 0,
        shopOpen: false,
        hype: grp.hype,
        totalStock: grp.stock,
        avgPriceRatio: 1,
        playerCount: 0,
      });
    }

    return {
      cityRoomKey: host.inviteCode || cityKey,
      inviteCode: host.inviteCode || cityKey,
      cityName: "حي المشاريع الموسّع",
      stores,
      availableLots: RIVAL_LOT_IDS.filter((id) => !usedRivalLots.has(id)),
    };
  }

  public resolveRoomGroup(projectId?: string, groupId?: string): { projectId: string; group: GroupRecord } {
    if (projectId && this.store.projects[projectId]) {
      const proj = this.store.projects[projectId];
      proj.lastPlayedAt = new Date().toISOString();
      this.save();
      const grp = gameStore.getGroup(proj.groupId) || gameStore.createGroup(proj.shopName);
      gameStore.registerGroupInviteCode(grp.id, proj.inviteCode);
      return { projectId: proj.id, group: grp };
    }
    if (groupId) {
      const grp = gameStore.getGroup(groupId) || gameStore.getGroupByInvite("MASH33") || gameStore.createGroup("سوبر ماركت الصحاب");
      const linkedProj = Object.values(this.store.projects).find((p) => p.groupId === grp.id);
      return { projectId: linkedProj?.id || projectId || grp.id, group: grp };
    }
    const demo = gameStore.getGroupByInvite("MASH33") || gameStore.createGroup("سوبر ماركت الصحاب");
    return { projectId: projectId || demo.id, group: demo };
  }

  public async hydrateProjectSnapshot(projectId: string, group: GroupRecord): Promise<void> {
    if (!this.isSupabaseConfigured()) return;
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${encodeURIComponent(projectId)}&select=*`, {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
        },
      });
      if (!res.ok) return;
      const rows = (await res.json()) as Array<Record<string, unknown>>;
      const row = rows[0];
      if (!row) return;

      if (typeof row.group_cash === "number") group.cash = row.group_cash;
      if (typeof row.shop_xp === "number") group.xp = row.shop_xp;
      if (typeof row.reputation === "number") group.reputation = row.reputation;
      if (typeof row.hype === "number") group.hype = row.hype;
      if (typeof row.shop_name === "string" && row.shop_name) group.name = row.shop_name;
      const proj = this.store.projects[projectId];
      if (proj) {
        if (typeof row.city_room_key === "string" && row.city_room_key) {
          proj.cityRoomKey = this.normalizeCityKey(row.city_room_key);
        }
        if (typeof row.lot_id === "string" && resolveLotDef(row.lot_id).id === row.lot_id) {
          proj.lotId = row.lot_id as SupermarketLotId;
        }
        if (row.join_mode === "coop" || row.join_mode === "competitive") {
          proj.joinMode = row.join_mode;
        }
      }
      const sm = ensureSupermarketData(group);
      if (typeof row.floor_tier === "number") sm.gridTier = Math.max(1, Math.min(3, row.floor_tier)) as 1 | 2 | 3;
      if (row.decor_theme && typeof row.decor_theme === "object") {
        const dt = row.decor_theme as Record<string, unknown>;
        if (typeof dt.floorTheme === "string") sm.floorTheme = dt.floorTheme;
        if (typeof dt.wallTheme === "string") sm.wallTheme = dt.wallTheme;
        if (Array.isArray(dt.decorProps)) sm.decorProps = dt.decorProps as string[];
        if (Array.isArray(dt.placedDecor)) sm.placedDecor = dt.placedDecor as typeof sm.placedDecor;
      }
      if (row.shelves_state && typeof row.shelves_state === "object") {
        const ss = row.shelves_state as Record<string, unknown>;
        if (Array.isArray(ss.furniture)) sm.furniture = ss.furniture as typeof sm.furniture;
        if (ss.retailPrices && typeof ss.retailPrices === "object") {
          sm.retailPrices = ss.retailPrices as Record<string, number>;
        }
      }
      if (row.inventory_boxes && typeof row.inventory_boxes === "object") {
        sm.storageBoxes = row.inventory_boxes as Record<string, number>;
      }
      gameStore.updateGroupProgress(group);
    } catch {
      // Fallback cleanly to local JSON store if Supabase unreachable
    }
  }

  public syncFromGroup(projectId: string, group: GroupRecord) {
    const proj = this.store.projects[projectId];
    if (proj) {
      proj.shopName = group.name;
      proj.lastPlayedAt = new Date().toISOString();
      this.save();
      void this.mirrorProjectToSupabase(proj, group);
    }
  }

  private async mirrorProfileToSupabase(profile: PlayerProfile) {
    if (!this.isSupabaseConfigured()) return;
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/profiles`, {
        method: "POST",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates",
        },
        body: JSON.stringify({
          id: profile.userId,
          friend_code: profile.friendCode || this.allocateFriendCode(),
          display_name: profile.displayName,
          selected_skin: profile.selectedSkin,
          unlocked_skins: profile.unlockedSkins,
          is_guest: profile.isGuest,
          updated_at: new Date().toISOString(),
        }),
      });
    } catch {
      // ignore offline
    }
  }

  private async mirrorProjectToSupabase(proj: StoredProjectRecord, group: GroupRecord) {
    if (!this.isSupabaseConfigured()) return;
    try {
      const sm = ensureSupermarketData(group);
      const lvl = getShopLevelInfo(group.xp).level;
      await fetch(`${SUPABASE_URL}/rest/v1/projects`, {
        method: "POST",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates",
        },
        body: JSON.stringify({
          id: proj.id,
          owner_id: proj.ownerId,
          shop_name: group.name,
          business_type: proj.businessType,
          invite_code: proj.inviteCode,
          city_room_key: proj.cityRoomKey || null,
          lot_id: proj.lotId || OWNER_LOT_ID,
          join_mode: proj.joinMode || "coop",
          shop_level: lvl,
          shop_xp: group.xp,
          group_cash: Math.round(group.cash),
          star_rating: Number((sm.starRating ?? 3.2).toFixed(1)),
          reputation: Math.round(group.reputation),
          hype: Math.round(group.hype),
          floor_tier: sm.gridTier,
          decor_theme: {
            floorTheme: sm.floorTheme,
            wallTheme: sm.wallTheme,
            decorProps: sm.decorProps,
            placedDecor: sm.placedDecor,
          },
          shelves_state: {
            furniture: sm.furniture,
            retailPrices: sm.retailPrices,
          },
          inventory_boxes: sm.storageBoxes,
          last_played_at: new Date().toISOString(),
        }),
      });
    } catch {
      // ignore offline
    }
  }

  public recordPresence(
    userId: string,
    patch: { online?: boolean; shopName?: string; inviteCode?: string; cityRoomKey?: string },
  ) {
    if (!userId) return;
    const prev = this.presence.get(userId);
    this.presence.set(userId, {
      online: patch.online ?? true,
      lastSeenAt: Date.now(),
      shopName: patch.shopName ?? prev?.shopName,
      inviteCode: patch.inviteCode ?? prev?.inviteCode,
      cityRoomKey: patch.cityRoomKey ?? prev?.cityRoomKey,
    });
  }

  private isUserOnline(userId: string): boolean {
    const entry = this.presence.get(userId);
    if (!entry || !entry.online) return false;
    return Date.now() - entry.lastSeenAt < 120_000;
  }

  public getFriendsOverview(userId: string): { myFriendCode: string; friends: FriendSummary[] } {
    const me = this.store.profiles[userId];
    if (me && !me.friendCode) {
      me.friendCode = this.allocateFriendCode();
      this.save();
    }
    const myFriendCode = me?.friendCode || "";
    const links = this.store.friends[userId] || [];
    const list: FriendSummary[] = [];
    for (const link of links) {
      const fp = this.store.profiles[link.friendId];
      if (!fp) continue;
      const pres = this.presence.get(fp.userId);
      const userProjects = this.getProjectsForUser(fp.userId);
      const latestProj = userProjects[0];
      const online = this.isUserOnline(fp.userId);
      list.push({
        userId: fp.userId,
        friendCode: fp.friendCode || "",
        displayName: fp.displayName,
        selectedSkin: fp.selectedSkin,
        status: link.status,
        isOnline: online,
        activeShopName: pres?.shopName || latestProj?.shopName,
        activeInviteCode: pres?.inviteCode || latestProj?.inviteCode,
        cityRoomKey: pres?.cityRoomKey || latestProj?.inviteCode,
      });
    }
    list.sort((a, b) => {
      if (a.status === "pending_in" && b.status !== "pending_in") return -1;
      if (b.status === "pending_in" && a.status !== "pending_in") return 1;
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return a.displayName.localeCompare(b.displayName, "ar");
    });
    return { myFriendCode, friends: list };
  }

  public sendFriendRequest(userId: string, rawQuery: string): { status: FriendRelationStatus; friend: PlayerProfile } {
    const me = this.store.profiles[userId];
    if (!me) throw new Error("برجاء اختيار اسمك أو الدخول أولاً.");
    const query = String(rawQuery || "").trim();
    if (!query) throw new Error("اكتب كود الصديق أو اسمه!");

    const cleanCode = query.toUpperCase();
    const lower = query.toLowerCase();
    const target = Object.values(this.store.profiles).find(
      (p) =>
        p.userId !== userId &&
        ((p.friendCode && p.friendCode.toUpperCase() === cleanCode) ||
          p.userId === query ||
          p.displayName.trim().toLowerCase() === lower),
    );
    if (!target) {
      throw new Error("لم يتم العثور على لاعب بهذا الكود أو الاسم! تأكد من الكود أو خليه يدخل القائمة أولاً.");
    }

    const myLinks = (this.store.friends[userId] = this.store.friends[userId] || []);
    const theirLinks = (this.store.friends[target.userId] = this.store.friends[target.userId] || []);

    const existingMine = myLinks.find((l) => l.friendId === target.userId);
    const existingTheirs = theirLinks.find((l) => l.friendId === userId);

    if (existingMine?.status === "accepted") {
      throw new Error(`${target.displayName} في قائمة أصدقائك بالفعل ✅`);
    }
    const now = new Date().toISOString();
    // If target already sent us a request, accept immediately!
    if (existingMine?.status === "pending_in" || existingTheirs?.status === "pending_out") {
      if (existingMine) existingMine.status = "accepted";
      else myLinks.push({ friendId: target.userId, status: "accepted", createdAt: now });
      if (existingTheirs) existingTheirs.status = "accepted";
      else theirLinks.push({ friendId: userId, status: "accepted", createdAt: now });
      this.save();
      void this.mirrorFriendToSupabase(userId, target.userId, "accepted");
      return { status: "accepted", friend: target };
    }

    if (!existingMine) myLinks.push({ friendId: target.userId, status: "pending_out", createdAt: now });
    if (!existingTheirs) theirLinks.push({ friendId: userId, status: "pending_in", createdAt: now });
    this.save();
    void this.mirrorFriendToSupabase(userId, target.userId, "pending");
    return { status: "pending_out", friend: target };
  }

  public respondFriendRequest(userId: string, friendId: string, action: "accept" | "reject" | "remove") {
    const myLinks = (this.store.friends[userId] = this.store.friends[userId] || []);
    const theirLinks = (this.store.friends[friendId] = this.store.friends[friendId] || []);
    if (action === "accept") {
      const m = myLinks.find((l) => l.friendId === friendId);
      const t = theirLinks.find((l) => l.friendId === userId);
      const now = new Date().toISOString();
      if (m) m.status = "accepted";
      else myLinks.push({ friendId, status: "accepted", createdAt: now });
      if (t) t.status = "accepted";
      else theirLinks.push({ friendId: userId, status: "accepted", createdAt: now });
      void this.mirrorFriendToSupabase(userId, friendId, "accepted");
    } else {
      this.store.friends[userId] = myLinks.filter((l) => l.friendId !== friendId);
      this.store.friends[friendId] = theirLinks.filter((l) => l.friendId !== userId);
    }
    this.save();
  }

  private async mirrorFriendToSupabase(userId: string, friendId: string, status: "pending" | "accepted") {
    if (!this.isSupabaseConfigured()) return;
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/friends`, {
        method: "POST",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates",
        },
        body: JSON.stringify({ user_id: userId, friend_id: friendId, status }),
      });
    } catch {
      // ignore offline
    }
  }

  public async getGlobalProjectsLeaderboard(
    sort: GlobalLeaderboardSort = "cash",
    viewerUserId?: string,
  ): Promise<GlobalProjectLeaderboardEntry[]> {
    const byId = new Map<string, GlobalProjectLeaderboardEntry>();

    // 1. Seed with real local saved projects + live gameStore metrics
    for (const proj of Object.values(this.store.projects)) {
      const grp = gameStore.getGroup(proj.groupId);
      const sm = grp ? ensureSupermarketData(grp) : undefined;
      const ownerProf = this.store.profiles[proj.ownerId];
      const xp = grp?.xp ?? 0;
      const lvl = getShopLevelInfo(xp).level;
      const isMine = Boolean(viewerUserId && proj.members.some((m) => m.userId === viewerUserId));
      byId.set(proj.id, {
        rank: 0,
        projectId: proj.id,
        groupId: proj.groupId,
        ownerId: proj.ownerId,
        ownerName: ownerProf?.displayName || "شريك",
        shopName: grp?.name || proj.shopName,
        inviteCode: proj.inviteCode,
        shopLevel: lvl,
        shopXp: xp,
        groupCash: Math.round(grp?.cash ?? 5000),
        starRating: Number((sm?.starRating ?? 3.2).toFixed(1)),
        teamSize: Math.max(1, proj.members.length),
        lastPlayedAt: proj.lastPlayedAt,
        isMine,
      });
    }

    // 2. Pull real saved projects from Supabase when configured
    if (this.isSupabaseConfigured()) {
      try {
        const res = await fetch(
          `${SUPABASE_URL}/rest/v1/projects?select=id,owner_id,shop_name,invite_code,shop_level,shop_xp,group_cash,star_rating,reputation,last_played_at&order=group_cash.desc&limit=40`,
          {
            headers: {
              apikey: SUPABASE_KEY,
              Authorization: `Bearer ${SUPABASE_KEY}`,
            },
          },
        );
        if (res.ok) {
          const rows = (await res.json()) as Array<Record<string, unknown>>;
          for (const r of rows) {
            const pid = String(r.id || "");
            if (!pid) continue;
            const prev = byId.get(pid);
            const ownerId = String(r.owner_id || prev?.ownerId || "");
            const ownerProf = this.store.profiles[ownerId];
            const rep = Number(r.reputation ?? 20);
            const fallbackStar = Math.max(1, Math.min(5, Number((2.5 + rep / 40).toFixed(1))));
            byId.set(pid, {
              rank: 0,
              projectId: pid,
              groupId: prev?.groupId || pid,
              ownerId,
              ownerName: prev?.ownerName || ownerProf?.displayName || "شريك",
              shopName: String(r.shop_name || prev?.shopName || "سوبر ماركت"),
              inviteCode: String(r.invite_code || prev?.inviteCode || ""),
              shopLevel: Math.max(1, Number(r.shop_level ?? prev?.shopLevel ?? 1)),
              shopXp: Math.max(0, Number(r.shop_xp ?? prev?.shopXp ?? 0)),
              groupCash: Math.round(Number(r.group_cash ?? prev?.groupCash ?? 5000)),
              starRating: Number(r.star_rating ?? prev?.starRating ?? fallbackStar),
              teamSize: prev?.teamSize ?? 1,
              lastPlayedAt: String(r.last_played_at || prev?.lastPlayedAt || new Date().toISOString()),
              isMine: prev?.isMine || Boolean(viewerUserId && ownerId === viewerUserId),
            });
          }
        }
      } catch {
        // Fallback cleanly to local persisted projects
      }
    }

    const list = Array.from(byId.values());
    list.sort((a, b) => {
      if (sort === "rating") {
        if (b.starRating !== a.starRating) return b.starRating - a.starRating;
        return b.groupCash - a.groupCash;
      }
      if (sort === "level") {
        if (b.shopLevel !== a.shopLevel) return b.shopLevel - a.shopLevel;
        if (b.shopXp !== a.shopXp) return b.shopXp - a.shopXp;
        return b.groupCash - a.groupCash;
      }
      if (b.groupCash !== a.groupCash) return b.groupCash - a.groupCash;
      return b.shopLevel - a.shopLevel;
    });

    return list.slice(0, 30).map((entry, idx) => ({
      ...entry,
      rank: idx + 1,
    }));
  }

  private async deleteProjectInSupabase(projectId: string) {
    if (!this.isSupabaseConfigured()) return;
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${encodeURIComponent(projectId)}`, {
        method: "DELETE",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
        },
      });
    } catch {
      // ignore
    }
  }
}

export const projectService = new ProjectService();

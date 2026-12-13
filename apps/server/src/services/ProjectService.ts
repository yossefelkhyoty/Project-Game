import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  CHARACTER_SKIN_MAP,
  MAX_PLAYERS_PER_PROJECT,
  MAX_PROJECTS_PER_USER,
  generateProjectInviteCode,
  getShopLevelInfo,
  normalizeInviteCode,
  type AuthSessionInfo,
  type CharacterSkinId,
  type CreateProjectPayload,
  type JoinInvitePayload,
  type PlayerProfile,
  type ProjectMemberSummary,
  type ProjectSummary,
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
  lastPlayedAt: string;
  members: StoredProjectMember[];
}

interface PersistedAuthAndProjects {
  profiles: Record<string, PlayerProfile>;
  credentials: Record<string, StoredCredential>;
  tokens: Record<string, string>;
  projects: Record<string, StoredProjectRecord>;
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

  constructor() {
    this.store = this.loadOrInit();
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
        displayName: "شريك",
        selectedSkin: "manager",
        unlockedSkins: ["manager", "marketing", "ops", "finance", "cake_cap", "drink_cap", "director"],
        isGuest: true,
        createdAt: new Date().toISOString(),
      };
      this.store.profiles[userId] = profile;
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
      void this.deleteProjectInSupabase(projectId);
    } else {
      proj.members = proj.members.filter((m) => m.userId !== userId);
    }
    this.save();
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
          shop_level: lvl,
          shop_xp: group.xp,
          group_cash: Math.round(group.cash),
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

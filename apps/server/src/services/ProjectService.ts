import crypto from "node:crypto";
import {
  CHARACTER_SKIN_MAP,
  CITY_SUPERMARKET_LOTS,
  MAX_PLAYERS_PER_PROJECT,
  OWNER_LOT_ID,
  RIVAL_LOT_IDS,
  generateProjectInviteCode,
  getShopLevelInfo,
  isRivalLotId,
  normalizeInviteCode,
  type AuthSessionInfo,
  type CharacterSkinId,
  type CityStoreSummary,
  type CreateProjectPayload,
  type FriendRelationStatus,
  type FriendSummary,
  type GlobalLeaderboardSort,
  type GlobalProjectLeaderboardEntry,
  type JoinInvitePayload,
  type PlayerProfile,
  type ProjectSummary,
  type SupermarketLotId,
} from "@mashro3/shared";
import { ensureSupermarketData, gameStore, type GroupRecord } from "../store";
import { DatabaseService, databaseService } from "./DatabaseService";

export interface StoredCityLotBinding {
  lotId: SupermarketLotId;
  projectId: string;
  groupId: string;
  ownerId: string;
  ownerName: string;
  shopName: string;
  boundAt: string;
}

interface LivePresenceEntry {
  online: boolean;
  lastSeenAt: number;
  /** True only while the player is actually connected inside a city ShopRoom. */
  inRoom?: boolean;
  shopName?: string;
  inviteCode?: string;
  cityRoomKey?: string;
}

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

function getSessionSecret(): string {
  return (
    process.env.AUTH_SESSION_SECRET ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "mashro3-coop-persistent-auth-secret-v1"
  );
}

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const RESET_REQUEST_COOLDOWN_MS = 60 * 1000;

/** Short fingerprint of the current password hash so a reset link stops working once used. */
function passwordFingerprint(passwordHash?: string): string {
  return crypto.createHash("sha256").update(passwordHash || "").digest("hex").slice(0, 16);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return map[ch] || ch;
  });
}

export class ProjectService {
  private tokens = new Map<string, string>();
  private profileCache = new Map<string, PlayerProfile>();
  private presence = new Map<string, LivePresenceEntry>();
  private resetRequestAt = new Map<string, number>();
  private cityLots: Record<string, Partial<Record<SupermarketLotId, StoredCityLotBinding>>> = {};

  constructor(private db: DatabaseService = databaseService) {}

  public isSupabaseConfigured(): boolean {
    return this.db.isConfigured();
  }

  private issueToken(userId: string): string {
    const payload = Buffer.from(userId, "utf8").toString("base64url");
    const sig = crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("hex").slice(0, 32);
    const token = `msh_v1.${payload}.${sig}`;
    this.tokens.set(token, userId);
    return token;
  }

  private resolveTokenUserId(token?: string): string | undefined {
    if (!token) return undefined;
    const cached = this.tokens.get(token);
    if (cached) return cached;
    if (!token.startsWith("msh_v1.")) return undefined;
    const parts = token.split(".");
    if (parts.length !== 3) return undefined;
    const [, payload, sig] = parts;
    if (!payload || !sig) return undefined;
    const expected = crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("hex").slice(0, 32);
    const sigBuf = Buffer.from(sig, "utf8");
    const expBuf = Buffer.from(expected, "utf8");
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return undefined;
    }
    try {
      const userId = Buffer.from(payload, "base64url").toString("utf8");
      if (userId) this.tokens.set(token, userId);
      return userId || undefined;
    } catch {
      return undefined;
    }
  }

  private sanitizeSkin(skin?: string): CharacterSkinId {
    return skin && CHARACTER_SKIN_MAP[skin] ? (skin as CharacterSkinId) : "mr_hazem";
  }

  public getProfile(userId?: string): PlayerProfile | null {
    if (!userId) return null;
    return this.profileCache.get(userId) || null;
  }

  public async getProfileAsync(userId?: string): Promise<PlayerProfile | null> {
    if (!userId) return null;
    const prof = await this.db.getPlayerById(userId);
    if (prof) this.profileCache.set(prof.userId, prof);
    return prof;
  }

  public async getSessionByToken(token?: string, guestPlayerId?: string): Promise<AuthSessionInfo | null> {
    let uid = this.resolveTokenUserId(token);
    if (!uid && guestPlayerId) {
      const guestProf = await this.getProfileAsync(guestPlayerId);
      if (guestProf && guestProf.isGuest) {
        uid = guestProf.userId;
        const restoredToken = this.issueToken(uid);
        const projects = await this.getProjectsForUser(uid);
        return {
          token: restoredToken,
          profile: guestProf,
          projects,
          supabaseConfigured: this.isSupabaseConfigured(),
        };
      }
    }
    if (!token || !uid) return null;
    const profile = await this.getProfileAsync(uid);
    if (!profile) return null;
    const projects = await this.getProjectsForUser(uid);
    return {
      token,
      profile,
      projects,
      supabaseConfigured: this.isSupabaseConfigured(),
    };
  }

  public async loginGuest(displayName?: string, selectedSkin?: string): Promise<AuthSessionInfo> {
    const rawName = String(displayName || "").trim().slice(0, 24);
    const cleanName =
      !rawName || rawName === "__auto__" || rawName === "لاعب ضيف"
        ? await this.db.getNextGuestDisplayName()
        : rawName;
    const profile = await this.db.upsertPlayer({
      displayName: cleanName,
      selectedSkin: this.sanitizeSkin(selectedSkin),
      isGuest: true,
    });
    this.profileCache.set(profile.userId, profile);
    const token = this.issueToken(profile.userId);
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
    guestUserId?: string;
  }): Promise<AuthSessionInfo> {
    const email = String(opts.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      throw new Error("برجاء إدخال بريد إلكتروني صحيح.");
    }

    const existing = await this.db.getPlayerWithCredentialsByEmail(email);
    if (opts.mode === "login") {
      if (!existing) {
        throw new Error("الحساب غير موجود — اختر إنشاء حساب أو الدخول السريع.");
      }
      if (!opts.password || !existing.passwordHash || !verifyPassword(opts.password, existing.passwordHash)) {
        throw new Error("كلمة المرور غير صحيحة.");
      }
      if (opts.guestUserId && opts.guestUserId !== existing.profile.userId) {
        await this.db.migratePlayerOwnership(opts.guestUserId, existing.profile.userId);
      }
      this.profileCache.set(existing.profile.userId, existing.profile);
      const token = this.issueToken(existing.profile.userId);
      const projects = await this.getProjectsForUser(existing.profile.userId);
      return {
        token,
        profile: existing.profile,
        projects,
        supabaseConfigured: this.isSupabaseConfigured(),
      };
    }

    if (opts.mode === "register" && existing) {
      throw new Error("هذا البريد مسجل بالفعل — استخدم تسجيل الدخول.");
    }

    if (existing && opts.mode === "google") {
      if (opts.guestUserId && opts.guestUserId !== existing.profile.userId) {
        await this.db.migratePlayerOwnership(opts.guestUserId, existing.profile.userId);
      }
      this.profileCache.set(existing.profile.userId, existing.profile);
      const token = this.issueToken(existing.profile.userId);
      const projects = await this.getProjectsForUser(existing.profile.userId);
      return {
        token,
        profile: existing.profile,
        projects,
        supabaseConfigured: this.isSupabaseConfigured(),
      };
    }

    const password = String(opts.password || (opts.mode === "google" ? crypto.randomBytes(16).toString("hex") : ""));
    if (password.length < 4) {
      throw new Error("كلمة المرور يجب أن تكون 4 حروف على الأقل.");
    }

    // Upgrade active guest player in place if registering / linking so all guest projects remain intact
    if (opts.guestUserId) {
      const guestProf = await this.getProfileAsync(opts.guestUserId);
      if (guestProf && guestProf.isGuest) {
        const linked = await this.linkGuestAccount(guestProf.userId, email, password);
        const token = this.issueToken(linked.userId);
        const projects = await this.getProjectsForUser(linked.userId);
        return {
          token,
          profile: linked,
          projects,
          supabaseConfigured: this.isSupabaseConfigured(),
        };
      }
    }

    const fallbackName = email.split("@")[0].slice(0, 20) || "شريك";
    const profile = await this.db.upsertPlayer({
      displayName: String(opts.displayName || "").trim().slice(0, 24) || fallbackName,
      selectedSkin: this.sanitizeSkin(opts.selectedSkin),
      isGuest: false,
      email,
      passwordHash: hashPassword(password),
    });
    this.profileCache.set(profile.userId, profile);
    const token = this.issueToken(profile.userId);
    return {
      token,
      profile,
      projects: [],
      supabaseConfigured: this.isSupabaseConfigured(),
    };
  }

  public async linkGuestAccount(userId: string, emailRaw: string, password: string): Promise<PlayerProfile> {
    const profile = await this.getProfileAsync(userId);
    if (!profile) throw new Error("المستخدم غير موجود.");
    const email = String(emailRaw || "").trim().toLowerCase();
    if (!email || !email.includes("@")) throw new Error("بريد إلكتروني غير صالح.");
    const existing = await this.db.getPlayerWithCredentialsByEmail(email);
    if (existing && existing.profile.userId !== userId) {
      throw new Error("هذا البريد مستخدم لحساب آخر.");
    }
    if (!password || password.length < 4) throw new Error("كلمة المرور يجب أن تكون 4 حروف على الأقل.");

    const updated = await this.db.upsertPlayer({
      id: userId,
      playerCode: profile.friendCode,
      displayName: profile.displayName,
      selectedSkin: profile.selectedSkin,
      unlockedSkins: profile.unlockedSkins,
      isGuest: false,
      email,
      passwordHash: hashPassword(password),
    });
    this.profileCache.set(userId, updated);
    return updated;
  }

  private issueResetToken(userId: string, passwordHash?: string): string {
    const payload = Buffer.from(
      JSON.stringify({
        uid: userId,
        exp: Date.now() + RESET_TOKEN_TTL_MS,
        pw: passwordFingerprint(passwordHash),
      }),
      "utf8",
    ).toString("base64url");
    const sig = crypto
      .createHmac("sha256", getSessionSecret())
      .update(`rst.${payload}`)
      .digest("hex")
      .slice(0, 32);
    return `msh_rst_v1.${payload}.${sig}`;
  }

  private parseResetToken(tokenRaw: string): { userId: string; pwFingerprint: string } | null {
    const token = String(tokenRaw || "").trim();
    const parts = token.split(".");
    if (parts.length !== 3 || parts[0] !== "msh_rst_v1") return null;
    const [, payload, sig] = parts;
    if (!payload || !sig) return null;
    const expected = crypto
      .createHmac("sha256", getSessionSecret())
      .update(`rst.${payload}`)
      .digest("hex")
      .slice(0, 32);
    const sigBuf = Buffer.from(sig, "utf8");
    const expBuf = Buffer.from(expected, "utf8");
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
        uid?: string;
        exp?: number;
        pw?: string;
      };
      if (!parsed.uid || !parsed.pw || !parsed.exp || parsed.exp < Date.now()) return null;
      return { userId: parsed.uid, pwFingerprint: parsed.pw };
    } catch {
      return null;
    }
  }

  /** Sends a password-reset link by email (Resend). Never reveals whether the email exists. */
  public async requestPasswordReset(
    emailRaw: string,
    opts?: { origin?: string },
  ): Promise<{ ok: boolean; emailSent: boolean; devResetUrl?: string; message?: string }> {
    const email = String(emailRaw || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      throw new Error("برجاء إدخال بريد إلكتروني صحيح.");
    }
    const genericMsg =
      "لو البريد ده مسجل عندنا، هيوصلك رابط إعادة تعيين كلمة المرور خلال دقيقة. اتفقد صندوق الوارد أو Spam.";
    const now = Date.now();
    const last = this.resetRequestAt.get(email) || 0;
    if (now - last < RESET_REQUEST_COOLDOWN_MS) {
      return { ok: true, emailSent: false, message: genericMsg };
    }

    const existing = await this.db.getPlayerWithCredentialsByEmail(email);
    if (!existing || !existing.profile.email) {
      return { ok: true, emailSent: false, message: genericMsg };
    }
    this.resetRequestAt.set(email, now);

    const token = this.issueResetToken(existing.profile.userId, existing.passwordHash);
    const baseUrl = (
      process.env.CLIENT_APP_URL ||
      opts?.origin ||
      "https://mashro3-client.vercel.app"
    ).replace(/\/+$/, "");
    const resetUrl = `${baseUrl}/?reset_token=${encodeURIComponent(token)}`;

    const apiKey = (process.env.RESEND_API_KEY || "").trim();
    if (!apiKey) {
      if (process.env.NODE_ENV === "production") {
        throw new Error("خدمة إرسال البريد غير مفعّلة حالياً — جرب تاني بعد شوية.");
      }
      console.log(`[auth] Password reset link for ${email}: ${resetUrl}`);
      return {
        ok: true,
        emailSent: false,
        devResetUrl: resetUrl,
        message: "وضع التجربة: لم يتم إرسال إيميل — اكتب كلمة المرور الجديدة دلوقتي.",
      };
    }

    const from = (process.env.MAIL_FROM || "El-Mashro3 <onboarding@resend.dev>").trim();
    const safeName = escapeHtml(existing.profile.displayName || "شريك");
    const shopName = escapeHtml(existing.profile.email.split("@")[0] || "المشروع");
    const html = `
      <div dir="rtl" style="font-family: Arial, Tahoma, sans-serif; background:#FFF8EB; padding:24px; color:#1F4B4F;">
        <div style="max-width:520px; margin:0 auto; background:#ffffff; border:2px solid #1F4B4F; border-radius:18px; padding:22px;">
          <h2 style="margin:0 0 8px; color:#1F4B4F;">🏪 المشروع — إعادة تعيين كلمة المرور</h2>
          <p style="margin:0 0 12px; font-size:14px; line-height:1.7;">أهلاً ${safeName}،</p>
          <p style="margin:0 0 18px; font-size:14px; line-height:1.7;">
            وصلنا طلب لإعادة تعيين كلمة المرور لحساب <b>${shopName}</b>. اضغط الزر ده لتعيين كلمة مرور جديدة. الرابط صالح لمدة 30 دقيقة ولمرة واحدة.
          </p>
          <p style="text-align:center; margin:0 0 18px;">
            <a href="${resetUrl}" style="display:inline-block; background:#C4623F; color:#ffffff; text-decoration:none; font-weight:bold; padding:12px 26px; border-radius:12px; font-size:15px;">تعيين كلمة مرور جديدة</a>
          </p>
          <p style="margin:0 0 8px; font-size:12px; color:#5a7577; line-height:1.7;">لو الزر مش شغال، انسخ اللينك ده في المتصفح:</p>
          <p style="margin:0 0 16px; font-size:11px; word-break:break-all; color:#385254;">${resetUrl}</p>
          <p style="margin:0; font-size:12px; color:#8f1f14;">لو إنت مش اللي طلبت إعادة التعيين، تجاهل الإيميل ده وكلمة المرور القديمة هتفضل زي ما هي.</p>
        </div>
      </div>
    `;
    const text = `أهلاً ${existing.profile.displayName || "شريك"},\n\nلإعادة تعيين كلمة المرور افتح الرابط ده (صالح 30 دقيقة ولمرة واحدة):\n${resetUrl}\n\nلو مش إنت اللي طلبت، تجاهل الرسالة.`;

    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [email],
          subject: "إعادة تعيين كلمة المرور — المشروع",
          html,
          text,
        }),
      });
      if (!resp.ok) {
        const body = await resp.text().catch(() => "");
        console.error(`[auth] Resend failed (${resp.status}): ${body.slice(0, 300)}`);
        throw new Error("تعذر إرسال إيميل إعادة التعيين، جرب تاني بعد شوية.");
      }
    } catch (err) {
      if ((err as Error).message.includes("تعذر إرسال")) throw err;
      console.error("[auth] Resend request error:", err);
      throw new Error("تعذر إرسال إيميل إعادة التعيين، جرب تاني بعد شوية.");
    }

    return { ok: true, emailSent: true, message: genericMsg };
  }

  public async resetPasswordWithToken(
    tokenRaw: string,
    newPassword: string,
  ): Promise<{ ok: boolean; email?: string }> {
    const password = String(newPassword || "");
    if (password.length < 4) throw new Error("كلمة المرور يجب أن تكون 4 حروف على الأقل.");
    const parsed = this.parseResetToken(tokenRaw);
    if (!parsed) {
      throw new Error("رابط إعادة التعيين غير صالح أو انتهت صلاحيته — اطلب رابطاً جديداً.");
    }
    const creds = await this.db.getPlayerWithCredentialsById(parsed.userId);
    if (!creds || !creds.profile.email) throw new Error("الحساب غير موجود.");
    if (passwordFingerprint(creds.passwordHash) !== parsed.pwFingerprint) {
      throw new Error("رابط إعادة التعيين مستخدم بالفعل أو غير صالح — اطلب رابطاً جديداً.");
    }
    const updated = await this.db.updatePlayerPassword(parsed.userId, hashPassword(password));
    this.profileCache.set(updated.userId, updated);
    for (const [tok, uid] of this.tokens) {
      if (uid === parsed.userId) this.tokens.delete(tok);
    }
    this.resetRequestAt.delete(creds.profile.email.toLowerCase());
    return { ok: true, email: creds.profile.email };
  }

  public async updateProfile(userId: string, displayName: string, selectedSkin: string): Promise<PlayerProfile> {
    const existing = await this.getProfileAsync(userId);
    const clean = String(displayName || "").trim().slice(0, 24) || existing?.displayName || "شريك";
    const updated = await this.db.upsertPlayer({
      id: userId,
      playerCode: existing?.friendCode,
      displayName: clean,
      selectedSkin: this.sanitizeSkin(selectedSkin),
      unlockedSkins: existing?.unlockedSkins,
      isGuest: existing?.isGuest ?? true,
      email: existing?.email,
    });
    this.profileCache.set(updated.userId, updated);
    return updated;
  }

  public async getProjectsForUser(userId: string): Promise<ProjectSummary[]> {
    return this.db.listPlayerProjects(userId);
  }

  public async createProject(payload: CreateProjectPayload): Promise<ProjectSummary> {
    const profile = await this.getProfileAsync(payload.userId);
    if (!profile) throw new Error("برجاء تسجيل الدخول أولاً.");

    const shopName = String(payload.shopName || "").trim().slice(0, 36) || `سوبر ماركت ${profile.displayName}`;
    const inviteCode = generateProjectInviteCode();
    return this.db.createProject(payload.userId, shopName, inviteCode, {
      role: payload.role || "manager",
      joinMode: "coop",
      lotId: OWNER_LOT_ID,
    });
  }

  public async joinProjectByCode(payload: JoinInvitePayload): Promise<ProjectSummary> {
    const profile = await this.getProfileAsync(payload.userId);
    if (!profile) throw new Error("برجاء تسجيل الدخول أولاً.");
    return this.db.joinProjectMember(payload.inviteCode, payload.userId, payload.role || "ops");
  }

  public async leaveProject(projectId: string, userId: string): Promise<void> {
    const profile = await this.getProfileAsync(userId);
    if (!profile) throw new Error("برجاء تسجيل الدخول أولاً.");
    await this.db.leaveProjectMember(projectId, userId);
  }

  public async kickProjectMember(
    projectId: string,
    userId: string,
    targetUserId: string,
  ): Promise<ProjectSummary> {
    const profile = await this.getProfileAsync(userId);
    if (!profile) throw new Error("برجاء تسجيل الدخول أولاً.");
    return this.db.kickProjectMember(projectId, userId, targetUserId);
  }

  public async deleteProject(projectId: string, userId: string): Promise<void> {
    await this.db.deleteProject(projectId, userId);
    for (const lotsByKey of Object.values(this.cityLots)) {
      for (const lotKey of Object.keys(lotsByKey) as SupermarketLotId[]) {
        if (lotsByKey[lotKey]?.projectId === projectId) {
          delete lotsByKey[lotKey];
        }
      }
    }
  }

  private normalizeCityKey(raw?: string): string {
    const clean = normalizeInviteCode(raw || "");
    return clean || String(raw || "").trim().toUpperCase();
  }

  public async warmupCityFromDb(cityRoomKeyOrCode: string): Promise<void> {
    const cityKey = this.normalizeCityKey(cityRoomKeyOrCode);
    if (!cityKey) return;
    const rows = await this.db.findProjectsForCityCode(cityKey);
    if (rows.length === 0) return;
    if (!this.cityLots[cityKey]) this.cityLots[cityKey] = {};

    for (const row of rows) {
      const ownerProf = await this.getProfileAsync(row.ownerId);
      const lotId = row.lotId || OWNER_LOT_ID;
      // Only place into host/rival bindings if belonging to this city
      const belongsToCity =
        normalizeInviteCode(row.inviteCode) === cityKey ||
        normalizeInviteCode(row.cityRoomKey || "") === cityKey;
      if (!belongsToCity) continue;
      if (!this.cityLots[cityKey][lotId]) {
        this.cityLots[cityKey][lotId] = {
          lotId,
          projectId: row.projectId,
          groupId: row.projectId,
          ownerId: row.ownerId,
          ownerName: ownerProf?.displayName || row.shopName,
          shopName: row.shopName,
          boundAt: new Date().toISOString(),
        };
      }
    }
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
    const boundLotA = cityKey ? this.cityLots[cityKey]?.[OWNER_LOT_ID] : undefined;
    if (boundLotA) {
      const resolved = this.resolveRoomGroup(boundLotA.projectId, boundLotA.groupId);
      const ownerProf = this.profileCache.get(boundLotA.ownerId);
      return {
        projectId: resolved.projectId,
        group: resolved.group,
        ownerId: boundLotA.ownerId,
        ownerName: ownerProf?.displayName || boundLotA.ownerName || resolved.group.name,
        shopName: resolved.group.name || boundLotA.shopName,
        inviteCode: resolved.group.inviteCode,
      };
    }

    const byInviteGroup = cityKey ? gameStore.getGroupByInvite(cityKey) : undefined;
    if (byInviteGroup) {
      const cachedRow = this.db.getCachedProjectRow(byInviteGroup.id);
      const ownerId = cachedRow?.owner_id || "";
      const ownerProf = ownerId ? this.profileCache.get(ownerId) : undefined;
      return {
        projectId: byInviteGroup.id,
        group: byInviteGroup,
        ownerId,
        ownerName: ownerProf?.displayName || byInviteGroup.name,
        shopName: byInviteGroup.name,
        inviteCode: byInviteGroup.inviteCode,
      };
    }

    const fallback = this.resolveRoomGroup(fallbackProjectId, fallbackGroupId);
    const cachedRow = this.db.getCachedProjectRow(fallback.projectId);
    const ownerId = cachedRow?.owner_id || "";
    const ownerProf = ownerId ? this.profileCache.get(ownerId) : undefined;
    return {
      projectId: fallback.projectId,
      group: fallback.group,
      ownerId,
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
    const lotsMap = this.cityLots[cityKey];
    if (lotsMap) {
      if (projectId) {
        for (const lotId of CITY_SUPERMARKET_LOTS.map((l) => l.id)) {
          const b = lotsMap[lotId];
          if (b && b.projectId === projectId) return b;
        }
      }
      if (userId) {
        for (const lotId of RIVAL_LOT_IDS) {
          const b = lotsMap[lotId];
          if (b && b.ownerId === userId) return b;
        }
        const hostBinding = lotsMap[OWNER_LOT_ID];
        if (hostBinding && hostBinding.ownerId === userId) return hostBinding;
      }
    }
    if (projectId) {
      const cached = this.db.getCachedProjectRow(projectId);
      if (cached && cached.city_room_key && this.normalizeCityKey(cached.city_room_key) === cityKey && cached.lot_id) {
        const grp = gameStore.getGroup(cached.id);
        const ownerProf = this.profileCache.get(cached.owner_id);
        return {
          lotId: cached.lot_id,
          projectId: cached.id,
          groupId: cached.id,
          ownerId: cached.owner_id,
          ownerName: ownerProf?.displayName || "شريك",
          shopName: grp?.name || cached.shop_name,
          boundAt: cached.updated_at,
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
    if (!this.cityLots[cityKey]) {
      this.cityLots[cityKey] = {};
    }
    const cityMap = this.cityLots[cityKey];

    if (opts.lotId !== OWNER_LOT_ID) {
      const existingRival = RIVAL_LOT_IDS.map((id) => cityMap[id]).find(
        (b) => b && (b.projectId === opts.projectId || (opts.ownerId && b.ownerId === opts.ownerId)),
      );
      if (existingRival) {
        existingRival.shopName = opts.shopName || existingRival.shopName;
        existingRival.ownerName = opts.ownerName || existingRival.ownerName;
        const cached = this.db.getCachedProjectRow(opts.projectId);
        if (cached) {
          cached.city_room_key = cityKey;
          cached.lot_id = existingRival.lotId;
          cached.join_mode = "competitive";
        }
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

    const cached = this.db.getCachedProjectRow(opts.projectId);
    if (cached) {
      cached.city_room_key = cityKey;
      cached.lot_id = assignedLot;
      cached.join_mode = assignedLot === OWNER_LOT_ID ? "coop" : "competitive";
    }
    return assignedLot;
  }

  public getCityLotBindings(cityRoomKey: string): StoredCityLotBinding[] {
    const cityKey = this.normalizeCityKey(cityRoomKey);
    if (!cityKey) return [];
    const cityMap = this.cityLots[cityKey];
    if (!cityMap) return [];
    return CITY_SUPERMARKET_LOTS.map((l) => cityMap[l.id]).filter(
      (b): b is StoredCityLotBinding => Boolean(b),
    );
  }

  public async getCityRoomDirectorySnapshot(codeOrKey: string): Promise<{
    cityRoomKey: string;
    inviteCode: string;
    cityName: string;
    stores: CityStoreSummary[];
    availableLots: SupermarketLotId[];
  } | null> {
    const cityKey = this.normalizeCityKey(codeOrKey);
    if (!cityKey) return null;
    await this.warmupCityFromDb(cityKey);

    const legacyGroup = gameStore.getGroupByInvite(cityKey);
    const hasBindings = Boolean(this.cityLots[cityKey]);
    if (!legacyGroup && !hasBindings) return null;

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
        // Live connected players in this project's room (never member rows, which persist offline)
        playerCount: Math.min(
          MAX_PLAYERS_PER_PROJECT,
          this.countLivePlayersInProject(
            lot.id === OWNER_LOT_ID
              ? host.inviteCode
              : this.db.getCachedProjectRow(b.projectId)?.invite_code ||
                  gameStore.getGroup(b.groupId)?.inviteCode ||
                  "",
          ),
        ),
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
    if (projectId) {
      const cached = this.db.getCachedProjectRow(projectId);
      const existingGroup = gameStore.getGroup(projectId);
      if (cached || existingGroup) {
        const grp =
          existingGroup ||
          gameStore.createGroup(cached?.shop_name || "سوبر ماركت الصحاب", projectId, cached?.invite_code);
        if (cached?.invite_code) gameStore.registerGroupInviteCode(grp.id, cached.invite_code);
        return { projectId, group: grp };
      }
    }
    if (groupId) {
      const grp = gameStore.getGroup(groupId) || gameStore.getGroupByInvite("MASH33") || gameStore.createGroup("سوبر ماركت الصحاب");
      return { projectId: projectId || grp.id, group: grp };
    }
    const demo = gameStore.getGroupByInvite("MASH33") || gameStore.createGroup("سوبر ماركت الصحاب");
    return { projectId: projectId || demo.id, group: demo };
  }

  public async hydrateProjectSnapshot(projectId: string, _group: GroupRecord): Promise<void> {
    await this.db.loadProjectState(projectId);
  }

  public syncFromGroup(projectId: string, group: GroupRecord) {
    const cached = this.db.getCachedProjectRow(projectId);
    if (cached) {
      cached.shop_name = group.name;
      cached.updated_at = new Date().toISOString();
    }
  }

  public recordPresence(
    userId: string,
    patch: { online?: boolean; inRoom?: boolean; shopName?: string; inviteCode?: string; cityRoomKey?: string },
  ) {
    if (!userId) return;
    const prev = this.presence.get(userId);
    const online = patch.online ?? true;
    this.presence.set(userId, {
      online,
      inRoom: online ? (patch.inRoom ?? prev?.inRoom ?? false) : false,
      lastSeenAt: Date.now(),
      shopName: patch.shopName ?? prev?.shopName,
      inviteCode: patch.inviteCode ?? prev?.inviteCode,
      cityRoomKey: patch.cityRoomKey ?? prev?.cityRoomKey,
    });
  }

  private countLivePlayersInProject(inviteCode: string): number {
    const clean = normalizeInviteCode(inviteCode);
    if (!clean) return 0;
    const now = Date.now();
    let count = 0;
    for (const entry of this.presence.values()) {
      if (!entry.inRoom || !entry.online) continue;
      if (now - entry.lastSeenAt >= 120_000) continue;
      if (normalizeInviteCode(entry.inviteCode || "") === clean) count += 1;
    }
    return count;
  }

  private isUserOnline(userId: string): boolean {
    const entry = this.presence.get(userId);
    if (!entry || !entry.online) return false;
    return Date.now() - entry.lastSeenAt < 120_000;
  }

  public async getFriendsOverview(userId: string): Promise<{ myFriendCode: string; friends: FriendSummary[] }> {
    const me = await this.getProfileAsync(userId);
    const friends = await this.db.getFriends(userId, (fid) => {
      const pres = this.presence.get(fid);
      return {
        online: this.isUserOnline(fid),
        shopName: pres?.shopName,
        inviteCode: pres?.inviteCode,
        cityRoomKey: pres?.cityRoomKey,
      };
    });
    return {
      myFriendCode: me?.friendCode || "",
      friends,
    };
  }

  public async sendFriendRequest(
    userId: string,
    rawQuery: string,
  ): Promise<{ status: FriendRelationStatus; friend: FriendSummary }> {
    const me = await this.getProfileAsync(userId);
    if (!me) throw new Error("برجاء اختيار اسمك أو الدخول أولاً.");
    const query = String(rawQuery || "").trim();
    if (!query) throw new Error("اكتب كود الصديق أو اسمه!");
    return this.db.addFriend(userId, query);
  }

  public async respondFriendRequest(
    userId: string,
    friendId: string,
    action: "accept" | "reject" | "remove",
  ): Promise<void> {
    if (action === "accept") {
      await this.db.acceptFriend(userId, friendId);
    } else {
      await this.db.removeOrRejectFriend(userId, friendId);
    }
  }

  public async getGlobalProjectsLeaderboard(
    sort: GlobalLeaderboardSort = "cash",
    viewerUserId?: string,
  ): Promise<GlobalProjectLeaderboardEntry[]> {
    return this.db.getGlobalLeaderboard(sort, 20, viewerUserId);
  }
}

export const projectService = new ProjectService();

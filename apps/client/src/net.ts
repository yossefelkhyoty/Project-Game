import { Client, Room } from "colyseus.js";
import type {
  AuthSessionInfo,
  CharacterSkinId,
  CityStoreSummary,
  FriendSummary,
  GlobalLeaderboardSort,
  GlobalProjectLeaderboardEntry,
  MultiplayerJoinMode,
  PlayerProfile,
  ProjectJoinAlternative,
  ProjectSummary,
  SupermarketLotId,
} from "@mashro3/shared";
import type { BusinessType, RoleId } from "@mashro3/shared/types";
import {
  clearGuestSessionKeys,
  clearRememberedAuth,
  clearStoredPlayerId,
  loadGuestSessionKeys,
  loadRememberedAuth,
  purgeLegacyLocalSavedData,
  saveGuestSessionKeys,
  saveRememberedAuth,
  saveStoredPlayerId,
} from "./services/ProjectPersistence";

const SERVER_URL =
  import.meta.env.VITE_SERVER_URL ||
  `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.hostname}:2567`;

const HTTP_URL = SERVER_URL.replace(/^ws(s?):\/\//i, "http$1://").replace(/\/$/, "");
const AUTH_TOKEN_KEY = "mashro3_auth_token_v1";
const RECONN_TOKEN_KEY = "mashro3_reconn_token_v1";

export interface GroupInfo {
  id: string;
  name: string;
  inviteCode: string;
  cash: number;
  debt: number;
  reputation: number;
  hype: number;
  xp: number;
  chapter: number;
  shiftsCompleted: number;
  stock: number;
  stockQuality: number;
  cleanliness: number;
  priceMultiplier: number;
  staffCount: number;
  cameraInstalled: boolean;
}

class NetworkClient {
  private client = new Client(SERVER_URL);
  public streetRoom?: Room;
  public shopRoom?: Room;
  public group?: GroupInfo;
  public playerName = "يوسف";
  public role: RoleId = "manager";
  public selectedSkin: CharacterSkinId = "manager";
  public authToken: string | null = localStorage.getItem(AUTH_TOKEN_KEY);
  public autoRestoredName: string | null = null;
  public profile: PlayerProfile | null = null;
  public projects: ProjectSummary[] = [];
  public activeProject: ProjectSummary | null = null;
  public friends: FriendSummary[] = [];
  public myFriendCode = "";
  public globalLeaderboard: GlobalProjectLeaderboardEntry[] = [];
  public reconnectionStatus: "connected" | "reconnecting" | "offline" = "connected";
  public hostThiefMode = false;

  constructor() {
    purgeLegacyLocalSavedData();
  }

  private async requestJson<T>(path: string, init?: RequestInit): Promise<T> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...((init?.headers as Record<string, string>) || {}),
    };
    if (this.authToken) {
      headers.Authorization = `Bearer ${this.authToken}`;
    }
    const res = await fetch(`${HTTP_URL}${path}`, { ...init, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const payload = data as {
        error?: string;
        code?: string;
        alternatives?: ProjectJoinAlternative[];
      };
      const err = new Error(String(payload?.error || `HTTP ${res.status}`)) as Error & {
        code?: string;
        alternatives?: ProjectJoinAlternative[];
      };
      err.code = payload?.code;
      err.alternatives = payload?.alternatives;
      throw err;
    }
    return data as T;
  }

  private applySession(session: AuthSessionInfo) {
    this.authToken = session.token;
    this.profile = session.profile;
    this.myFriendCode = session.profile.friendCode || "";
    this.projects = session.projects || [];
    this.playerName = session.profile.displayName || this.playerName;
    this.selectedSkin = session.profile.selectedSkin || "manager";
    saveStoredPlayerId(session.profile.userId);
    if (session.profile.isGuest) {
      saveGuestSessionKeys(session.profile.userId, session.token);
    } else {
      clearGuestSessionKeys();
    }
    saveRememberedAuth({
      playerId: session.profile.userId,
      token: session.token,
      guestToken: session.profile.isGuest ? session.token : undefined,
      displayName: session.profile.displayName,
      selectedSkin: session.profile.selectedSkin || "mr_hazem",
      isGuest: Boolean(session.profile.isGuest),
      savedAt: Date.now(),
    });
    try {
      localStorage.setItem(AUTH_TOKEN_KEY, session.token);
    } catch {
      // ignore storage quota errors
    }
  }

  public async ensureAuthenticated(): Promise<PlayerProfile> {
    if (this.profile) return this.profile;
    const restored = await this.restoreAuthSession();
    if (restored?.profile) return restored.profile;
    const guest = await this.loginGuest(this.playerName, this.selectedSkin);
    return guest.profile;
  }

  async restoreAuthSession(): Promise<AuthSessionInfo | null> {
    const { guestPlayerId, guestToken } = loadGuestSessionKeys();
    const remembered = loadRememberedAuth();
    const token = this.authToken || remembered?.token || guestToken;
    const fallbackGuestId = guestPlayerId || (remembered?.isGuest ? remembered.playerId : null);
    if (!token && !fallbackGuestId) return null;
    try {
      const q = new URLSearchParams();
      if (token) q.set("token", token);
      if (fallbackGuestId) q.set("guestPlayerId", fallbackGuestId);
      const session = await this.requestJson<AuthSessionInfo>(`/api/auth/session?${q.toString()}`);
      this.applySession(session);
      this.autoRestoredName = session.profile.displayName || null;
      return session;
    } catch {
      // If dev server restarted in-memory without Supabase and only a guest existed locally, recover the guest seamlessly
      if (remembered?.isGuest && remembered.displayName) {
        try {
          const recovered = await this.loginGuest(
            remembered.displayName,
            remembered.selectedSkin as CharacterSkinId,
          );
          this.autoRestoredName = recovered.profile.displayName || null;
          return recovered;
        } catch {
          // Server unreachable
        }
      }
      this.authToken = null;
      this.profile = null;
      try {
        localStorage.removeItem(AUTH_TOKEN_KEY);
      } catch {
        // ignore
      }
      return null;
    }
  }

  async loginGuest(displayName?: string, selectedSkin?: CharacterSkinId): Promise<AuthSessionInfo> {
    const session = await this.requestJson<AuthSessionInfo>("/api/auth/guest", {
      method: "POST",
      body: JSON.stringify({ displayName, selectedSkin }),
    });
    this.applySession(session);
    return session;
  }

  async loginWithEmail(opts: {
    email: string;
    password?: string;
    mode: "login" | "register" | "google";
    displayName?: string;
    selectedSkin?: CharacterSkinId;
  }): Promise<AuthSessionInfo> {
    const { guestPlayerId } = loadGuestSessionKeys();
    const session = await this.requestJson<AuthSessionInfo>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        ...opts,
        guestUserId: guestPlayerId || (this.profile?.isGuest ? this.profile.userId : undefined),
      }),
    });
    this.applySession(session);
    return session;
  }

  async linkGuestAccount(email: string, password: string): Promise<PlayerProfile> {
    if (!this.profile) throw new Error("يجب تسجيل الدخول أولاً");
    const res = await this.requestJson<{ profile: PlayerProfile }>("/api/auth/link", {
      method: "POST",
      body: JSON.stringify({ userId: this.profile.userId, email, password }),
    });
    this.profile = res.profile;
    clearGuestSessionKeys();
    if (this.authToken) {
      saveRememberedAuth({
        playerId: res.profile.userId,
        token: this.authToken,
        displayName: res.profile.displayName,
        selectedSkin: res.profile.selectedSkin,
        isGuest: false,
        savedAt: Date.now(),
      });
    }
    return res.profile;
  }

  async requestPasswordReset(
    email: string,
  ): Promise<{ ok: boolean; emailSent?: boolean; devResetUrl?: string; message?: string }> {
    return this.requestJson("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  }

  async resetPassword(token: string, password: string): Promise<{ ok: boolean; email?: string }> {
    return this.requestJson("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, password }),
    });
  }

  async updateProfile(displayName: string, selectedSkin: CharacterSkinId): Promise<PlayerProfile> {
    if (!this.profile) throw new Error("لا يوجد حساب مسجل");
    const res = await this.requestJson<{ profile: PlayerProfile }>("/api/profile", {
      method: "PUT",
      body: JSON.stringify({
        userId: this.profile.userId,
        displayName,
        selectedSkin,
      }),
    });
    this.profile = res.profile;
    this.playerName = res.profile.displayName;
    this.selectedSkin = res.profile.selectedSkin;
    if (this.authToken) {
      saveRememberedAuth({
        playerId: res.profile.userId,
        token: this.authToken,
        guestToken: res.profile.isGuest ? this.authToken : undefined,
        displayName: res.profile.displayName,
        selectedSkin: res.profile.selectedSkin,
        isGuest: Boolean(res.profile.isGuest),
        savedAt: Date.now(),
      });
    }
    return res.profile;
  }

  async fetchProjects(): Promise<ProjectSummary[]> {
    if (!this.profile) {
      this.projects = [];
      return this.projects;
    }
    const res = await this.requestJson<{ projects: ProjectSummary[] }>(
      `/api/projects?userId=${encodeURIComponent(this.profile.userId)}`,
    );
    this.projects = res.projects || [];
    return this.projects;
  }

  async createProject(
    shopName: string,
    role: RoleId,
    businessType: Exclude<BusinessType, "empty"> = "supermarket",
  ): Promise<ProjectSummary> {
    if (!this.profile) throw new Error("يجب تسجيل الدخول أولاً");
    const res = await this.requestJson<{ project: ProjectSummary }>("/api/projects", {
      method: "POST",
      body: JSON.stringify({
        userId: this.profile.userId,
        shopName,
        role,
        businessType,
      }),
    });
    await this.fetchProjects();
    this.activeProject = res.project;
    return res.project;
  }

  async joinProjectByCode(inviteCode: string, role: RoleId): Promise<ProjectSummary> {
    if (!this.profile) throw new Error("يجب تسجيل الدخول أولاً");
    const res = await this.requestJson<{ project: ProjectSummary }>("/api/projects/join", {
      method: "POST",
      body: JSON.stringify({
        userId: this.profile.userId,
        inviteCode,
        role,
      }),
    });
    await this.fetchProjects();
    this.activeProject = res.project;
    return res.project;
  }

  async leaveProject(projectId: string): Promise<void> {
    if (!this.profile) throw new Error("يجب تسجيل الدخول أولاً");
    await this.requestJson<{ ok: boolean }>(`/api/projects/${encodeURIComponent(projectId)}/leave`, {
      method: "POST",
      body: JSON.stringify({ userId: this.profile.userId }),
    });
    if (this.activeProject?.id === projectId) {
      this.activeProject = null;
    }
    await this.fetchProjects();
  }

  async kickProjectMember(projectId: string, targetUserId: string): Promise<ProjectSummary> {
    if (!this.profile) throw new Error("يجب تسجيل الدخول أولاً");
    const res = await this.requestJson<{ project: ProjectSummary }>(
      `/api/projects/${encodeURIComponent(projectId)}/kick`,
      {
        method: "POST",
        body: JSON.stringify({ userId: this.profile.userId, targetUserId }),
      },
    );
    await this.fetchProjects();
    return res.project;
  }

  async deleteProject(projectId: string): Promise<void> {
    if (this.profile) {
      await this.requestJson<{ ok: boolean }>(
        `/api/projects/${encodeURIComponent(projectId)}?userId=${encodeURIComponent(this.profile.userId)}`,
        { method: "DELETE" },
      );
    }
    if (this.activeProject?.id === projectId) {
      this.activeProject = null;
    }
    await this.fetchProjects();
  }

  logoutAuth() {
    this.authToken = null;
    this.autoRestoredName = null;
    this.profile = null;
    this.myFriendCode = "";
    this.friends = [];
    this.projects = [];
    this.activeProject = null;
    clearStoredPlayerId();
    clearGuestSessionKeys();
    clearRememberedAuth();
    try {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem(RECONN_TOKEN_KEY);
    } catch {
      // ignore
    }
  }

  private async withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
    let lastErr: unknown;
    for (let i = 0; i < attempts; i++) {
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        if (i < attempts - 1) {
          await new Promise((r) => setTimeout(r, 450 * (i + 1)));
        }
      }
    }
    throw lastErr;
  }

  async connectStreet(opts: {
    playerName: string;
    role: RoleId;
    groupId?: string;
    inviteCode?: string;
    createGroupName?: string;
  }): Promise<Room> {
    this.playerName = opts.playerName;
    this.role = opts.role;
    if (this.streetRoom) {
      await this.streetRoom.leave();
    }
    const joinPayload = {
      ...opts,
      userId: this.profile?.userId || "",
      selectedSkin: this.resolveSelectedSkin(opts.role),
    };
    this.streetRoom = await this.withRetry(() => this.client.joinOrCreate("street", joinPayload));
    return this.streetRoom;
  }

  private resolveSelectedSkin(fallbackRole?: RoleId): CharacterSkinId {
    return this.profile?.selectedSkin || this.selectedSkin || fallbackRole || this.role;
  }

  private saveShopReconnectionToken(projectId: string, token?: string) {
    if (!token) return;
    try {
      localStorage.setItem(
        RECONN_TOKEN_KEY,
        JSON.stringify({ projectId, token, savedAt: Date.now() }),
      );
    } catch {
      // ignore
    }
  }

  async fetchCityRoom(code: string): Promise<{
    roomId?: string;
    cityCode?: string;
    cityRoomKey: string;
    inviteCode: string;
    cityName: string;
    thiefModeEnabled?: boolean;
    stores: CityStoreSummary[];
    availableLots: SupermarketLotId[];
  }> {
    return this.requestJson("/api/city-rooms/" + encodeURIComponent(code.trim().toUpperCase()));
  }

  async connectShop(
    groupId: string,
    plotId?: string,
    projectId?: string,
    cityOpts?: {
      roomId?: string;
      cityRoomKey?: string;
      joinMode?: MultiplayerJoinMode;
      lotId?: SupermarketLotId;
      targetStoreId?: string;
      shopName?: string;
      requireExisting?: boolean;
      inStreet?: boolean;
      thiefModeEnabled?: boolean;
    },
  ): Promise<Room> {
    const resolvedProjectId = projectId || this.activeProject?.id || groupId;
    const rawCityInput =
      cityOpts?.cityRoomKey ||
      this.activeProject?.cityRoomKey ||
      this.activeProject?.inviteCode ||
      resolvedProjectId;
    const resolvedCityKey = String(rawCityInput).trim().toUpperCase();
    if (this.shopRoom) {
      await this.shopRoom.leave();
    }

    // Attempt Colyseus reconnectionToken recovery if dropped within the last 24 seconds
    try {
      const rawReconn = localStorage.getItem(RECONN_TOKEN_KEY);
      if (rawReconn && !cityOpts?.roomId) {
        const parsed = JSON.parse(rawReconn) as {
          projectId?: string;
          cityRoomKey?: string;
          token?: string;
          savedAt?: number;
        };
        if (
          parsed.projectId === resolvedProjectId &&
          (!parsed.cityRoomKey || parsed.cityRoomKey === resolvedCityKey) &&
          parsed.token &&
          parsed.savedAt &&
          Date.now() - parsed.savedAt < 23000
        ) {
          this.reconnectionStatus = "reconnecting";
          const reconnected = await this.client.reconnect(parsed.token);
          this.shopRoom = reconnected;
          this.reconnectionStatus = "connected";
          this.saveShopReconnectionToken(resolvedProjectId, reconnected.reconnectionToken);
          return reconnected;
        }
      }
    } catch {
      // Reconnect window expired or room restarted; fall through to joinById / joinOrCreate
    }

    let targetRoomId = cityOpts?.roomId;
    if (!targetRoomId && resolvedCityKey) {
      try {
        const liveDir = await this.fetchCityRoom(resolvedCityKey);
        if (liveDir?.roomId) targetRoomId = liveDir.roomId;
      } catch (err) {
        if (cityOpts?.requireExisting) {
          throw new Error((err as Error).message || "كود المدينة غير صحيح أو غير نشط");
        }
      }
    }

    const joinPayload = {
      projectId: resolvedProjectId,
      groupId,
      plotId,
      cityCode: resolvedCityKey,
      cityRoomKey: resolvedCityKey,
      joinMode: cityOpts?.joinMode || "coop",
      lotId: cityOpts?.lotId,
      targetStoreId: cityOpts?.targetStoreId,
      shopName: cityOpts?.shopName,
      playerName: this.profile?.displayName || this.playerName,
      role: this.role,
      userId: this.profile?.userId || "",
      selectedSkin: this.resolveSelectedSkin(this.role),
      inStreet: cityOpts?.inStreet !== false,
      thiefModeEnabled: cityOpts?.thiefModeEnabled ?? this.hostThiefMode,
    };

    if (targetRoomId) {
      try {
        this.shopRoom = await this.withRetry(() => this.client.joinById(targetRoomId!, joinPayload), 2);
      } catch (err) {
        if (cityOpts?.requireExisting) {
          throw new Error("تعذر الانضمام لكود المدينة — تأكد أن السيرفر أو الغرفة ما زالت نشطة");
        }
        this.shopRoom = await this.withRetry(() => this.client.joinOrCreate("shop", joinPayload));
      }
    } else {
      if (cityOpts?.requireExisting) {
        throw new Error("كود المدينة غير صحيح أو غير نشط");
      }
      this.shopRoom = await this.withRetry(() => this.client.joinOrCreate("shop", joinPayload));
    }
    this.reconnectionStatus = "connected";
    this.saveShopReconnectionToken(resolvedProjectId, this.shopRoom.reconnectionToken);

    this.shopRoom.onLeave((code) => {
      if (code >= 1001) {
        // Unexpected drop: refresh saved reconnection timestamp cleanly
        this.reconnectionStatus = "reconnecting";
        this.saveShopReconnectionToken(resolvedProjectId, this.shopRoom?.reconnectionToken);
      } else {
        try {
          localStorage.removeItem(RECONN_TOKEN_KEY);
        } catch {
          // ignore
        }
      }
    });
    return this.shopRoom;
  }

  async leaveShop() {
    if (this.shopRoom) {
      await this.shopRoom.leave(true).catch(() => {});
      this.shopRoom = undefined;
    }
    try {
      localStorage.removeItem(RECONN_TOKEN_KEY);
    } catch {
      // ignore
    }
  }

  async leaveAllRooms() {
    await this.leaveShop();
    if (this.streetRoom) {
      await this.streetRoom.leave(true).catch(() => {});
      this.streetRoom = undefined;
    }
  }

  async fetchFriends(): Promise<{ myFriendCode: string; friends: FriendSummary[] }> {
    if (!this.profile) {
      return { myFriendCode: this.myFriendCode, friends: [] };
    }
    const res = await this.requestJson<{ myFriendCode: string; friends: FriendSummary[] }>(
      `/api/friends?userId=${encodeURIComponent(this.profile.userId)}`,
    );
    this.myFriendCode = res.myFriendCode || this.profile.friendCode || "";
    this.friends = res.friends || [];
    return { myFriendCode: this.myFriendCode, friends: this.friends };
  }

  async sendFriendRequest(query: string): Promise<{ status: string; friend: PlayerProfile }> {
    const profile = await this.ensureAuthenticated();
    const res = await this.requestJson<{ status: string; friend: PlayerProfile }>("/api/friends/add", {
      method: "POST",
      body: JSON.stringify({ userId: profile.userId, friendCode: query, query }),
    });
    await this.fetchFriends();
    return res;
  }

  async respondFriendRequest(friendId: string, action: "accept" | "reject" | "remove"): Promise<void> {
    if (!this.profile) return;
    if (action === "accept") {
      await this.requestJson<{ ok: boolean }>("/api/friends/accept", {
        method: "POST",
        body: JSON.stringify({ userId: this.profile.userId, friendId }),
      }).catch(() => {});
    } else {
      await this.requestJson<{ ok: boolean }>("/api/friends/respond", {
        method: "POST",
        body: JSON.stringify({ userId: this.profile.userId, friendId, action }),
      }).catch(() => {});
    }
    await this.fetchFriends();
  }

  async fetchGlobalLeaderboard(sort: GlobalLeaderboardSort = "cash"): Promise<GlobalProjectLeaderboardEntry[]> {
    const q = new URLSearchParams({ sort });
    if (this.profile?.userId) q.set("userId", this.profile.userId);
    const res = await this.requestJson<{ entries: GlobalProjectLeaderboardEntry[] }>(
      `/api/leaderboard?${q.toString()}`,
    );
    this.globalLeaderboard = res.entries || [];
    return this.globalLeaderboard;
  }

  reportPresence(opts?: { online?: boolean; shopName?: string; inviteCode?: string; cityRoomKey?: string }) {
    if (!this.profile?.userId) return;
    void this.requestJson("/api/presence", {
      method: "POST",
      body: JSON.stringify({ userId: this.profile.userId, ...opts }),
    }).catch(() => {});
  }

  sendMove(x: number, y: number) {
    this.streetRoom?.send("move", { x, y });
  }

  sendRole(role: RoleId) {
    this.role = role;
    this.streetRoom?.send("set_role", { role });
    this.shopRoom?.send("set_role", { role });
  }

  sendChat(text: string) {
    this.streetRoom?.send("chat", { text });
  }

  rentPlot(plotId: string, businessType: Exclude<BusinessType, "empty">, shopName?: string) {
    this.streetRoom?.send("rent_plot", { plotId, businessType, shopName });
  }

  visitReview(plotId: string, rating: number) {
    this.streetRoom?.send("visit_review", { plotId, rating });
  }

  syncPlots() {
    this.streetRoom?.send("sync_plots");
  }
}

export const net = new NetworkClient();

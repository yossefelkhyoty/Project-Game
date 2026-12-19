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
  ProjectSummary,
  SupermarketLotId,
} from "@mashro3/shared";
import type { BusinessType, RoleId } from "@mashro3/shared/types";
import {
  computeLocalLeaderboardFallback,
  loadLocalFriendsCache,
  loadSavedProjectsCache,
  mergeServerAndLocalProjects,
  removeSavedProjectCache,
  saveLocalFriendsCache,
  upsertSavedProjectCache,
  type SavedProjectCacheEntry,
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
  public profile: PlayerProfile | null = null;
  public projects: ProjectSummary[] = loadSavedProjectsCache();
  public activeProject: ProjectSummary | null = null;
  public friends: FriendSummary[] = loadLocalFriendsCache();
  public myFriendCode = "";
  public globalLeaderboard: GlobalProjectLeaderboardEntry[] = [];
  public reconnectionStatus: "connected" | "reconnecting" | "offline" = "connected";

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
      throw new Error(String((data as { error?: string })?.error || `HTTP ${res.status}`));
    }
    return data as T;
  }

  private applySession(session: AuthSessionInfo) {
    this.authToken = session.token;
    this.profile = session.profile;
    this.myFriendCode = session.profile.friendCode || "";
    this.projects = mergeServerAndLocalProjects(session.projects || []);
    this.playerName = session.profile.displayName || this.playerName;
    this.selectedSkin = session.profile.selectedSkin || "manager";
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
    try {
      const guest = await this.loginGuest(this.playerName, this.selectedSkin);
      return guest.profile;
    } catch {
      const fallback: PlayerProfile = {
        userId: `local_${Date.now().toString(36)}`,
        friendCode: this.myFriendCode || "FR1001",
        displayName: this.playerName || "يوسف",
        selectedSkin: this.selectedSkin || "manager",
        unlockedSkins: ["manager", "marketing", "ops", "finance"],
        isGuest: true,
        createdAt: new Date().toISOString(),
      };
      this.profile = fallback;
      this.myFriendCode = fallback.friendCode || "FR1001";
      return fallback;
    }
  }

  public cacheActiveShopSnapshot(entry: SavedProjectCacheEntry) {
    const merged = upsertSavedProjectCache(entry);
    this.projects = merged;
  }

  async restoreAuthSession(): Promise<AuthSessionInfo | null> {
    if (!this.authToken) return null;
    try {
      const session = await this.requestJson<AuthSessionInfo>(
        `/api/auth/session?token=${encodeURIComponent(this.authToken)}`,
      );
      this.applySession(session);
      return session;
    } catch {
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
    const session = await this.requestJson<AuthSessionInfo>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(opts),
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
    return res.profile;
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
    return res.profile;
  }

  async fetchProjects(): Promise<ProjectSummary[]> {
    if (!this.profile) {
      this.projects = loadSavedProjectsCache();
      return this.projects;
    }
    const res = await this.requestJson<{ projects: ProjectSummary[] }>(
      `/api/projects?userId=${encodeURIComponent(this.profile.userId)}`,
    );
    this.projects = mergeServerAndLocalProjects(res.projects || []);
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
    upsertSavedProjectCache(res.project);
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
    upsertSavedProjectCache(res.project);
    await this.fetchProjects();
    this.activeProject = res.project;
    return res.project;
  }

  async deleteProject(projectId: string): Promise<void> {
    removeSavedProjectCache(projectId);
    if (this.profile) {
      await this.requestJson<{ ok: boolean }>(
        `/api/projects/${encodeURIComponent(projectId)}?userId=${encodeURIComponent(this.profile.userId)}`,
        { method: "DELETE" },
      ).catch(() => {});
    }
    if (this.activeProject?.id === projectId) {
      this.activeProject = null;
    }
    await this.fetchProjects();
  }

  logoutAuth() {
    this.authToken = null;
    this.profile = null;
    this.myFriendCode = "";
    this.friends = [];
    this.projects = [];
    this.activeProject = null;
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
    this.streetRoom = await this.withRetry(() => this.client.joinOrCreate("street", opts));
    return this.streetRoom;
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
    cityRoomKey: string;
    inviteCode: string;
    cityName: string;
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
      cityRoomKey?: string;
      joinMode?: MultiplayerJoinMode;
      lotId?: SupermarketLotId;
      targetStoreId?: string;
      shopName?: string;
    },
  ): Promise<Room> {
    const resolvedProjectId = projectId || this.activeProject?.id || groupId;
    const resolvedCityKey =
      cityOpts?.cityRoomKey?.trim().toUpperCase() ||
      this.activeProject?.inviteCode ||
      resolvedProjectId;
    if (this.shopRoom) {
      await this.shopRoom.leave();
    }

    // Attempt Colyseus reconnectionToken recovery if dropped within the last 24 seconds
    try {
      const rawReconn = localStorage.getItem(RECONN_TOKEN_KEY);
      if (rawReconn) {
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
      // Reconnect window expired or room restarted; fall through to joinOrCreate
    }

    this.shopRoom = await this.withRetry(() =>
      this.client.joinOrCreate("shop", {
        projectId: resolvedProjectId,
        groupId,
        plotId,
        cityRoomKey: resolvedCityKey,
        joinMode: cityOpts?.joinMode || "coop",
        lotId: cityOpts?.lotId,
        targetStoreId: cityOpts?.targetStoreId,
        shopName: cityOpts?.shopName,
        playerName: this.profile?.displayName || this.playerName,
        role: this.role,
        userId: this.profile?.userId || "",
        selectedSkin: this.profile?.selectedSkin || this.selectedSkin || this.role,
      }),
    );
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
      return { myFriendCode: this.myFriendCode, friends: this.friends };
    }
    try {
      const res = await this.requestJson<{ myFriendCode: string; friends: FriendSummary[] }>(
        `/api/friends?userId=${encodeURIComponent(this.profile.userId)}`,
      );
      this.myFriendCode = res.myFriendCode || this.profile.friendCode || "";
      this.friends = saveLocalFriendsCache(res.friends || []);
      return { myFriendCode: this.myFriendCode, friends: this.friends };
    } catch {
      this.myFriendCode = this.profile.friendCode || this.myFriendCode;
      this.friends = loadLocalFriendsCache();
      return { myFriendCode: this.myFriendCode, friends: this.friends };
    }
  }

  async sendFriendRequest(query: string): Promise<{ status: string; friend: PlayerProfile }> {
    const profile = await this.ensureAuthenticated();
    const res = await this.requestJson<{ status: string; friend: PlayerProfile }>("/api/friends/request", {
      method: "POST",
      body: JSON.stringify({ userId: profile.userId, query }),
    });
    await this.fetchFriends();
    return res;
  }

  async respondFriendRequest(friendId: string, action: "accept" | "reject" | "remove"): Promise<void> {
    if (!this.profile) return;
    await this.requestJson<{ ok: boolean }>("/api/friends/respond", {
      method: "POST",
      body: JSON.stringify({ userId: this.profile.userId, friendId, action }),
    }).catch(() => {});
    await this.fetchFriends();
  }

  async fetchGlobalLeaderboard(sort: GlobalLeaderboardSort = "cash"): Promise<GlobalProjectLeaderboardEntry[]> {
    try {
      const q = new URLSearchParams({ sort });
      if (this.profile?.userId) q.set("userId", this.profile.userId);
      const res = await this.requestJson<{ entries: GlobalProjectLeaderboardEntry[] }>(
        `/api/leaderboard/projects?${q.toString()}`,
      );
      this.globalLeaderboard = res.entries || [];
      return this.globalLeaderboard;
    } catch {
      this.globalLeaderboard = computeLocalLeaderboardFallback(
        sort,
        this.profile?.userId,
        this.profile?.displayName || this.playerName,
      );
      return this.globalLeaderboard;
    }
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

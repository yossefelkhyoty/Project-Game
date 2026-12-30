import "./db/supabaseClient";
import colyseus from "colyseus";
const { Server } = colyseus;
import { WebSocketTransport } from "@colyseus/ws-transport";
import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { StreetRoom } from "./rooms/StreetRoom";
import { ShopRoom, lookupCityRoomByCode } from "./rooms/ShopRoom";
import { gameStore } from "./store";
import { projectService } from "./services/ProjectService";
import { databaseService } from "./services/DatabaseService";
import { getSupabaseEnvStatus } from "./db/supabaseClient";

const port = Number(process.env.PORT) || 2567;
const app = express();
app.use(cors());
app.use(express.json());

app.get("/", (_req, res) => {
  res.json({ ok: true, game: "EL-MASHRO3", district: "masharee_01" });
});

app.get("/.well-known/appspecific/com.chrome.devtools.json", (_req, res) => {
  res.json({});
});

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    game: "EL-MASHRO3",
    district: "masharee_01",
    supabase: getSupabaseEnvStatus(),
  });
});

app.get("/api/district", (_req, res) => {
  res.json({
    district: gameStore.getDistrict(),
    plots: Object.values(gameStore.getPlots()),
  });
});

app.post("/api/groups", (req, res) => {
  const name = String(req.body?.name || "مشروع الصحاب");
  const group = gameStore.createGroup(name);
  res.json(group);
});

app.get("/api/groups/invite/:code", (req, res) => {
  const group = gameStore.getGroupByInvite(req.params.code);
  if (!group) {
    res.status(404).json({ error: "كود الدعوة غير موجود" });
    return;
  }
  res.json(group);
});

// ============================================================
// Auth, Profiles & Multi-Project Save Slots (Max 3 per User)
// ============================================================

app.post("/api/auth/guest", async (req, res) => {
  try {
    const session = await projectService.loginGuest(req.body?.displayName, req.body?.selectedSkin);
    res.json(session);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const session = await projectService.loginWithEmail({
      email: String(req.body?.email || ""),
      password: req.body?.password ? String(req.body.password) : undefined,
      mode: (req.body?.mode as "login" | "register" | "google") || "login",
      displayName: req.body?.displayName,
      selectedSkin: req.body?.selectedSkin,
      guestUserId: req.body?.guestUserId ? String(req.body.guestUserId) : undefined,
    });
    res.json(session);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/auth/link", async (req, res) => {
  try {
    const profile = await projectService.linkGuestAccount(
      String(req.body?.userId || ""),
      String(req.body?.email || ""),
      String(req.body?.password || ""),
    );
    res.json({ profile });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/auth/forgot-password", async (req, res) => {
  try {
    const result = await projectService.requestPasswordReset(String(req.body?.email || ""), {
      origin: typeof req.headers.origin === "string" ? req.headers.origin : undefined,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/auth/reset-password", async (req, res) => {
  try {
    const result = await projectService.resetPasswordWithToken(
      String(req.body?.token || ""),
      String(req.body?.password || ""),
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get("/api/auth/session", async (req, res) => {
  const token = String(req.query.token || req.headers.authorization?.replace(/^Bearer\s+/i, "") || "");
  const guestPlayerId = req.query.guestPlayerId ? String(req.query.guestPlayerId) : undefined;
  const session = await projectService.getSessionByToken(token, guestPlayerId);
  if (!session) {
    res.status(401).json({ error: "جلسة غير صالحة" });
    return;
  }
  res.json(session);
});

app.get("/api/profile/:userId", async (req, res) => {
  const profile = await projectService.getProfileAsync(req.params.userId);
  if (!profile) {
    res.status(404).json({ error: "البروفايل غير موجود" });
    return;
  }
  res.json({ profile });
});

app.put("/api/profile", async (req, res) => {
  try {
    const profile = await projectService.updateProfile(
      String(req.body?.userId || ""),
      String(req.body?.displayName || ""),
      String(req.body?.selectedSkin || "mr_hazem"),
    );
    res.json({ profile });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get("/api/projects", async (req, res) => {
  const userId = String(req.query.userId || req.query.playerId || "");
  if (!userId) {
    res.status(400).json({ error: "userId مطلوب" });
    return;
  }
  res.json({ projects: await projectService.getProjectsForUser(userId) });
});

app.post("/api/projects", async (req, res) => {
  try {
    const project = await projectService.createProject({
      userId: String(req.body?.userId || req.body?.ownerId || ""),
      shopName: String(req.body?.shopName || ""),
      role: req.body?.role || "manager",
      businessType: req.body?.businessType || "supermarket",
    });
    res.json({ project });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/projects/join", async (req, res) => {
  try {
    const project = await projectService.joinProjectByCode({
      userId: String(req.body?.userId || req.body?.playerId || ""),
      inviteCode: String(req.body?.inviteCode || ""),
      role: req.body?.role || "ops",
    });
    res.json({ project });
  } catch (err) {
    const e = err as Error & { code?: string; alternatives?: unknown[] };
    if (e.code === "PROJECT_FULL") {
      res.status(409).json({
        error: e.message,
        code: "PROJECT_FULL",
        alternatives: e.alternatives || [],
      });
      return;
    }
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/projects/:id/leave", async (req, res) => {
  try {
    await projectService.leaveProject(
      req.params.id,
      String(req.body?.userId || req.body?.playerId || ""),
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/projects/:id/kick", async (req, res) => {
  try {
    const project = await projectService.kickProjectMember(
      req.params.id,
      String(req.body?.userId || req.body?.ownerId || ""),
      String(req.body?.targetUserId || req.body?.memberId || ""),
    );
    res.json({ project });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.delete("/api/projects/:id", async (req, res) => {
  try {
    await projectService.deleteProject(
      req.params.id,
      String(req.query.userId || req.query.ownerId || req.body?.userId || req.body?.ownerId || ""),
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ============================================================
// Friends & Global Real Projects Leaderboard
// ============================================================

app.get("/api/friends", async (req, res) => {
  const userId = String(req.query.userId || req.query.playerId || "");
  if (!userId) {
    res.json({ myFriendCode: "", friends: [] });
    return;
  }
  projectService.recordPresence(userId, { online: true });
  res.json(await projectService.getFriendsOverview(userId));
});

app.post("/api/friends/add", async (req, res) => {
  try {
    const out = await projectService.sendFriendRequest(
      String(req.body?.userId || req.body?.playerId || ""),
      String(req.body?.friendCode || req.body?.query || ""),
    );
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/friends/request", async (req, res) => {
  try {
    const out = await projectService.sendFriendRequest(
      String(req.body?.userId || req.body?.playerId || ""),
      String(req.body?.query || req.body?.friendCode || ""),
    );
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/friends/accept", async (req, res) => {
  try {
    await projectService.respondFriendRequest(
      String(req.body?.userId || req.body?.playerId || ""),
      String(req.body?.friendId || ""),
      "accept",
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/friends/respond", async (req, res) => {
  try {
    await projectService.respondFriendRequest(
      String(req.body?.userId || req.body?.playerId || ""),
      String(req.body?.friendId || ""),
      (req.body?.action as "accept" | "reject" | "remove") || "accept",
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post("/api/presence", (req, res) => {
  const userId = String(req.body?.userId || "");
  if (userId) {
    projectService.recordPresence(userId, {
      online: req.body?.online !== false,
      shopName: req.body?.shopName ? String(req.body.shopName) : undefined,
      inviteCode: req.body?.inviteCode ? String(req.body.inviteCode) : undefined,
      cityRoomKey: req.body?.cityRoomKey ? String(req.body.cityRoomKey) : undefined,
    });
  }
  res.json({ ok: true });
});

app.get("/api/leaderboard", async (req, res) => {
  try {
    const rawSort = String(req.query.sort || req.query.sortBy || "cash");
    const sort = rawSort === "rating" || rawSort === "level" ? rawSort : "cash";
    const userId = req.query.userId ? String(req.query.userId) : undefined;
    const limit = Math.max(1, Math.min(50, Number(req.query.limit || 20)));
    const entries = await databaseService.getGlobalLeaderboard(sort, limit, userId);
    res.json({ entries });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message, entries: [] });
  }
});

app.get("/api/leaderboard/projects", async (req, res) => {
  try {
    const rawSort = String(req.query.sort || req.query.sortBy || "cash");
    const sort = rawSort === "rating" || rawSort === "level" ? rawSort : "cash";
    const userId = req.query.userId ? String(req.query.userId) : undefined;
    const entries = await projectService.getGlobalProjectsLeaderboard(sort, userId);
    res.json({ entries });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message, entries: [] });
  }
});

app.get("/api/city-rooms/:code", async (req, res) => {
  const dir = lookupCityRoomByCode(String(req.params.code || ""));
  if (!dir) {
    const persisted = await projectService.getCityRoomDirectorySnapshot(String(req.params.code || ""));
    if (!persisted) {
      res.status(404).json({ error: "كود المدينة غير صحيح أو غير نشط" });
      return;
    }
    res.json({
      ...persisted,
      cityCode: persisted.cityRoomKey,
    });
    return;
  }
  res.json(dir);
});

const httpServer = createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({ server: httpServer }),
});

gameServer.define("street", StreetRoom);
gameServer.define("shop", ShopRoom).filterBy(["cityRoomKey"]);

let listenRetries = 0;
async function startListening() {
  try {
    await gameServer.listen(port);
    console.log(`☕ EL-MASHRO3 Colyseus server listening on http://localhost:${port}`);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "EADDRINUSE" && listenRetries < 8) {
      listenRetries += 1;
      setTimeout(() => void startListening(), 400);
      return;
    }
    throw err;
  }
}

const shutdown = async () => {
  try {
    await gameServer.gracefullyShutdown(false);
  } catch {
    httpServer.close();
  }
  process.exit(0);
};
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

void startListening();

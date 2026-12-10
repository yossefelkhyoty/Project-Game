import colyseus from "colyseus";
const { Server } = colyseus;
import { WebSocketTransport } from "@colyseus/ws-transport";
import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { StreetRoom } from "./rooms/StreetRoom";
import { ShopRoom } from "./rooms/ShopRoom";
import { gameStore } from "./store";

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
  res.json({ ok: true, game: "EL-MASHRO3", district: "masharee_01" });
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

const httpServer = createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({ server: httpServer }),
});

gameServer.define("street", StreetRoom);
gameServer.define("shop", ShopRoom).filterBy(["groupId"]);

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

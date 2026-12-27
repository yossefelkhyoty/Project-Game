import colyseus, { type Client } from "colyseus";
const { Room } = colyseus;
import { Schema, type, MapSchema } from "@colyseus/schema";
import { BUSINESSES } from "@mashro3/shared";
import type { BusinessType, PublicChatMessage, RoleId } from "@mashro3/shared/types";
import { gameStore } from "../store";
import { normalizeSelectedSkin } from "./playerPresence";
import { processPublicChatMessage } from "./publicChatHelper";

export class PlotState extends Schema {
  @type("string") id = "";
  @type("string") nameAr = "";
  @type("string") ownerId = "";
  @type("string") groupId = "";
  @type("string") groupName = "";
  @type("string") businessType: BusinessType = "empty";
  @type("string") shopName = "";
  @type("number") level = 0;
  @type("number") rentPerDay = 0;
  @type("number") reputation = 0;
  @type("number") hype = 0;
  @type("string") zone = "";
  @type("string") position = "mid";
  @type("number") baseTraffic = 80;
  @type("number") x = 0;
  @type("number") y = 0;
  @type("number") w = 2;
  @type("number") h = 2;
  @type("number") doorX = 0;
  @type("number") doorY = 0;
  @type("boolean") isRival = false;
  @type("number") reviewsCount = 0;
  @type("number") avgRating = 0;
}

export class StreetPlayerState extends Schema {
  @type("string") sessionId = "";
  @type("string") userId = "";
  @type("string") name = "";
  @type("string") selectedSkin = "manager";
  @type("string") groupId = "";
  @type("string") groupName = "";
  @type("string") role: RoleId = "manager";
  @type("number") x = 18;
  @type("number") y = 17;
  @type("boolean") inStreet = true;
  @type("string") chatBubble = "";
}

export class NpcWalkerState extends Schema {
  @type("string") id = "";
  @type("string") label = "";
  @type("string") color = "#C4623F";
  @type("number") x = 16;
  @type("number") y = 17;
  @type("number") dirX = 1;
  @type("number") dirY = 0;
}

export class StreetState extends Schema {
  @type({ map: PlotState }) plots = new MapSchema<PlotState>();
  @type({ map: StreetPlayerState }) players = new MapSchema<StreetPlayerState>();
  @type({ map: NpcWalkerState }) npcs = new MapSchema<NpcWalkerState>();
  @type("string") districtId = "masharee_01";
  @type("string") districtName = "حي المشاريع";
  @type("number") dayClock = 0;
  @type("string") publicChatJson = "[]";
}

interface JoinOptions {
  userId?: string;
  playerName?: string;
  role?: RoleId;
  selectedSkin?: string;
  groupId?: string;
  inviteCode?: string;
  createGroupName?: string;
  inStreet?: boolean;
}

export class StreetRoom extends Room<StreetState> {
  maxClients = 40;
  private npcTickAccum = 0;
  private publicChatHistory: PublicChatMessage[] = [];
  private lastChatSentBySession = new Map<string, number>();

  onCreate() {
    const state = new StreetState();
    const district = gameStore.getDistrict();
    state.districtId = district.id;
    state.districtName = district.name;

    const savedPlots = gameStore.getPlots();
    for (const [id, p] of Object.entries(savedPlots)) {
      const ps = new PlotState();
      Object.assign(ps, p);
      state.plots.set(id, ps);
    }

    // Spawn lively NPC citizens walking down Masharee District sidewalks
    const npcSeeds = [
      { id: "npc_1", label: "عم صابر", color: "#E8B04B", x: 16, y: 17, dirX: 1, dirY: 0 },
      { id: "npc_2", label: "طالب", color: "#7FBFB0", x: 22, y: 17, dirX: -1, dirY: 0 },
      { id: "npc_3", label: "زبون", color: "#F07A5B", x: 13, y: 22, dirX: 1, dirY: 0 },
      { id: "npc_4", label: "موظفة", color: "#1F4B4F", x: 25, y: 22, dirX: -1, dirY: 0 },
      { id: "npc_5", label: "مندوب", color: "#C4623F", x: 16, y: 12, dirX: 0, dirY: 1 },
    ];
    for (const n of npcSeeds) {
      const npc = new NpcWalkerState();
      Object.assign(npc, n);
      state.npcs.set(n.id, npc);
    }

    this.setState(state);

    this.onMessage("move", (client, msg: { x: number; y: number }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      const nx = Math.max(-70, Math.min(70, Number(msg.x) || 0));
      const ny = Math.max(-42, Math.min(70, Number(msg.y) || 0));
      const dx = Math.abs(nx - p.x);
      const dy = Math.abs(ny - p.y);
      const returningFromShop = !p.inStreet;
      if (returningFromShop || dx + dy <= 24) {
        p.x = nx;
        p.y = ny;
        p.inStreet = true;
      }
    });

    this.onMessage(
      "set_location_mode",
      (client, msg: { mode?: "street" | "shop"; gx?: number; gy?: number }) => {
        const p = this.state.players.get(client.sessionId);
        if (!p) return;
        if (msg?.mode === "shop") {
          p.inStreet = false;
          return;
        }
        if (msg?.mode !== "street") return;
        p.inStreet = true;
        if (typeof msg.gx === "number" && Number.isFinite(msg.gx)) {
          p.x = Math.max(-70, Math.min(70, msg.gx));
        }
        if (typeof msg.gy === "number" && Number.isFinite(msg.gy)) {
          p.y = Math.max(-42, Math.min(70, msg.gy));
        }
      },
    );

    this.onMessage("set_skin", (client, msg: { selectedSkin?: string; skin?: string }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      p.selectedSkin = normalizeSelectedSkin(msg?.selectedSkin ?? msg?.skin, p.selectedSkin);
    });

    this.onMessage("set_role", (client, msg: { role: RoleId }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      if (["manager", "marketing", "ops", "finance"].includes(msg.role)) {
        p.role = msg.role;
        this.broadcast("player_role_changed", {
          sessionId: client.sessionId,
          name: p.name,
          role: p.role,
        });
      }
    });

    this.onMessage("chat", (client, msg: { text: string }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      p.chatBubble = String(msg.text || "").trim().slice(0, 64);
      setTimeout(() => {
        const cur = this.state.players.get(client.sessionId);
        if (cur) cur.chatBubble = "";
      }, 4500);
    });

    this.onMessage("public_chat", (client, msg: { text?: string }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      const result = processPublicChatMessage({
        sessionId: client.sessionId,
        senderName: p.name,
        role: p.role,
        rawText: msg?.text,
        lastSentBySession: this.lastChatSentBySession,
        history: this.publicChatHistory,
      });
      if (!result.ok) {
        client.send("toast", { type: "info", text: result.reasonAr });
        return;
      }
      this.publicChatHistory = result.history;
      this.state.publicChatJson = JSON.stringify(this.publicChatHistory);
      this.broadcast("public_chat_message", result.entry);
    });

    this.onMessage(
      "rent_plot",
      (client, msg: { plotId: string; businessType: Exclude<BusinessType, "empty">; shopName?: string }) => {
        const player = this.state.players.get(client.sessionId);
        const plot = this.state.plots.get(msg.plotId);
        if (!player || !plot) return;
        if (plot.businessType !== "empty" || plot.isRival) {
          client.send("toast", { type: "error", text: "القطعة دي مشغولة بالفعل!" });
          return;
        }
        const biz = BUSINESSES[msg.businessType];
        if (!biz) return;

        const group = gameStore.getGroup(player.groupId);
        if (!group) return;

        const totalCost = biz.setupCost + plot.rentPerDay;
        if (group.cash < totalCost) {
          client.send("toast", {
            type: "error",
            text: `الكاش مش كفاية! محتاج ${totalCost} ج.م (تجهيز + إيجار يوم).`,
          });
          return;
        }

        group.cash -= totalCost;
        const finalShopName = String(msg.shopName || `${biz.titleAr} - ${group.name}`).trim().slice(0, 32);

        plot.ownerId = client.sessionId;
        plot.groupId = group.id;
        plot.groupName = group.name;
        plot.businessType = msg.businessType;
        plot.shopName = finalShopName;
        plot.level = 1;
        plot.reputation = group.reputation;
        plot.hype = group.hype;

        const saved = gameStore.getPlots()[plot.id];
        if (saved) {
          saved.ownerId = plot.ownerId;
          saved.groupId = plot.groupId;
          saved.groupName = plot.groupName;
          saved.businessType = plot.businessType;
          saved.shopName = plot.shopName;
          saved.level = plot.level;
          saved.reputation = plot.reputation;
          saved.hype = plot.hype;
        }
        gameStore.save();

        this.broadcast("toast", {
          type: "success",
          text: `🎉 مبروك! "${finalShopName}" اتفتح في ${plot.nameAr}!`,
        });
        client.send("group_sync", group);
      },
    );

    this.onMessage("visit_review", (client, msg: { plotId: string; rating: number; comment?: string }) => {
      const player = this.state.players.get(client.sessionId);
      const plot = this.state.plots.get(msg.plotId);
      if (!player || !plot || plot.businessType === "empty") return;
      if (plot.groupId === player.groupId) {
        client.send("toast", { type: "error", text: "مينفعش تقيّم محلك بنفسك يا نصّاب 😄" });
        return;
      }

      const group = gameStore.getGroup(player.groupId);
      if (!group || group.cash < 30) {
        client.send("toast", { type: "error", text: "محتاج 30 ج.م تشتري حاجة من المحل الأول!" });
        return;
      }

      const safeRating = Math.max(1, Math.min(5, Math.round(msg.rating || 5)));
      group.cash -= 30;
      group.xp += 15;
      gameStore.updateGroupProgress(group);

      const totalScore = plot.avgRating * plot.reviewsCount + safeRating;
      plot.reviewsCount += 1;
      plot.avgRating = Number((totalScore / plot.reviewsCount).toFixed(2));
      plot.reputation = Math.max(5, Math.min(100, plot.reputation + (safeRating >= 4 ? 1 : -1)));

      const saved = gameStore.getPlots()[plot.id];
      if (saved) {
        saved.reviewsCount = plot.reviewsCount;
        saved.avgRating = plot.avgRating;
        saved.reputation = plot.reputation;
      }
      gameStore.save();

      client.send("group_sync", group);
      client.send("toast", {
        type: "success",
        text: `☕ زرت "${plot.shopName}" واشتريت بـ 30 ج.م (+15 XP)!`,
      });
    });

    this.onMessage("sync_plots", (client) => {
      const savedPlots = gameStore.getPlots();
      for (const [id, p] of Object.entries(savedPlots)) {
        const ps = this.state.plots.get(id);
        if (ps) Object.assign(ps, p);
      }
      const player = this.state.players.get(client.sessionId);
      const group = player ? gameStore.getGroup(player.groupId) : undefined;
      if (group) {
        client.send("group_sync", group);
      }
    });

    this.setSimulationInterval((dt) => this.tick(dt), 100);
  }

  private tick(dt: number) {
    this.npcTickAccum += dt;
    this.state.dayClock = (this.state.dayClock + dt / 1000) % 360;

    if (this.npcTickAccum >= 850) {
      this.npcTickAccum = 0;
      this.state.npcs.forEach((npc) => {
        let nx = npc.x + npc.dirX;
        let ny = npc.y + npc.dirY;
        if (nx < 10 || nx > 29) {
          npc.dirX *= -1;
          nx = npc.x + npc.dirX;
        }
        if (ny < 12 || ny > 26) {
          npc.dirY *= -1;
          ny = npc.y + npc.dirY;
        }
        if (Math.random() < 0.12) {
          const turns = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ];
          const pick = turns[Math.floor(Math.random() * turns.length)];
          npc.dirX = pick[0];
          npc.dirY = pick[1];
        }
        npc.x = Math.max(10, Math.min(29, nx));
        npc.y = Math.max(12, Math.min(26, ny));
      });
    }
  }

  onJoin(client: Client, options: JoinOptions = {}) {
    let group = options.groupId ? gameStore.getGroup(options.groupId) : undefined;
    if (!group && options.inviteCode) {
      group = gameStore.getGroupByInvite(options.inviteCode);
    }
    if (!group && options.createGroupName) {
      group = gameStore.createGroup(options.createGroupName);
    }
    if (!group) {
      group = gameStore.getGroupByInvite("MASH33") ?? gameStore.createGroup("قهوة الصحاب");
    }

    const p = new StreetPlayerState();
    p.sessionId = client.sessionId;
    p.userId = String(options.userId || "").trim().slice(0, 64);
    p.name = String(options.playerName || `صاحب_${client.sessionId.slice(0, 3)}`).trim().slice(0, 20);
    p.role = ["manager", "marketing", "ops", "finance"].includes(String(options.role))
      ? (options.role as RoleId)
      : "manager";
    p.selectedSkin = normalizeSelectedSkin(options.selectedSkin, p.role);
    p.groupId = group.id;
    p.groupName = group.name;
    p.x = 16 + Math.floor(Math.random() * 5);
    p.y = 17;
    p.inStreet = options.inStreet !== false;

    // Keep one visible avatar per account when a lobby/reconnect session overlaps.
    if (p.userId) {
      for (const [oldSid, oldPl] of Array.from(this.state.players.entries())) {
        if (oldSid !== client.sessionId && oldPl.userId === p.userId) {
          this.state.players.delete(oldSid);
        }
      }
    }

    this.state.players.set(client.sessionId, p);
    client.send("group_sync", group);
    this.broadcast(
      "player_joined",
      { sessionId: client.sessionId, name: p.name, role: p.role },
      { except: client },
    );
  }

  onLeave(client: Client) {
    this.lastChatSentBySession.delete(client.sessionId);
    const leaving = this.state.players.get(client.sessionId);
    this.state.players.delete(client.sessionId);
    if (leaving) {
      this.broadcast(
        "player_left",
        { sessionId: client.sessionId, name: leaving.name },
        { except: client },
      );
    }
  }
}

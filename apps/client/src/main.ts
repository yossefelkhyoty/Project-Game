import "./styles/theme.css";
import type { CustomerOrder, PlotSnapshot, ShiftSummary } from "@mashro3/shared/types";
import { World3D } from "./engine/World3D";
import { GameUiController } from "./ui/panel";
import { HudLayer } from "./ui/HudLayer";
import { net, type GroupInfo } from "./net";
import { sfx } from "./audio/sfx";

const container = document.getElementById("game-container")!;
let ui: GameUiController;
let shopPollTimer: number | undefined;
let cachedPlots: Record<string, PlotSnapshot> = {};

const hud = new HudLayer();
hud.setVisible(false);

const world = new World3D(container, {
  onHud(state) {
    hud.update(state);
  },
  onSelectPlot(plotId) {
    const plot = cachedPlots[plotId];
    if (plot) ui.setSelectedPlot(plot);
  },
  onEnterShop() {
    if (world.mode === "shop") return;
    const myPlot =
      Object.values(cachedPlots).find((p) => p.groupId === net.group?.id) ||
      cachedPlots["p_006"] ||
      Object.values(cachedPlots)[0];
    if (myPlot && net.group) {
      enterShopFlow(myPlot);
    } else {
      ui.showToast("سجل الدخول أولًا للدخول إلى السوبر ماركت!", "info");
    }
  },
  async onExitShop() {
    if (world.mode === "street") return;
    if (shopPollTimer) window.clearInterval(shopPollTimer);
    await net.leaveShop();
    world.setMode("street");
    net.syncPlots();
    ui.setMode("street");
    setTimeout(() => extractStreetState(), 180);
  },
  onMoveSync(gridX, gridY) {
    net.sendMove(gridX, gridY);
  },
  onServeOrder(orderId, itemId) {
    net.shopRoom?.send("serve_order", { orderId, itemId });
  },
  onRestockFromBox() {
    net.shopRoom?.send("buy_stock", { supplierId: "souq_gomla", quantity: 10, discountRatio: 0.25 });
    ui.showToast("📦 تم رصّ البضاعة على الرفوف بنجاح!", "success");
  },
  onCleanSpill() {
    net.shopRoom?.send("clean_shop");
    ui.showToast("🧹 تم مسح الأرضية (+20% نظافة)!", "success");
  },
  onFixPower() {
    net.shopRoom?.send("resolve_event");
  },
  onHoverPrompt(promptAr) {
    ui?.setHoverPrompt(promptAr);
  },
});

// Dev-only inspection hook (harmless in production, handy for tuning).
(window as unknown as { __world: World3D }).__world = world;

function extractStreetState() {
  const room = net.streetRoom;
  if (!room) return;
  const plots: Record<string, PlotSnapshot> = {};
  room.state.plots.forEach((p: Record<string, unknown>, id: string) => {
    plots[id] = {
      id: String(p.id),
      nameAr: String(p.nameAr),
      ownerId: String(p.ownerId),
      groupId: String(p.groupId),
      groupName: String(p.groupName),
      businessType: p.businessType as PlotSnapshot["businessType"],
      shopName: String(p.shopName),
      level: Number(p.level),
      rentPerDay: Number(p.rentPerDay),
      reputation: Number(p.reputation),
      hype: Number(p.hype),
      zone: String(p.zone),
      position: p.position as PlotSnapshot["position"],
      baseTraffic: Number(p.baseTraffic),
      x: Number(p.x),
      y: Number(p.y),
      w: Number(p.w),
      h: Number(p.h),
      doorX: Number(p.doorX),
      doorY: Number(p.doorY),
      isRival: Boolean(p.isRival),
      reviewsCount: Number(p.reviewsCount),
      avgRating: Number(p.avgRating),
    };
  });

  const players: Array<{ sessionId: string; name: string; x: number; y: number }> = [];
  room.state.players.forEach((pl: Record<string, unknown>) => {
    players.push({
      sessionId: String(pl.sessionId),
      name: String(pl.name),
      x: Number(pl.x),
      y: Number(pl.y),
    });
  });

  cachedPlots = plots;
  hud.setPlots(plots, net.group?.id);
  world.syncStreetPlots(plots, net.group?.id);
  world.syncRemotePlayers(players, room.sessionId);
  ui.setPlots(plots);
}

function extractShopState() {
  const room = net.shopRoom;
  if (!room) return;
  const s = room.state;

  const orders: CustomerOrder[] = [];
  s.orders.forEach((o: Record<string, unknown>) => {
    orders.push({
      id: String(o.id),
      nameAr: String(o.nameAr),
      avatarEmoji: String(o.avatarEmoji),
      itemId: String(o.itemId),
      itemLabelAr: String(o.itemLabelAr),
      itemEmoji: String(o.itemEmoji),
      price: Number(o.price),
      patience: Number(o.patience),
      maxPatience: Number(o.maxPatience),
      isVip: Boolean(o.isVip),
    });
  });

  const logs: string[] = [];
  s.logFeed.forEach((line: string) => logs.push(line));

  const votes: Array<{ playerName: string; role: string; choice: string }> = [];
  s.votes.forEach((v: Record<string, unknown>) => {
    votes.push({
      playerName: String(v.playerName),
      role: String(v.role),
      choice: String(v.choice),
    });
  });

  const snapshot = {
    groupId: s.groupId,
    groupName: s.groupName,
    shopName: s.shopName,
    businessType: s.businessType,
    level: s.level,
    cash: s.cash,
    debt: s.debt,
    reputation: s.reputation,
    hype: s.hype,
    xp: s.xp,
    chapter: s.chapter,
    stock: s.stock,
    stockQuality: s.stockQuality,
    cleanliness: s.cleanliness,
    priceMultiplier: s.priceMultiplier,
    cameraInstalled: s.cameraInstalled,
    shiftNumber: s.shiftNumber,
    shiftActive: s.shiftActive,
    shiftTimeLeft: s.shiftTimeLeft,
    customersServed: s.customersServed,
    customersLost: s.customersLost,
    shiftRevenue: s.shiftRevenue,
    activeEventId: s.activeEventId,
    eventResolved: s.eventResolved,
    eventTimer: s.eventTimer,
    activeDisputeId: s.activeDisputeId,
    voteId: s.voteId,
    voteTitleAr: s.voteTitleAr,
    voteEndsAt: s.voteEndsAt,
  };

  ui.updateShopSnapshot(snapshot, orders, logs, votes);
  world.syncMarketState({
    stock: Number(s.stock),
    cleanliness: Number(s.cleanliness),
    cameraInstalled: Boolean(s.cameraInstalled),
    powerOutage: s.activeEventId === "power_outage" && !s.eventResolved,
    orders,
  });
}

async function enterShopFlow(plot: PlotSnapshot) {
  if (!net.group) return;
  try {
    const shopRoom = await net.connectShop(net.group.id, plot.id);
    shopRoom.onMessage("toast", (msg: { type: "info" | "success" | "error"; text: string }) => {
      ui.showToast(msg.text, msg.type);
    });
    shopRoom.onMessage("shift_summary", (summary: ShiftSummary) => {
      ui.showShiftSummary(summary);
    });
    shopRoom.onMessage("post_result", (res: { score: number; hypeGain: number }) => {
      ui.setMarketingFeedback(`🔥 الترند سكور: ${res.score}/100 (+${res.hypeGain} هايب ⚡)`, "");
    });
    shopRoom.onMessage("dm_result", (res: { replyAr: string }) => {
      ui.setMarketingFeedback("", res.replyAr);
    });
    shopRoom.onMessage(
      "vote_result",
      (res: { winnerLabelAr: string; breakdown: Array<{ playerName: string; choiceLabelAr: string }> }) => {
        sfx.playGavel();
        const details = res.breakdown.map((b) => `${b.playerName}: ${b.choiceLabelAr}`).join(" | ");
        ui.showToast(`${res.winnerLabelAr} — ${details}`, "info");
      },
    );
    shopRoom.onStateChange(() => {
      extractShopState();
    });

    world.setMode("shop");
    ui.setMode("shop");

    if (shopPollTimer) window.clearInterval(shopPollTimer);
    shopPollTimer = window.setInterval(() => {
      if (net.shopRoom?.state?.voteId) extractShopState();
    }, 1000);
  } catch (err) {
    console.error(err);
    ui.showToast("تعذر دخول السوبر ماركت!", "error");
  }
}

ui = new GameUiController({
  async onJoinGame(opts) {
    try {
      const room = await net.connectStreet(opts);
      room.onMessage("group_sync", (group: GroupInfo) => {
        net.group = group;
        ui.setGroup(group);
      });
      room.onMessage("toast", (msg: { type: "info" | "success" | "error"; text: string }) => {
        ui.showToast(msg.text, msg.type);
      });
      room.onStateChange(() => {
        extractStreetState();
      });

      ui.setJoined(true);
      hud.setVisible(true);
      ui.setMode("street");
      world.setPlayerRole(opts.role);
      world.setMode("street");
      world.addDeliveryBox();
      setTimeout(() => extractStreetState(), 150);
    } catch (err) {
      console.error(err);
      ui.showToast("تعذر الاتصال بالسيرفر على بورت 2567 — تأكد أن السيرفر شغال!", "error");
    }
  },

  onEnterShop(plot) {
    enterShopFlow(plot);
  },

  async onExitShop() {
    if (shopPollTimer) window.clearInterval(shopPollTimer);
    await net.leaveShop();
    world.setMode("street");
    net.syncPlots();
    ui.setMode("street");
    setTimeout(() => extractStreetState(), 180);
  },

  onSendShopMsg(type, data) {
    net.shopRoom?.send(type, data);
  },

  onCameraPreset(preset) {
    if (preset === "checkout") world.focusCheckout();
    else if (preset === "shelves") world.focusShelves();
    else if (preset === "toggle_cam") {
      const m = world.toggleCameraMode();
      ui.showToast(m === "third" ? "📷 منظور الشخص الثالث (الشخصية ظاهرة)" : "📷 منظور الشخص الأول", "info");
    } else world.togglePointerLock();
  },

  onSpawnDeliveryBox() {
    world.addDeliveryBox();
  },
});

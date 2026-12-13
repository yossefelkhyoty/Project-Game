import "./styles/theme.css";
import type {
  CustomerCartItem,
  CustomerOrder,
  CustomerSimSnapshot,
  FurnitureKind,
  LedgerEntry,
  LiveTaskRecord,
  PlacedDecorRecord,
  PlacedFurnitureRecord,
  PlotSnapshot,
  RoleId,
  ShelfSlotRecord,
  ShiftSummary,
} from "@mashro3/shared/types";
import { DISTRICT_SLOTS } from "./engine/StreetBuilder";
import { World3D } from "./engine/World3D";
import { GameUiController } from "./ui/panel";
import type {
  DeliveryView,
  HeldBoxView,
  ProductStateView,
  SidewalkBoxView,
} from "./ui/MarketModals";
import { HudLayer } from "./ui/HudLayer";
import { createTouchControls, type TouchControls } from "./engine/input/TouchControls";
import { isMobileDevice } from "./engine/config";
import { net, type GroupInfo } from "./net";
import { sfx } from "./audio/sfx";

const SESSION_KEY = "mashro3_session_v1";

interface SavedSession {
  joined: boolean;
  playerName: string;
  role: RoleId;
  inviteCode: string;
  mode: "street" | "shop";
  plotId?: string;
  projectId?: string;
}

function saveSession(patch: Partial<SavedSession>) {
  try {
    const prev = loadSession() ?? {
      joined: false,
      playerName: net.playerName,
      role: net.role,
      inviteCode: net.group?.inviteCode || "MASH33",
      mode: "street" as const,
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify({ ...prev, ...patch }));
  } catch {
    // ignore storage errors
  }
}

function loadSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as SavedSession) : null;
  } catch {
    return null;
  }
}

function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

const container = document.getElementById("game-container")!;
let ui: GameUiController;
let touch: TouchControls | null = null;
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
    world.setMode("street");
    net.syncPlots();
    ui.setMode("street");
    saveSession({ mode: "street" });
    setTimeout(() => extractStreetState(), 180);
  },
  onMoveSync(gridX, gridY, worldX, worldZ) {
    if (world.mode === "shop") {
      net.shopRoom?.send("move", { x: worldX ?? 0, z: worldZ ?? -7.2 });
    } else {
      net.sendMove(gridX, gridY);
    }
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
  onOpenMarketPC() {
    ui.openMarketOs("orders");
  },
  onToggleShopOpen() {
    net.shopRoom?.send("toggle_open");
  },
  onPickupSidewalkBox(boxId) {
    net.shopRoom?.send("pickup_sidewalk_box", { boxId });
  },
  onDisposeDumpster() {
    world.animateDumpster();
    net.shopRoom?.send("dispose_empty_box", { method: "dumpster" });
  },
  onInteractFurniture(furnitureId, furnitureKind) {
    if (furnitureKind === "counter_coral") {
      ui.openCashier();
    } else {
      ui.openFurnitureModal(furnitureId);
    }
  },
  onOpenCashier(customerId) {
    ui.openCashier(customerId);
  },
  onCatchShoplifter(customerId) {
    net.shopRoom?.send("catch_shoplifter", { customerId });
  },
  onPlaceFurnitureAt(kind: FurnitureKind, gx: number, gz: number, rot: number) {
    net.shopRoom?.send("buy_furniture", { kind, gx, gz, rot });
  },
  onMoveFurnitureAt(furnitureId: string, gx: number, gz: number, rot: number) {
    net.shopRoom?.send("move_furniture", { furnitureId, gx, gz, rot });
  },
  onSellFurniture(furnitureId: string) {
    net.shopRoom?.send("sell_furniture", { furnitureId });
  },
  onPlaceDecorAt(propId: string, x: number, z: number, rot: number) {
    net.shopRoom?.send("buy_decor_prop", { propId, x, z, rot });
  },
  onMoveDecorAt(decorId: string, x: number, z: number, rot: number) {
    net.shopRoom?.send("move_decor", { decorId, x, z, rot });
  },
  onRemoveDecor(decorId: string) {
    net.shopRoom?.send("remove_decor", { decorId });
  },
  onBuildModeChange(active) {
    ui?.setBuildMode(active);
  },
  onBuildPlacementChange(info) {
    ui?.setBuildPlacementInfo(info);
  },
  onHoverPrompt(promptAr) {
    ui?.setHoverPrompt(promptAr);
    touch?.setInteractPrompt(promptAr);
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

  const players: Array<{ sessionId: string; name: string; groupId: string; role: RoleId; x: number; y: number }> = [];
  room.state.players.forEach((pl: Record<string, unknown>) => {
    players.push({
      sessionId: String(pl.sessionId),
      name: String(pl.name),
      groupId: String(pl.groupId || ""),
      role: (pl.role as RoleId) || "manager",
      x: Number(pl.x),
      y: Number(pl.y),
    });
  });

  cachedPlots = plots;
  hud.setPlots(plots, net.group?.id);
  world.syncStreetPlots(plots, net.group?.id);
  if (world.mode === "street") {
    world.syncRemotePlayers(players, room.sessionId, false);
  }
  ui.setStreetPlayers(players, room.sessionId);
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

  const products: ProductStateView[] = [];
  s.products?.forEach((p: Record<string, unknown>) => {
    products.push({
      id: String(p.id),
      labelAr: String(p.labelAr),
      emoji: String(p.emoji),
      category: String(p.category),
      department: String(p.department || "essentials"),
      wholesaleCost: Number(p.wholesaleCost),
      marketPrice: Number(p.marketPrice),
      retailPrice: Number(p.retailPrice),
      boxCapacity: Number(p.boxCapacity),
      shelfStock: Number(p.shelfStock),
      storageBoxes: Number(p.storageBoxes),
      isTrending: Boolean(p.isTrending),
    });
  });

  const deliveries: DeliveryView[] = [];
  s.deliveries?.forEach((d: Record<string, unknown>) => {
    deliveries.push({
      id: String(d.id),
      productId: String(d.productId),
      labelAr: String(d.labelAr),
      emoji: String(d.emoji),
      units: Number(d.units),
      secondsLeft: Number(d.secondsLeft),
    });
  });

  const sidewalkBoxes: SidewalkBoxView[] = [];
  s.sidewalkBoxes?.forEach((b: Record<string, unknown>) => {
    sidewalkBoxes.push({
      id: String(b.id),
      productId: String(b.productId),
      labelAr: String(b.labelAr),
      emoji: String(b.emoji),
      units: Number(b.units),
      maxUnits: Number(b.maxUnits),
    });
  });

  const heldSchema = s.heldBoxes?.get?.(room.sessionId) as Record<string, unknown> | undefined;
  const heldBox: HeldBoxView | null = heldSchema
    ? {
        productId: String(heldSchema.productId),
        labelAr: String(heldSchema.labelAr),
        emoji: String(heldSchema.emoji),
        units: Number(heldSchema.units),
        maxUnits: Number(heldSchema.maxUnits),
      }
    : null;

  const furniture: PlacedFurnitureRecord[] = [];
  s.furniture?.forEach((f: Record<string, unknown>) => {
    let parsedSlots: ShelfSlotRecord[] = [];
    try {
      parsedSlots = JSON.parse(String(f.slotsJson || "[]")) as ShelfSlotRecord[];
    } catch {
      parsedSlots = [];
    }
    furniture.push({
      id: String(f.id),
      kind: f.kind as FurnitureKind,
      gx: Number(f.gx),
      gz: Number(f.gz),
      rot: Number(f.rot),
      productA: String(f.productA || ""),
      countA: Number(f.countA),
      productB: String(f.productB || ""),
      countB: Number(f.countB),
      slots: parsedSlots,
    });
  });

  const simCustomers: CustomerSimSnapshot[] = [];
  s.customers?.forEach((c: Record<string, unknown>) => {
    let parsedCart: CustomerCartItem[] = [];
    try {
      parsedCart = JSON.parse(String(c.cartItemsJson || "[]")) as CustomerCartItem[];
    } catch {
      parsedCart = [];
    }
    simCustomers.push({
      id: String(c.id),
      nameAr: String(c.nameAr),
      avatarEmoji: String(c.avatarEmoji),
      state: c.state as CustomerSimSnapshot["state"],
      gx: Number(c.gx),
      gz: Number(c.gz),
      targetGx: Number(c.targetGx),
      targetGz: Number(c.targetGz),
      cartItems: parsedCart,
      totalPrice: Number(c.totalPrice),
      paymentMethod: c.paymentMethod as "cash" | "card",
      cashTendered: Number(c.cashTendered),
      patience: Number(c.patience),
      maxPatience: Number(c.maxPatience),
      thoughtBubble: String(c.thoughtBubble || ""),
      isShoplifter: Boolean(c.isShoplifter),
      isVip: Boolean(c.isVip),
      mood: (String(c.mood || "normal") as CustomerSimSnapshot["mood"]),
      hasCoupon: Boolean(c.hasCoupon),
      couponApplied: Boolean(c.couponApplied),
      couponDiscount: Number(c.couponDiscount || 0),
    });
  });

  const shopPlayers: Array<{
    sessionId: string;
    name: string;
    x: number;
    y: number;
    holdingBox: boolean;
    selectedSkin: string;
  }> = [];
  s.players?.forEach((pl: Record<string, unknown>) => {
    const sid = String(pl.sessionId);
    shopPlayers.push({
      sessionId: sid,
      name: String(pl.name || "شريك"),
      x: Number(pl.x || 0),
      y: Number(pl.z || -7.2),
      holdingBox: Boolean(s.heldBoxes?.get?.(sid)),
      selectedSkin: String(pl.selectedSkin || pl.role || "manager"),
    });
  });
  if (world.mode === "shop") {
    world.syncRemotePlayers(shopPlayers, room.sessionId, true);
  }

  const m = (s.meta || {}) as Record<string, unknown>;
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
    shopOpen: s.shopOpen,
    gridTier: s.gridTier,
    gridSize: s.gridSize,
    dayClockMinutes: s.dayClockMinutes,
    emptyBoxesOnFloor: m.emptyBoxesOnFloor,
    aiCashierHired: m.aiCashierHired,
    warehousePorterHired: Boolean(m.warehousePorterHired),
    antiTheftGatesInstalled: Boolean(m.antiTheftGatesInstalled),
    acUnitInstalled: Boolean(m.acUnitInstalled),
    porterStatus: String(m.porterStatus || "idle"),
    liveTasks: (() => {
      try {
        return JSON.parse(String(m.liveTasksJson || "[]")) as LiveTaskRecord[];
      } catch {
        return [];
      }
    })(),
    departments: (() => {
      try {
        return JSON.parse(String(m.departmentsJson || '{"essentials":1}')) as Record<string, number>;
      } catch {
        return { essentials: 1 };
      }
    })(),
    trendingProductId: m.trendingProductId,
    floorTheme: m.floorTheme || "terracotta_cream",
    wallTheme: m.wallTheme || "pastel_cream",
    ambienceScore: Number(m.ambienceScore || 38),
    tipsEarned: Number(m.tipsEarned || 0),
    mistakeCount: Number(m.mistakeCount || 0),
    onboardingClaimed: Boolean(m.onboardingClaimed),
    ledger: (() => {
      try {
        return JSON.parse(String(m.ledgerJson || "[]")) as LedgerEntry[];
      } catch {
        return [];
      }
    })(),
    shiftHistory: (() => {
      try {
        return JSON.parse(String(m.shiftHistoryJson || "[]")) as ShiftSummary[];
      } catch {
        return [];
      }
    })(),
    decorProps: Array.from((m.decorProps as Iterable<string>) || []),
    placedDecor: (() => {
      try {
        return JSON.parse(String(m.placedDecorJson || "[]")) as PlacedDecorRecord[];
      } catch {
        return [];
      }
    })(),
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

  if (net.group && net.group.id === s.groupId) {
    net.group.cash = Number(s.cash);
    net.group.debt = Number(s.debt);
    net.group.reputation = Number(s.reputation);
    net.group.hype = Number(s.hype);
    net.group.xp = Number(s.xp);
    net.group.chapter = Number(s.chapter);
    net.group.name = String(s.groupName || net.group.name);
    ui.setGroup(net.group);
  }

  ui.updateShopSnapshot(snapshot, orders, logs, votes, {
    products,
    deliveries,
    sidewalkBoxes,
    heldBox,
    furniture,
    simCustomers,
  });
  const prices: Record<string, number> = {};
  for (const prod of products) prices[prod.id] = prod.retailPrice;

  const placedDecor = snapshot.placedDecor || [];
  world.syncMarketState({
    stock: Number(s.stock),
    cleanliness: Number(s.cleanliness),
    cameraInstalled: Boolean(s.cameraInstalled),
    antiTheftGatesInstalled: Boolean(m.antiTheftGatesInstalled),
    acUnitInstalled: Boolean(m.acUnitInstalled),
    powerOutage: s.activeEventId === "power_outage" && !s.eventResolved,
    orders,
    shopOpen: Boolean(s.shopOpen),
    emptyBoxesOnFloor: Number(m.emptyBoxesOnFloor || 0),
    furniture,
    gridSize: Number(s.gridSize || 10),
    gridTier: Number(s.gridTier || 1),
    shopLevel: Number(s.level || 1),
    shopName: String(s.shopName || ""),
    rating: Number((3.5 + (Number(s.reputation || 50) / 100) * 1.5).toFixed(1)),
    customers: simCustomers,
    sidewalkBoxes,
    playerHoldingBox: Boolean(heldBox),
    prices,
    floorTheme: String(m.floorTheme || "terracotta_cream"),
    wallTheme: String(m.wallTheme || "pastel_cream"),
    decorProps: Array.from((m.decorProps as Iterable<string>) || []),
    placedDecor,
    dayClockMinutes: Number(s.dayClockMinutes || 540),
    storageBoxesByProduct: products.map((p) => ({ id: p.id, count: p.storageBoxes })),
    warehousePorterHired: Boolean(m.warehousePorterHired),
    porterStatus: (String(m.porterStatus || "idle") as "idle" | "carrying" | "returning"),
  });
}

async function ensureShopRoomConnected(plotId?: string, projectId?: string) {
  if (!net.group && !projectId) return null;
  if (net.shopRoom) return net.shopRoom;
  const shopRoom = await net.connectShop(net.group?.id || projectId || "grp_demo01", plotId, projectId);
  shopRoom.onMessage("project_reset", () => {
    try {
      localStorage.removeItem("mashro3_onboard_steps");
      localStorage.removeItem("mashro3_onboard_skip");
    } catch {
      // ignore storage errors
    }
    ui.resetOnboardingLocal();
    extractShopState();
    net.syncPlots();
  });
  shopRoom.onMessage("toast", (msg: { type: "info" | "success" | "error"; text: string }) => {
    ui.showToast(msg.text, msg.type);
  });
  shopRoom.onMessage("cashier_error", () => {
    ui.triggerCashierError();
  });
  shopRoom.onMessage("shift_summary", (summary: ShiftSummary) => {
    ui.showShiftSummary(summary);
  });
  shopRoom.onMessage("level_up", (info: { level: number; xp: number }) => {
    world.triggerLevelUpCelebration();
    ui.showLevelUpBanner(info.level);
  });
  shopRoom.onMessage("security_alarm", () => {
    world.triggerSecurityAlarm();
    ui.showToast("🚨 إنذار بوابات السكيورتي! اضغط على الحرامي للقبض عليه!", "error");
  });
  shopRoom.onMessage("task_claimed", () => {
    world.triggerTaskClaimedEmote();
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
  if (shopPollTimer) window.clearInterval(shopPollTimer);
  shopPollTimer = window.setInterval(() => {
    if (net.shopRoom?.state?.voteId) extractShopState();
  }, 1000);
  setTimeout(() => extractShopState(), 120);
  return shopRoom;
}

async function enterShopFlow(plot: PlotSnapshot) {
  if (!net.group) return;
  try {
    await ensureShopRoomConnected(plot.id);
    world.setMode("shop");
    ui.setMode("shop");
    saveSession({ mode: "shop", plotId: plot.id });
    extractShopState();
  } catch (err) {
    console.error(err);
    ui.showToast("تعذر دخول السوبر ماركت!", "error");
  }
}

async function connectStreetRoom(opts: {
  playerName: string;
  role: RoleId;
  groupId?: string;
  inviteCode?: string;
  createGroupName?: string;
}) {
  if (net.streetRoom) {
    try {
      await net.streetRoom.leave();
    } catch {
      // ignore previous room close
    }
    net.streetRoom = undefined;
  }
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
  setTimeout(() => extractStreetState(), 140);
  return room;
}

ui = new GameUiController({
  async onConnectLobby(opts) {
    try {
      await connectStreetRoom(opts);
      return true;
    } catch (err) {
      console.error(err);
      ui.showToast("تعذر الاتصال بالسيرفر على بورت 2567 — تأكد أن السيرفر شغال!", "error");
      return false;
    }
  },

  onRoleChange(role) {
    net.role = role;
    world.setPlayerRole(role);
    net.streetRoom?.send("set_role", { role });
    saveSession({ role });
  },

  async onEnterWorld(role) {
    ui.setJoined(true);
    hud.setVisible(true);
    touch?.setVisible(true);
    ui.setMode("street");
    world.setMenuView("none");
    world.setPlayerRole(role);
    world.setMode("street");
    saveSession({
      joined: true,
      playerName: net.playerName,
      role,
      inviteCode: net.group?.inviteCode || "MASH33",
      mode: "street",
    });
    const myPlot =
      Object.values(cachedPlots).find((p) => p.groupId === net.group?.id) ||
      cachedPlots["p_006"];
    await ensureShopRoomConnected(myPlot?.id);
    setTimeout(() => extractStreetState(), 150);
  },

  async onJoinGame(opts) {
    try {
      await connectStreetRoom(opts);
      ui.setJoined(true);
      hud.setVisible(true);
      touch?.setVisible(true);
      ui.setMode("street");
      world.setMenuView("none");
      world.setPlayerRole(opts.role);
      world.setMode("street");
      saveSession({
        joined: true,
        playerName: opts.playerName,
        role: opts.role,
        inviteCode: net.group?.inviteCode || opts.inviteCode || "MASH33",
        mode: "street",
      });
      const myPlot =
        Object.values(cachedPlots).find((p) => p.groupId === net.group?.id) ||
        cachedPlots["p_006"];
      await ensureShopRoomConnected(myPlot?.id);
      setTimeout(() => extractStreetState(), 150);
    } catch (err) {
      console.error(err);
      ui.showToast("تعذر الاتصال بالسيرفر على بورت 2567 — تأكد أن السيرفر شغال!", "error");
    }
  },

  onRentFocusPlot(plotId) {
    const slot = DISTRICT_SLOTS.find((s) => s.plotId === plotId);
    world.setRentSelection(plotId, slot?.x, slot?.z);
  },

  onEnterShop(plot) {
    enterShopFlow(plot);
  },

  async onExitShop() {
    world.setMode("street");
    net.syncPlots();
    ui.setMode("street");
    saveSession({ mode: "street" });
    setTimeout(() => extractStreetState(), 180);
  },

  onSendShopMsg(type, data) {
    net.shopRoom?.send(type, data);
  },

  onStartPlacement(kind) {
    world.startFurniturePlacement(kind);
  },

  onStartDecorPlacement(propId) {
    world.startDecorPlacement(propId);
  },

  onToggleDecorGridSnap() {
    world.toggleDecorGridSnap();
  },

  onFocusCheckout(active) {
    world.setCashierView(active);
  },

  onCashierScanEffect(scannedMask?: number[]) {
    world.pulseCashierScan(scannedMask);
  },

  onToggleBuildMode() {
    world.toggleBuildMode();
  },

  onRotatePlacement(deltaStep: number) {
    world.rotatePlacement(deltaStep);
  },

  onCancelPlacement() {
    world.startFurniturePlacement(null, null);
    world.startDecorPlacement(null, null);
  },

  onSellHeldFurniture() {
    world.sellHeldFurniture();
  },

  onLogoutToMenu() {
    clearSession();
    window.location.href = window.location.pathname;
  },

  onMenuViewChange(view) {
    world.setMenuView(view);
  },

  onCameraPreset(preset) {
    if (preset === "checkout") world.focusCheckout();
    else if (preset === "shelves") world.focusShelves();
    else if (preset === "toggle_iso") {
      const iso = world.toggleIsoOverview();
      ui.showToast(iso ? "🏙️ نظرة عامة لحي المشاريع (I للعودة)" : "🚶 العودة لمنظور اللاعب", "info");
    } else if (preset === "toggle_cam") {
      const m = world.toggleCameraMode();
      ui.showToast(m === "third" ? "📷 منظور الشخص الثالث (الشخصية ظاهرة)" : "📷 منظور الشخص الأول", "info");
    } else world.togglePointerLock();
  },

  onSpawnDeliveryBox() {
    world.addDeliveryBox();
  },

  onSkinChange(skin) {
    net.selectedSkin = skin;
    world.setPlayerSkin(skin);
  },

  async onLaunchProject(project) {
    try {
      net.activeProject = project;
      net.role = project.myRole || net.role;
      world.setPlayerSkin(net.profile?.selectedSkin || net.selectedSkin);
      world.setPlayerRole(net.role);
      await connectStreetRoom({
        playerName: net.profile?.displayName || net.playerName,
        role: net.role,
        groupId: project.groupId,
        inviteCode: project.inviteCode,
      });
      await net.leaveShop();
      await ensureShopRoomConnected(undefined, project.id);
      ui.setJoined(true);
      hud.setVisible(true);
      touch?.setVisible(true);
      world.setMenuView("none");
      world.setMode("shop");
      ui.setMode("shop");
      saveSession({
        joined: true,
        playerName: net.profile?.displayName || net.playerName,
        role: net.role,
        inviteCode: project.inviteCode,
        projectId: project.id,
        mode: "shop",
      });
      setTimeout(() => {
        extractStreetState();
        extractShopState();
      }, 140);
    } catch (err) {
      console.error(err);
      ui.showToast("تعذر فتح غرفة المشروع — تأكد من تشغيل السيرفر!", "error");
    }
  },
});

// Touch layer: created once, invisible until the player enters the world.
// `isMobileDevice()` also honours ?touch=1 so the whole UI can be QA'd on a
// desktop browser without a phone.
touch = createTouchControls({
  force: isMobileDevice(),
  onInteract() {
    world.interact();
  },
  onToggleCamera() {
    const m = world.toggleCameraMode();
    ui.showToast(m === "third" ? "📷 منظور الشخص الثالث" : "📷 منظور الشخص الأول", "info");
  },
  onToggleMap() {
    hud.toggleBigMap();
  },
});
world.attachTouchInput(touch);
// Phones/tablets start with the shop panel collapsed; the HUD eye button (👁)
// expands it and the touch action buttons step aside while it is open.
if (touch.enabled) ui.setPanelCollapsed(true);

// Auto-restore Auth session + saved game session on reload, or route ?join=INVITE_CODE!
const urlSearch = new URLSearchParams(window.location.search);
const urlInviteParam = (urlSearch.get("join") || urlSearch.get("code") || "").trim().toUpperCase();
const savedSession = !urlInviteParam ? loadSession() : null;

void (async () => {
  const restoredAuth = await net.restoreAuthSession();
  if (restoredAuth) {
    world.setPlayerSkin(restoredAuth.profile.selectedSkin);
  }
  if (urlInviteParam) {
    ui.openAuthOrHub(true, urlInviteParam);
    return;
  }
  if (savedSession?.joined) {
    net.playerName = restoredAuth?.profile.displayName || savedSession.playerName || "يوسف";
    net.role = savedSession.role || "manager";
    if (savedSession.projectId && restoredAuth) {
      net.activeProject = restoredAuth.projects.find((p) => p.id === savedSession.projectId) || null;
    }
    try {
      await connectStreetRoom({
        playerName: net.playerName,
        role: savedSession.role || "manager",
        inviteCode: savedSession.inviteCode || "MASH33",
      });
      ui.setJoined(true);
      hud.setVisible(true);
      touch?.setVisible(true);
      world.setMenuView("none");
      world.setPlayerRole(savedSession.role || "manager");

      const myPlot =
        (savedSession.plotId && cachedPlots[savedSession.plotId]) ||
        Object.values(cachedPlots).find((p) => p.groupId === net.group?.id) ||
        cachedPlots["p_006"];
      await ensureShopRoomConnected(myPlot?.id, savedSession.projectId);

      if (savedSession.mode === "shop") {
        world.setMode("shop");
        ui.setMode("shop");
      } else {
        world.setMode("street");
        ui.setMode("street");
      }
      setTimeout(() => extractStreetState(), 180);
    } catch {
      clearSession();
    }
  }
})();

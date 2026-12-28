import "./styles/theme.css";
import "./styles/MobileLayout.css";
import type {
  CityStoreLeaderboardEntry,
  CityStoreSummary,
  SupermarketLotId,
} from "@mashro3/shared";
import type {
  CustomerCartItem,
  CustomerOrder,
  CustomerSimSnapshot,
  FakkaRequestRecord,
  FurnitureKind,
  LedgerEntry,
  LiveTaskRecord,
  MissingCommentRecord,
  PlacedDecorRecord,
  PlacedFurnitureRecord,
  PlotSnapshot,
  ProductMarketInsight,
  PublicChatMessage,
  RoleId,
  ShelfSlotRecord,
  ShiftSummary,
  ThiefAlertRecord,
  WeeklyQuestRecord,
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
import { initMobileRotateOverlay, toggleAppFullscreen } from "./ui/HUDLayout";
import { bindMultiplayerNotifications } from "./ui/MultiplayerNotifications";
import { createTouchControls, type TouchControls } from "./engine/input/TouchControls";
import { isMobileDevice } from "./engine/config";
import { net, type GroupInfo } from "./net";
import { sfx } from "./audio/sfx";
import { audioManager } from "./audio/AudioManager";
import { StateSyncBinder } from "./sync/StateSync";
import { NetworkPingMonitor } from "./ui/NetworkHUD";

interface SavedSession {
  joined: boolean;
  playerName: string;
  role: RoleId;
  inviteCode: string;
  mode: "street" | "shop";
  plotId?: string;
  projectId?: string;
  cityRoomKey?: string;
  joinMode?: "coop" | "competitive";
  lotId?: SupermarketLotId;
}

let currentSession: SavedSession | null = null;

function saveSession(patch: Partial<SavedSession>) {
  currentSession = {
    ...(currentSession ?? {
      joined: false,
      playerName: net.playerName,
      role: net.role,
      inviteCode: net.group?.inviteCode || "",
      mode: "street" as const,
    }),
    ...patch,
  };
}

function clearSession() {
  currentSession = null;
}

const container = document.getElementById("game-container")!;
let ui: GameUiController;
let touch: TouchControls | null = null;
let shopPollTimer: number | undefined;
let stateSyncBinder: StateSyncBinder | null = null;
const pingMonitor = new NetworkPingMonitor();
let cachedPlots: Record<string, PlotSnapshot> = {};

const recentToastTimes = new Map<string, number>();
function showToastDeduped(
  text: string,
  type: "info" | "success" | "warning" | "error" = "info",
  customKey?: string,
) {
  if (!text) return;
  const now = performance.now();
  const key = customKey || `${type}:${text}`;
  const prev = recentToastTimes.get(key) ?? 0;
  if (now - prev < 1600) return;
  recentToastTimes.set(key, now);
  if (recentToastTimes.size > 40) {
    for (const [k, t] of recentToastTimes.entries()) {
      if (now - t > 3000) recentToastTimes.delete(k);
    }
  }
  ui.showToast(text, type);
}

function showMultiplayerToastDeduped(text: string, type: "info" | "success" | "warning" | "error" = "info") {
  // Collapse dual-room notifications (ShopRoom + StreetRoom) for the same player/event
  const normalized = text.replace(/إلى\s+(السوبر ماركت|شارع النصر)/g, "إلى_الغرفة");
  showToastDeduped(text, type, `mp:${normalized}`);
}

const hud = new HudLayer();
hud.setVisible(false);
initMobileRotateOverlay();

const world = new World3D(container, {
  onHud(state) {
    hud.update(state);
  },
  onSelectPlot(plotId) {
    const plot = cachedPlots[plotId];
    if (plot) ui.setSelectedPlot(plot);
  },
  onEnterShop(storeId) {
    if (world.mode === "shop" && !storeId) return;
    const myPlot =
      Object.values(cachedPlots).find((p) => p.groupId === net.group?.id) ||
      cachedPlots["p_006"] ||
      Object.values(cachedPlots)[0];
    if (myPlot && net.group) {
      enterShopFlow(myPlot, storeId);
    } else if (net.shopRoom && storeId) {
      enterShopFlow(undefined, storeId);
    } else {
      ui.showToast("سجل الدخول أولًا للدخول إلى السوبر ماركت!", "info");
    }
  },
  async onExitShop() {
    exitShopFlow();
  },
  onMoveSync(gridX, gridY, worldX, worldZ, yaw) {
    if (world.mode === "shop") {
      net.shopRoom?.send("move", { x: worldX ?? 0, z: worldZ ?? -7.2, yaw, inStreet: false });
    } else {
      net.sendMove(gridX, gridY);
      net.shopRoom?.send("move", { x: worldX ?? 0, z: worldZ ?? 0, yaw, inStreet: true });
    }
  },
  onToggleBoombox() {
    if (world.isVisitorMode) {
      ui.showToast("👀 وضع الزيارة — للمشاهدة فقط!", "info");
      return;
    }
    net.shopRoom?.send("toggle_boombox");
  },
  onSendEmote(emoteId) {
    net.shopRoom?.send("player_emote", { emoteId });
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
    if (world.isVisitorMode) {
      ui.showToast("👀 وضع الزيارة — للمشاهدة فقط! ارجع لمحلك لفتح MarketOS.", "info");
      return;
    }
    ui.openMarketOs("orders");
  },
  onToggleShopOpen() {
    if (world.isVisitorMode) {
      ui.showToast("👀 وضع الزيارة — للمشاهدة فقط!", "info");
      return;
    }
    net.shopRoom?.send("toggle_open");
  },
  onPickupSidewalkBox(boxId) {
    if (world.isVisitorMode) {
      ui.showToast("👀 وضع الزيارة — لا يمكنك أخذ كراتين من محل منافس!", "info");
      return;
    }
    net.shopRoom?.send("pickup_sidewalk_box", { boxId });
  },
  onDisposeDumpster() {
    if (world.isVisitorMode) {
      ui.showToast("👀 وضع الزيارة — للمشاهدة فقط!", "info");
      return;
    }
    if (!world.holdingBox) {
      ui.showToast("📦 احمل كرتونة فاضية أو غير مرغوبة أولاً لرميها في الصندوق!", "info");
      return;
    }
    world.animateDumpster();
    net.shopRoom?.send("throw_box", { method: "dumpster" });
  },
  onToggleHandTrolley() {
    if (world.isVisitorMode) {
      ui.showToast("👀 وضع الزيارة — للمشاهدة فقط!", "info");
      return;
    }
    net.shopRoom?.send("toggle_hand_trolley");
  },
  onInteractFurniture(furnitureId, furnitureKind) {
    if (furnitureKind === "counter_coral") {
      if (world.isVisitorMode) {
        ui.showToast("👀 وضع الزيارة — لا يمكنك استخدام كاشير محل منافس!", "info");
        return;
      }
      ui.openCashier();
    } else {
      ui.openFurnitureModal(furnitureId);
    }
  },
  onOpenCashier(customerId) {
    if (world.isVisitorMode) {
      ui.showToast("👀 وضع الزيارة — للمشاهدة فقط!", "info");
      return;
    }
    ui.openCashier(customerId);
  },
  onVisitorBlocked() {
    ui?.showToast("👀 وضع الزيارة — للمشاهدة فقط! ارجع لمحلك عشان تعدّل أو تبيع.", "info");
  },
  onCatchShoplifter(customerId) {
    net.shopRoom?.send("catch_shoplifter", { customerId });
  },
  onStealSidewalkBox(targetStoreId, boxId) {
    net.shopRoom?.send("steal_sidewalk_box", { targetStoreId, boxId });
  },
  onStealShopBox(targetStoreId, furnitureId) {
    net.shopRoom?.send("steal_shop_box", { targetStoreId, furnitureId });
  },
  onCatchPlayerThief(thiefSessionId) {
    net.shopRoom?.send("catch_player_thief", { thiefSessionId });
  },
  onFulfillFakka(requestId) {
    net.shopRoom?.send("fulfill_fakka", { requestId });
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

const STREET_GRID_SCALE = 1.4;
const STREET_GRID_ORIGIN_X = 18;
const STREET_GRID_ORIGIN_Z = 18;
const STREET_WORLD_OFFSET_Z = -4;

function worldToStreetGrid(worldX: number, worldZ: number) {
  return {
    gx: Math.round(worldX / STREET_GRID_SCALE + STREET_GRID_ORIGIN_X),
    gy: Math.round((worldZ - STREET_WORLD_OFFSET_Z) / STREET_GRID_SCALE + STREET_GRID_ORIGIN_Z),
  };
}

function getOwnStoreId(): string | undefined {
  const room = net.shopRoom;
  const self = room?.state?.players?.get?.(room.sessionId) as Record<string, unknown> | undefined;
  const storeId = String(self?.storeId || room?.state?.primaryStoreId || "");
  return storeId || undefined;
}

function syncPresenceLocation(mode: "street" | "shop", storeId?: string) {
  if (mode === "shop") {
    const shopPayload: { mode: "shop"; storeId?: string } = { mode: "shop" };
    if (storeId) shopPayload.storeId = storeId;
    net.shopRoom?.send("set_location_mode", shopPayload);
    net.streetRoom?.send("set_location_mode", { mode: "shop" });
    return;
  }
  const pos = world.getPlayerWorldPosition();
  const { gx, gy } = worldToStreetGrid(pos.x, pos.z);
  net.shopRoom?.send("set_location_mode", {
    mode: "street",
    x: pos.x,
    z: pos.z,
    yaw: pos.yaw,
  });
  net.streetRoom?.send("set_location_mode", { mode: "street", gx, gy });
}

function exitShopFlow() {
  if (world.mode === "street") return;
  world.setMode("street");
  syncPresenceLocation("street");
  net.syncPlots();
  ui.setMode("street");
  saveSession({ mode: "street" });
  extractStreetState();
  setTimeout(() => extractStreetState(), 180);
}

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

  const players: Array<{
    sessionId: string;
    userId: string;
    name: string;
    groupId: string;
    role: RoleId;
    x: number;
    y: number;
    selectedSkin: string;
  }> = [];
  room.state.players.forEach((pl: Record<string, unknown>) => {
    if (pl.inStreet === false) return;
    players.push({
      sessionId: String(pl.sessionId),
      userId: String(pl.userId || ""),
      name: String(pl.name),
      groupId: String(pl.groupId || ""),
      role: (pl.role as RoleId) || "manager",
      x: Number(pl.x),
      y: Number(pl.y),
      selectedSkin: String(pl.selectedSkin || pl.role || "manager"),
    });
  });

  cachedPlots = plots;
  hud.setPlots(plots, net.group?.id);
  world.syncStreetPlots(plots, net.group?.id);
  if (world.mode === "street" && !net.shopRoom) {
    world.syncRemotePlayers(players, room.sessionId, false);
  }
  ui.setStreetPlayers(players, room.sessionId);
  ui.setPlots(plots);
}

function extractShopState() {
  const room = net.shopRoom;
  if (!room) return;
  const rootState = room.state;
  const selfPlayerSchema = rootState.players?.get?.(room.sessionId) as Record<string, unknown> | undefined;
  const myStoreId = String(selfPlayerSchema?.storeId || rootState.primaryStoreId || "store_lot_A");
  const viewingStoreId = String(selfPlayerSchema?.viewingStoreId || myStoreId);
  stateSyncBinder?.refreshBindings(myStoreId, viewingStoreId);
  const s = (
    rootState.stores?.get?.(viewingStoreId) ||
    rootState.stores?.get?.(myStoreId) ||
    rootState.stores?.get?.(rootState.primaryStoreId)
  ) as Record<string, unknown> | undefined;
  if (!s) return;

  const cityStores: CityStoreSummary[] = [];
  rootState.stores?.forEach((st: Record<string, unknown>) => {
    const stm = (st.meta || {}) as Record<string, unknown>;
    let playerCount = 0;
    rootState.players?.forEach((pl: Record<string, unknown>) => {
      if (String(pl.storeId || "") === String(st.storeId || "")) playerCount += 1;
    });
    cityStores.push({
      storeId: String(st.storeId),
      lotId: String(st.lotId || "lot_A") as SupermarketLotId,
      projectId: String(st.projectId || ""),
      groupId: String(st.groupId || ""),
      shopName: String(st.shopName || "سوبر ماركت"),
      ownerName: String(st.ownerName || "شريك"),
      teamTag: String(st.teamTag || st.groupName || "فريق"),
      cash: Number(st.cash || 0),
      shiftRevenue: Number(st.shiftRevenue || 0),
      starRating: Number(stm.starRating || 3.2),
      shopLevel: Number(st.level || 1),
      gridTier: Number(st.gridTier || 1),
      gridSize: Number(st.gridSize || 10),
      shopXP: Number(st.xp || 0),
      customersServed: Number(st.customersServed || 0),
      shopOpen: Boolean(st.shopOpen),
      hype: Number(st.hype || 15),
      totalStock: Number(st.stock || 0),
      avgPriceRatio: Number(st.priceMultiplier || 1),
      playerCount,
    });
  });

  let leaderboard: CityStoreLeaderboardEntry[] = [];
  try {
    leaderboard = JSON.parse(String(rootState.leaderboardJson || "[]")) as CityStoreLeaderboardEntry[];
  } catch {
    leaderboard = [];
  }
  hud.setCityStores(cityStores, myStoreId, String(s.shopName || "سوبر ماركت"));
  world.syncCityStores(cityStores, myStoreId, viewingStoreId);
  world.syncTrafficLightPhase(String(rootState.trafficLightPhase || "ew_green"));
  ui.updateCityCompetitionState({
    leaderboard,
    myStoreId,
    viewingStoreId,
    cityRoomKey: String(rootState.cityRoomKey || ""),
  });

  const orders: CustomerOrder[] = [];
  (s.orders as { forEach?: (cb: (v: Record<string, unknown>) => void) => void } | undefined)?.forEach?.((o) => {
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
  (s.logFeed as { forEach?: (cb: (line: string) => void) => void } | undefined)?.forEach?.((line) => logs.push(line));

  const votes: Array<{ playerName: string; role: string; choice: string }> = [];
  (s.votes as { forEach?: (cb: (v: Record<string, unknown>) => void) => void } | undefined)?.forEach?.((v) => {
    votes.push({
      playerName: String(v.playerName),
      role: String(v.role),
      choice: String(v.choice),
    });
  });

  const products: ProductStateView[] = [];
  (s.products as { forEach?: (cb: (v: Record<string, unknown>) => void) => void } | undefined)?.forEach?.((p) => {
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
  (s.deliveries as { forEach?: (cb: (v: Record<string, unknown>) => void) => void } | undefined)?.forEach?.((d) => {
    deliveries.push({
      id: String(d.id),
      productId: String(d.productId),
      labelAr: String(d.labelAr),
      emoji: String(d.emoji),
      units: Number(d.units),
      secondsLeft: Number(d.secondsLeft),
      totalSeconds: Number(d.totalSeconds || 12),
    });
  });
  if (viewingStoreId === myStoreId) {
    hud.setDeliveries(deliveries);
    if (deliveries.some((d) => d.secondsLeft <= 5 && d.secondsLeft > 0)) {
      const myLotId = String(s.lotId || "lot_A") as SupermarketLotId;
      world.dispatchDeliveryVan(myLotId, deliveries.length);
    }
  }

  const sidewalkBoxes: SidewalkBoxView[] = [];
  (s.sidewalkBoxes as { forEach?: (cb: (v: Record<string, unknown>) => void) => void } | undefined)?.forEach?.((b) => {
    sidewalkBoxes.push({
      id: String(b.id),
      productId: String(b.productId),
      labelAr: String(b.labelAr),
      emoji: String(b.emoji),
      units: Number(b.units),
      maxUnits: Number(b.maxUnits),
    });
  });

  const heldMap = s.heldBoxes as { get?: (k: string) => Record<string, unknown> | undefined } | undefined;
  const heldSchema = heldMap?.get?.(room.sessionId);
  const playerHoldingTrolley = Boolean(selfPlayerSchema?.holdingTrolley);
  let extraBoxes: Array<{ productId: string; labelAr: string; emoji: string; units: number }> = [];
  if (heldSchema?.extraBoxesJson) {
    try {
      extraBoxes = JSON.parse(String(heldSchema.extraBoxesJson || "[]"));
    } catch {
      extraBoxes = [];
    }
  }
  const heldBox: HeldBoxView | null = heldSchema
    ? {
        productId: String(heldSchema.productId),
        labelAr: String(heldSchema.labelAr),
        emoji: String(heldSchema.emoji),
        units: Number(heldSchema.units),
        maxUnits: Number(heldSchema.maxUnits),
        boxCount: Number(heldSchema.boxCount || 1 + extraBoxes.length),
        extraBoxes,
      }
    : null;

  const furniture: PlacedFurnitureRecord[] = [];
  (s.furniture as { forEach?: (cb: (v: Record<string, unknown>) => void) => void } | undefined)?.forEach?.((f) => {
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
      tier: Number(f.tier || 1),
      productA: String(f.productA || ""),
      countA: Number(f.countA),
      productB: String(f.productB || ""),
      countB: Number(f.countB),
      slots: parsedSlots,
    });
  });

  const simCustomers: CustomerSimSnapshot[] = [];
  (s.customers as { forEach?: (cb: (v: Record<string, unknown>) => void) => void } | undefined)?.forEach?.((c) => {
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
    userId: string;
    name: string;
    storeId?: string;
    x: number;
    y: number;
    yaw?: number;
    holdingBox: boolean;
    selectedSkin: string;
    isThief?: boolean;
    thiefTargetStoreId?: string;
    requestingFakka?: boolean;
    fakkaAmount?: number;
  }> = [];
  const streetShopPlayers: typeof shopPlayers = [];
  rootState.players?.forEach((pl: Record<string, unknown>) => {
    const sid = String(pl.sessionId);
    const pViewStore = String(pl.viewingStoreId || pl.storeId || "store_lot_A");
    const entry = {
      sessionId: sid,
      userId: String(pl.userId || ""),
      name: String(pl.name || "شريك"),
      storeId: String(pl.storeId || "store_lot_A"),
      x: Number(pl.x || 0),
      y: Number(pl.z || (pl.inStreet ? 2.5 : -7.2)),
      yaw: Number(pl.yaw || 0),
      holdingBox: Boolean(heldMap?.get?.(sid) || pl.isThief),
      selectedSkin: String(pl.selectedSkin || pl.role || "manager"),
      isThief: Boolean(pl.isThief),
      thiefTargetStoreId: String(pl.thiefTargetStoreId || ""),
      requestingFakka: Boolean(pl.requestingFakka),
      fakkaAmount: Number(pl.fakkaAmount || 0),
    };
    if (Boolean(pl.inStreet)) {
      streetShopPlayers.push(entry);
    } else if (pViewStore === viewingStoreId) {
      shopPlayers.push(entry);
    }
  });
  if (world.mode === "shop") {
    world.syncRemotePlayers(shopPlayers, room.sessionId, true);
  } else {
    world.syncRemotePlayers(streetShopPlayers, room.sessionId, true);
  }

  const activeThiefAlerts = (() => {
    try {
      return JSON.parse(String(rootState.activeThiefAlertsJson || "[]")) as ThiefAlertRecord[];
    } catch {
      return [];
    }
  })();
  const fakkaRequests = (() => {
    try {
      return JSON.parse(String(rootState.fakkaRequestsJson || "[]")) as FakkaRequestRecord[];
    } catch {
      return [];
    }
  })();
  const primaryStore = rootState.stores?.get?.(rootState.primaryStoreId) as Record<string, unknown> | undefined;
  const primaryMeta = (primaryStore?.meta || {}) as Record<string, unknown>;
  const isCityHost =
    myStoreId === String(rootState.primaryStoreId || "store_lot_A") ||
    Boolean(net.profile?.userId && primaryMeta.ownerId === net.profile.userId);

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
    isClosing: Boolean(s.isClosing),
    boomboxTrack: Number(s.boomboxTrack ?? 0),
    gridTier: s.gridTier,
    gridSize: s.gridSize,
    dayClockMinutes: s.dayClockMinutes,
    emptyBoxesOnFloor: m.emptyBoxesOnFloor,
    aiCashierHired: m.aiCashierHired,
    warehousePorterHired: Boolean(m.warehousePorterHired),
    storeCleanerHired: Boolean(m.storeCleanerHired),
    antiTheftGatesInstalled: Boolean(m.antiTheftGatesInstalled),
    acUnitInstalled: Boolean(m.acUnitInstalled),
    porterStatus: String(m.porterStatus || "idle"),
    cleanerStatus: String(m.cleanerStatus || "idle"),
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
    unlockedCategories: (() => {
      try {
        return JSON.parse(String(m.unlockedCategoriesJson || '["dairy_drinks","snacks_grocery"]')) as string[];
      } catch {
        return ["dairy_drinks", "snacks_grocery"];
      }
    })(),
    currentDay: Number(m.currentDay || 1),
    claimedQuestIds: (() => {
      try {
        return JSON.parse(String(m.claimedQuestIdsJson || "[]")) as string[];
      } catch {
        return [];
      }
    })(),
    trendingProductId: m.trendingProductId,
    floorTheme: m.floorTheme || "terracotta_cream",
    wallTheme: m.wallTheme || "pastel_cream",
    ambienceScore: Number(m.ambienceScore || 38),
    holdingTrolley: playerHoldingTrolley,
    tipsEarned: Number(m.tipsEarned || 0),
    mistakeCount: Number(m.mistakeCount || 0),
    starRating: Number(m.starRating || 3.2),
    ratingBreakdown: (() => {
      try {
        return JSON.parse(String(m.ratingBreakdownJson || "null"));
      } catch {
        return null;
      }
    })(),
    currentElectricityBill: Number(m.currentElectricityBill || 0),
    unpaidElectricityBill: Number(m.unpaidElectricityBill || 0),
    electricityShiftRate: Number(m.electricityShiftRate || 45),
    electricityGraceWarning: Boolean(m.electricityGraceWarning),
    electricityCutOff: Boolean(m.electricityCutOff),
    nonEssentialPowerOn: m.nonEssentialPowerOn !== false,
    electricityBreakdown: (() => {
      try {
        return JSON.parse(String(m.electricityBreakdownJson || "null"));
      } catch {
        return null;
      }
    })(),
    onboardingClaimed: Boolean(m.onboardingClaimed),
    onboardingSkipped: Boolean(m.onboardingSkipped),
    onboardingSteps: (() => {
      try {
        return JSON.parse(String(m.onboardingStepsJson || "{}")) as Record<string, boolean>;
      } catch {
        return {};
      }
    })(),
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
    marketInsights: (() => {
      try {
        return JSON.parse(String(m.marketInsightsJson || "{}")) as Record<string, ProductMarketInsight>;
      } catch {
        return {};
      }
    })(),
    marketingBoostSecondsLeft: Math.max(0, Math.min(60, Math.round(Number(m.marketingBoostSecondsLeft || 0)))),
    publicChat: (() => {
      try {
        return JSON.parse(String(rootState.publicChatJson || "[]")) as PublicChatMessage[];
      } catch {
        return [];
      }
    })(),
    missingComments: (() => {
      try {
        return JSON.parse(String(m.missingCommentsJson || "[]")) as MissingCommentRecord[];
      } catch {
        return [];
      }
    })(),
    weeklyQuests: (() => {
      try {
        return JSON.parse(String(m.weeklyQuestsJson || "[]")) as WeeklyQuestRecord[];
      } catch {
        return [];
      }
    })(),
    thiefModeEnabled: Boolean(rootState.thiefModeEnabled),
    isThief: Boolean(selfPlayerSchema?.isThief),
    thiefTargetStoreId: String(selfPlayerSchema?.thiefTargetStoreId || ""),
    thiefExpiresAt: Number(selfPlayerSchema?.thiefExpiresAt || 0),
    requestingFakka: Boolean(selfPlayerSchema?.requestingFakka),
    fakkaAmount: Number(selfPlayerSchema?.fakkaAmount || 0),
    theftOffenseCount: Number(m.theftOffenseCount || 0),
    orderBanShiftsLeft: Number(m.orderBanShiftsLeft || 0),
    fakkaCompletedCount: Number(m.fakkaCompletedCount || 0),
    activeThiefAlerts,
    fakkaRequests,
    mySessionId: room.sessionId,
    isCityHost,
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

  const myStore = (rootState.stores?.get?.(myStoreId) || s) as Record<string, unknown>;
  if (net.group && myStore) {
    net.group.id = String(myStore.groupId || net.group.id);
    net.group.cash = Number(myStore.cash);
    net.group.debt = Number(myStore.debt);
    net.group.reputation = Number(myStore.reputation);
    net.group.hype = Number(myStore.hype);
    net.group.xp = Number(myStore.xp);
    net.group.chapter = Number(myStore.chapter);
    net.group.name = String(myStore.groupName || net.group.name);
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
  pingMonitor.render();
  const prices: Record<string, number> = {};
  for (const prod of products) prices[prod.id] = prod.retailPrice;
  world.syncMarketState({
    stock: Number(s.stock),
    cleanliness: Number(s.cleanliness),
    cameraInstalled: Boolean(s.cameraInstalled),
    antiTheftGatesInstalled: Boolean(m.antiTheftGatesInstalled),
    acUnitInstalled: Boolean(m.acUnitInstalled),
    powerOutage: s.activeEventId === "power_outage" && !s.eventResolved,
    electricityCutOff: Boolean(m.electricityCutOff),
    nonEssentialPowerOn: m.nonEssentialPowerOn !== false,
    orders,
    shopOpen: Boolean(s.shopOpen),
    isClosing: Boolean(s.isClosing),
    boomboxTrack: Number(s.boomboxTrack ?? 0),
    emptyBoxesOnFloor: Number(m.emptyBoxesOnFloor || 0),
    furniture,
    gridSize: Number(s.gridSize || 10),
    gridTier: Number(s.gridTier || 1),
    shopLevel: Number(s.level || 1),
    shopName: String(s.shopName || ""),
    rating: Number(m.starRating || 3.2),
    customers: simCustomers,
    playerHoldingBox: Boolean(heldBox || selfPlayerSchema?.isThief),
    playerHoldingTrolley,
    playerBoxCount: heldBox?.boxCount ?? 0,
    prices,
    floorTheme: String(m.floorTheme || "terracotta_cream"),
    wallTheme: String(m.wallTheme || "pastel_cream"),
    decorProps: Array.from((m.decorProps as Iterable<string>) || []),
    placedDecor: snapshot.placedDecor || [],
    dayClockMinutes: Number(s.dayClockMinutes || 540),
    storageBoxesByProduct: products.map((p) => ({ id: p.id, count: p.storageBoxes })),
    warehousePorterHired: Boolean(m.warehousePorterHired),
    porterStatus: (String(m.porterStatus || "idle") as "idle" | "carrying" | "returning"),
    storeCleanerHired: Boolean(m.storeCleanerHired),
    cleanerStatus: (String(m.cleanerStatus || "idle") as "idle" | "cleaning" | "returning"),
  });

  const allCitySidewalkBoxes: Array<{
    storeId: string;
    lotId: SupermarketLotId;
    shopName: string;
    id: string;
    productId: string;
    labelAr: string;
    emoji: string;
    units: number;
    maxUnits: number;
  }> = [];
  rootState.stores?.forEach((st: Record<string, unknown>) => {
    const stId = String(st.storeId || "");
    const lotId = String(st.lotId || "lot_A") as SupermarketLotId;
    const shopName = String(st.shopName || "سوبر ماركت");
    (st.sidewalkBoxes as { forEach?: (cb: (b: Record<string, unknown>) => void) => void } | undefined)?.forEach?.(
      (b) => {
        allCitySidewalkBoxes.push({
          storeId: stId,
          lotId,
          shopName,
          id: String(b.id),
          productId: String(b.productId),
          labelAr: String(b.labelAr),
          emoji: String(b.emoji),
          units: Number(b.units),
          maxUnits: Number(b.maxUnits),
        });
      },
    );
  });
  world.syncCitySidewalkBoxes(allCitySidewalkBoxes, myStoreId, Boolean(rootState.thiefModeEnabled));
  world.syncFakkaMarkers(fakkaRequests, room.sessionId, myStoreId);
}

async function ensureShopRoomConnected(
  plotId?: string,
  projectId?: string,
  cityOpts?: {
    roomId?: string;
    cityRoomKey?: string;
    joinMode?: "coop" | "competitive";
    lotId?: SupermarketLotId;
    targetStoreId?: string;
    shopName?: string;
    requireExisting?: boolean;
    inStreet?: boolean;
    thiefModeEnabled?: boolean;
  },
) {
  if (!net.group && !projectId) return null;
  if (net.shopRoom) return net.shopRoom;
  const shopRoom = await net.connectShop(
    net.group?.id || projectId || "grp_demo01",
    plotId,
    projectId,
    cityOpts,
  );
  shopRoom.onMessage("leaderboard_update", () => {
    extractShopState();
  });
  shopRoom.onMessage("project_reset", () => {
    ui.resetOnboardingLocal();
    extractShopState();
    net.syncPlots();
  });
  shopRoom.onMessage("toast", (msg: { type: "info" | "success" | "warning" | "error"; text: string }) => {
    showToastDeduped(msg.text, msg.type);
  });
  bindMultiplayerNotifications(shopRoom, {
    showToast: showMultiplayerToastDeduped,
    locationLabelAr: "السوبر ماركت",
    onPlayerRemoved: (sid) => {
      world.despawnRemotePlayer(sid);
      extractShopState();
    },
  });
  shopRoom.onMessage("cashier_error", () => {
    ui.triggerCashierError();
  });
  shopRoom.onMessage("shift_summary", (summary: ShiftSummary) => {
    extractShopState();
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
  shopRoom.onMessage("thief_alert", (ev: ThiefAlertRecord) => {
    const ownStore = getOwnStoreId();
    if (ev?.victimStoreId && ownStore && ev.victimStoreId === ownStore) {
      audioManager.playThiefAlarm();
      showToastDeduped(
        `🚨 حرامي! ${ev.thiefName} سرق كرتونة ${ev.productLabelAr} من محلك! الحق امسكه [E]!`,
        "error",
        `thief:${ev.thiefSessionId}:${ev.startedAt}`,
      );
    } else if (ev?.thiefSessionId !== shopRoom.sessionId) {
      showToastDeduped(
        `🕵️ إنذار سرقة عند محل «${ev.victimShopName}»!`,
        "info",
        `thief_city:${ev.thiefSessionId}:${ev.startedAt}`,
      );
    }
    extractShopState();
  });
  shopRoom.onMessage("thief_caught", () => {
    sfx.playGavel();
    extractShopState();
  });
  shopRoom.onMessage("fakka_requested", () => {
    sfx.playPop();
    extractShopState();
  });
  shopRoom.onMessage("fakka_fulfilled", () => {
    audioManager.playFakkaExchange();
    extractShopState();
  });
  shopRoom.onMessage("task_claimed", () => {
    world.triggerTaskClaimedEmote();
  });
  shopRoom.onMessage("furniture_upgraded", (msg: { x?: number; z?: number; tier?: number }) => {
    world.triggerFurnitureUpgradeEffect(Number(msg.x || 0), Number(msg.z || -10), Number(msg.tier || 2));
  });
  shopRoom.onMessage("delivery_arrived", (msg: { lotId?: SupermarketLotId; boxCount?: number }) => {
    world.dispatchDeliveryVan(msg.lotId || "lot_A", Number(msg.boxCount || 1));
  });
  shopRoom.onMessage(
    "player_emote",
    (msg: { sessionId: string; emoteId: string; x?: number; z?: number }) => {
      world.showPlayerEmote(
        msg.sessionId,
        msg.emoteId,
        msg.sessionId === shopRoom.sessionId,
        msg.x,
        msg.z,
      );
    },
  );
  shopRoom.onMessage("boombox_changed", (msg: { track?: number; labelAr?: string; byName?: string }) => {
    audioManager.setBoomboxTrack(Number(msg.track ?? 0));
    ui.showToast(`📻 ${msg.byName || "شريك"}: ${msg.labelAr || "تبديل الموسيقى"}`, "info");
  });
  shopRoom.onMessage("shop_cleaned", () => {
    world.triggerSpillMopEffect();
  });
  shopRoom.onMessage(
    "vip_checkout",
    (msg: { customerName?: string; totalEarned?: number }) => {
      world.triggerVipCashBurst();
      ui.showToast(
        `👑 زبون VIP (${msg.customerName || "VIP"}) دفع ×2: +${msg.totalEarned || 0} ج.م!`,
        "success",
      );
    },
  );
  shopRoom.onMessage("shift_closing", (msg: { customersRemaining?: number }) => {
    ui.showToast(
      `⏰ انتهى وقت الشيفت! خلّص ${msg.customersRemaining || 1} زباين على الكاشير لإغلاق اليوم.`,
      "info",
    );
  });
  shopRoom.onMessage(
    "lot_assigned",
    (msg: { storeId?: string; lotId?: SupermarketLotId; cityRoomKey?: string; joinMode?: "coop" | "competitive" }) => {
      if (net.activeProject) {
        if (msg.cityRoomKey) net.activeProject.cityRoomKey = msg.cityRoomKey;
        if (msg.lotId) net.activeProject.lotId = msg.lotId;
        if (msg.joinMode) net.activeProject.joinMode = msg.joinMode;
      }
      saveSession({
        cityRoomKey: msg.cityRoomKey,
        lotId: msg.lotId,
        joinMode: msg.joinMode,
      });
    },
  );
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
  stateSyncBinder?.dispose();
  const initMyStoreId = String(
    (shopRoom.state?.players?.get?.(shopRoom.sessionId) as Record<string, unknown> | undefined)?.storeId ||
      shopRoom.state?.primaryStoreId ||
      "store_lot_A",
  );
  stateSyncBinder = new StateSyncBinder(() => extractShopState());
  stateSyncBinder.bindRoom(shopRoom, initMyStoreId, initMyStoreId);
  pingMonitor.attach(shopRoom);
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

async function enterShopFlow(plot?: PlotSnapshot, storeId?: string) {
  if (!net.group && !net.shopRoom) return;
  try {
    await ensureShopRoomConnected(plot?.id, undefined, { inStreet: false });
    if (storeId && net.shopRoom) {
      net.shopRoom.send("switch_viewing_store", { storeId });
    }
    world.setMode("shop");
    syncPresenceLocation("shop", storeId || getOwnStoreId());
    ui.setMode("shop");
    if (plot) saveSession({ mode: "shop", plotId: plot.id });
    else saveSession({ mode: "shop" });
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
  room.onMessage("toast", (msg: { type: "info" | "success" | "warning" | "error"; text: string }) => {
    showToastDeduped(msg.text, msg.type);
  });
  bindMultiplayerNotifications(room, {
    showToast: showMultiplayerToastDeduped,
    locationLabelAr: "شارع النصر",
    onPlayerRemoved: (sid) => {
      world.despawnRemotePlayer(sid);
      extractStreetState();
    },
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
    net.shopRoom?.send("set_role", { role });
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
    syncPresenceLocation("street");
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
      syncPresenceLocation("street");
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
    exitShopFlow();
  },

  onSendShopMsg(type, data) {
    if (type === "public_chat") {
      if (net.shopRoom) {
        net.shopRoom.send("public_chat", data);
      } else {
        net.streetRoom?.send("public_chat", data);
      }
      return;
    }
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

  onSelectBuildFurniture(furnitureId: string | null) {
    world.selectBuildFurniture(furnitureId);
  },

  async onLogoutToMenu() {
    if (shopPollTimer) {
      window.clearInterval(shopPollTimer);
      shopPollTimer = undefined;
    }
    stateSyncBinder?.dispose();
    stateSyncBinder = null;
    pingMonitor.detach();
    clearSession();
    try {
      await net.leaveAllRooms();
    } catch {
      // ignore disconnect errors
    }
    void net.reportPresence({ online: true });
    world.resetToMainMenu();
    hud.setVisible(false);
    touch?.setVisible(false);
    ui.returnToMainMenu();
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
    net.streetRoom?.send("set_skin", { selectedSkin: skin });
    net.shopRoom?.send("set_skin", { selectedSkin: skin });
  },

  onLocateGridTarget(gx, gz) {
    return world.getGridDirectionArrow(gx, gz);
  },

  onSkipCinematic() {
    world.skipGrandOpening();
    ui.setCinematicActive(false);
    hud.setVisible(true);
    touch?.setVisible(true);
  },

  async onLaunchProject(project, isNewProject = false) {
    const isSavedCompetitive = Boolean(project.cityRoomKey && project.lotId && project.lotId !== "lot_A");
    await launchCityFlow({
      cityRoomKey: project.cityRoomKey || project.inviteCode,
      joinMode: isSavedCompetitive ? "competitive" : "coop",
      role: project.myRole || net.role,
      lotId: project.lotId,
      project,
      isNewProject,
    });
  },

  async onLaunchCityJoin(req) {
    await launchCityFlow({
      roomId: req.roomId,
      cityRoomKey: req.cityRoomKey,
      joinMode: req.joinMode,
      role: req.role,
      targetStoreId: req.targetStoreId,
      lotId: req.lotId,
      project: req.project,
      isNewProject: req.isNewProject,
      requireExisting: true,
    });
  },

  onVisitStore(storeId) {
    enterShopFlow(undefined, storeId);
  },
});

async function launchCityFlow(opts: {
  roomId?: string;
  cityRoomKey: string;
  joinMode: "coop" | "competitive";
  role: RoleId;
  targetStoreId?: string;
  lotId?: SupermarketLotId;
  project: NonNullable<typeof net.activeProject>;
  isNewProject: boolean;
  requireExisting?: boolean;
  thiefModeEnabled?: boolean;
}) {
  try {
    const { project, isNewProject } = opts;
    if (typeof opts.thiefModeEnabled === "boolean") {
      net.hostThiefMode = opts.thiefModeEnabled;
    }
    if (opts.joinMode === "competitive" && opts.cityRoomKey) {
      project.cityRoomKey = opts.cityRoomKey;
      project.joinMode = "competitive";
      if (opts.lotId) project.lotId = opts.lotId;
    }
    net.activeProject = project;
    net.role = opts.role || project.myRole || net.role;
    world.setPlayerSkin(net.profile?.selectedSkin || net.selectedSkin);
    world.setPlayerRole(net.role);
    await connectStreetRoom({
      playerName: net.profile?.displayName || net.playerName,
      role: net.role,
      groupId: project.groupId,
      inviteCode: opts.cityRoomKey || project.inviteCode,
    });
    await net.leaveShop();
    ui.resetOnboardingLocal();
    await ensureShopRoomConnected(undefined, project.id, {
      roomId: opts.roomId,
      cityRoomKey: opts.cityRoomKey || project.inviteCode,
      joinMode: opts.joinMode,
      lotId: opts.lotId,
      targetStoreId: opts.targetStoreId,
      shopName: project.shopName,
      requireExisting: opts.requireExisting,
      thiefModeEnabled: opts.thiefModeEnabled ?? net.hostThiefMode,
    });
    void net.reportPresence({
      online: true,
      shopName: project.shopName,
      inviteCode: opts.cityRoomKey || project.inviteCode,
      cityRoomKey: opts.cityRoomKey || project.inviteCode,
    });
    ui.setJoined(true);
    world.setMenuView("none");
    world.setMode("shop");
    syncPresenceLocation("shop");
    ui.setMode("shop");
    saveSession({
      joined: true,
      playerName: net.profile?.displayName || net.playerName,
      role: net.role,
      inviteCode: opts.cityRoomKey || project.inviteCode,
      cityRoomKey: opts.cityRoomKey || project.inviteCode,
      joinMode: opts.joinMode,
      lotId: opts.lotId,
      projectId: project.id,
      mode: "shop",
    });
    setTimeout(() => {
      extractStreetState();
      extractShopState();
    }, 140);
    if (isNewProject) {
      ui.setCinematicActive(true);
      hud.setVisible(false);
      touch?.setVisible(false);
      world.startGrandOpening(() => {
        ui.setCinematicActive(false);
        hud.setVisible(true);
        touch?.setVisible(true);
      });
    } else {
      hud.setVisible(true);
      touch?.setVisible(true);
    }
  } catch (err) {
    console.error(err);
    ui.showToast((err as Error)?.message || "تعذر فتح غرفة المشروع — تأكد من تشغيل السيرفر!", "error");
  }
}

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
  onToggleFullscreen() {
    void toggleAppFullscreen();
  },
});
world.attachTouchInput(touch);
// Phones/tablets start with the shop panel collapsed; the HUD eye button (👁)
// expands it and the touch action buttons step aside while it is open.
if (touch.enabled) ui.setPanelCollapsed(true);

// Auto-restore Supabase Auth session on reload, or show Onboarding Gate!
const urlSearch = new URLSearchParams(window.location.search);
const urlInviteParam = (urlSearch.get("join") || urlSearch.get("code") || "").trim().toUpperCase();
if (urlSearch.get("thief") === "1") {
  net.hostThiefMode = true;
}

void (async () => {
  const restoredAuth = await net.restoreAuthSession();
  if (restoredAuth) {
    world.setPlayerSkin(restoredAuth.profile.selectedSkin);
  }
  ui.onSessionRestored(Boolean(restoredAuth));
  if (!restoredAuth && urlInviteParam) {
    ui.openAuthOrHub(false, urlInviteParam);
  }
})();

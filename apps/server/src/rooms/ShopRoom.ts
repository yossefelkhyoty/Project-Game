import colyseus, { type Client } from "colyseus";
const { Room } = colyseus;
import { Schema, type, MapSchema, ArraySchema } from "@colyseus/schema";
import {
  CHAOS_EVENTS,
  MANAGER_DISPUTES,
  MARKETING_POST_PARTS,
  MARKET_PRODUCTS,
  MARKET_PRODUCT_MAP,
  SABER_QUOTES,
  SHOP_EXPANSIONS,
  SHOP_FURNITURE_CATALOG,
  SUPPLIERS,
  calcHypeAfterShift,
  calcNeighborModifier,
  calcOrderSale,
  calcPostTrendScore,
  calcReputationDelta,
  calcSafePurchaseCost,
  calcTraffic,
  calcWholesaleBoxCost,
  clamp,
  evaluatePriceSentiment,
  findGridPath,
  getChapterForXp,
  getGridSizeForTier,
  isValidGridPlacement,
  pickCashTendered,
  validateCardAmount,
  validateCashChange,
} from "@mashro3/shared";
import type {
  BusinessType,
  CustomerCartItem,
  FurnitureKind,
  PlacedFurnitureRecord,
  RoleId,
  ShiftSummary,
} from "@mashro3/shared/types";
import { ensureSupermarketData, gameStore, type GroupRecord } from "../store";

export class OrderState extends Schema {
  @type("string") id = "";
  @type("string") nameAr = "";
  @type("string") avatarEmoji = "🧑";
  @type("string") itemId = "";
  @type("string") itemLabelAr = "";
  @type("string") itemEmoji = "☕";
  @type("number") price = 45;
  @type("number") patience = 18;
  @type("number") maxPatience = 18;
  @type("boolean") isVip = false;
}

export class VoteEntryState extends Schema {
  @type("string") playerName = "";
  @type("string") role: RoleId = "manager";
  @type("string") choice = "";
}

export class ProductState extends Schema {
  @type("string") id = "";
  @type("string") labelAr = "";
  @type("string") emoji = "";
  @type("string") category = "shelf";
  @type("number") wholesaleCost = 16;
  @type("number") marketPrice = 26;
  @type("number") retailPrice = 26;
  @type("number") boxCapacity = 12;
  @type("number") shelfStock = 0;
  @type("number") storageBoxes = 0;
  @type("boolean") isTrending = false;
}

export class DeliveryOrderState extends Schema {
  @type("string") id = "";
  @type("string") productId = "";
  @type("string") labelAr = "";
  @type("string") emoji = "📦";
  @type("number") units = 12;
  @type("number") secondsLeft = 12;
}

export class SidewalkBoxState extends Schema {
  @type("string") id = "";
  @type("string") productId = "";
  @type("string") labelAr = "";
  @type("string") emoji = "📦";
  @type("number") units = 12;
  @type("number") maxUnits = 12;
}

export class HeldBoxState extends Schema {
  @type("string") sessionId = "";
  @type("string") productId = "";
  @type("string") labelAr = "";
  @type("string") emoji = "📦";
  @type("number") units = 0;
  @type("number") maxUnits = 12;
}

export class FurnitureSlotState extends Schema {
  @type("string") id = "";
  @type("string") kind: FurnitureKind = "shelf_mint";
  @type("number") gx = 0;
  @type("number") gz = 0;
  @type("number") rot = 0;
  @type("string") productA = "";
  @type("number") countA = 0;
  @type("string") productB = "";
  @type("number") countB = 0;
  @type("number") maxPerSlot = 12;
}

export class CustomerSimState extends Schema {
  @type("string") id = "";
  @type("string") nameAr = "";
  @type("string") avatarEmoji = "🧑";
  @type("string") state: "shopping" | "queued" | "checking_out" | "leaving" = "shopping";
  @type("number") gx = 5;
  @type("number") gz = 9;
  @type("number") targetGx = 5;
  @type("number") targetGz = 5;
  @type("string") cartItemsJson = "[]";
  @type("number") totalPrice = 0;
  @type("string") paymentMethod: "cash" | "card" = "cash";
  @type("number") cashTendered = 0;
  @type("number") patience = 35;
  @type("number") maxPatience = 35;
  @type("string") thoughtBubble = "";
  @type("boolean") isShoplifter = false;
  @type("boolean") isVip = false;
}

export class ShopPlayerState extends Schema {
  @type("string") sessionId = "";
  @type("string") name = "لاعب";
  @type("string") role: RoleId = "ops";
  @type("number") x = 0;
  @type("number") z = 3.2;
}

export class ShopRoomState extends Schema {
  @type("string") groupId = "";
  @type("string") groupName = "";
  @type("string") inviteCode = "";
  @type("string") plotId = "";
  @type("string") shopName = "";
  @type("string") businessType: BusinessType = "supermarket";
  @type("number") level = 1;
  @type("number") cash = 5000;
  @type("number") debt = 0;
  @type("number") reputation = 25;
  @type("number") hype = 15;
  @type("number") xp = 0;
  @type("number") chapter = 1;
  @type("number") stock = 40;
  @type("number") stockQuality = 78;
  @type("number") cleanliness = 82;
  @type("number") priceMultiplier = 1.0;
  @type("number") staffCount = 1;
  @type("boolean") cameraInstalled = false;

  // Supermarket Simulator Extended State
  @type("boolean") shopOpen = false;
  @type("number") gridTier = 1;
  @type("number") gridSize = 10;
  @type("number") dayClockMinutes = 540; // 9:00 AM (540) to 9:00 PM (1260)
  @type("number") emptyBoxesOnFloor = 0;
  @type("boolean") aiCashierHired = false;
  @type("string") trendingProductId = "";

  @type("number") shiftNumber = 1;
  @type("boolean") shiftActive = false;
  @type("number") shiftTimeLeft = 90;
  @type("number") customersServed = 0;
  @type("number") customersLost = 0;
  @type("number") shiftRevenue = 0;
  @type("number") shiftCosts = 0;
  @type("number") rentPerDay = 200;

  @type("string") activeEventId = "";
  @type("boolean") eventResolved = true;
  @type("number") eventTimer = 0;

  @type("string") activeDisputeId = "";

  @type("string") voteId = "";
  @type("string") voteTitleAr = "";
  @type("string") voteActionType = "";
  @type("number") voteEndsAt = 0;
  @type({ map: VoteEntryState }) votes = new MapSchema<VoteEntryState>();

  @type({ map: OrderState }) orders = new MapSchema<OrderState>();
  @type({ map: ProductState }) products = new MapSchema<ProductState>();
  @type({ map: DeliveryOrderState }) deliveries = new MapSchema<DeliveryOrderState>();
  @type({ map: SidewalkBoxState }) sidewalkBoxes = new MapSchema<SidewalkBoxState>();
  @type({ map: HeldBoxState }) heldBoxes = new MapSchema<HeldBoxState>();
  @type({ map: FurnitureSlotState }) furniture = new MapSchema<FurnitureSlotState>();
  @type({ map: CustomerSimState }) customers = new MapSchema<CustomerSimState>();
  @type({ map: ShopPlayerState }) players = new MapSchema<ShopPlayerState>();
  @type(["string"]) logFeed = new ArraySchema<string>();
}

const CUSTOMER_NAMES = ["كريم", "سلمى", "محمود", "ندى", "يوسف", "مريم", "طارق", "رنا", "زياد", "هاجر"];
const CUSTOMER_EMOJIS = ["🧑", "👩", "🧔", "🧕", "👨‍🎓", "👩‍💻", "🧢"];

interface InternalCustomerMeta {
  wantedProductIds: string[];
  wantedIdx: number;
  cart: CustomerCartItem[];
  path: Array<{ x: number; z: number }>;
  pauseTicks: number;
  counterId: string;
}

export class ShopRoom extends Room<ShopRoomState> {
  maxClients = 8;
  private spawnAccum = 0;
  private secondAccum = 0;
  private aiCashierAccum = 0;
  private eventTriggeredThisShift = false;
  private disputeTriggeredThisShift = false;
  private hypeBeforeShift = 15;
  private repBeforeShift = 25;
  private shiftEvents: string[] = [];
  private trafficMult = 1.0;
  private orderSeq = 0;
  private boxSeq = 0;
  private custMeta = new Map<string, InternalCustomerMeta>();

  onCreate(options: { groupId?: string; plotId?: string }) {
    const state = new ShopRoomState();
    const group =
      (options.groupId && gameStore.getGroup(options.groupId)) ||
      gameStore.getGroupByInvite("MASH33") ||
      gameStore.createGroup("سوبر ماركت الصحاب");

    const plots = gameStore.getPlots();
    const ownedPlot =
      (options.plotId && plots[options.plotId]) ||
      Object.values(plots).find((p) => p.groupId === group.id) ||
      plots["p_006"];

    this.syncFromGroupAndPlot(state, group, ownedPlot);
    this.setState(state);

    // 1. Open/Close Shop Sign Toggle & Legacy Shift Controls
    this.onMessage("toggle_open", (client) => {
      if (!this.state.shopOpen) {
        this.startShift(client);
      } else {
        this.state.shopOpen = false;
        this.pushLog("🔒 تم قلب اللوحة إلى (مغلق) — سيتم إنهاء اليوم بعد خروج الزبائن.");
        if (this.state.customers.size === 0 && this.state.orders.size === 0) {
          this.finishShift();
        }
      }
    });

    this.onMessage("start_shift", (client) => {
      if (this.state.shiftActive) return;
      this.startShift(client);
    });

    this.onMessage("end_shift_early", () => {
      if (!this.state.shiftActive) return;
      this.finishShift();
    });

    // 2. MarketOS PC Ordering & Delivery System (Ops Role)
    this.onMessage(
      "pc_place_order",
      (client, msg: { items: Array<{ productId: string; boxes: number }> }) => {
        if (!Array.isArray(msg?.items) || msg.items.length === 0) return;

        let totalCost = 0;
        const validLines: Array<{ productId: string; boxes: number }> = [];
        for (const line of msg.items) {
          const prod = MARKET_PRODUCT_MAP[line.productId];
          const boxes = Math.round(clamp(Number(line.boxes) || 0, 0, 10));
          if (!prod || boxes <= 0) continue;
          totalCost += calcWholesaleBoxCost(prod.id, boxes);
          validLines.push({ productId: prod.id, boxes });
        }

        if (validLines.length === 0 || totalCost <= 0) return;
        if (this.state.cash < totalCost) {
          client.send("toast", {
            type: "error",
            text: `الكاش مش كفاية! إجمالي الفاتورة ${totalCost} ج.م`,
          });
          return;
        }

        this.state.cash -= totalCost;
        this.state.shiftCosts += totalCost;

        for (const line of validLines) {
          const prod = MARKET_PRODUCT_MAP[line.productId];
          for (let b = 0; b < line.boxes; b++) {
            this.boxSeq += 1;
            const d = new DeliveryOrderState();
            d.id = `del_${this.boxSeq}`;
            d.productId = prod.id;
            d.labelAr = prod.labelAr;
            d.emoji = prod.emoji;
            d.units = prod.boxCapacity;
            d.secondsLeft = 12 + b * 2;
            this.state.deliveries.set(d.id, d);
          }
        }

        this.pushLog(`🖥️ طلبية جملة (${validLines.length} أصناف) بـ ${totalCost} ج.م — التوصيل خلال 12ث!`);
        client.send("toast", { type: "success", text: "🚚 تم تأكيد الطلبية! عربية التوصيل في الطريق." });
        this.persistGroup();
      },
    );

    // 3. Box Handling: Pick up Sidewalk Box -> Stock Shelves -> Storage Rack -> Dumpster
    this.onMessage("pickup_sidewalk_box", (client, msg: { boxId?: string }) => {
      if (this.state.heldBoxes.has(client.sessionId)) {
        client.send("toast", { type: "error", text: "إيدك مشغولة بكرتونة! رصّها أو ارميها الأول." });
        return;
      }
      const targetId = msg?.boxId || Array.from(this.state.sidewalkBoxes.keys())[0];
      if (!targetId) return;
      const box = this.state.sidewalkBoxes.get(targetId);
      if (!box) return;

      const held = new HeldBoxState();
      held.sessionId = client.sessionId;
      held.productId = box.productId;
      held.labelAr = box.labelAr;
      held.emoji = box.emoji;
      held.units = box.units;
      held.maxUnits = box.maxUnits;
      this.state.heldBoxes.set(client.sessionId, held);
      this.state.sidewalkBoxes.delete(targetId);
      this.persistGroup();
    });

    this.onMessage(
      "stock_shelf_slot",
      (client, msg: { furnitureId: string; slotIndex?: 0 | 1; amount?: number }) => {
        const held = this.state.heldBoxes.get(client.sessionId);
        if (!held || held.units <= 0) {
          client.send("toast", {
            type: "error",
            text: held ? "الكرتونة فاضية! ارميها في صندوق الزبالة 🗑️" : "احمل كرتونة بضاعة الأول من الرصيف أو المخزن!",
          });
          return;
        }
        const furn = this.state.furniture.get(msg.furnitureId);
        if (!furn) return;

        const prod = MARKET_PRODUCT_MAP[held.productId];
        if (!prod) return;

        if (furn.kind === "storage_rack") {
          const pState = this.state.products.get(prod.id);
          if (pState) pState.storageBoxes += 1;
          this.state.heldBoxes.delete(client.sessionId);
          this.pushLog(`📦 تم تخزين كرتونة ${prod.labelAr} في المخزن الخلفي.`);
          this.recalculateTotalStock();
          this.persistGroup();
          return;
        }

        if (furn.kind === "fridge_double" && prod.category !== "fridge") {
          client.send("toast", { type: "error", text: "الثلاجة مخصصة للمشروبات والألبان فقط! 🥛🥫" });
          return;
        }
        if (furn.kind === "shelf_mint" && prod.category === "fridge") {
          client.send("toast", { type: "error", text: "المنتج ده محتاج ثلاجة عشان ميبوظش! 🧊" });
          return;
        }
        if (furn.kind === "counter_coral") return;

        const slotIdx = msg.slotIndex === 1 ? 1 : 0;
        const curProd = slotIdx === 0 ? furn.productA : furn.productB;
        const curCount = slotIdx === 0 ? furn.countA : furn.countB;

        if (curProd && curProd !== prod.id && curCount > 0) {
          client.send("toast", { type: "error", text: "الرف ده عليه صنف تاني! اختار خانة فاضية أو نفس الصنف." });
          return;
        }

        const free = Math.max(0, furn.maxPerSlot - curCount);
        if (free <= 0) {
          client.send("toast", { type: "info", text: "الرف مليان على آخره! ✅" });
          return;
        }

        const want = msg.amount ? clamp(Math.round(msg.amount), 1, held.units) : held.units;
        const placed = Math.min(free, want);

        if (slotIdx === 0) {
          furn.productA = prod.id;
          furn.countA += placed;
        } else {
          furn.productB = prod.id;
          furn.countB += placed;
        }
        held.units -= placed;

        this.recalculateTotalStock();
        this.pushLog(`🛒 تم رصّ +${placed} ${prod.labelAr} على الرف`);
        if (held.units <= 0) {
          client.send("toast", { type: "info", text: "📦 الكرتونة فضيت! ارميها في صندوق الزبالة بره 🗑️" });
        }
        this.persistGroup();
      },
    );

    this.onMessage("take_box_from_rack", (client, msg: { productId: string }) => {
      if (this.state.heldBoxes.has(client.sessionId)) {
        client.send("toast", { type: "error", text: "إيدك مشغولة بكرتونة بالفعل!" });
        return;
      }
      const pState = this.state.products.get(msg.productId);
      const prod = MARKET_PRODUCT_MAP[msg.productId];
      if (!pState || !prod || pState.storageBoxes <= 0) return;

      pState.storageBoxes -= 1;
      const held = new HeldBoxState();
      held.sessionId = client.sessionId;
      held.productId = prod.id;
      held.labelAr = prod.labelAr;
      held.emoji = prod.emoji;
      held.units = prod.boxCapacity;
      held.maxUnits = prod.boxCapacity;
      this.state.heldBoxes.set(client.sessionId, held);
      this.recalculateTotalStock();
      this.persistGroup();
    });

    this.onMessage("dispose_empty_box", (client, msg: { method: "dumpster" | "floor" }) => {
      const held = this.state.heldBoxes.get(client.sessionId);
      if (!held) return;
      this.state.heldBoxes.delete(client.sessionId);

      if (msg?.method === "dumpster") {
        this.state.cleanliness = clamp(this.state.cleanliness + 2, 0, 100);
        this.pushLog("🗑️ تم التخلص من الكرتونة الفاضية في الصندوق (+نظافة)");
      } else {
        this.state.emptyBoxesOnFloor += 1;
        this.state.cleanliness = clamp(this.state.cleanliness - 5, 0, 100);
        this.pushLog("⚠️ اترمت كرتونة فاضية على الأرض (-نظافة)!");
      }
      this.persistGroup();
    });

    // 4. Dynamic Product Pricing (Manager Role)
    this.onMessage("set_product_price", (client, msg: { productId: string; price: number }) => {
      const pState = this.state.products.get(msg.productId);
      if (!pState) return;
      const newPrice = Math.round(clamp(Number(msg.price) || pState.marketPrice, 2, pState.marketPrice * 2.5));
      pState.retailPrice = newPrice;
      const sent = evaluatePriceSentiment(newPrice, pState.marketPrice);
      const tag = sent.sentiment === "cheap" ? "عرض مغري 💚" : sent.sentiment === "fair" ? "سعر عادل 🟡" : "غالي 🔴";
      this.pushLog(`🏷️ تسعير ${pState.labelAr}: ${newPrice} ج.م (${tag})`);
      client.send("toast", { type: "success", text: `تم تحديث سعر ${pState.labelAr} إلى ${newPrice} ج.م` });
      this.persistGroup();
    });

    // 5. Interactive Cashier & Checkout Mini-Game (Finance Role)
    this.onMessage(
      "complete_checkout",
      (client, msg: { customerId: string; scannedCount: number; tenderedValue: number }) => {
        const cust = this.state.customers.get(msg.customerId);
        if (!cust) return;
        const meta = this.custMeta.get(msg.customerId);
        const expectedItems = meta?.cart.reduce((s, c) => s + c.qty, 0) || 1;
        if ((msg.scannedCount ?? 0) < expectedItems) {
          client.send("toast", { type: "error", text: "امسح كل المنتجات بالباركود الأول! 🔍" });
          return;
        }

        if (cust.paymentMethod === "cash") {
          if (!validateCashChange(cust.totalPrice, cust.cashTendered, msg.tenderedValue)) {
            cust.patience = Math.max(2, cust.patience - 5);
            client.send("toast", {
              type: "error",
              text: `الباقي غلط! المطلوب ترجع ${cust.cashTendered - cust.totalPrice} ج.م`,
            });
            return;
          }
        } else if (!validateCardAmount(cust.totalPrice, msg.tenderedValue)) {
          cust.patience = Math.max(2, cust.patience - 5);
          client.send("toast", {
            type: "error",
            text: `مبلغ الفيزا غلط! اكتب ${cust.totalPrice} ج.م بالظبط`,
          });
          return;
        }

        const speedBonus = cust.patience > cust.maxPatience * 0.5 ? 12 : 4;
        const vipBonus = cust.isVip ? 20 : 0;
        const earned = cust.totalPrice + speedBonus + vipBonus;
        this.state.cash += earned;
        this.state.shiftRevenue += earned;
        this.state.customersServed += 1;
        this.state.xp += 12;
        this.state.cleanliness = clamp(this.state.cleanliness - 1, 10, 100);

        this.custMeta.delete(msg.customerId);
        this.state.customers.delete(msg.customerId);
        this.pushLog(`💳 كاشير سريع لـ ${cust.nameAr}: +${earned} ج.م (بقشيش +${speedBonus + vipBonus})`);
        client.send("toast", { type: "success", text: `✅ تم الحساب +${earned} ج.م!` });
        this.persistGroup();
      },
    );

    // Shoplifter catch interaction
    this.onMessage("catch_shoplifter", (client, msg: { customerId: string }) => {
      const cust = this.state.customers.get(msg.customerId);
      if (!cust || !cust.isShoplifter) return;
      this.custMeta.delete(msg.customerId);
      this.state.customers.delete(msg.customerId);
      this.state.cash += 35;
      this.state.reputation = clamp(this.state.reputation + 2, 0, 100);
      this.pushLog(`🚨 بطل! مسكت الحرامي ${cust.nameAr} واسترديت البضاعة (+35 ج.م)`);
      client.send("toast", { type: "success", text: "🚨 تم القبض على السارق! (+2 سمعة)" });
      this.persistGroup();
    });

    // 6. Shop Expansion, Furniture Placement & Upgrades
    this.onMessage(
      "buy_furniture",
      (client, msg: { kind: FurnitureKind | "security_camera" | "ai_cashier"; gx?: number; gz?: number; rot?: number }) => {
        const item = SHOP_FURNITURE_CATALOG.find((x) => x.id === msg.kind);
        if (!item) return;

        if (msg.kind === "security_camera") {
          if (this.state.cameraInstalled) return;
          if (this.state.cash < item.cost) {
            client.send("toast", { type: "error", text: `محتاج ${item.cost} ج.م للكاميرا!` });
            return;
          }
          this.state.cash -= item.cost;
          this.state.cameraInstalled = true;
          this.pushLog("📹 تم تركيب كاميرات المراقبة!");
          this.persistGroup();
          return;
        }

        if (msg.kind === "ai_cashier") {
          if (this.state.aiCashierHired) return;
          if (this.state.cash < item.cost) {
            client.send("toast", { type: "error", text: `محتاج ${item.cost} ج.م لتعيين الكاشير!` });
            return;
          }
          this.state.cash -= item.cost;
          this.state.aiCashierHired = true;
          this.state.staffCount += 1;
          this.pushLog("🤖 تم تعيين كاشير آلي (NPC) لمساعدة الفريق!");
          this.persistGroup();
          return;
        }

        if (this.state.cash < item.cost) {
          client.send("toast", { type: "error", text: `محتاج ${item.cost} ج.م لشراء ${item.titleAr}!` });
          return;
        }

        const currentList = this.exportFurnitureList();
        const gx = typeof msg.gx === "number" ? Math.round(msg.gx) : this.findOpenGridCell(currentList)?.gx ?? 4;
        const gz = typeof msg.gz === "number" ? Math.round(msg.gz) : this.findOpenGridCell(currentList)?.gz ?? 4;
        const rot = ((Number(msg.rot) || 0) % 4 + 4) % 4;

        if (!isValidGridPlacement(currentList, this.state.gridSize, gx, gz)) {
          client.send("toast", { type: "error", text: "المكان ده مسدود أو عند المدخل! اختار بلاطة فاضية." });
          return;
        }

        this.state.cash -= item.cost;
        const f = new FurnitureSlotState();
        f.id = `furn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
        f.kind = msg.kind;
        f.gx = gx;
        f.gz = gz;
        f.rot = rot;
        f.maxPerSlot = item.slotCapacity;
        this.state.furniture.set(f.id, f);

        this.pushLog(`🪑 تم شراء وتركيب ${item.titleAr} (-${item.cost} ج.م)`);
        client.send("toast", { type: "success", text: `✅ تم وضع ${item.titleAr} في المحل!` });
        this.persistGroup();
      },
    );

    this.onMessage("move_furniture", (client, msg: { furnitureId: string; gx: number; gz: number; rot: number }) => {
      const f = this.state.furniture.get(msg.furnitureId);
      if (!f) return;
      const gx = Math.round(msg.gx);
      const gz = Math.round(msg.gz);
      const rot = ((Number(msg.rot) || 0) % 4 + 4) % 4;
      const list = this.exportFurnitureList();
      if (!isValidGridPlacement(list, this.state.gridSize, gx, gz, f.id)) {
        client.send("toast", { type: "error", text: "المكان ده غير متاح لوضع الأثاث!" });
        return;
      }
      f.gx = gx;
      f.gz = gz;
      f.rot = rot;
      this.persistGroup();
    });

    this.onMessage("expand_shop", (client) => {
      const nextTier = this.state.gridTier + 1;
      const exp = SHOP_EXPANSIONS.find((e) => e.tier === nextTier);
      if (!exp) {
        client.send("toast", { type: "info", text: "وصلت لأقصى توسعة هايبر ماركت (24×24)!" });
        return;
      }
      if (this.state.cash < exp.cost) {
        client.send("toast", { type: "error", text: `التوسعة بـ ${exp.cost} ج.م!` });
        return;
      }
      this.state.cash -= exp.cost;
      this.state.gridTier = exp.tier;
      this.state.gridSize = exp.gridSize;
      this.state.level = Math.max(this.state.level, exp.tier);
      this.state.reputation = clamp(this.state.reputation + 8, 0, 100);
      this.pushLog(`🏗️ مبروك! تم توسيع المحل إلى ${exp.labelAr}`);
      client.send("toast", { type: "success", text: `🎉 تم التوسعة إلى ${exp.labelAr}!` });
      this.persistGroup();
    });

    // Legacy / Quick-Action handlers kept compatible
    this.onMessage("serve_order", (client, msg: { orderId: string; itemId: string }) => {
      if (!this.state.shiftActive) return;
      const order = this.state.orders.get(msg.orderId);
      if (!order) return;
      if (this.state.stock <= 0) {
        client.send("toast", { type: "error", text: "المخزون خلص! اطلب بضاعة من MarketOS!" });
        return;
      }
      if (msg.itemId !== order.itemId) {
        order.patience = Math.max(1, order.patience - 4);
        client.send("toast", { type: "error", text: `أوردر غلط! الزبون عايز ${order.itemLabelAr}` });
        return;
      }

      this.state.stock -= 1;
      const tip = order.patience > order.maxPatience * 0.6 ? 8 : 0;
      const sale = calcOrderSale(order.price, this.state.priceMultiplier, tip);
      this.state.cash += sale;
      this.state.shiftRevenue += sale;
      this.state.customersServed += 1;
      this.state.cleanliness = clamp(this.state.cleanliness - 2, 10, 100);
      this.state.orders.delete(msg.orderId);

      this.pushLog(`💰 اتخدم ${order.nameAr} (${order.itemLabelAr}) +${sale} ج.م`);
      this.persistGroup();
    });

    this.onMessage("set_price", (_client, msg: { multiplier: number }) => {
      const m = Number(clamp(Number(msg.multiplier) || 1, 0.5, 2.0).toFixed(2));
      this.state.priceMultiplier = m;
      this.pushLog(`👔 المدير ظبط معامل الأسعار العام على ×${m}`);
      this.persistGroup();
    });

    this.onMessage("clean_shop", () => {
      this.state.cleanliness = clamp(this.state.cleanliness + 25, 0, 100);
      this.state.emptyBoxesOnFloor = 0;
      this.pushLog("🧹 المحل اتنضف واتشالت الكراتين وبقى يلمع!");
      this.persistGroup();
    });

    this.onMessage("resolve_dispute", (_client, msg: { choiceIndex: number }) => {
      if (!this.state.activeDisputeId) return;
      const d = MANAGER_DISPUTES.find((x) => x.id === this.state.activeDisputeId);
      if (!d) return;
      const choice = d.choices[Math.max(0, Math.min(d.choices.length - 1, msg.choiceIndex || 0))];
      this.state.reputation = clamp(this.state.reputation + choice.rep, 0, 100);
      this.state.cash = Math.max(0, this.state.cash + choice.cash);
      this.state.cleanliness = clamp(this.state.cleanliness + choice.clean, 0, 100);
      this.state.activeDisputeId = "";
      this.pushLog(`👔 المدير حل الخناقة: ${choice.labelAr}`);
      this.persistGroup();
    });

    this.onMessage(
      "run_post",
      (client, msg: { platformId: string; contentId: string; hashtagId: string }) => {
        const p = MARKETING_POST_PARTS.platforms.find((x) => x.id === msg.platformId) ?? MARKETING_POST_PARTS.platforms[0];
        const c = MARKETING_POST_PARTS.contents.find((x) => x.id === msg.contentId) ?? MARKETING_POST_PARTS.contents[0];
        const h = MARKETING_POST_PARTS.hashtags.find((x) => x.id === msg.hashtagId) ?? MARKETING_POST_PARTS.hashtags[0];

        if (this.state.cash < p.cost) {
          client.send("toast", { type: "error", text: `محتاج ${p.cost} ج.م للحملة!` });
          return;
        }
        this.state.cash -= p.cost;
        this.state.shiftCosts += p.cost;
        const score = calcPostTrendScore(p.weight, c.weight, h.synergy, Math.floor(Math.random() * 14) - 4);
        const hypeGain = Math.round(score * 0.45);
        this.state.hype = clamp(this.state.hype + hypeGain, 0, 200);
        this.pushLog(`📣 بوست ${p.labelAr} جاب سكور ${score}/100 (+${hypeGain} هايب ⚡)`);
        client.send("post_result", { score, hypeGain });
        this.persistGroup();
      },
    );

    this.onMessage("dm_influencer", (client, msg: { style: "formal" | "funny" | "cash" }) => {
      if (msg.style === "cash") {
        if (this.state.cash < 250) {
          client.send("toast", { type: "error", text: "مفيش 250 ج.م لعرض المؤثرة!" });
          return;
        }
        this.state.cash -= 250;
        this.state.shiftCosts += 250;
        this.state.hype = clamp(this.state.hype + 35, 0, 200);
        this.pushLog("🎥 ملك المؤثرة وافقت على الإعلان المدفوع! (+35 هايب)");
        client.send("dm_result", { ok: true, replyAr: "ملك: تم يا جماعة، جاية أصور عندكم حالًا! 📸✨" });
      } else if (msg.style === "funny") {
        const success = Math.random() < 0.7;
        if (success) {
          this.state.hype = clamp(this.state.hype + 25, 0, 200);
          this.pushLog("😂 ملك ضحكت على الكومنت وعملت شير ببلاش! (+25 هايب)");
          client.send("dm_result", { ok: true, replyAr: "ملك: هههه دمكم خفيف أوي، هعملكم منشن! 🔥" });
        } else {
          this.pushLog("😅 ملك قرأت الرسالة ومردتش...");
          client.send("dm_result", { ok: false, replyAr: "ملك: Seen ✓✓ (حاول بستايل تاني)" });
        }
      } else {
        this.state.hype = clamp(this.state.hype + 12, 0, 200);
        this.pushLog("📩 ملك شكرتكم على الدعوة الرسمية (+12 هايب)");
        client.send("dm_result", { ok: true, replyAr: "ملك: شكرًا لذوقكم، هعدّي عليكم قريب ☕" });
      }
      this.persistGroup();
    });

    this.onMessage(
      "buy_stock",
      (client, msg: { supplierId: string; quantity: number; discountRatio?: number }) => {
        const supplier = SUPPLIERS.find((s) => s.id === msg.supplierId) ?? SUPPLIERS[0];
        const qty = Math.max(5, Math.min(60, Math.round(msg.quantity || 15)));
        const cost = calcSafePurchaseCost(supplier.unitPrice, qty, msg.discountRatio ?? 0);
        if (this.state.cash < cost) {
          client.send("toast", { type: "error", text: `الكاش مش كفاية! التكلفة ${cost} ج.م` });
          return;
        }
        this.state.cash -= cost;
        this.state.shiftCosts += cost;
        this.state.stockQuality = Math.round((this.state.stockQuality + supplier.quality) / 2);

        // Also top up stocked shelves or spawn sidewalk boxes so the two systems stay unified!
        this.boxSeq += 1;
        const prod = MARKET_PRODUCTS[this.boxSeq % MARKET_PRODUCTS.length];
        const box = new SidewalkBoxState();
        box.id = `box_${this.boxSeq}`;
        box.productId = prod.id;
        box.labelAr = prod.labelAr;
        box.emoji = prod.emoji;
        box.units = prod.boxCapacity;
        box.maxUnits = prod.boxCapacity;
        this.state.sidewalkBoxes.set(box.id, box);
        this.state.stock += qty;

        this.pushLog(`📦 توريد +${qty} قطعة من ${supplier.nameAr} (-${cost} ج.م) + كرتونة على الرصيف`);
        this.persistGroup();
      },
    );

    this.onMessage("finance_action", (client, msg: { action: "camera" | "loan" | "repay" }) => {
      if (msg.action === "camera") {
        if (this.state.cameraInstalled) return;
        if (this.state.cash < 400) {
          client.send("toast", { type: "error", text: "الكاميرا بـ 400 ج.م!" });
          return;
        }
        this.state.cash -= 400;
        this.state.cameraInstalled = true;
        this.pushLog("📹 تم تركيب كاميرات مراقبة! وداعًا للسرقات.");
      } else if (msg.action === "loan") {
        if (this.state.debt >= 5000) {
          client.send("toast", { type: "error", text: "وصلت للحد الأقصى للقروض!" });
          return;
        }
        this.state.cash += 1500;
        this.state.debt += 1800;
        this.pushLog("🏦 أستاذ رأفت موّلكم بـ 1500 ج.م (السداد 1800 ج.م).");
      } else if (msg.action === "repay") {
        if (this.state.debt <= 0) return;
        const pay = Math.min(this.state.debt, Math.min(600, this.state.cash));
        if (pay <= 0) return;
        this.state.cash -= pay;
        this.state.debt -= pay;
        this.pushLog(`💸 سداد جزء من القرض: -${pay} ج.م`);
      }
      this.persistGroup();
    });

    this.onMessage("resolve_event", (_client) => {
      if (!this.state.activeEventId || this.state.eventResolved) return;
      const evt = CHAOS_EVENTS.find((e) => e.id === this.state.activeEventId);
      if (evt) {
        this.state.eventResolved = true;
        if (evt.id === "shoplifter" && this.state.cameraInstalled) {
          this.pushLog("📹 الكاميرا قفشت الحرامي أوتوماتيك!");
        } else {
          this.state.reputation = clamp(this.state.reputation + Math.max(1, evt.reputationDelta), 0, 100);
          this.state.cash = Math.max(0, this.state.cash + evt.cashDelta);
          this.pushLog(`✅ تم التعامل مع الحدث: ${evt.titleAr}`);
        }
      } else {
        this.state.eventResolved = true;
      }
      this.persistGroup();
    });

    this.onMessage(
      "start_vote",
      (client, msg: { titleAr: string; actionType: string; playerName: string; role: RoleId }) => {
        if (this.state.voteId) {
          client.send("toast", { type: "error", text: "في تصويت شغال دلوقتي!" });
          return;
        }
        this.state.voteId = `v_${Date.now()}`;
        this.state.voteTitleAr = String(msg.titleAr || "قرار مصيري").slice(0, 64);
        this.state.voteActionType = String(msg.actionType || "upgrade_shop");
        this.state.voteEndsAt = Date.now() + 15000;
        this.state.votes.clear();

        const v = new VoteEntryState();
        v.playerName = msg.playerName || "المدير";
        v.role = msg.role || "manager";
        v.choice = "yes";
        this.state.votes.set(client.sessionId, v);
        this.pushLog(`🗳️ بدأ تصويت (15 ثانية): ${this.state.voteTitleAr}`);
      },
    );

    this.onMessage("cast_vote", (client, msg: { choice: "yes" | "no"; playerName: string; role: RoleId }) => {
      if (!this.state.voteId) return;
      const v = new VoteEntryState();
      v.playerName = String(msg.playerName || "لاعب").slice(0, 20);
      v.role = msg.role || "ops";
      v.choice = msg.choice === "no" ? "no" : "yes";
      this.state.votes.set(client.sessionId, v);
    });

    this.onMessage("move", (client, msg: { x: number; z: number }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      p.x = clamp(Number(msg?.x) || 0, -18, 18);
      p.z = clamp(Number(msg?.z) || 0, -26, 8);
    });

    this.setSimulationInterval((dt) => this.tick(dt), 250);
  }

  onJoin(client: Client, options: { playerName?: string; role?: RoleId }) {
    const p = new ShopPlayerState();
    p.sessionId = client.sessionId;
    p.name = String(options?.playerName || "شريك").slice(0, 20);
    p.role = (options?.role as RoleId) || "ops";
    p.x = (Math.random() - 0.5) * 1.6;
    p.z = -7.2;
    this.state.players.set(client.sessionId, p);
  }

  onLeave(client: Client) {
    this.state.players.delete(client.sessionId);
    // Drop any box held by disconnected player onto the sidewalk so stock is never lost!
    const held = this.state.heldBoxes.get(client.sessionId);
    if (held) {
      if (held.units > 0) {
        this.boxSeq += 1;
        const sb = new SidewalkBoxState();
        sb.id = `box_${this.boxSeq}`;
        sb.productId = held.productId;
        sb.labelAr = held.labelAr;
        sb.emoji = held.emoji;
        sb.units = held.units;
        sb.maxUnits = held.maxUnits;
        this.state.sidewalkBoxes.set(sb.id, sb);
      }
      this.state.heldBoxes.delete(client.sessionId);
      this.persistGroup();
    }
  }

  private syncFromGroupAndPlot(
    state: ShopRoomState,
    group: GroupRecord,
    plot?: ReturnType<typeof gameStore.getPlots>[string],
  ) {
    const sm = ensureSupermarketData(group);
    state.groupId = group.id;
    state.groupName = group.name;
    state.inviteCode = group.inviteCode;
    state.cash = group.cash;
    state.debt = group.debt;
    state.reputation = group.reputation;
    state.hype = group.hype;
    state.xp = group.xp;
    state.chapter = group.chapter;
    state.stock = group.stock;
    state.stockQuality = group.stockQuality;
    state.cleanliness = group.cleanliness;
    state.priceMultiplier = group.priceMultiplier;
    state.staffCount = group.staffCount;
    state.cameraInstalled = group.cameraInstalled;
    state.shiftNumber = group.shiftsCompleted + 1;

    state.gridTier = sm.gridTier;
    state.gridSize = getGridSizeForTier(sm.gridTier);
    state.emptyBoxesOnFloor = sm.emptyBoxesOnFloor;
    state.aiCashierHired = sm.aiCashierHired;

    state.products.clear();
    for (const mp of MARKET_PRODUCTS) {
      const ps = new ProductState();
      ps.id = mp.id;
      ps.labelAr = mp.labelAr;
      ps.emoji = mp.emoji;
      ps.category = mp.category;
      ps.wholesaleCost = mp.wholesaleCost;
      ps.marketPrice = mp.recommendedPrice;
      ps.retailPrice = sm.retailPrices[mp.id] ?? mp.recommendedPrice;
      ps.boxCapacity = mp.boxCapacity;
      ps.storageBoxes = sm.storageBoxes[mp.id] ?? 0;
      ps.shelfStock = 0;
      state.products.set(mp.id, ps);
    }

    state.furniture.clear();
    for (const f of sm.furniture) {
      const fs = new FurnitureSlotState();
      fs.id = f.id;
      fs.kind = f.kind;
      fs.gx = f.gx;
      fs.gz = f.gz;
      fs.rot = f.rot;
      fs.productA = f.productA;
      fs.countA = f.countA;
      fs.productB = f.productB;
      fs.countB = f.countB;
      fs.maxPerSlot = f.kind === "storage_rack" ? 24 : 12;
      state.furniture.set(f.id, fs);
    }

    state.sidewalkBoxes.clear();
    for (const sb of sm.sidewalkBoxes) {
      const mp = MARKET_PRODUCT_MAP[sb.productId];
      const s = new SidewalkBoxState();
      s.id = sb.id;
      s.productId = sb.productId;
      s.labelAr = mp?.labelAr ?? "بضاعة";
      s.emoji = mp?.emoji ?? "📦";
      s.units = sb.units;
      s.maxUnits = sb.maxUnits;
      state.sidewalkBoxes.set(s.id, s);
    }

    this.recalculateTotalStock(state);

    if (plot) {
      state.plotId = plot.id;
      state.shopName = plot.shopName || group.name;
      state.businessType = plot.businessType === "empty" ? "supermarket" : plot.businessType;
      state.level = Math.max(1, plot.level);
      state.rentPerDay = plot.rentPerDay;
    }
  }

  private recalculateTotalStock(targetState = this.state) {
    let totalShelf = 0;
    targetState.products.forEach((p) => {
      p.shelfStock = 0;
    });

    targetState.furniture.forEach((f) => {
      if (f.kind === "shelf_mint" || f.kind === "fridge_double") {
        if (f.productA && f.countA > 0) {
          const p = targetState.products.get(f.productA);
          if (p) p.shelfStock += f.countA;
          totalShelf += f.countA;
        }
        if (f.productB && f.countB > 0) {
          const p = targetState.products.get(f.productB);
          if (p) p.shelfStock += f.countB;
          totalShelf += f.countB;
        }
      }
    });

    let storageUnits = 0;
    targetState.products.forEach((p) => {
      storageUnits += p.storageBoxes * p.boxCapacity;
    });
    targetState.stock = Math.max(0, totalShelf + storageUnits);
  }

  private exportFurnitureList(): PlacedFurnitureRecord[] {
    const out: PlacedFurnitureRecord[] = [];
    this.state.furniture.forEach((f) => {
      out.push({
        id: f.id,
        kind: f.kind,
        gx: f.gx,
        gz: f.gz,
        rot: f.rot,
        productA: f.productA,
        countA: f.countA,
        productB: f.productB,
        countB: f.countB,
      });
    });
    return out;
  }

  private findOpenGridCell(list: PlacedFurnitureRecord[]): { gx: number; gz: number } | null {
    for (let z = 1; z < this.state.gridSize - 2; z++) {
      for (let x = 1; x < this.state.gridSize - 1; x++) {
        if (isValidGridPlacement(list, this.state.gridSize, x, z)) {
          return { gx: x, gz: z };
        }
      }
    }
    return null;
  }

  private startShift(client: Client) {
    this.state.shopOpen = true;
    this.state.shiftActive = true;
    this.state.shiftTimeLeft = 90;
    this.state.dayClockMinutes = 540; // 9:00 AM
    this.state.customersServed = 0;
    this.state.customersLost = 0;
    this.state.shiftRevenue = 0;
    this.state.shiftCosts = 0;
    this.state.orders.clear();
    this.state.customers.clear();
    this.custMeta.clear();
    this.state.activeEventId = "";
    this.state.eventResolved = true;
    this.state.activeDisputeId = "";
    this.eventTriggeredThisShift = false;
    this.disputeTriggeredThisShift = false;
    this.hypeBeforeShift = this.state.hype;
    this.repBeforeShift = this.state.reputation;
    this.shiftEvents = [];
    this.trafficMult = 1.0;

    // Pick a trending product for the day!
    const trendProd = MARKET_PRODUCTS[Math.floor(Math.random() * MARKET_PRODUCTS.length)];
    this.state.trendingProductId = trendProd.id;
    this.state.products.forEach((p) => {
      p.isTrending = p.id === trendProd.id;
    });

    this.pushLog(`🚀 المحل مفتوح! الشيفت #${this.state.shiftNumber} · ترند اليوم: ${trendProd.emoji} ${trendProd.labelAr}`);
    this.spawnCustomerAgent();
    client.send("toast", { type: "success", text: "🟢 اللوحة الآن (مفتوح)! الزباين داخلين المحل." });
  }

  private spawnCustomerAgent() {
    if (!this.state.shopOpen || this.state.customers.size >= 7) return;
    const doorX = Math.floor(this.state.gridSize / 2);
    const doorZ = this.state.gridSize - 1;

    this.orderSeq += 1;
    const id = `cust_${this.orderSeq}`;
    const c = new CustomerSimState();
    c.id = id;
    c.nameAr = CUSTOMER_NAMES[Math.floor(Math.random() * CUSTOMER_NAMES.length)];
    c.avatarEmoji = CUSTOMER_EMOJIS[Math.floor(Math.random() * CUSTOMER_EMOJIS.length)];
    c.state = "shopping";
    c.gx = doorX;
    c.gz = doorZ;
    c.maxPatience = this.state.hype > 70 ? 28 : 38;
    c.patience = c.maxPatience;
    c.isVip = Math.random() < 0.16;
    c.isShoplifter = Math.random() < 0.09;
    c.thoughtBubble = c.isShoplifter ? "👀 ..." : "🛒 بيدوّر على طلباته";

    // Build 1-3 item shopping list prioritizing trending product
    const countWanted = 1 + Math.floor(Math.random() * 3);
    const wantedIds: string[] = [];
    for (let i = 0; i < countWanted; i++) {
      const useTrend = i === 0 && this.state.trendingProductId && Math.random() < 0.45;
      const pick = useTrend
        ? MARKET_PRODUCT_MAP[this.state.trendingProductId]
        : MARKET_PRODUCTS[Math.floor(Math.random() * MARKET_PRODUCTS.length)];
      if (pick) wantedIds.push(pick.id);
    }

    const target = this.findShelfTargetForProduct(wantedIds[0]) ?? this.findCheckoutCounterPos();
    c.targetGx = target.gx;
    c.targetGz = target.gz;

    this.custMeta.set(id, {
      wantedProductIds: wantedIds,
      wantedIdx: 0,
      cart: [],
      path: [],
      pauseTicks: 1,
      counterId: "",
    });
    this.state.customers.set(id, c);
  }

  private findShelfTargetForProduct(productId: string): { gx: number; gz: number } | null {
    let fallback: { gx: number; gz: number } | null = null;
    this.state.furniture.forEach((f) => {
      if (f.kind !== "shelf_mint" && f.kind !== "fridge_double") return;
      if ((f.productA === productId && f.countA > 0) || (f.productB === productId && f.countB > 0)) {
        fallback = { gx: f.gx, gz: f.gz };
      } else if (!fallback && (f.productA === productId || f.productB === productId)) {
        fallback = { gx: f.gx, gz: f.gz };
      }
    });
    if (!fallback) {
      this.state.furniture.forEach((f) => {
        if (!fallback && (f.kind === "shelf_mint" || f.kind === "fridge_double")) {
          fallback = { gx: f.gx, gz: f.gz };
        }
      });
    }
    return fallback;
  }

  private findCheckoutCounterPos(): { id: string; gx: number; gz: number } {
    let best = { id: "furn_counter_1", gx: 2, gz: 7 };
    let bestLoad = 999;
    this.state.furniture.forEach((f) => {
      if (f.kind !== "counter_coral") return;
      let load = 0;
      this.custMeta.forEach((m) => {
        if (m.counterId === f.id) load += 1;
      });
      if (load < bestLoad) {
        bestLoad = load;
        best = { id: f.id, gx: f.gx, gz: Math.min(this.state.gridSize - 1, f.gz + 1) };
      }
    });
    return best;
  }

  private stepCustomerAI() {
    const blocked = new Set<string>();
    this.state.furniture.forEach((f) => blocked.add(`${f.gx},${f.gz}`));

    const toRemove: string[] = [];
    this.state.customers.forEach((c, id) => {
      const meta = this.custMeta.get(id);
      if (!meta) return;

      if (meta.pauseTicks > 0) {
        meta.pauseTicks -= 1;
        return;
      }

      if (c.state === "shopping") {
        const dist = Math.abs(c.gx - c.targetGx) + Math.abs(c.gz - c.targetGz);
        if (dist <= 1) {
          // Arrived at shelf! Try picking current wanted product
          const prodId = meta.wantedProductIds[meta.wantedIdx];
          const prodState = this.state.products.get(prodId);
          const prodDef = MARKET_PRODUCT_MAP[prodId];

          let picked = false;
          this.state.furniture.forEach((f) => {
            if (picked) return;
            if (f.productA === prodId && f.countA > 0) {
              f.countA -= 1;
              picked = true;
            } else if (f.productB === prodId && f.countB > 0) {
              f.countB -= 1;
              picked = true;
            }
          });

          if (picked && prodState && prodDef) {
            const sentiment = evaluatePriceSentiment(prodState.retailPrice, prodState.marketPrice);
            if (c.isShoplifter) {
              if (this.state.cameraInstalled) {
                c.thoughtBubble = "📹 الكاميرا قفشتني!";
                this.pushLog(`📹 الكاميرا وقفت السارق ${c.nameAr} عند الرف!`);
                toRemove.push(id);
                return;
              }
              c.thoughtBubble = "🕵️ هرب بالمسروقات!";
              c.state = "leaving";
              c.targetGx = Math.floor(this.state.gridSize / 2);
              c.targetGz = this.state.gridSize - 1;
              meta.pauseTicks = 2;
              return;
            }

            if (sentiment.sentiment === "overpriced" && Math.random() < 0.65) {
              c.thoughtBubble = "💸 غالي أوي!";
              this.state.reputation = clamp(this.state.reputation - 1, 0, 100);
            } else {
              if (sentiment.sentiment === "cheap") {
                c.thoughtBubble = "😍 سعر ممتاز!";
              } else {
                c.thoughtBubble = `🛍️ أخذ ${prodDef.emoji}`;
              }
              const existing = meta.cart.find((x) => x.productId === prodId);
              if (existing) existing.qty += 1;
              else {
                meta.cart.push({
                  productId: prodId,
                  labelAr: prodDef.labelAr,
                  emoji: prodDef.emoji,
                  unitPrice: prodState.retailPrice,
                  qty: 1,
                });
              }
              c.totalPrice += prodState.retailPrice;
              c.cartItemsJson = JSON.stringify(meta.cart);
            }
            this.recalculateTotalStock();
          } else {
            c.thoughtBubble = "❌ خلص من الرف!";
            this.state.reputation = clamp(this.state.reputation - 1, 0, 100);
          }

          meta.wantedIdx += 1;
          meta.pauseTicks = 2;
          if (meta.wantedIdx < meta.wantedProductIds.length) {
            const nextShelf = this.findShelfTargetForProduct(meta.wantedProductIds[meta.wantedIdx]);
            if (nextShelf) {
              c.targetGx = nextShelf.gx;
              c.targetGz = nextShelf.gz;
              meta.path = [];
              return;
            }
          }

          // Done shopping -> head to shortest checkout counter or leave if cart empty
          if (meta.cart.length === 0) {
            c.state = "leaving";
            c.targetGx = Math.floor(this.state.gridSize / 2);
            c.targetGz = this.state.gridSize - 1;
            this.state.customersLost += 1;
          } else {
            const counter = this.findCheckoutCounterPos();
            meta.counterId = counter.id;
            c.state = "queued";
            c.targetGx = counter.gx;
            c.targetGz = counter.gz;
            c.paymentMethod = Math.random() < 0.58 ? "cash" : "card";
            c.cashTendered = c.paymentMethod === "cash" ? pickCashTendered(c.totalPrice) : c.totalPrice;
            c.thoughtBubble = c.paymentMethod === "cash" ? "💵 جاهز للدفع" : "💳 فيزا عند الكاشير";
          }
          meta.path = [];
          return;
        }
      } else if (c.state === "queued") {
        const dist = Math.abs(c.gx - c.targetGx) + Math.abs(c.gz - c.targetGz);
        if (dist <= 1) {
          c.state = "checking_out";
          return;
        }
      } else if (c.state === "leaving") {
        const dist = Math.abs(c.gx - c.targetGx) + Math.abs(c.gz - c.targetGz);
        if (dist <= 1) {
          if (c.isShoplifter) {
            this.state.cash = Math.max(0, this.state.cash - 40);
            this.pushLog(`🏃 السارق ${c.nameAr} هرب ببضاعة (-40 ج.م)!`);
          }
          toRemove.push(id);
          return;
        }
      }

      // Move 1 step along A* grid path
      if (meta.path.length === 0) {
        meta.path = findGridPath(
          this.state.gridSize,
          blocked,
          { x: c.gx, z: c.gz },
          { x: c.targetGx, z: c.targetGz },
        );
      }
      const next = meta.path.shift();
      if (next) {
        c.gx = next.x;
        c.gz = next.z;
      }
    });

    for (const id of toRemove) {
      this.custMeta.delete(id);
      this.state.customers.delete(id);
    }
  }

  private tick(dt: number) {
    if (this.state.voteId && Date.now() >= this.state.voteEndsAt) {
      this.finalizeVote();
    }

    // Deliveries tick even while preparing in the morning!
    this.secondAccum += dt;
    if (this.secondAccum >= 1000) {
      this.secondAccum = 0;

      const arrived: string[] = [];
      this.state.deliveries.forEach((d, id) => {
        d.secondsLeft -= 1;
        if (d.secondsLeft <= 0) arrived.push(id);
      });
      for (const id of arrived) {
        const d = this.state.deliveries.get(id);
        if (d) {
          this.boxSeq += 1;
          const sb = new SidewalkBoxState();
          sb.id = `box_${this.boxSeq}`;
          sb.productId = d.productId;
          sb.labelAr = d.labelAr;
          sb.emoji = d.emoji;
          sb.units = d.units;
          sb.maxUnits = d.units;
          this.state.sidewalkBoxes.set(sb.id, sb);
          this.pushLog(`🚚 وصلت كرتونة ${d.emoji} ${d.labelAr} على الرصيف بره!`);
        }
        this.state.deliveries.delete(id);
      }
      if (arrived.length > 0) this.persistGroup();
    }

    if (!this.state.shiftActive) return;

    this.spawnAccum += dt;

    // Step A* Customer AI every 250ms tick
    this.stepCustomerAI();

    // AI Cashier NPC slowly helps clear checking_out customers if hired
    if (this.state.aiCashierHired) {
      this.aiCashierAccum += dt;
      if (this.aiCashierAccum >= 6500) {
        this.aiCashierAccum = 0;
        const firstReady = Array.from(this.state.customers.values()).find((c) => c.state === "checking_out");
        if (firstReady) {
          this.state.cash += firstReady.totalPrice;
          this.state.shiftRevenue += firstReady.totalPrice;
          this.state.customersServed += 1;
          this.custMeta.delete(firstReady.id);
          this.state.customers.delete(firstReady.id);
          this.pushLog(`🤖 الكاشير الآلي خدم ${firstReady.nameAr} (+${firstReady.totalPrice} ج.م)`);
        }
      }
    }

    // Advance in-game day clock (9:00 AM -> 9:00 PM over ~90s)
    if (this.state.shopOpen) {
      this.state.dayClockMinutes = Math.min(1260, this.state.dayClockMinutes + 2);
      if (this.state.dayClockMinutes >= 1260) {
        this.state.shopOpen = false;
        this.pushLog("🕘 الساعة 9:00 مساءً — المحل أغلق أبوابه، باقي الزبائن عند الكاشير.");
      }
    }

    const district = gameStore.getDistrict();
    const plotDef = district.plots.find((p) => p.id === this.state.plotId);
    const allPlots = gameStore.getPlots();
    const neighborMod = plotDef
      ? calcNeighborModifier(
          this.state.businessType,
          plotDef.neighbors.map((nid) => ({
            businessType: allPlots[nid]?.businessType ?? "empty",
            reputation: allPlots[nid]?.reputation ?? 0,
          })),
          district.synergy,
        )
      : 1.0;

    const traffic = calcTraffic({
      baseTraffic: plotDef?.baseTraffic ?? 95,
      position: plotDef?.position ?? "mid",
      neighborModifier: neighborMod,
      reputation: this.state.reputation,
      hype: this.state.hype,
      eventMultiplier: this.trafficMult,
    });

    const spawnIntervalMs = clamp(Math.round(520000 / Math.max(40, traffic)), 2400, 6500);
    if (this.state.shopOpen && this.spawnAccum >= spawnIntervalMs) {
      this.spawnAccum = 0;
      this.spawnCustomerAgent();
    }

    // Per-second shift clock & patience tick
    if (this.secondAccum === 0) {
      this.state.shiftTimeLeft = Math.max(0, this.state.shiftTimeLeft - 1);

      const expiredCusts: string[] = [];
      this.state.customers.forEach((cust, id) => {
        if (cust.state === "queued" || cust.state === "checking_out") {
          cust.patience -= 1;
          if (cust.patience <= 0) expiredCusts.push(id);
        }
      });
      for (const id of expiredCusts) {
        this.custMeta.delete(id);
        this.state.customers.delete(id);
        this.state.customersLost += 1;
        this.pushLog("😠 زبون زهق من طابور الكاشير ومشي!");
      }

      if (!this.eventTriggeredThisShift && this.state.shiftTimeLeft <= 56) {
        this.eventTriggeredThisShift = true;
        this.triggerChaosEvent();
      }

      if (this.state.activeEventId && !this.state.eventResolved) {
        this.state.eventTimer -= 1;
        if (this.state.eventTimer <= 0) {
          const evt = CHAOS_EVENTS.find((e) => e.id === this.state.activeEventId);
          if (evt) {
            const penaltyCash =
              evt.id === "shoplifter" && this.state.cameraInstalled ? 0 : evt.failPenaltyCash;
            this.state.cash = Math.max(0, this.state.cash + penaltyCash);
            this.state.reputation = clamp(this.state.reputation + evt.failPenaltyRep, 0, 100);
            this.pushLog(`⚠️ محدش لحق الحدث (${evt.titleAr})!`);
          }
          this.state.eventResolved = true;
        }
      }

      if (!this.disputeTriggeredThisShift && this.state.shiftTimeLeft <= 30) {
        this.disputeTriggeredThisShift = true;
        const d = MANAGER_DISPUTES[Math.floor(Math.random() * MANAGER_DISPUTES.length)];
        this.state.activeDisputeId = d.id;
        this.pushLog(`⚡ خناقة موظفين: ${d.titleAr}`);
      }

      // Close out shift once 9 PM passed AND remaining customers finished (or timeLeft === 0)
      if ((!this.state.shopOpen && this.state.customers.size === 0) || this.state.shiftTimeLeft <= 0) {
        this.finishShift();
      }
    }
  }

  private triggerChaosEvent() {
    const evt = CHAOS_EVENTS[Math.floor(Math.random() * CHAOS_EVENTS.length)];
    this.state.activeEventId = evt.id;
    this.state.eventResolved = !evt.requiresAction;
    this.state.eventTimer = 14;
    this.state.hype = clamp(this.state.hype + evt.hypeDelta, 0, 200);
    this.trafficMult = evt.trafficMultiplier;
    this.shiftEvents.push(evt.titleAr);
    this.pushLog(`⚠️ حدث مفاجئ: ${evt.titleAr}`);
  }

  private finalizeVote() {
    let yes = 0;
    let no = 0;
    let managerChoice: string | null = null;
    const breakdown: Array<{ playerName: string; choiceLabelAr: string }> = [];

    this.state.votes.forEach((v) => {
      if (v.choice === "yes") yes += 1;
      else no += 1;
      if (v.role === "manager") managerChoice = v.choice;
      breakdown.push({
        playerName: v.playerName,
        choiceLabelAr: v.choice === "yes" ? "موافق 👍" : "رافض 👎",
      });
    });

    const approved = yes > no || (yes === no && managerChoice !== "no");
    const winnerLabelAr = approved ? "تمت الموافقة ✅" : "تم الرفض ❌";

    if (approved) {
      if (this.state.voteActionType === "upgrade_shop" && this.state.cash >= 900) {
        this.state.cash -= 900;
        this.state.level += 1;
        this.state.reputation = clamp(this.state.reputation + 5, 0, 100);
        const plot = gameStore.getPlots()[this.state.plotId];
        if (plot) plot.level = this.state.level;
        this.pushLog(`🏗️ التصويت نجح! المحل اترقى لمستوى ${this.state.level}`);
      } else if (this.state.voteActionType === "marketing_blitz" && this.state.cash >= 350) {
        this.state.cash -= 350;
        this.state.hype = clamp(this.state.hype + 40, 0, 200);
        this.pushLog("📣 التصويت نجح! حملة تسويق كبيرة (+40 هايب)");
      } else if (this.state.voteActionType === "hire_staff" && this.state.cash >= 500) {
        this.state.cash -= 500;
        this.state.staffCount += 1;
        this.pushLog("👥 التصويت نجح! اتعيّن موظف جديد في المحل");
      }
    } else {
      this.pushLog("❌ التصويت اترفض! شوفتوا مين صوّت لأ...");
    }

    const group = gameStore.getGroup(this.state.groupId);
    if (group) {
      group.voteHistory.unshift({
        titleAr: this.state.voteTitleAr,
        winnerLabelAr,
        breakdown,
        timestamp: Date.now(),
      });
      group.voteHistory = group.voteHistory.slice(0, 8);
    }

    this.broadcast("vote_result", {
      titleAr: this.state.voteTitleAr,
      winnerLabelAr,
      breakdown,
    });

    this.state.voteId = "";
    this.state.voteTitleAr = "";
    this.state.votes.clear();
    this.persistGroup();
  }

  private finishShift() {
    this.state.shiftActive = false;
    this.state.shopOpen = false;
    this.state.orders.clear();
    this.state.customers.clear();
    this.custMeta.clear();

    const electricityBill = 60 + this.state.gridTier * 35 + (this.state.cameraInstalled ? 20 : 0);
    const wagesCost = this.state.staffCount * 110;
    const rentCost = this.state.rentPerDay;
    const totalEndDeduction = wagesCost + rentCost + electricityBill;
    this.state.cash = Math.max(0, this.state.cash - totalEndDeduction);
    this.state.shiftCosts += totalEndDeduction;

    const cleanPenalty = this.state.emptyBoxesOnFloor * 3;
    const effectiveClean = clamp(this.state.cleanliness - cleanPenalty, 0, 100);

    const repDelta = calcReputationDelta({
      customersServed: this.state.customersServed,
      customersLost: this.state.customersLost,
      qualityScore: this.state.stockQuality,
      cleanliness: effectiveClean,
      priceMultiplier: this.state.priceMultiplier,
    });

    const hypeAfter = calcHypeAfterShift(this.state.hype);
    const repAfter = clamp(this.state.reputation + repDelta, 0, 100);
    const xpEarned = 25 + this.state.customersServed * 8;

    this.state.reputation = repAfter;
    this.state.hype = hypeAfter;
    this.state.xp += xpEarned;
    this.state.chapter = getChapterForXp(this.state.xp).level;

    const summary: ShiftSummary = {
      shiftNumber: this.state.shiftNumber,
      customersServed: this.state.customersServed,
      customersLost: this.state.customersLost,
      revenue: this.state.shiftRevenue,
      stockCost: Math.max(0, this.state.shiftCosts - totalEndDeduction),
      wagesCost: wagesCost + electricityBill,
      rentCost,
      eventDelta: 0,
      netProfit: this.state.shiftRevenue - this.state.shiftCosts,
      reputationBefore: this.repBeforeShift,
      reputationAfter: repAfter,
      hypeBefore: this.hypeBeforeShift,
      hypeAfter,
      xpEarned,
      chapterLevel: this.state.chapter,
      sabersNoteAr: SABER_QUOTES[Math.floor(Math.random() * SABER_QUOTES.length)],
      eventsTriggered: [
        ...this.shiftEvents,
        `⚡ فاتورة الكهرباء: ${electricityBill} ج.م`,
        ...(this.state.emptyBoxesOnFloor > 0 ? [`📦 كراتين على الأرض: ${this.state.emptyBoxesOnFloor}`] : []),
      ],
    };

    this.state.shiftNumber += 1;
    const group = gameStore.getGroup(this.state.groupId);
    if (group) {
      group.shiftsCompleted += 1;
    }
    this.persistGroup();

    this.broadcast("shift_summary", summary);
  }

  private persistGroup() {
    const group = gameStore.getGroup(this.state.groupId);
    if (group) {
      group.cash = this.state.cash;
      group.debt = this.state.debt;
      group.reputation = this.state.reputation;
      group.hype = this.state.hype;
      group.xp = this.state.xp;
      group.chapter = this.state.chapter;
      group.stock = this.state.stock;
      group.stockQuality = this.state.stockQuality;
      group.cleanliness = this.state.cleanliness;
      group.priceMultiplier = this.state.priceMultiplier;
      group.staffCount = this.state.staffCount;
      group.cameraInstalled = this.state.cameraInstalled;

      const sm = ensureSupermarketData(group);
      sm.gridTier = (clamp(this.state.gridTier, 1, 3) as 1 | 2 | 3);
      sm.emptyBoxesOnFloor = this.state.emptyBoxesOnFloor;
      sm.aiCashierHired = this.state.aiCashierHired;
      sm.furniture = this.exportFurnitureList();

      this.state.products.forEach((p) => {
        sm.retailPrices[p.id] = p.retailPrice;
        sm.storageBoxes[p.id] = p.storageBoxes;
      });

      const boxes: Array<{ id: string; productId: string; units: number; maxUnits: number }> = [];
      this.state.sidewalkBoxes.forEach((b) => {
        boxes.push({ id: b.id, productId: b.productId, units: b.units, maxUnits: b.maxUnits });
      });
      sm.sidewalkBoxes = boxes;

      const plot = gameStore.getPlots()[this.state.plotId];
      if (plot) {
        plot.reputation = group.reputation;
        plot.hype = group.hype;
        plot.level = this.state.level;
      }
      gameStore.updateGroupProgress(group);
    }
  }

  private pushLog(msg: string) {
    this.state.logFeed.unshift(msg);
    while (this.state.logFeed.length > 12) {
      this.state.logFeed.pop();
    }
  }
}

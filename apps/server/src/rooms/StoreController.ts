import type { Client } from "colyseus";
import {
  CATEGORY_REQUIREMENTS,
  CHAOS_EVENTS,
  DECOR_PROPS_CATALOG,
  DEFAULT_UNLOCKED_CATEGORIES,
  FLOOR_THEMES,
  HAND_TROLLEY_CAPACITY,
  HIDDEN_LEGACY_ORDER_IDS,
  MANAGER_DISPUTES,
  MARKETING_POST_PARTS,
  MARKET_PRODUCTS,
  MARKET_PRODUCT_MAP,
  PRODUCT_DEPARTMENT_MAP,
  SABER_QUOTES,
  SHOP_EXPANSIONS,
  SHOP_FURNITURE_CATALOG,
  SUPPLIERS,
  WALL_THEMES,
  buildBlockedTilesSet,
  calcAmbienceScore,
  calcDepartmentUpgradeCost,
  calcHypeAfterShift,
  calcNeighborModifier,
  calcOrderSale,
  calcPostTrendScore,
  calcRealismDecorBonuses,
  calcReputationDelta,
  calcSafePurchaseCost,
  calcShiftElectricityRates,
  calcSpecialtySectionsBoost,
  calcStarTrafficMultiplier,
  calcStoreStarRating,
  calcTraffic,
  calcWholesaleBoxCost,
  checkProductOrderAccess,
  checkProductRestockCompatibility,
  clamp,
  compactSingleFileQueue,
  createWeeklyQuestBatch,
  advanceWeeklyQuestList,
  evaluatePerishableSpoilage,
  evaluatePriceSentiment,
  evaluateShiftClosingTransition,
  findCheckoutImpulseOffer,
  findGridPath,
  getChapterForXp,
  getCheckoutQueueAnchors,
  makeQuestKey,
  rotateDailyQuests,
  MAX_UNITS_PER_FURNITURE_SLOT,
  getFurnitureFrontTile,
  getFurnitureInteractionAnchor,
  getFurnitureTierSlotCapacity,
  getFurnitureTierSlotCount,
  getFurnitureTierSpec,
  getFurnitureWorldCenter,
  getGridSizeForTier,
  getNextFurnitureTierSpec,
  getShopFloorBoundsForGrid,
  getShopLevelInfo,
  getWalkableGrid,
  isUpgradeableFurnitureKind,
  isValidGridPlacement,
  normalizeFurnitureTier,
  normalizeRotationIndex,
  pickCashTendered,
  snapShopWorldPosition,
  syncAndPickSmartQuests,
  validateFurniturePlacement,
  worldToShopGrid,
  type CashierCheckoutPayload,
  type CityStoreSummary,
  type StoreQuestContext,
  type SupermarketLotId,
} from "@mashro3/shared";
import type {
  CustomerCartItem,
  DepartmentId,
  FurnitureKind,
  LedgerEntry,
  LiveTaskRecord,
  MissingCommentRecord,
  PlacedDecorRecord,
  PlacedFurnitureRecord,
  ProductMarketInsight,
  RoleId,
  ShelfSlotRecord,
  ShiftSummary,
  WeeklyQuestRecord,
} from "@mashro3/shared/types";
import { ensureSupermarketData, gameStore, type GroupRecord } from "../store";
import { databaseService } from "../services/DatabaseService";
import { projectService } from "../services/ProjectService";
import { handleCompleteCheckout, handleScanCustomerCoupon, type CashierRoomContext } from "./CashierHandler";
import {
  CustomerSimState,
  DeliveryOrderState,
  FurnitureSlotState,
  HeldBoxState,
  ProductState,
  SidewalkBoxState,
  StoreState,
  VoteEntryState,
  type ShopPlayerState,
} from "./StoreSchemas";

const CUSTOMER_NAMES = ["كريم", "سلمى", "محمود", "ندى", "يوسف", "مريم", "طارق", "رنا", "زياد", "هاجر"];
const CUSTOMER_EMOJIS = ["🧑", "👩", "🧔", "🧕", "👨‍🎓", "👩‍💻", "🧢"];

interface InternalCustomerMeta {
  wantedProductIds: string[];
  wantedIdx: number;
  cart: CustomerCartItem[];
  path: Array<{ x: number; z: number }>;
  pauseTicks: number;
  counterId: string;
  queueOrder?: number;
  frozenByGate?: boolean;
}

export interface StoreRoomBridge {
  getPlayer: (sessionId: string) => ShopPlayerState | undefined;
  getStorePlayerCount: (storeId: string) => number;
  broadcastToStore: (storeId: string, type: string, data?: unknown) => void;
  onStoreMetricsUpdated: () => void;
}

/**
 * Isolated per-store authoritative runtime & message handler, strictly scoped
 * to a single `StoreState` inside the multi-store `ShopRoom` city server.
 */
export class StoreController {
  public readonly state: StoreState;
  private readonly bridge: StoreRoomBridge;

  private spawnAccum = 0;
  private secondAccum = 0;
  private aiCashierAccum = 0;
  private queueOrderSeq = 0;
  private electricityAccumFloat = 0;
  private eventTriggeredThisShift = false;
  private disputeTriggeredThisShift = false;
  private hypeBeforeShift = 15;
  private repBeforeShift = 25;
  private shiftEvents: string[] = [];
  private trafficMult = 1.0;
  private orderSeq = 0;
  private boxSeq = 0;
  private custMeta = new Map<string, InternalCustomerMeta>();
  public activeCashierClaims = new Map<string, string>();
  private checkoutDurations: number[] = [];
  private shiftCogs = 0;
  private shiftWholesaleSpent = 0;
  private shiftEventDelta = 0;
  private porterTimerMs = 0;
  private cleanerTimerMs = 0;
  private deptLevels: Record<string, number> = { essentials: 1 };
  private unlockedCategories: string[] = [...DEFAULT_UNLOCKED_CATEGORIES];
  private currentDay = 1;
  private claimedQuestIds: string[] = [];
  private previousDayQuestIds: string[] = [];
  private liveTasks: LiveTaskRecord[] = [];
  private completedTaskIds: string[] = [];
  private placedDecor: PlacedDecorRecord[] = [];
  private marketInsights: Record<string, ProductMarketInsight> = {};
  private missingComments: MissingCommentRecord[] = [];
  private weeklyQuests: WeeklyQuestRecord[] = createWeeklyQuestBatch(1);
  private claimedWeeklyQuestIds: string[] = [];
  private repCooldowns: Record<"stockout" | "overpriced" | "queue", number> = {
    stockout: 0,
    overpriced: 0,
    queue: 0,
  };
  private shiftStartMs = 0;
  private autoSaveAccum = 0;

  constructor(state: StoreState, bridge: StoreRoomBridge) {
    this.state = state;
    this.bridge = bridge;
    this.state.meta.weeklyQuestsJson = JSON.stringify(this.weeklyQuests);
  }

  public initFromGroupAndPlot(
    group: GroupRecord,
    plot?: ReturnType<typeof gameStore.getPlots>[string],
    overrideShopName?: string,
  ): void {
    this.syncFromGroupAndPlot(this.state, group, plot, overrideShopName);
  }

  public toCityStoreSummary(): CityStoreSummary {
    let totalStock = 0;
    let priceRatioSum = 0;
    let pricedCount = 0;
    this.state.products.forEach((p) => {
      totalStock += p.shelfStock;
      if (p.shelfStock > 0 && p.marketPrice > 0) {
        priceRatioSum += p.retailPrice / p.marketPrice;
        pricedCount += 1;
      }
    });
    const avgPriceRatio = pricedCount > 0 ? Number((priceRatioSum / pricedCount).toFixed(2)) : 1.0;
    return {
      storeId: this.state.storeId,
      lotId: this.state.lotId as SupermarketLotId,
      projectId: this.state.projectId,
      groupId: this.state.groupId,
      shopName: this.state.shopName || this.state.groupName || "سوبر ماركت",
      ownerId: this.state.meta.ownerId || "",
      ownerName: this.state.meta.ownerName || "شريك",
      teamTag: this.state.meta.teamTag || "أ",
      cash: Math.round(this.state.cash),
      shiftRevenue: Math.round(this.state.shiftRevenue),
      starRating: Number((this.state.meta.starRating || 3.2).toFixed(1)),
      shopLevel: Math.max(1, Math.round(this.state.level || 1)),
      gridTier: Math.max(1, Math.round(this.state.gridTier || 1)),
      gridSize: Math.max(10, Math.round(this.state.gridSize || 10)),
      shopXP: Math.round(this.state.xp || 0),
      customersServed: Math.round(this.state.customersServed || 0),
      shopOpen: Boolean(this.state.shopOpen),
      hype: Math.round(this.state.hype || 0),
      totalStock,
      avgPriceRatio,
      playerCount: this.bridge.getStorePlayerCount(this.state.storeId),
    };
  }

  public dropHeldBoxForSession(sessionId: string): void {
    this.activeCashierClaims.delete(sessionId);
    const held = this.state.heldBoxes.get(sessionId);
    if (!held) return;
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
    this.state.heldBoxes.delete(sessionId);
    this.persistGroup();
  }

  /**
   * Handles all store-scoped player messages. Returns `true` if the message
   * belonged to a store action.
   */
  public handleMessage(type: string, client: Client, rawMsg: unknown): boolean {
    const msg = (rawMsg && typeof rawMsg === "object" ? rawMsg : {}) as Record<string, unknown>;

    switch (type) {
      case "toggle_open": {
        if (!this.state.shopOpen && !this.state.isClosing) {
          this.startShift(client);
        } else {
          this.state.shopOpen = false;
          if (this.state.customers.size > 0) {
            this.state.isClosing = true;
            this.refreshStoreRatingAndPower();
            this.bridge.broadcastToStore(this.state.storeId, "shift_closing", {
              customersRemaining: this.state.customers.size,
            });
            this.pushLog("⏰ تم قلب اللوحة إلى (مغلق) — سيتم إنهاء اليوم بعد حساب الزبائن بالداخل.");
            client.send("toast", {
              type: "info",
              text: `⏰ جاري إغلاق المحل — خلّص ${this.state.customers.size} زباين بالداخل لإغلاق اليوم.`,
            });
          } else {
            this.state.isClosing = false;
            this.refreshStoreRatingAndPower();
            this.pushLog("🔒 تم إغلاق المحل.");
            if (this.state.orders.size === 0 && this.state.shiftActive) {
              this.finishShift();
            }
          }
          this.bridge.onStoreMetricsUpdated();
        }
        return true;
      }

      case "toggle_non_essential_power": {
        this.state.meta.nonEssentialPowerOn = !this.state.meta.nonEssentialPowerOn;
        this.refreshStoreRatingAndPower();
        const label = this.state.meta.nonEssentialPowerOn
          ? "💡 تم تشغيل الإضاءة والتكييف!"
          : "🔋 تم إطفاء الإضاءة والتكييف غير الأساسي لتوفير الكهرباء!";
        this.pushLog(label);
        client.send("toast", { type: "info", text: label });
        this.persistGroup();
        return true;
      }

      case "pay_electricity_bill": {
        const due = Math.round(
          this.state.meta.unpaidElectricityBill > 0
            ? this.state.meta.unpaidElectricityBill
            : this.state.meta.currentElectricityBill,
        );
        if (due <= 0) {
          client.send("toast", { type: "info", text: "⚡ لا توجد فواتير كهرباء متأخرة حالياً ✅" });
          return true;
        }
        if (this.state.cash < due) {
          client.send("toast", { type: "error", text: `💸 الكاش لا يكفي لسداد الكهرباء (${due} ج.م)!` });
          return true;
        }
        this.state.cash -= due;
        this.state.shiftCosts += due;
        if (this.state.meta.unpaidElectricityBill > 0) {
          this.state.meta.unpaidElectricityBill = 0;
        } else {
          this.electricityAccumFloat = 0;
          this.state.meta.currentElectricityBill = 0;
        }
        this.state.meta.electricityGraceWarning = false;
        this.state.meta.electricityCutOff = false;
        this.recordLedger("expense", "electricity", "سداد فاتورة كهرباء متأخرة ⚡", due);
        this.refreshStoreRatingAndPower();
        this.pushLog(`⚡ تم سداد فاتورة الكهرباء (${due} ج.م) وعودة الطاقة بالكامل!`);
        client.send("toast", { type: "success", text: `⚡ تم سداد ${due} ج.م وعودة الإضاءة والتبريد!` });
        this.persistGroup();
        return true;
      }

      case "start_shift": {
        if (!this.state.shiftActive) this.startShift(client);
        return true;
      }

      case "end_shift_early": {
        if (this.state.shiftActive) this.finishShift();
        return true;
      }

      case "pc_place_order": {
        if ((this.state.meta.orderBanShiftsLeft || 0) > 0) {
          client.send("toast", {
            type: "error",
            text: `🚫 محلك محظور من طلب البضاعة لمدة ${this.state.meta.orderBanShiftsLeft} شيفت بسبب السرقة المتكررة!`,
          });
          return true;
        }
        const items = Array.isArray(msg.items)
          ? (msg.items as Array<{ productId: string; boxes: number }>)
          : [];
        if (items.length === 0) return true;
        let totalCost = 0;
        const validLines: Array<{ productId: string; boxes: number }> = [];
        const furnitureList = this.exportFurnitureList();
        for (const line of items) {
          const prod = MARKET_PRODUCT_MAP[line.productId];
          const boxes = Math.round(clamp(Number(line.boxes) || 0, 0, 10));
          if (!prod || boxes <= 0) continue;
          const access = checkProductOrderAccess(prod.id, this.unlockedCategories, furnitureList);
          if (!access.allowed) {
            client.send("toast", {
              type: "error",
              text: access.messageAr || `🔒 المنتج "${prod.labelAr}" مقفول حالياً!`,
            });
            return true;
          }
          const dLvl = Math.max(1, this.deptLevels[prod.department] || 1);
          totalCost += calcWholesaleBoxCost(prod.id, boxes, dLvl);
          validLines.push({ productId: prod.id, boxes });
        }
        if (validLines.length === 0 || totalCost <= 0) return true;
        if (this.state.cash < totalCost) {
          client.send("toast", { type: "error", text: `الكاش مش كفاية! إجمالي الفاتورة ${totalCost} ج.م` });
          return true;
        }
        this.state.cash -= totalCost;
        this.state.shiftCosts += totalCost;
        this.shiftWholesaleSpent += totalCost;
        this.recordLedger("expense", "wholesale", `طلب بضاعة (${validLines.length} أصناف)`, totalCost);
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
            const eta = 12 + b * 2;
            d.secondsLeft = eta;
            d.totalSeconds = eta;
            this.state.deliveries.set(d.id, d);
          }
        }
        const orderedBoxesCount = validLines.reduce((s, l) => s + l.boxes, 0);
        const maxEta = 12 + Math.max(0, orderedBoxesCount - 1) * 2;
        this.pushLog(`🖥️ طلبية جملة (${validLines.length} أصناف) بـ ${totalCost} ج.م — التوصيل خلال ${maxEta}ث!`);
        client.send("toast", { type: "success", text: "🚚 تم تأكيد الطلبية! عربية التوصيل في الطريق." });
        this.bridge.broadcastToStore(this.state.storeId, "delivery_dispatched", {
          lotId: this.state.lotId,
          boxCount: orderedBoxesCount,
          totalSeconds: maxEta,
        });
        this.grantShopXp(5);
        this.markOnboardingStep("order");
        this.advanceLiveTasks("order_boxes", orderedBoxesCount);
        this.advanceWeeklyQuests("order_boxes", orderedBoxesCount);
        this.persistGroup(true);
        return true;
      }

      case "toggle_hand_trolley": {
        const p = this.bridge.getPlayer(client.sessionId);
        if (!p) return true;
        if (p.holdingTrolley) {
          if (this.state.heldBoxes.has(client.sessionId)) {
            client.send("toast", { type: "error", text: "فضّي الكراتين الأول قبل ما تركن الترولي!" });
            return true;
          }
          p.holdingTrolley = false;
          client.send("toast", { type: "info", text: "🛒 تم ركن الترولي في غرفة المخزن." });
          return true;
        }
        p.holdingTrolley = true;
        client.send("toast", {
          type: "success",
          text: `🛒 شيلت ترولي المخزن — تقدر تشيل لحد ${HAND_TROLLEY_CAPACITY} كراتين بسرعة كاملة!`,
        });
        this.pushLog("🛒 تم استخدام ترولي المخزن لحمل حتى 3 كراتين.");
        return true;
      }

      case "pickup_sidewalk_box": {
        const player = this.bridge.getPlayer(client.sessionId);
        const existingHeld = this.state.heldBoxes.get(client.sessionId);
        const targetId = String(msg.boxId || "") || Array.from(this.state.sidewalkBoxes.keys())[0];
        if (!targetId) return true;
        const box = this.state.sidewalkBoxes.get(targetId);
        if (!box) return true;

        if (existingHeld) {
          if (!player?.holdingTrolley) {
            client.send("toast", { type: "error", text: "إيدك مشغولة بكرتونة! رصّها أو خُد الترولي من المخزن لحمل 3 كراتين." });
            return true;
          }
          const extras = this.parseExtraBoxes(existingHeld);
          if (1 + extras.length >= HAND_TROLLEY_CAPACITY) {
            client.send("toast", { type: "error", text: `الترولي ممتلئ (${HAND_TROLLEY_CAPACITY}/${HAND_TROLLEY_CAPACITY} كراتين)!` });
            return true;
          }
          extras.push({
            productId: box.productId,
            labelAr: box.labelAr,
            emoji: box.emoji,
            units: box.units,
            maxUnits: box.maxUnits,
          });
          this.saveExtraBoxes(existingHeld, extras);
          this.state.sidewalkBoxes.delete(targetId);
          this.markOnboardingStep("pickup");
          client.send("toast", { type: "success", text: `🛒 أضيفت للترولي (${existingHeld.boxCount}/${HAND_TROLLEY_CAPACITY})` });
          this.persistGroup();
          return true;
        }

        const held = new HeldBoxState();
        held.sessionId = client.sessionId;
        held.productId = box.productId;
        held.labelAr = box.labelAr;
        held.emoji = box.emoji;
        held.units = box.units;
        held.maxUnits = box.maxUnits;
        held.boxCount = 1;
        held.extraBoxesJson = "[]";
        this.state.heldBoxes.set(client.sessionId, held);
        this.state.sidewalkBoxes.delete(targetId);
        this.markOnboardingStep("pickup");
        this.persistGroup();
        return true;
      }

      case "stock_shelf_slot": {
        const held = this.state.heldBoxes.get(client.sessionId);
        if (!held || held.units <= 0) {
          client.send("toast", {
            type: "error",
            text: held ? "الكرتونة فاضية! ارميها في صندوق الزبالة 🗑️" : "احمل كرتونة بضاعة الأول من الرصيف أو المخزن!",
          });
          return true;
        }
        const prod = MARKET_PRODUCT_MAP[held.productId];
        if (!prod) return true;
        const furnitureId = String(msg.furnitureId || "");

        if (furnitureId === "__backroom__") {
          const pState = this.state.products.get(prod.id);
          if (pState) pState.storageBoxes += 1;
          this.advanceNextBoxOrClear(client.sessionId, held);
          this.pushLog(`📦 تم تخزين كرتونة ${prod.labelAr} في غرفة المخزن.`);
          this.recalculateTotalStock();
          this.persistGroup();
          return true;
        }

        const furn = this.state.furniture.get(furnitureId);
        if (!furn) return true;

        if (furn.kind === "storage_rack") {
          const pState = this.state.products.get(prod.id);
          if (pState) pState.storageBoxes += 1;
          this.advanceNextBoxOrClear(client.sessionId, held);
          this.pushLog(`📦 تم تخزين كرتونة ${prod.labelAr} في غرفة المخزن.`);
          this.recalculateTotalStock();
          this.persistGroup();
          return true;
        }

        if (furn.kind === "counter_coral") return true;

        const compat = checkProductRestockCompatibility(held.productId, furn.kind, prod.labelAr);
        if (!compat.allowed) {
          client.send("toast", {
            type: "error",
            text: compat.reasonAr || `❌ لا يمكن وضع ${prod.labelAr} هنا!`,
          });
          return true;
        }

        const slots = this.getFurnitureSlots(furn);
        const slotIdx = clamp(Math.round(Number(msg.slotIndex) || 0), 0, slots.length - 1);
        const curSlot = slots[slotIdx];
        if (curSlot.productId && curSlot.productId !== prod.id && curSlot.count > 0) {
          client.send("toast", { type: "error", text: "الخانة دي عليها صنف تاني! اختار خانة فاضية أو نفس الصنف." });
          return true;
        }
        const free = Math.max(0, (curSlot.maxCount || furn.maxPerSlot) - curSlot.count);
        if (free <= 0) {
          client.send("toast", { type: "info", text: "الخانة مليانة على آخرها! ✅" });
          return true;
        }
        const want = msg.amount ? clamp(Math.round(Number(msg.amount)), 1, held.units) : held.units;
        const placed = Math.min(free, want);
        curSlot.productId = prod.id;
        curSlot.count += placed;
        this.saveFurnitureSlots(furn, slots);
        held.units -= placed;

        this.recalculateTotalStock();
        this.grantShopXp(5);
        this.markOnboardingStep("stock");
        this.advanceLiveTasks("stock_items", placed);
        this.advanceWeeklyQuests("restock_units", placed);
        if (curSlot.count >= (curSlot.maxCount || furn.maxPerSlot)) {
          this.advanceLiveTasks("stock_full_shelf", 1);
        }
        this.pushLog(`🛒 تم رصّ +${placed} ${prod.labelAr} على الرف`);
        if (held.units <= 0) {
          const switched = this.promoteNextTrolleyBox(held);
          if (switched) {
            client.send("toast", { type: "info", text: `🛒 التالي على الترولي: ${held.emoji} ${held.labelAr} (${held.boxCount}/${HAND_TROLLEY_CAPACITY})` });
          } else {
            client.send("toast", { type: "info", text: "📦 الكرتونة فضيت! ارميها في صندوق الزبالة بره 🗑️" });
          }
        }
        this.persistGroup();
        return true;
      }

      case "take_from_shelf_slot": {
        const furn = this.state.furniture.get(String(msg.furnitureId || ""));
        if (!furn || furn.kind === "storage_rack" || furn.kind === "counter_coral") return true;
        const slots = this.getFurnitureSlots(furn);
        const slotIdx = clamp(Math.round(Number(msg.slotIndex) || 0), 0, slots.length - 1);
        const slot = slots[slotIdx];
        if (!slot || !slot.productId || slot.count <= 0) return true;
        const prod = MARKET_PRODUCT_MAP[slot.productId];
        if (!prod) return true;

        let held = this.state.heldBoxes.get(client.sessionId);
        if (held) {
          if (held.productId !== slot.productId && held.units > 0) {
            client.send("toast", { type: "error", text: "في إيدك كرتونة صنف تاني!" });
            return true;
          }
          if (held.units >= held.maxUnits) {
            client.send("toast", { type: "info", text: "الكرتونة اللي في إيدك مليانة!" });
            return true;
          }
          held.productId = prod.id;
          held.labelAr = prod.labelAr;
          held.emoji = prod.emoji;
          held.maxUnits = prod.boxCapacity;
          held.units += 1;
        } else {
          held = new HeldBoxState();
          held.sessionId = client.sessionId;
          held.productId = prod.id;
          held.labelAr = prod.labelAr;
          held.emoji = prod.emoji;
          held.units = 1;
          held.maxUnits = prod.boxCapacity;
          this.state.heldBoxes.set(client.sessionId, held);
        }
        slot.count -= 1;
        if (slot.count <= 0) {
          slot.count = 0;
          slot.productId = "";
        }
        this.saveFurnitureSlots(furn, slots);
        this.recalculateTotalStock();
        this.persistGroup();
        return true;
      }

      case "take_box_from_rack": {
        const player = this.bridge.getPlayer(client.sessionId);
        const existingHeld = this.state.heldBoxes.get(client.sessionId);
        const prodId = String(msg.productId || "");
        const pState = this.state.products.get(prodId);
        const prod = MARKET_PRODUCT_MAP[prodId];
        if (!pState || !prod || pState.storageBoxes <= 0) return true;

        if (existingHeld) {
          if (!player?.holdingTrolley) {
            client.send("toast", { type: "error", text: "إيدك مشغولة بكرتونة بالفعل!" });
            return true;
          }
          const extras = this.parseExtraBoxes(existingHeld);
          if (1 + extras.length >= HAND_TROLLEY_CAPACITY) {
            client.send("toast", { type: "error", text: `الترولي ممتلئ (${HAND_TROLLEY_CAPACITY}/${HAND_TROLLEY_CAPACITY} كراتين)!` });
            return true;
          }
          pState.storageBoxes -= 1;
          extras.push({
            productId: prod.id,
            labelAr: prod.labelAr,
            emoji: prod.emoji,
            units: prod.boxCapacity,
            maxUnits: prod.boxCapacity,
          });
          this.saveExtraBoxes(existingHeld, extras);
          this.markOnboardingStep("pickup");
          this.recalculateTotalStock();
          this.persistGroup();
          return true;
        }
        pState.storageBoxes -= 1;
        const held = new HeldBoxState();
        held.sessionId = client.sessionId;
        held.productId = prod.id;
        held.labelAr = prod.labelAr;
        held.emoji = prod.emoji;
        held.units = prod.boxCapacity;
        held.maxUnits = prod.boxCapacity;
        held.boxCount = 1;
        held.extraBoxesJson = "[]";
        this.state.heldBoxes.set(client.sessionId, held);
        this.markOnboardingStep("pickup");
        this.recalculateTotalStock();
        this.persistGroup();
        return true;
      }

      case "throw_box":
      case "dispose_empty_box": {
        const held = this.state.heldBoxes.get(client.sessionId);
        const boxId = String(msg.boxId || "");
        const method = type === "throw_box" ? "dumpster" : String(msg.method || "dumpster");

        if (!held) {
          if (boxId && this.state.sidewalkBoxes.has(boxId)) {
            this.state.sidewalkBoxes.delete(boxId);
            this.recalculateTotalStock();
            this.pushLog("🗑️ تم رمي الكرتونة في صندوق الزبالة");
            client.send("toast", { type: "success", text: "🗑️ تم رمي الكرتونة في الصندوق!" });
            this.persistGroup();
          } else {
            client.send("toast", { type: "info", text: "📦 احمل كرتونة فاضية أو غير مرغوبة أولاً لرميها!" });
          }
          return true;
        }

        const wasEmpty = held.units <= 0;
        this.advanceNextBoxOrClear(client.sessionId, held);
        this.recalculateTotalStock();
        if (method === "dumpster") {
          if (wasEmpty) {
            this.state.cleanliness = clamp(this.state.cleanliness + 2, 0, 100);
            this.grantShopXp(5);
            this.advanceLiveTasks("trash_boxes", 1);
            this.pushLog("🗑️ تم التخلص من الكرتونة الفاضية في الصندوق (+نظافة +5 XP)");
            client.send("toast", { type: "success", text: "🗑️ تم رمي الكرتونة (+2 نظافة • +5 XP)" });
          } else {
            this.pushLog("🗑️ تم التخلص من كرتونة غير مرغوبة في الصندوق");
            client.send("toast", { type: "info", text: "🗑️ تم التخلص من الكرتونة في الصندوق!" });
          }
        } else {
          this.state.meta.emptyBoxesOnFloor += 1;
          this.state.cleanliness = clamp(this.state.cleanliness - 5, 0, 100);
          this.pushLog("⚠️ اترمت كرتونة فاضية على الأرض (-نظافة)!");
        }
        this.persistGroup();
        return true;
      }

      case "set_product_price": {
        const pState = this.state.products.get(String(msg.productId || ""));
        if (!pState) return true;
        const newPrice = Math.round(clamp(Number(msg.price) || pState.marketPrice, 2, pState.marketPrice * 2.5));
        pState.retailPrice = newPrice;
        const sent = evaluatePriceSentiment(newPrice, pState.marketPrice);
        const tag = sent.sentiment === "cheap" ? "عرض مغري 💚" : sent.sentiment === "fair" ? "سعر عادل 🟡" : "غالي 🔴";
        this.grantShopXp(4);
        this.advanceLiveTasks("update_prices", 1);
        this.pushLog(`🏷️ تسعير ${pState.labelAr}: ${newPrice} ج.م (${tag})`);
        client.send("toast", { type: "success", text: `تم تحديث سعر ${pState.labelAr} إلى ${newPrice} ج.م` });
        this.persistGroup();
        return true;
      }

      case "claim_cashier_customer": {
        const cid = String(msg.customerId || "");
        if (cid) this.activeCashierClaims.set(client.sessionId, cid);
        else this.activeCashierClaims.delete(client.sessionId);
        return true;
      }

      case "scan_customer_coupon": {
        handleScanCustomerCoupon(this.buildCashierCtx(), client, { customerId: String(msg.customerId || "") });
        return true;
      }

      case "complete_checkout": {
        handleCompleteCheckout(this.buildCashierCtx(), client, msg as unknown as CashierCheckoutPayload);
        return true;
      }

      case "catch_shoplifter": {
        const cid = String(msg.customerId || "");
        const cust = this.state.customers.get(cid);
        if (!cust || !cust.isShoplifter) return true;
        this.custMeta.delete(cid);
        this.state.customers.delete(cid);
        this.compactCounterQueues();
        this.state.cash += 35;
        this.state.reputation = clamp(this.state.reputation + 2, 0, 100);
        this.pushLog(`🚨 بطل! مسكت الحرامي ${cust.nameAr} واسترديت البضاعة (+35 ج.م)`);
        client.send("toast", { type: "success", text: "🚨 تم القبض على السارق! (+2 سمعة)" });
        this.persistGroup();
        return true;
      }

      case "unlock_category": {
        const catId = String(msg.categoryId || "");
        const req = CATEGORY_REQUIREMENTS[catId];
        if (!req) return true;
        if (this.unlockedCategories.includes(req.id)) {
          client.send("toast", { type: "info", text: `رخصة ${req.nameAr} مفعّلة بالفعل ✅` });
          return true;
        }
        if (this.state.level < req.minShopLevel) {
          client.send("toast", {
            type: "error",
            text: `🔒 يتطلب مستوى محل ${req.minShopLevel} لترخيص ${req.nameAr}!`,
          });
          return true;
        }
        if (this.state.cash < req.unlockCost) {
          client.send("toast", {
            type: "error",
            text: `💸 محتاج ${req.unlockCost} ج.م لشراء ترخيص ${req.nameAr}!`,
          });
          return true;
        }
        this.state.cash -= req.unlockCost;
        this.unlockedCategories.push(req.id);
        this.state.meta.unlockedCategoriesJson = JSON.stringify(this.unlockedCategories);
        if (req.id === "deli_cheese" && (this.deptLevels["dairy"] || 0) < 1) {
          this.deptLevels["dairy"] = 1;
          this.state.meta.departmentsJson = JSON.stringify(this.deptLevels);
        }
        this.state.reputation = clamp(this.state.reputation + 2, 0, 100);
        this.recordLedger("expense", "furniture", `ترخيص ${req.nameAr}`, req.unlockCost);
        this.grantShopXp(20);
        this.advanceLiveTasks("unlock_dept", 1);
        this.pushLog(`🔓 تم فتح ترخيص ${req.nameAr} (-${req.unlockCost} ج.م)`);
        client.send("toast", {
          type: "success",
          text: `🔓 تم فتح رخصة ${req.nameAr}! تأكد من تركيب ${req.furnitureNameAr} لبدء الطلب.`,
        });
        this.persistGroup(true);
        return true;
      }

      case "unlock_department": {
        const dept = PRODUCT_DEPARTMENT_MAP[msg.departmentId as DepartmentId];
        if (!dept) return true;
        if ((this.deptLevels[dept.id] || 0) >= 1) {
          client.send("toast", { type: "info", text: `قسم ${dept.titleAr} مفتوح بالفعل ✅` });
          return true;
        }
        if (this.state.level < dept.requiredLevel) {
          client.send("toast", { type: "error", text: `محتاج مستوى محل ${dept.requiredLevel} لفتح قسم ${dept.titleAr}!` });
          return true;
        }
        if (this.state.cash < dept.unlockCost) {
          client.send("toast", { type: "error", text: `محتاج ${dept.unlockCost} ج.م لشراء رخصة ${dept.titleAr}!` });
          return true;
        }
        this.state.cash -= dept.unlockCost;
        this.deptLevels[dept.id] = 1;
        this.state.meta.departmentsJson = JSON.stringify(this.deptLevels);
        if (dept.id === "dairy" && !this.unlockedCategories.includes("deli_cheese")) {
          this.unlockedCategories.push("deli_cheese");
          this.state.meta.unlockedCategoriesJson = JSON.stringify(this.unlockedCategories);
        }
        this.state.reputation = clamp(this.state.reputation + 2, 0, 100);
        this.recordLedger("expense", "furniture", `ترخيص قسم ${dept.titleAr}`, dept.unlockCost);
        this.grantShopXp(15);
        this.advanceLiveTasks("unlock_dept", 1);
        this.pushLog(`${dept.emoji} مبروك! تم فتح قسم ${dept.titleAr} في الماركت (-${dept.unlockCost} ج.م)`);
        client.send("toast", { type: "success", text: `🔓 تم فتح قسم ${dept.titleAr}! تقدر تطلب منتجاته دلوقتي.` });
        this.persistGroup();
        return true;
      }

      case "upgrade_department": {
        const dept = PRODUCT_DEPARTMENT_MAP[msg.departmentId as DepartmentId];
        if (!dept) return true;
        const curLvl = this.deptLevels[dept.id] || 0;
        if (curLvl <= 0) {
          client.send("toast", { type: "error", text: `افتح رخصة قسم ${dept.titleAr} الأول!` });
          return true;
        }
        if (curLvl >= dept.maxUpgradeLevel) {
          client.send("toast", { type: "info", text: `قسم ${dept.titleAr} واصل لأعلى تطوير (${curLvl}/${dept.maxUpgradeLevel}) 🏆` });
          return true;
        }
        const cost = calcDepartmentUpgradeCost(dept, curLvl);
        if (this.state.cash < cost) {
          client.send("toast", { type: "error", text: `التطوير بـ ${cost} ج.م!` });
          return true;
        }
        this.state.cash -= cost;
        this.deptLevels[dept.id] = curLvl + 1;
        this.state.meta.departmentsJson = JSON.stringify(this.deptLevels);
        this.state.hype = clamp(this.state.hype + 4, 0, 200);
        this.recordLedger("expense", "furniture", `تطوير قسم ${dept.titleAr} (Lv.${curLvl + 1})`, cost);
        this.pushLog(`⬆️ تطوير قسم ${dept.titleAr} لمستوى ${curLvl + 1} (خصم جملة إضافي!)`);
        client.send("toast", { type: "success", text: `⬆️ تم تطوير قسم ${dept.titleAr} للمستوى ${curLvl + 1}!` });
        this.persistGroup();
        return true;
      }

      case "claim_weekly_quest": {
        const questId = String(msg.questId || "").trim();
        if (!questId) return true;
        const idx = this.weeklyQuests.findIndex((q) => q.id === questId);
        if (idx < 0) return true;
        const quest = this.weeklyQuests[idx];
        if (quest.claimed || this.claimedWeeklyQuestIds.includes(quest.id)) {
          client.send("toast", { type: "info", text: "تم استلام جائزة المهمة الأسبوعية بالفعل ✅" });
          return true;
        }
        if (quest.progress < quest.target) {
          client.send("toast", {
            type: "info",
            text: `كمّل المهمة الأسبوعية الأول (${quest.progress}/${quest.target})!`,
          });
          return true;
        }
        quest.claimed = true;
        this.claimedWeeklyQuestIds.push(quest.id);
        this.state.cash += quest.rewardCash;
        this.recordLedger("income", "sales", `مكافأة مهمة أسبوعية: ${quest.titleAr}`, quest.rewardCash);
        this.grantShopXp(100);
        this.state.meta.weeklyQuestsJson = JSON.stringify(this.weeklyQuests);
        this.state.meta.claimedWeeklyQuestIdsJson = JSON.stringify(this.claimedWeeklyQuestIds);
        this.pushLog(`🏆 تم استلام مكافأة الأسبوع "${quest.titleAr}": +${quest.rewardCash} ج.م و +100 XP!`);
        client.send("toast", {
          type: "success",
          text: `🏆 مكافأة أسبوعية: +${quest.rewardCash} ج.م و +100 XP!`,
        });
        this.persistGroup(true);
        return true;
      }

      case "claim_live_task": {
        const idx = this.liveTasks.findIndex((t) => t.id === msg.taskId);
        if (idx < 0) return true;
        const task = this.liveTasks[idx];
        const taskDay = task.dayNumber ?? this.currentDay;
        const questKey = makeQuestKey(taskDay, task.milestoneId || task.id);
        // Atomic Server-Authoritative Single-Claim Guard
        if (task.claimed || this.claimedQuestIds.includes(questKey)) {
          return true;
        }
        if (!task.completed) {
          client.send("toast", { type: "info", text: `كمّل المهمة الأول (${task.progress}/${task.target})!` });
          return true;
        }
        this.settleLiveTask(task, false);
        client.send("toast", { type: "success", text: `🎁 +${task.rewardCash} ج.م و +${task.rewardXp} XP!` });
        this.persistGroup(true);
        return true;
      }

      case "rename_shop": {
        const clean = String(msg.name || "").trim().slice(0, 28);
        if (clean.length < 2) {
          client.send("toast", { type: "error", text: "اسم المحل لازم يكون حرفين على الأقل!" });
          return true;
        }
        this.state.shopName = clean;
        this.state.groupName = clean;
        const grp = gameStore.getGroup(this.state.groupId);
        if (grp) grp.name = clean;
        const plot = gameStore.getPlots()[this.state.plotId];
        if (plot) plot.shopName = clean;
        this.pushLog(`🪧 تم تغيير اسم اليافطة إلى «${clean}»`);
        client.send("toast", { type: "success", text: `🪧 تم تحديث يافطة المحل: ${clean}` });
        this.persistGroup();
        return true;
      }

      case "buy_furniture": {
        const kind = String(msg.kind || "");
        const item = SHOP_FURNITURE_CATALOG.find((x) => x.id === kind);
        if (!item) return true;
        if (item.requiredLevel && this.state.level < item.requiredLevel) {
          client.send("toast", { type: "error", text: `🔒 ${item.titleAr} بيفتح عند مستوى محل ${item.requiredLevel}!` });
          return true;
        }
        if (kind === "anti_theft_gates") {
          if (this.state.meta.antiTheftGatesInstalled) return true;
          if (this.state.cash < item.cost) {
            client.send("toast", { type: "error", text: `محتاج ${item.cost} ج.م لبوابات السكيورتي!` });
            return true;
          }
          this.state.cash -= item.cost;
          this.state.meta.antiTheftGatesInstalled = true;
          this.grantShopXp(15);
          this.advanceLiveTasks("hire_helper", 1);
          this.recordLedger("expense", "furniture", "تركيب بوابات سكيورتي للمدخل", item.cost);
          this.pushLog("🚨 تم تركيب بوابات السكيورتي عند باب المحل لمنع الحرامية!");
          client.send("toast", { type: "success", text: "🚨 تم تركيب بوابات الأمان بالمدخل!" });
          this.persistGroup();
          return true;
        }
        if (kind === "ac_unit") {
          if (this.state.meta.acUnitInstalled) return true;
          if (this.state.cash < item.cost) {
            client.send("toast", { type: "error", text: `محتاج ${item.cost} ج.م للتكييف!` });
            return true;
          }
          this.state.cash -= item.cost;
          this.state.meta.acUnitInstalled = true;
          this.state.meta.ambienceScore = clamp(this.state.meta.ambienceScore + 10, 0, 100);
          this.grantShopXp(15);
          this.advanceLiveTasks("hire_helper", 1);
          this.advanceLiveTasks("rep_ambience_45", this.state.reputation + this.state.meta.ambienceScore, true);
          this.recordLedger("expense", "furniture", "تركيب تكييف المحل", item.cost);
          this.pushLog("❄️ تم تركيب التكييف! صبر الزبائن في الكاشير أبطأ بنسبة 25%!");
          client.send("toast", { type: "success", text: "❄️ تم تركيب التكييف بنجاح!" });
          this.persistGroup();
          return true;
        }
        if (kind === "warehouse_porter") {
          if (this.state.meta.warehousePorterHired) return true;
          if (this.state.cash < item.cost) {
            client.send("toast", { type: "error", text: `محتاج ${item.cost} ج.م لتعيين موظف المخزن!` });
            return true;
          }
          this.state.cash -= item.cost;
          this.state.meta.warehousePorterHired = true;
          this.state.meta.porterStatus = "idle";
          this.state.meta.porterProductId = "";
          this.grantShopXp(15);
          this.advanceLiveTasks("hire_helper", 1);
          this.recordLedger("expense", "wages", "تعيين موظف المخزن والنقل", item.cost);
          this.pushLog("👷 تم تعيين موظف المخزن! هينقل أي كراتين من الرصيف للمخزن أوتوماتيك (مرتب أسبوعي 350 ج.م).");
          client.send("toast", { type: "success", text: "👷 تم تعيين شيّال المخزن بنجاح!" });
          this.persistGroup();
          return true;
        }
        if (kind === "store_cleaner") {
          if (this.state.meta.storeCleanerHired) return true;
          if (this.state.cash < item.cost) {
            client.send("toast", { type: "error", text: `محتاج ${item.cost} ج.م لتعيين عامل النظافة!` });
            return true;
          }
          this.state.cash -= item.cost;
          this.state.meta.storeCleanerHired = true;
          this.state.meta.cleanerStatus = "idle";
          this.grantShopXp(15);
          this.advanceLiveTasks("hire_helper", 1);
          this.recordLedger("expense", "wages", "تعيين عامل نظافة المحل", item.cost);
          this.pushLog("🧹 تم تعيين عامل نظافة المحل! سينظف البقع أوتوماتيك للحفاظ على 5 نجوم (150 ج.م/يوم).");
          client.send("toast", { type: "success", text: "🧹 تم تعيين عامل نظافة المحل!" });
          this.persistGroup(true);
          return true;
        }
        if (kind === "security_camera") {
          if (this.state.cameraInstalled) return true;
          if (this.state.cash < item.cost) {
            client.send("toast", { type: "error", text: `محتاج ${item.cost} ج.م للكاميرا!` });
            return true;
          }
          this.state.cash -= item.cost;
          this.state.cameraInstalled = true;
          this.recordLedger("expense", "furniture", "تركيب كاميرا مراقبة", item.cost);
          this.pushLog("📹 تم تركيب كاميرات المراقبة!");
          this.persistGroup();
          return true;
        }
        if (kind === "ai_cashier") {
          if (this.state.meta.aiCashierHired) return true;
          if (this.state.cash < item.cost) {
            client.send("toast", { type: "error", text: `محتاج ${item.cost} ج.م لتعيين الكاشير!` });
            return true;
          }
          this.state.cash -= item.cost;
          this.state.meta.aiCashierHired = true;
          this.state.staffCount += 1;
          this.recordLedger("expense", "wages", "تعيين كاشير آلي", item.cost);
          this.pushLog("🤖 تم تعيين كاشير آلي (NPC) لمساعدة الفريق!");
          this.persistGroup();
          return true;
        }
        if (this.state.cash < item.cost) {
          client.send("toast", { type: "error", text: `محتاج ${item.cost} ج.م لشراء ${item.titleAr}!` });
          return true;
        }

        const currentList = this.exportFurnitureList();
        const rawRot = Number(msg.rot) || 0;
        const rot = ((Math.round(rawRot * 2) / 2) % 4 + 4) % 4;
        const fallbackCell = this.findOpenGridCell(currentList, kind, rot);
        const gx = typeof msg.gx === "number" ? Math.round(msg.gx * 1000) / 1000 : fallbackCell?.gx ?? 4;
        const gz = typeof msg.gz === "number" ? Math.round(msg.gz * 1000) / 1000 : fallbackCell?.gz ?? 4;

        const placementCheck = validateFurniturePlacement(currentList, this.state.gridSize, gx, gz, undefined, kind, rot);
        if (!placementCheck.valid) {
          client.send("toast", { type: "error", text: placementCheck.reasonAr || "المكان ده مسدود! اختار بلاطة فاضية." });
          return true;
        }

        this.state.cash -= item.cost;
        this.recordLedger("expense", "furniture", `شراء ${item.titleAr}`, item.cost);
        const f = new FurnitureSlotState();
        f.id = `furn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
        f.kind = kind as FurnitureKind;
        f.gx = gx;
        f.gz = gz;
        f.rot = rot;
        f.tier = 1;
        f.maxPerSlot = getFurnitureTierSlotCapacity(kind, 1) || MAX_UNITS_PER_FURNITURE_SLOT;
        if (
          kind === "shelf_mint" ||
          kind === "fridge_double" ||
          kind === "stand_produce" ||
          kind === "ice_cream_freezer" ||
          kind === "bakery_rack" ||
          kind === "coffee_station" ||
          kind.startsWith("dept_")
        ) {
          const initialSlots = getFurnitureTierSlotCount(kind, 1);
          const defSlots = this.initDefaultSlots("", 0, "", 0, f.maxPerSlot, initialSlots);
          f.slotsJson = JSON.stringify(defSlots);
        }
        if (kind.startsWith("dept_") || kind === "ice_cream_freezer" || kind === "bakery_rack" || kind === "coffee_station") {
          if (kind === "dept_bakery_oven" || kind === "bakery_rack") this.state.hype = clamp(this.state.hype + 15, 0, 200);
          if (
            kind === "dept_deli_cheese" ||
            kind === "dept_butcher_fish" ||
            kind === "dept_produce_scale" ||
            kind === "ice_cream_freezer" ||
            kind === "coffee_station"
          ) {
            this.state.reputation = clamp(this.state.reputation + 5, 0, 100);
          }
          this.grantShopXp(25);
          this.advanceLiveTasks("buy_specialty", 1);
        } else {
          this.grantShopXp(15);
          if (kind === "shelf_mint") this.advanceLiveTasks("buy_shelf", 1);
          if (kind === "fridge_double") this.advanceLiveTasks("expand_or_fridge", 1);
        }
        this.state.furniture.set(f.id, f);
        this.syncWalkableGrid();
        this.pushLog(`🪑 تم شراء وتركيب ${item.titleAr} (-${item.cost} ج.م)`);
        client.send("toast", { type: "success", text: `✅ تم وضع ${item.titleAr} في المحل!` });
        this.persistGroup(true);
        return true;
      }

      case "move_furniture": {
        const f = this.state.furniture.get(String(msg.furnitureId || ""));
        if (!f) return true;
        const gx = Math.round(Number(msg.gx) * 1000) / 1000;
        const gz = Math.round(Number(msg.gz) * 1000) / 1000;
        const rawRot = Number(msg.rot) || 0;
        const rot = ((Math.round(rawRot * 2) / 2) % 4 + 4) % 4;
        const tier = normalizeFurnitureTier(f.tier);
        const list = this.exportFurnitureList();
        const placementCheck = validateFurniturePlacement(list, this.state.gridSize, gx, gz, f.id, f.kind, rot, tier);
        if (!placementCheck.valid) {
          client.send("toast", { type: "error", text: placementCheck.reasonAr || "المكان ده غير متاح لوضع الأثاث!" });
          return true;
        }
        f.gx = gx;
        f.gz = gz;
        f.rot = rot;
        this.syncWalkableGrid();
        this.pushLog("🏗️ تم تحريك وتدوير قطعة أثاث بنجاح.");
        this.persistGroup(true);
        return true;
      }

      case "rotate_furniture": {
        const f = this.state.furniture.get(String(msg.furnitureId || ""));
        if (!f) return true;
        const step = typeof msg.delta === "number" ? Math.round(msg.delta) : 1;
        const nextRot = normalizeRotationIndex(f.rot + (step === 0 ? 1 : step));
        const tier = normalizeFurnitureTier(f.tier);
        const list = this.exportFurnitureList();
        const check = validateFurniturePlacement(list, this.state.gridSize, f.gx, f.gz, f.id, f.kind, nextRot, tier);
        if (!check.valid) {
          client.send("toast", { type: "error", text: check.reasonAr || "مينفعش تلف القطعة في المساحة دي!" });
          return true;
        }
        f.rot = nextRot;
        this.syncWalkableGrid();
        const deg = nextRot * 90;
        const blocked = buildBlockedTilesSet(this.exportFurnitureList(), this.state.gridSize);
        const front = getFurnitureFrontTile({ id: f.id, kind: f.kind, gx: f.gx, gz: f.gz, rot: nextRot, tier }, this.state.gridSize, blocked);
        this.pushLog(`🔄 تم تدوير قطعة الأثاث إلى ${deg}° (أمام: ${front.gx},${front.gz})`);
        client.send("toast", { type: "success", text: `🔄 تم تدوير القطعة إلى ${deg}°` });
        this.persistGroup(true);
        return true;
      }

      case "upgrade_furniture": {
        const f = this.state.furniture.get(String(msg.furnitureId || ""));
        if (!f || !isUpgradeableFurnitureKind(f.kind)) {
          client.send("toast", { type: "error", text: "هذه القطعة غير قابلة للترقية!" });
          return true;
        }
        const curTier = normalizeFurnitureTier(f.tier);
        const nextSpec = getNextFurnitureTierSpec(f.kind, curTier);
        if (!nextSpec) {
          client.send("toast", { type: "info", text: "🏆 القطعة وصلت لأعلى مستوى تطوير (المستوى 3)!" });
          return true;
        }
        if (this.state.level < nextSpec.requiredShopLevel) {
          client.send("toast", {
            type: "error",
            text: `🔒 الترقية للمستوى ${nextSpec.tier} تفتح عند مستوى المحل ${nextSpec.requiredShopLevel}!`,
          });
          return true;
        }
        if (this.state.cash < nextSpec.upgradeCost) {
          client.send("toast", {
            type: "error",
            text: `💸 الكاش لا يكفي! تكلفة الترقية ${nextSpec.upgradeCost.toLocaleString("en-US")} ج.م`,
          });
          return true;
        }

        const list = this.exportFurnitureList();
        let targetGx = f.gx;
        let targetGz = f.gz;
        const directCheck = validateFurniturePlacement(
          list,
          this.state.gridSize,
          targetGx,
          targetGz,
          f.id,
          f.kind,
          f.rot,
          nextSpec.tier,
        );
        if (!directCheck.valid) {
          const wc = getFurnitureWorldCenter({ id: f.id, gx: f.gx, gz: f.gz }, this.state.gridSize);
          const nudged = snapShopWorldPosition(wc.x, wc.z, f.kind, f.rot, this.state.gridSize, f.id, nextSpec.tier);
          const nudgeDist = Math.hypot(nudged.cx - wc.x, nudged.cz - wc.z);
          const nudgeCheck =
            nudgeDist <= 0.9
              ? validateFurniturePlacement(list, this.state.gridSize, nudged.gx, nudged.gz, f.id, f.kind, f.rot, nextSpec.tier)
              : { valid: false, reasonAr: directCheck.reasonAr };
          if (!nudgeCheck.valid) {
            client.send("toast", {
              type: "error",
              text: directCheck.reasonAr || "المساحة المجاورة مش فاضية لتكبير القطعة! وسّع الممر أو حرّكها الأول.",
            });
            return true;
          }
          targetGx = nudged.gx;
          targetGz = nudged.gz;
        }

        const prevSlotCount = getFurnitureTierSpec(f.kind, curTier)?.slotCount ?? this.getFurnitureSlots(f).length;
        this.state.cash -= nextSpec.upgradeCost;
        f.gx = targetGx;
        f.gz = targetGz;
        f.tier = nextSpec.tier;
        f.maxPerSlot = nextSpec.slotCapacity;
        const preservedSlots = this.getFurnitureSlots(f).map((sl) => ({
          ...sl,
          maxCount: nextSpec.slotCapacity,
        }));
        while (preservedSlots.length < nextSpec.slotCount) {
          preservedSlots.push({ productId: "", count: 0, maxCount: nextSpec.slotCapacity });
        }
        this.saveFurnitureSlots(f, preservedSlots);

        this.custMeta.forEach((meta) => {
          meta.path = [];
        });
        this.syncWalkableGrid();
        this.recalculateTotalStock();
        this.recordLedger("expense", "furniture", `ترقية ${nextSpec.titleAr}`, nextSpec.upgradeCost);
        this.grantShopXp(25);
        this.refreshAmbience();

        const finalWorld = getFurnitureWorldCenter({ id: f.id, gx: f.gx, gz: f.gz }, this.state.gridSize);
        this.bridge.broadcastToStore(this.state.storeId, "furniture_upgraded", {
          furnitureId: f.id,
          kind: f.kind,
          tier: nextSpec.tier,
          x: finalWorld.x,
          z: finalWorld.z,
        });
        const addedSlots = Math.max(0, nextSpec.slotCount - prevSlotCount);
        this.pushLog(
          `⬆️ تم ترقية ${nextSpec.titleAr} (خانات المنتجات: ${prevSlotCount} ⬅ ${nextSpec.slotCount} أصناف)!`,
        );
        client.send("toast", {
          type: "success",
          text:
            addedSlots > 0
              ? `✨ تمت الترقية إلى ${nextSpec.titleAr}! +${addedSlots} خانات جديدة لمنتجات مختلفة (${nextSpec.slotCount} أصناف)`
              : `✨ تمت الترقية إلى ${nextSpec.titleAr} (${nextSpec.slotCount} خانات أصناف)!`,
        });
        this.persistGroup(true);
        return true;
      }

      case "sell_furniture": {
        const f = this.state.furniture.get(String(msg.furnitureId || ""));
        if (!f) return true;
        if (f.kind === "counter_coral") {
          let counterCount = 0;
          this.state.furniture.forEach((item) => {
            if (item.kind === "counter_coral") counterCount += 1;
          });
          if (counterCount <= 1) {
            client.send("toast", { type: "error", text: "مينفعش تبيع آخر كاشير في المحل!" });
            return true;
          }
        }
        const cat = SHOP_FURNITURE_CATALOG.find((x) => x.id === f.kind);
        const curTier = normalizeFurnitureTier(f.tier);
        let upgradeSpent = 0;
        for (let t = 2; t <= curTier; t += 1) {
          upgradeSpent += getFurnitureTierSpec(f.kind, t)?.upgradeCost ?? 0;
        }
        const refund = Math.max(50, Math.round(((cat?.cost ?? 200) + upgradeSpent) * 0.5));
        let stockRefund = 0;
        const slots = this.getFurnitureSlots(f);
        for (const s of slots) {
          if (s.productId && s.count > 0) {
            const prod = MARKET_PRODUCT_MAP[s.productId];
            if (prod) stockRefund += Math.round((prod.wholesaleCost / prod.boxCapacity) * s.count);
          }
        }
        const total = refund + stockRefund;
        this.state.furniture.delete(f.id);
        this.state.cash += total;
        this.syncWalkableGrid();
        this.recordLedger("income", "furniture", `بيع ${cat?.titleAr || "أثاث"}`, total);
        this.recalculateTotalStock();
        this.pushLog(`🗑️ تم بيع ${cat?.titleAr || "قطعة أثاث"} (+${total} ج.م)`);
        client.send("toast", { type: "success", text: `💰 تم بيع ${cat?.titleAr || "الأثاث"} (+${total} ج.م)` });
        this.persistGroup(true);
        return true;
      }

      case "claim_onboarding_bonus": {
        if (this.state.meta.onboardingClaimed) return true;
        this.state.meta.onboardingClaimed = true;
        this.state.cash += 200;
        this.state.reputation = clamp(this.state.reputation + 5, 0, 100);
        this.grantShopXp(150);
        this.pushLog("🎓 مكافأة إتمام خطوات البداية: +200 ج.م، +150 XP و +5 سمعة!");
        client.send("toast", { type: "success", text: "🎉 مبروك! تم إضافة +200 ج.م، +150 XP و +5 سمعة" });
        this.persistGroup();
        return true;
      }

      case "skip_onboarding": {
        this.state.meta.onboardingSkipped = true;
        this.persistGroup();
        return true;
      }

      case "quick_stock_from_storage": {
        const furn = this.state.furniture.get(String(msg.furnitureId || ""));
        const prodId = String(msg.productId || "");
        const prod = MARKET_PRODUCT_MAP[prodId];
        const pState = this.state.products.get(prodId);
        if (!furn || !prod || !pState || pState.storageBoxes <= 0) {
          client.send("toast", { type: "error", text: "مفيش كراتين متاحة في المخزن للصنف ده!" });
          return true;
        }
        if (furn.kind === "storage_rack" || furn.kind === "counter_coral") return true;
        const compat = checkProductRestockCompatibility(prod.id, furn.kind, prod.labelAr);
        if (!compat.allowed) {
          client.send("toast", {
            type: "error",
            text: compat.reasonAr || `❌ لا يمكن وضع ${prod.labelAr} هنا!`,
          });
          return true;
        }
        const slots = this.getFurnitureSlots(furn);
        const slotIdx = clamp(Math.round(Number(msg.slotIndex) || 0), 0, slots.length - 1);
        const curSlot = slots[slotIdx];
        if (curSlot.productId && curSlot.productId !== prod.id && curSlot.count > 0) {
          client.send("toast", { type: "error", text: "الخانة دي عليها صنف تاني!" });
          return true;
        }
        const free = Math.max(0, (curSlot.maxCount || furn.maxPerSlot) - curSlot.count);
        if (free <= 0) {
          client.send("toast", { type: "info", text: "الخانة مليانة بالفعل!" });
          return true;
        }
        const placed = Math.min(free, prod.boxCapacity);
        pState.storageBoxes = Math.max(0, pState.storageBoxes - 1);
        curSlot.productId = prod.id;
        curSlot.count += placed;
        this.saveFurnitureSlots(furn, slots);
        this.recalculateTotalStock();
        this.markOnboardingStep("stock");
        this.advanceLiveTasks("stock_items", placed);
        this.advanceWeeklyQuests("restock_units", placed);
        this.grantShopXp(5);
        this.pushLog(`📦 تم سحب كرتونة من المخزن ورص +${placed} ${prod.labelAr}`);
        this.persistGroup();
        return true;
      }

      case "buy_decor_theme": {
        if (msg.kind === "floor") {
          const theme = FLOOR_THEMES.find((t) => t.id === msg.themeId);
          if (!theme || this.state.meta.floorTheme === theme.id) return true;
          if (this.state.cash < theme.cost) {
            client.send("toast", { type: "error", text: `محتاج ${theme.cost} ج.م لأرضية ${theme.titleAr}!` });
            return true;
          }
          this.state.cash -= theme.cost;
          this.state.meta.floorTheme = theme.id;
          if (theme.cost > 0) this.recordLedger("expense", "decor", `أرضية ${theme.titleAr}`, theme.cost);
          this.refreshAmbience();
          this.pushLog(`🎨 تم تغيير الأرضية إلى ${theme.titleAr} (راحة المحل: ${this.state.meta.ambienceScore}%)`);
          client.send("toast", { type: "success", text: `✨ تم تركيب ${theme.titleAr}!` });
        } else {
          const theme = WALL_THEMES.find((t) => t.id === msg.themeId);
          if (!theme || this.state.meta.wallTheme === theme.id) return true;
          if (this.state.cash < theme.cost) {
            client.send("toast", { type: "error", text: `محتاج ${theme.cost} ج.م لطلاء ${theme.titleAr}!` });
            return true;
          }
          this.state.cash -= theme.cost;
          this.state.meta.wallTheme = theme.id;
          if (theme.cost > 0) this.recordLedger("expense", "decor", `طلاء ${theme.titleAr}`, theme.cost);
          this.refreshAmbience();
          this.pushLog(`🖌️ تم دهان الحوائط بلون ${theme.titleAr} (راحة المحل: ${this.state.meta.ambienceScore}%)`);
          client.send("toast", { type: "success", text: `🎨 تم تطبيق لون ${theme.titleAr}!` });
        }
        this.persistGroup();
        return true;
      }

      case "buy_decor_prop": {
        const prop = DECOR_PROPS_CATALOG.find((p) => p.id === msg.propId);
        if (!prop) return true;
        const isUniqueFixed = prop.id === "fairy_lights" || prop.id === "pendant_lamps";
        if (isUniqueFixed && this.state.meta.decorProps.includes(prop.id)) {
          client.send("toast", { type: "info", text: "الديكور ده موجود بالفعل في المحل ✅" });
          return true;
        }
        if (this.state.cash < prop.cost) {
          client.send("toast", { type: "error", text: `محتاج ${prop.cost} ج.م لشراء ${prop.titleAr}!` });
          return true;
        }
        this.state.cash -= prop.cost;
        if (!this.state.meta.decorProps.includes(prop.id)) {
          this.state.meta.decorProps.push(prop.id);
        }
        if (!isUniqueFixed) {
          const bounds = getShopFloorBoundsForGrid(this.state.gridSize);
          const dec: PlacedDecorRecord = {
            id: `dec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
            propId: prop.id,
            x: clamp(typeof msg.x === "number" ? Math.round(msg.x * 100) / 100 : bounds.minX + 1.25, bounds.minX + 0.35, bounds.maxX - 0.35),
            z: clamp(typeof msg.z === "number" ? Math.round(msg.z * 100) / 100 : -7.6, bounds.minZ + 0.35, bounds.maxZ - 0.35),
            rot: ((Math.round((Number(msg.rot) || 0) * 2) / 2) % 4 + 4) % 4,
          };
          this.placedDecor.push(dec);
          this.state.meta.placedDecorJson = JSON.stringify(this.placedDecor);
        }
        this.recordLedger("expense", "decor", prop.titleAr, prop.cost);
        const bonuses = calcRealismDecorBonuses([prop.id]);
        if (bonuses.hypeBonus > 0) this.state.hype = clamp(this.state.hype + bonuses.hypeBonus, 0, 200);
        if (bonuses.cleanlinessBonus > 0) {
          this.state.cleanliness = clamp(this.state.cleanliness + bonuses.cleanlinessBonus, 0, 100);
        }
        this.refreshAmbience();
        this.grantShopXp(10);
        this.advanceLiveTasks("buy_decor", 1);
        this.pushLog(`${prop.emoji} تم إضافة ${prop.titleAr} (راحة المحل: ${this.state.meta.ambienceScore}%)`);
        client.send("toast", { type: "success", text: `${prop.emoji} تم تركيب ${prop.titleAr}!` });
        this.persistGroup();
        return true;
      }

      case "move_decor": {
        const dec = this.placedDecor.find((d) => d.id === msg.decorId);
        if (!dec) return true;
        const bounds = getShopFloorBoundsForGrid(this.state.gridSize);
        dec.x = clamp(Math.round(Number(msg.x) * 100) / 100, bounds.minX + 0.25, bounds.maxX - 0.25);
        dec.z = clamp(Math.round(Number(msg.z) * 100) / 100, bounds.minZ + 0.25, bounds.maxZ - 0.25);
        dec.rot = ((Math.round((Number(msg.rot) || 0) * 2) / 2) % 4 + 4) % 4;
        this.state.meta.placedDecorJson = JSON.stringify(this.placedDecor);
        this.pushLog("🪴 تم ضبط مكان الديكور بدقة.");
        client.send("toast", { type: "success", text: "✅ تم حفظ مكان الديكور!" });
        this.persistGroup(true);
        return true;
      }

      case "remove_decor": {
        const idx = this.placedDecor.findIndex((d) => d.id === msg.decorId);
        if (idx < 0) return true;
        const removed = this.placedDecor.splice(idx, 1)[0];
        const prop = DECOR_PROPS_CATALOG.find((p) => p.id === removed.propId);
        const refund = Math.max(40, Math.round((prop?.cost ?? 160) * 0.5));
        this.state.cash += refund;
        this.state.meta.placedDecorJson = JSON.stringify(this.placedDecor);
        if (!this.placedDecor.some((d) => d.propId === removed.propId)) {
          const dIdx = this.state.meta.decorProps.indexOf(removed.propId);
          if (dIdx >= 0) this.state.meta.decorProps.splice(dIdx, 1);
        }
        this.refreshAmbience();
        this.pushLog(`🗑️ تم سحب الديكور (+${refund} ج.م)`);
        client.send("toast", { type: "info", text: `💰 تم إزالة الديكور (+${refund} ج.م)` });
        this.persistGroup(true);
        return true;
      }

      case "expand_shop": {
        const nextTier = this.state.gridTier + 1;
        const exp = SHOP_EXPANSIONS.find((e) => e.tier === nextTier);
        if (!exp) {
          client.send("toast", { type: "info", text: "وصلت لأقصى توسعة هايبر ماركت (24×24)!" });
          return true;
        }
        if (this.state.cash < exp.cost) {
          client.send("toast", { type: "error", text: `التوسعة بـ ${exp.cost} ج.م!` });
          return true;
        }
        const prevGridSize = this.state.gridSize;
        const worldCenters = new Map<string, { x: number; z: number }>();
        this.state.furniture.forEach((f) => {
          worldCenters.set(f.id, getFurnitureWorldCenter({ id: f.id, gx: f.gx, gz: f.gz }, prevGridSize));
        });
        this.state.cash -= exp.cost;
        this.state.gridTier = exp.tier;
        this.state.gridSize = exp.gridSize;
        this.state.level = Math.max(this.state.level, exp.tier);
        this.state.reputation = clamp(this.state.reputation + 8, 0, 100);
        this.state.furniture.forEach((f) => {
          const wc = worldCenters.get(f.id);
          if (!wc) return;
          const nextGrid = worldToShopGrid(wc.x, wc.z, exp.gridSize);
          f.gx = nextGrid.gx;
          f.gz = nextGrid.gz;
        });
        this.syncWalkableGrid();
        this.grantShopXp(35);
        this.advanceLiveTasks("expand_or_fridge", 1);
        this.recordLedger("expense", "furniture", `توسعة ${exp.labelAr}`, exp.cost);
        this.pushLog(`🏗️ مبروك! تم توسيع المحل إلى ${exp.labelAr}`);
        client.send("toast", { type: "success", text: `🎉 تم التوسعة إلى ${exp.labelAr}!` });
        this.persistGroup();
        return true;
      }

      case "serve_order": {
        if (!this.state.shiftActive) return true;
        const order = this.state.orders.get(String(msg.orderId || ""));
        if (!order) return true;
        if (this.state.stock <= 0) {
          client.send("toast", { type: "error", text: "المخزون خلص! اطلب بضاعة من MarketOS!" });
          return true;
        }
        if (msg.itemId !== order.itemId) {
          order.patience = Math.max(1, order.patience - 4);
          client.send("toast", { type: "error", text: `أوردر غلط! الزبون عايز ${order.itemLabelAr}` });
          return true;
        }
        this.state.stock -= 1;
        const tip = order.patience > order.maxPatience * 0.6 ? 8 : 0;
        const sale = calcOrderSale(order.price, this.state.priceMultiplier, tip);
        this.state.cash += sale;
        this.state.shiftRevenue += sale;
        this.state.customersServed += 1;
        this.state.cleanliness = clamp(this.state.cleanliness - 2, 10, 100);
        this.state.orders.delete(String(msg.orderId || ""));
        this.pushLog(`💰 اتخدم ${order.nameAr} (${order.itemLabelAr}) +${sale} ج.م`);
        this.persistGroup();
        return true;
      }

      case "set_price": {
        const m = Number(clamp(Number(msg.multiplier) || 1, 0.5, 2.0).toFixed(2));
        this.state.priceMultiplier = m;
        this.pushLog(`👔 المدير ظبط معامل الأسعار العام على ×${m}`);
        this.persistGroup();
        return true;
      }

      case "clean_shop": {
        this.state.cleanliness = clamp(this.state.cleanliness + 22, 0, 100);
        this.state.meta.emptyBoxesOnFloor = 0;
        this.grantShopXp(15);
        this.refreshStoreRatingAndPower();
        this.pushLog("🧹 المحل اتنضف وبقى يلمع! (+15 XP)");
        client.send("toast", { type: "success", text: "🧹✨ الأرضية بتلمع! (+15 XP وزيادة التقييم)" });
        this.bridge.broadcastToStore(this.state.storeId, "shop_cleaned", {
          sessionId: client.sessionId,
          cleanliness: this.state.cleanliness,
          x: Number(msg.x) || 0,
          z: Number(msg.z) || 0,
        });
        this.persistGroup();
        return true;
      }

      case "toggle_boombox": {
        this.state.boomboxTrack = (Math.round(Number(this.state.boomboxTrack) || 0) + 1) % 4;
        const trackLabels = ["🎵 لو-فاي كو-أوب", "🎶 إيقاع السوق الحماسي", "🌙 سهرة هادية", "🔇 صامت"];
        const trackLabel = trackLabels[this.state.boomboxTrack] || trackLabels[0];
        const byName = this.bridge.getPlayer(client.sessionId)?.name || "شريك";
        this.pushLog(`📻 ${byName} بدّل موسيقى المحل إلى: ${trackLabel}`);
        this.bridge.broadcastToStore(this.state.storeId, "boombox_changed", {
          track: this.state.boomboxTrack,
          labelAr: trackLabel,
          byName,
        });
        return true;
      }

      case "resolve_dispute": {
        if (!this.state.activeDisputeId) return true;
        const d = MANAGER_DISPUTES.find((x) => x.id === this.state.activeDisputeId);
        if (!d) return true;
        const choice = d.choices[Math.max(0, Math.min(d.choices.length - 1, Number(msg.choiceIndex) || 0))];
        this.state.reputation = clamp(this.state.reputation + choice.rep, 0, 100);
        this.state.cash = Math.max(0, this.state.cash + choice.cash);
        this.state.cleanliness = clamp(this.state.cleanliness + choice.clean, 0, 100);
        this.state.activeDisputeId = "";
        this.pushLog(`👔 المدير حل الخناقة: ${choice.labelAr}`);
        this.persistGroup();
        return true;
      }

      case "run_post": {
        const p = MARKETING_POST_PARTS.platforms.find((x) => x.id === msg.platformId) ?? MARKETING_POST_PARTS.platforms[0];
        const c = MARKETING_POST_PARTS.contents.find((x) => x.id === msg.contentId) ?? MARKETING_POST_PARTS.contents[0];
        const h = MARKETING_POST_PARTS.hashtags.find((x) => x.id === msg.hashtagId) ?? MARKETING_POST_PARTS.hashtags[0];
        if (this.state.cash < p.cost) {
          client.send("toast", { type: "error", text: `محتاج ${p.cost} ج.م للحملة!` });
          return true;
        }
        this.state.cash -= p.cost;
        this.state.shiftCosts += p.cost;
        const score = calcPostTrendScore(p.weight, c.weight, h.synergy, Math.floor(Math.random() * 14) - 4);
        const hypeGain = Math.round(score * 0.45);
        this.state.hype = clamp(this.state.hype + hypeGain, 0, 200);
        this.activateMarketingBoost(60_000);
        this.pushLog(`📣 بوست ${p.labelAr} جاب سكور ${score}/100 (+${hypeGain} هايب ⚡ + تدفق زباين 60ث)`);
        client.send("post_result", { score, hypeGain, boostSeconds: 60 });
        client.send("toast", { type: "success", text: "📣 اشتغلت حملة التسويق! زباين أكتر لمدة 60 ثانية 🔥" });
        this.persistGroup();
        return true;
      }

      case "dm_influencer": {
        if (msg.style === "cash") {
          if (this.state.cash < 250) {
            client.send("toast", { type: "error", text: "مفيش 250 ج.م لعرض المؤثرة!" });
            return true;
          }
          this.state.cash -= 250;
          this.state.shiftCosts += 250;
          this.state.hype = clamp(this.state.hype + 35, 0, 200);
          this.activateMarketingBoost(60_000);
          this.pushLog("🎥 ملك المؤثرة وافقت على الإعلان المدفوع! (+35 هايب + حملة 60ث)");
          client.send("dm_result", { ok: true, replyAr: "ملك: تم يا جماعة، جاية أصور عندكم حالًا! 📸✨", boostSeconds: 60 });
          client.send("toast", { type: "success", text: "🎥 إعلان المؤثرة بدأ! زيادة الزباين لمدة 60 ثانية 🔥" });
        } else if (msg.style === "funny") {
          const success = Math.random() < 0.7;
          if (success) {
            this.state.hype = clamp(this.state.hype + 25, 0, 200);
            this.activateMarketingBoost(60_000);
            this.pushLog("😂 ملك ضحكت على الكومنت وعملت شير ببلاش! (+25 هايب + حملة 60ث)");
            client.send("dm_result", { ok: true, replyAr: "ملك: هههه دمكم خفيف أوي، هعملكم منشن! 🔥", boostSeconds: 60 });
            client.send("toast", { type: "success", text: "🔥 منشن المؤثرة جاب زباين أكتر لمدة 60 ثانية!" });
          } else {
            this.pushLog("😅 ملك قرأت الرسالة ومردتش...");
            client.send("dm_result", { ok: false, replyAr: "ملك: Seen ✓✓ (حاول بستايل تاني)" });
          }
        } else {
          this.state.hype = clamp(this.state.hype + 12, 0, 200);
          this.activateMarketingBoost(60_000);
          this.pushLog("📩 ملك شكرتكم على الدعوة الرسمية (+12 هايب + حملة 60ث)");
          client.send("dm_result", { ok: true, replyAr: "ملك: شكرًا لذوقكم، هعدّي عليكم قريب ☕", boostSeconds: 60 });
        }
        this.persistGroup();
        return true;
      }

      case "buy_stock": {
        const supplier = SUPPLIERS.find((s) => s.id === msg.supplierId) ?? SUPPLIERS[0];
        const qty = Math.max(5, Math.min(60, Math.round(Number(msg.quantity) || 15)));
        const cost = calcSafePurchaseCost(supplier.unitPrice, qty, Number(msg.discountRatio ?? 0));
        if (this.state.cash < cost) {
          client.send("toast", { type: "error", text: `الكاش مش كفاية! التكلفة ${cost} ج.م` });
          return true;
        }
        this.state.cash -= cost;
        this.state.shiftCosts += cost;
        this.shiftWholesaleSpent += cost;
        this.recordLedger("expense", "wholesale", `توريد ${supplier.nameAr}`, cost);
        this.state.stockQuality = Math.round((this.state.stockQuality + supplier.quality) / 2);
        const activePool = this.getCustomerDemandPool();
        const boxCount = Math.max(1, Math.min(3, Math.ceil(qty / 12)));
        for (let i = 0; i < boxCount; i++) {
          this.boxSeq += 1;
          const prod = activePool[this.boxSeq % activePool.length] || MARKET_PRODUCTS[0];
          const box = new SidewalkBoxState();
          box.id = `box_${this.boxSeq}`;
          box.productId = prod.id;
          box.labelAr = prod.labelAr;
          box.emoji = prod.emoji;
          box.units = prod.boxCapacity;
          box.maxUnits = prod.boxCapacity;
          this.state.sidewalkBoxes.set(box.id, box);
        }
        this.pushLog(`📦 توريد ${boxCount} كرتونة على الرصيف من ${supplier.nameAr} (-${cost} ج.م)`);
        this.persistGroup();
        return true;
      }

      case "finance_action": {
        if (msg.action === "camera") {
          if (this.state.cameraInstalled) return true;
          if (this.state.cash < 400) {
            client.send("toast", { type: "error", text: "الكاميرا بـ 400 ج.م!" });
            return true;
          }
          this.state.cash -= 400;
          this.state.cameraInstalled = true;
          this.recordLedger("expense", "furniture", "تركيب كاميرا مراقبة", 400);
          this.pushLog("📹 تم تركيب كاميرات مراقبة! وداعًا للسرقات.");
        } else if (msg.action === "loan") {
          if (this.state.debt >= 5000) {
            client.send("toast", { type: "error", text: "وصلت للحد الأقصى للقروض!" });
            return true;
          }
          this.state.cash += 1500;
          this.state.debt += 1800;
          this.recordLedger("income", "loan", "تمويل أستاذ رأفت", 1500);
          this.pushLog("🏦 أستاذ رأفت موّلكم بـ 1500 ج.م (السداد 1800 ج.م).");
        } else if (msg.action === "repay") {
          if (this.state.debt <= 0) return true;
          const pay = Math.min(this.state.debt, Math.min(600, this.state.cash));
          if (pay <= 0) return true;
          this.state.cash -= pay;
          this.state.debt -= pay;
          this.recordLedger("expense", "loan", "سداد قرض", pay);
          this.pushLog(`💸 سداد جزء من القرض: -${pay} ج.م`);
        }
        this.persistGroup();
        return true;
      }

      case "resolve_event": {
        if (!this.state.activeEventId || this.state.eventResolved) return true;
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
        return true;
      }

      case "start_vote": {
        if (this.state.voteId) {
          client.send("toast", { type: "error", text: "في تصويت شغال دلوقتي!" });
          return true;
        }
        this.state.voteId = `v_${Date.now()}`;
        this.state.voteTitleAr = String(msg.titleAr || "قرار مصيري").slice(0, 64);
        this.state.voteActionType = String(msg.actionType || "upgrade_shop");
        this.state.voteEndsAt = Date.now() + 15000;
        this.state.votes.clear();
        const v = new VoteEntryState();
        v.playerName = String(msg.playerName || "المدير");
        v.role = (msg.role as RoleId) || "manager";
        v.choice = "yes";
        this.state.votes.set(client.sessionId, v);
        this.pushLog(`🗳️ بدأ تصويت (15 ثانية): ${this.state.voteTitleAr}`);
        return true;
      }

      case "cast_vote": {
        if (!this.state.voteId) return true;
        const v = new VoteEntryState();
        v.playerName = String(msg.playerName || "لاعب").slice(0, 20);
        v.role = (msg.role as RoleId) || "ops";
        v.choice = msg.choice === "no" ? "no" : "yes";
        this.state.votes.set(client.sessionId, v);
        return true;
      }

      case "reset_project": {
        const fresh = gameStore.resetAllData();
        const freshGroup = fresh.groups["grp_demo01"] || Object.values(fresh.groups)[0];
        const freshPlot = fresh.plots[this.state.plotId] || fresh.plots["p_006"];
        if (freshGroup) {
          this.state.shiftActive = false;
          this.state.shopOpen = false;
          this.state.shiftTimeLeft = 180;
          this.state.dayClockMinutes = 540;
          this.state.meta.onboardingClaimed = false;
          this.state.meta.onboardingSkipped = false;
          this.state.meta.onboardingStepsJson = JSON.stringify({
            order: false,
            pickup: false,
            stock: false,
            open: false,
            checkout: false,
          });
          this.state.deliveries.clear();
          this.state.customers.clear();
          this.state.heldBoxes.clear();
          this.state.logFeed.clear();
          this.custMeta.clear();
          this.electricityAccumFloat = 0;
          this.state.meta.currentElectricityBill = 0;
          this.state.meta.unpaidElectricityBill = 0;
          this.state.meta.electricityGraceWarning = false;
          this.state.meta.electricityCutOff = false;
          this.state.meta.nonEssentialPowerOn = true;
          this.marketInsights = {};
          this.state.meta.marketInsightsJson = "{}";
          this.syncFromGroupAndPlot(this.state, freshGroup, freshPlot);
          this.pushLog("🔄 تم بدء المشروع من جديد برأس مال 5,000 ج.م!");
          this.bridge.broadcastToStore(this.state.storeId, "project_reset");
          client.send("toast", { type: "success", text: "🔄 تم تصفير البيانات وبدء مشروع جديد!" });
        }
        return true;
      }

      default:
        return false;
    }
  }

  public tick(dt: number, competitiveTrafficFactor = 1.0): void {
    this.autoSaveAccum += dt;
    if (this.autoSaveAccum >= 30000) {
      this.autoSaveAccum = 0;
      this.persistGroup();
    }
    if (this.state.voteId && Date.now() >= this.state.voteEndsAt) {
      this.finalizeVote();
    }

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
      if (arrived.length > 0) {
        this.bridge.broadcastToStore(this.state.storeId, "delivery_arrived", {
          lotId: this.state.lotId,
          boxCount: arrived.length,
        });
        this.persistGroup();
      }
    }

    if (this.state.meta.warehousePorterHired) {
      if (this.state.meta.porterStatus === "idle") {
        const firstBoxId = Array.from(this.state.sidewalkBoxes.keys())[0];
        if (firstBoxId) {
          const sb = this.state.sidewalkBoxes.get(firstBoxId);
          if (sb) {
            this.state.sidewalkBoxes.delete(firstBoxId);
            this.state.meta.porterStatus = "carrying";
            this.state.meta.porterProductId = sb.productId;
            this.porterTimerMs = 4200;
            this.persistGroup();
          }
        }
      } else if (this.state.meta.porterStatus === "carrying") {
        this.porterTimerMs -= dt;
        if (this.porterTimerMs <= 0) {
          const pState = this.state.products.get(this.state.meta.porterProductId);
          const prod = MARKET_PRODUCT_MAP[this.state.meta.porterProductId];
          if (pState) pState.storageBoxes += 1;
          this.recalculateTotalStock();
          this.state.meta.porterStatus = "returning";
          this.state.meta.porterProductId = "";
          this.porterTimerMs = 2400;
          if (prod) this.pushLog(`👷 موظف المخزن نقل كرتونة ${prod.emoji} ${prod.labelAr} للمخزن!`);
          this.persistGroup();
        }
      } else if (this.state.meta.porterStatus === "returning") {
        this.porterTimerMs -= dt;
        if (this.porterTimerMs <= 0) this.state.meta.porterStatus = "idle";
      }
    }

    if (this.state.meta.storeCleanerHired) {
      if (this.state.meta.cleanerStatus === "idle") {
        const needsClean =
          this.state.cleanliness < 78 ||
          this.state.meta.emptyBoxesOnFloor > 0 ||
          (this.state.activeEventId === "spill" && !this.state.eventResolved);
        if (needsClean) {
          this.state.meta.cleanerStatus = "cleaning";
          this.cleanerTimerMs = 3600;
          this.pushLog("🧹 عامل النظافة رايح يمسح الأرضية ويحافظ على النظافة!");
        }
      } else if (this.state.meta.cleanerStatus === "cleaning") {
        this.cleanerTimerMs -= dt;
        if (this.cleanerTimerMs <= 0) {
          this.state.cleanliness = clamp(this.state.cleanliness + 26, 0, 100);
          this.state.meta.emptyBoxesOnFloor = 0;
          if (this.state.activeEventId === "spill" && !this.state.eventResolved) {
            this.state.eventResolved = true;
          }
          this.refreshStoreRatingAndPower();
          this.bridge.broadcastToStore(this.state.storeId, "shop_cleaned", {
            sessionId: "store_cleaner",
            cleanliness: this.state.cleanliness,
            x: 0.2,
            z: -10.5,
          });
          this.state.meta.cleanerStatus = "returning";
          this.cleanerTimerMs = 2000;
          this.pushLog("🧹✨ عامل النظافة مسح البقع والأرضية بتلمع!");
          this.persistGroup();
        }
      } else if (this.state.meta.cleanerStatus === "returning") {
        this.cleanerTimerMs -= dt;
        if (this.cleanerTimerMs <= 0) {
          this.state.meta.cleanerStatus = "idle";
        }
      }
    }

    if (!this.state.shiftActive) return;

    this.spawnAccum += dt;
    this.stepCustomerAI();

    if (this.state.meta.aiCashierHired) {
      this.aiCashierAccum += dt;
      if (this.aiCashierAccum >= 6500) {
        this.aiCashierAccum = 0;
        const claimedIds = new Set(this.activeCashierClaims.values());
        const firstReady = Array.from(this.state.customers.values()).find(
          (c) => c.state === "checking_out" && !claimedIds.has(c.id),
        );
        if (firstReady) {
          const meta = this.custMeta.get(firstReady.id);
          const aiCogs = (meta?.cart || []).reduce((sum, line) => {
            const p = MARKET_PRODUCT_MAP[line.productId];
            return sum + (p ? p.wholesaleCost : 12) * Math.max(1, line.qty);
          }, 0);
          this.state.cash += firstReady.totalPrice;
          this.state.shiftRevenue += firstReady.totalPrice;
          this.shiftCogs += aiCogs;
          this.state.customersServed += 1;
          this.advanceWeeklyQuests("checkout_customers", 1);
          this.advanceWeeklyQuests("earn_revenue", firstReady.totalPrice);
          this.recordLedger("income", "sales", `مبيعات AI (${firstReady.nameAr})`, firstReady.totalPrice);
          this.custMeta.delete(firstReady.id);
          this.state.customers.delete(firstReady.id);
          this.compactCounterQueues();
          this.pushLog(`🤖 الكاشير الآلي خدم ${firstReady.nameAr} (+${firstReady.totalPrice} ج.م)`);
          this.persistGroup();
        }
      }
    }

    if (this.state.shopOpen) {
      this.state.dayClockMinutes = Math.min(1260, this.state.dayClockMinutes + 1);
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

    const baseTraffic = calcTraffic({
      baseTraffic: plotDef?.baseTraffic ?? 95,
      position: plotDef?.position ?? "mid",
      neighborModifier: neighborMod,
      reputation: this.state.reputation,
      hype: this.state.hype,
      eventMultiplier: this.trafficMult,
    });
    const marketingRemMs = Math.max(0, (this.state.meta.marketingBoostEndsAt || 0) - Date.now());
    this.state.meta.marketingBoostSecondsLeft = marketingRemMs > 0 ? Math.ceil(marketingRemMs / 1000) : 0;
    const marketingFactor = marketingRemMs > 0 ? 1.85 : 1.0;

    const traffic = Math.round(
      baseTraffic *
        calcStarTrafficMultiplier(this.state.meta.starRating) *
        clamp(competitiveTrafficFactor, 0.55, 1.85) *
        marketingFactor,
    );

    const closingState = evaluateShiftClosingTransition({
      shopOpen: this.state.shopOpen,
      isClosing: this.state.isClosing,
      shiftTimeLeft: this.state.shiftTimeLeft,
      dayClockMinutes: this.state.dayClockMinutes,
      customersInsideCount: this.state.customers.size,
      shiftActive: this.state.shiftActive,
    });
    this.state.shopOpen = closingState.nextShopOpen;
    this.state.isClosing = closingState.nextIsClosing;
    if (closingState.enteredClosingNow) {
      this.pushLog("⏰ انتهى وقت الشيفت! خلّص الزباين اللي على الكاشير لإغلاق اليوم.");
      this.refreshStoreRatingAndPower();
      this.bridge.broadcastToStore(this.state.storeId, "shift_closing", {
        customersRemaining: this.state.customers.size,
      });
      this.bridge.onStoreMetricsUpdated();
    }

    const minSpawnMs = marketingRemMs > 0 ? 750 : 1500;
    const spawnIntervalMs = clamp(Math.round(380000 / Math.max(45, traffic)), minSpawnMs, 4800);
    if (closingState.allowNewSpawns && this.spawnAccum >= spawnIntervalMs) {
      this.spawnAccum = 0;
      this.spawnCustomerAgent();
    }

    if (this.secondAccum === 0) {
      this.state.shiftTimeLeft = Math.max(0, this.state.shiftTimeLeft - 1);
      this.electricityAccumFloat += this.state.meta.electricityShiftRate / 180;
      this.state.meta.currentElectricityBill = Math.round(this.electricityAccumFloat);

      const acCoolingActive =
        this.state.meta.acUnitInstalled &&
        this.state.meta.nonEssentialPowerOn &&
        !this.state.meta.electricityCutOff;

      const expiredCusts: string[] = [];
      this.state.customers.forEach((cust, id) => {
        if (cust.state === "queued" || cust.state === "checking_out") {
          const baseDrain = cust.mood === "impatient" ? 1.5 : this.state.meta.ambienceScore >= 70 ? 0.85 : 1.0;
          const drain = (acCoolingActive ? baseDrain * 0.75 : baseDrain) * (this.state.isClosing ? 0.55 : 1.0);
          cust.patience -= drain;
          if (cust.patience <= 0) expiredCusts.push(id);
        }
      });
      for (const id of expiredCusts) {
        const lost = this.state.customers.get(id);
        this.custMeta.delete(id);
        this.state.customers.delete(id);
        this.state.customersLost += 1;
        this.applyReputationPenalty(
          "queue",
          1,
          `😠 ${lost?.nameAr || "زبون"} زهق من طابور الكاشير ومشي! (-1 سمعة)`,
          `😠 ${lost?.nameAr || "زبون"} ساب الطابور عشان التأخير (-1 سمعة)`,
        );
      }
      if (expiredCusts.length > 0) this.compactCounterQueues();

      if (!this.eventTriggeredThisShift && this.state.shiftTimeLeft <= 115) {
        this.eventTriggeredThisShift = true;
        this.triggerChaosEvent();
      }
      if (this.state.activeEventId && !this.state.eventResolved) {
        this.state.eventTimer -= 1;
        if (this.state.eventTimer <= 0) {
          const evt = CHAOS_EVENTS.find((e) => e.id === this.state.activeEventId);
          if (evt) {
            const penaltyCash = evt.id === "shoplifter" && this.state.cameraInstalled ? 0 : evt.failPenaltyCash;
            this.state.cash = Math.max(0, this.state.cash + penaltyCash);
            if (penaltyCash < 0) {
              this.shiftEventDelta += penaltyCash;
              this.recordLedger("expense", "event", `خسارة حدث (${evt.titleAr})`, Math.abs(penaltyCash));
            }
            this.state.reputation = clamp(this.state.reputation + evt.failPenaltyRep, 0, 100);
            this.pushLog(`⚠️ محدش لحق الحدث (${evt.titleAr})!`);
          }
          this.state.eventResolved = true;
        }
      }
      if (!this.disputeTriggeredThisShift && this.state.shiftTimeLeft <= 55) {
        this.disputeTriggeredThisShift = true;
        const d = MANAGER_DISPUTES[Math.floor(Math.random() * MANAGER_DISPUTES.length)];
        this.state.activeDisputeId = d.id;
        this.pushLog(`⚡ خناقة موظفين: ${d.titleAr}`);
      }
    }

    const postSecondClosing = evaluateShiftClosingTransition({
      shopOpen: this.state.shopOpen,
      isClosing: this.state.isClosing,
      shiftTimeLeft: this.state.shiftTimeLeft,
      dayClockMinutes: this.state.dayClockMinutes,
      customersInsideCount: this.state.customers.size,
      shiftActive: this.state.shiftActive,
    });
    if (postSecondClosing.shouldFinalizeShift) {
      this.finishShift();
    }
  }

  public persistGroup(immediate = false): void {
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
      sm.gridTier = clamp(this.state.gridTier, 1, 4);
      sm.emptyBoxesOnFloor = this.state.meta.emptyBoxesOnFloor;
      sm.aiCashierHired = this.state.meta.aiCashierHired;
      sm.warehousePorterHired = this.state.meta.warehousePorterHired;
      sm.storeCleanerHired = this.state.meta.storeCleanerHired;
      sm.antiTheftGatesInstalled = this.state.meta.antiTheftGatesInstalled;
      sm.acUnitInstalled = this.state.meta.acUnitInstalled;
      sm.currentElectricityBill = this.state.meta.currentElectricityBill;
      sm.unpaidElectricityBill = this.state.meta.unpaidElectricityBill;
      sm.electricityGraceWarning = this.state.meta.electricityGraceWarning;
      sm.electricityCutOff = this.state.meta.electricityCutOff;
      sm.nonEssentialPowerOn = this.state.meta.nonEssentialPowerOn;
      sm.onboardingClaimed = this.state.meta.onboardingClaimed;
      sm.onboardingSkipped = this.state.meta.onboardingSkipped;
      try {
        sm.onboardingSteps = JSON.parse(this.state.meta.onboardingStepsJson || "{}");
      } catch {
        sm.onboardingSteps = {};
      }
      sm.liveTasks = this.liveTasks;
      sm.completedTaskIds = [...this.completedTaskIds];
      sm.unlockedCategories = [...this.unlockedCategories];
      sm.currentDay = this.currentDay;
      sm.claimedQuestIds = [...this.claimedQuestIds];
      sm.previousDayQuestIds = [...this.previousDayQuestIds];
      sm.weeklyQuests = this.weeklyQuests.map((q) => ({ ...q }));
      sm.claimedWeeklyQuestIds = [...this.claimedWeeklyQuestIds];
      sm.missingComments = this.missingComments.map((c) => ({ ...c }));
      sm.theftOffenseCount = this.state.meta.theftOffenseCount;
      sm.orderBanShiftsLeft = this.state.meta.orderBanShiftsLeft;
      sm.fakkaCompletedCount = this.state.meta.fakkaCompletedCount;
      sm.placedDecor = [...this.placedDecor];
      sm.departmentLevels = { ...this.deptLevels };
      sm.floorTheme = this.state.meta.floorTheme;
      sm.wallTheme = this.state.meta.wallTheme;
      sm.starRating = this.state.meta.starRating;
      sm.decorProps = Array.from(this.state.meta.decorProps).filter((x): x is string => Boolean(x));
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
      if (this.state.projectId) {
        projectService.syncFromGroup(this.state.projectId, group);
      }
    }
    const retailPrices: Record<string, number> = {};
    const storageBoxes: Record<string, number> = {};
    this.state.products.forEach((p) => {
      retailPrices[p.id] = p.retailPrice;
      storageBoxes[p.id] = p.storageBoxes;
    });
    void databaseService.saveProjectState(this.state, {
      immediate,
      liveTasks: this.liveTasks,
      completedTaskIds: this.completedTaskIds,
      claimedQuestIds: this.claimedQuestIds,
      previousDayQuestIds: this.previousDayQuestIds,
      unlockedCategories: this.unlockedCategories,
      currentDay: this.currentDay,
      placedDecor: this.placedDecor,
      deptLevels: this.deptLevels,
      retailPrices,
      storageBoxes,
    });
    this.bridge.onStoreMetricsUpdated();
  }

  private syncFromGroupAndPlot(
    state: StoreState,
    group: GroupRecord,
    plot?: ReturnType<typeof gameStore.getPlots>[string],
    overrideShopName?: string,
  ): void {
    const sm = ensureSupermarketData(group);
    state.groupId = group.id;
    state.groupName = overrideShopName || group.name;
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
    state.meta.emptyBoxesOnFloor = sm.emptyBoxesOnFloor;
    state.meta.aiCashierHired = sm.aiCashierHired;
    state.meta.warehousePorterHired = Boolean(sm.warehousePorterHired);
    state.meta.storeCleanerHired = Boolean(sm.storeCleanerHired);
    state.meta.antiTheftGatesInstalled = Boolean(sm.antiTheftGatesInstalled);
    state.meta.acUnitInstalled = Boolean(sm.acUnitInstalled);
    state.meta.porterStatus = "idle";
    state.meta.cleanerStatus = "idle";
    state.meta.porterProductId = "";
    state.meta.onboardingClaimed = Boolean(sm.onboardingClaimed);
    state.meta.onboardingSkipped = Boolean(sm.onboardingSkipped);
    state.meta.onboardingStepsJson = JSON.stringify({
      order: false,
      pickup: false,
      stock: false,
      open: false,
      checkout: false,
      ...(sm.onboardingSteps || {}),
    });
    this.completedTaskIds = Array.isArray(sm.completedTaskIds) ? [...sm.completedTaskIds] : [];
    this.placedDecor = Array.isArray(sm.placedDecor) ? sm.placedDecor.map((d) => ({ ...d })) : [];
    state.meta.placedDecorJson = JSON.stringify(this.placedDecor);
    this.liveTasks = Array.isArray(sm.liveTasks) ? sm.liveTasks.map((t) => ({ ...t })) : [];
    state.meta.liveTasksJson = JSON.stringify(this.liveTasks);
    this.deptLevels = { essentials: 1, ...(sm.departmentLevels || {}) };
    state.meta.departmentsJson = JSON.stringify(this.deptLevels);
    this.unlockedCategories = Array.isArray(sm.unlockedCategories) && sm.unlockedCategories.length > 0
      ? [...sm.unlockedCategories]
      : [...DEFAULT_UNLOCKED_CATEGORIES];
    if ((this.deptLevels["dairy"] || 0) >= 1 && !this.unlockedCategories.includes("deli_cheese")) {
      this.unlockedCategories.push("deli_cheese");
    }
    state.meta.unlockedCategoriesJson = JSON.stringify(this.unlockedCategories);
    this.currentDay = Math.max(1, Number(sm.currentDay ?? 1));
    state.meta.currentDay = this.currentDay;
    this.claimedQuestIds = Array.isArray(sm.claimedQuestIds) ? [...sm.claimedQuestIds] : [];
    state.meta.claimedQuestIdsJson = JSON.stringify(this.claimedQuestIds);
    this.previousDayQuestIds = Array.isArray(sm.previousDayQuestIds) ? [...sm.previousDayQuestIds] : [];
    this.weeklyQuests =
      Array.isArray(sm.weeklyQuests) && sm.weeklyQuests.length > 0
        ? sm.weeklyQuests.map((q) => ({ ...q }))
        : createWeeklyQuestBatch(Math.max(1, Math.ceil(this.currentDay / 7)));
    state.meta.weeklyQuestsJson = JSON.stringify(this.weeklyQuests);
    this.claimedWeeklyQuestIds = Array.isArray(sm.claimedWeeklyQuestIds) ? [...sm.claimedWeeklyQuestIds] : [];
    state.meta.claimedWeeklyQuestIdsJson = JSON.stringify(this.claimedWeeklyQuestIds);
    this.missingComments = Array.isArray(sm.missingComments) ? sm.missingComments.slice(0, 25).map((c) => ({ ...c })) : [];
    state.meta.missingCommentsJson = JSON.stringify(this.missingComments);
    state.meta.theftOffenseCount = Math.max(0, Number(sm.theftOffenseCount || 0));
    state.meta.orderBanShiftsLeft = Math.max(0, Number(sm.orderBanShiftsLeft || 0));
    state.meta.fakkaCompletedCount = Math.max(0, Number(sm.fakkaCompletedCount || 0));
    state.meta.floorTheme = sm.floorTheme || "terracotta_cream";
    state.meta.wallTheme = sm.wallTheme || "pastel_cream";
    state.meta.decorProps.clear();
    for (const dp of sm.decorProps || []) state.meta.decorProps.push(dp);
    state.meta.ledgerJson = JSON.stringify(sm.ledger || []);
    state.meta.shiftHistoryJson = JSON.stringify(sm.shiftHistory || []);
    this.electricityAccumFloat = Number(sm.currentElectricityBill ?? 0);
    state.meta.currentElectricityBill = Math.round(this.electricityAccumFloat);
    state.meta.unpaidElectricityBill = Number(sm.unpaidElectricityBill ?? 0);
    state.meta.electricityGraceWarning = Boolean(sm.electricityGraceWarning);
    state.meta.electricityCutOff = Boolean(sm.electricityCutOff);
    state.meta.nonEssentialPowerOn = sm.nonEssentialPowerOn !== false;
    state.meta.ambienceScore = calcAmbienceScore(
      state.meta.floorTheme,
      state.meta.wallTheme,
      sm.decorProps || [],
      state.cleanliness,
    );

    state.products.clear();
    for (const mp of MARKET_PRODUCTS) {
      const ps = new ProductState();
      ps.id = mp.id;
      ps.labelAr = mp.labelAr;
      ps.emoji = mp.emoji;
      ps.category = mp.category;
      ps.department = mp.department;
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
      fs.tier = normalizeFurnitureTier(f.tier);
      fs.productA = f.productA;
      fs.countA = f.countA;
      fs.productB = f.productB;
      fs.countB = f.countB;
      fs.maxPerSlot = getFurnitureTierSlotCapacity(f.kind, fs.tier);
      const expectedSlots = getFurnitureTierSlotCount(f.kind, fs.tier);
      const slots: ShelfSlotRecord[] =
        Array.isArray(f.slots) && f.slots.length > 0
          ? f.slots.map((sl) => ({ ...sl, maxCount: fs.maxPerSlot }))
          : f.kind === "shelf_mint" ||
              f.kind === "fridge_double" ||
              f.kind === "stand_produce" ||
              f.kind === "ice_cream_freezer" ||
              f.kind === "bakery_rack" ||
              f.kind === "coffee_station" ||
              f.kind.startsWith("dept_")
            ? this.initDefaultSlots(f.productA, f.countA, f.productB, f.countB, fs.maxPerSlot, expectedSlots)
            : [];
      while (
        (f.kind === "shelf_mint" ||
          f.kind === "fridge_double" ||
          f.kind === "stand_produce" ||
          f.kind === "ice_cream_freezer" ||
          f.kind === "bakery_rack" ||
          f.kind === "coffee_station" ||
          f.kind.startsWith("dept_")) &&
        slots.length < expectedSlots
      ) {
        slots.push({ productId: "", count: 0, maxCount: fs.maxPerSlot });
      }
      fs.slotsJson = JSON.stringify(slots);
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
      state.shopName = overrideShopName || plot.shopName || group.name;
      state.businessType = plot.businessType === "empty" ? "supermarket" : plot.businessType;
      state.level = getShopLevelInfo(state.xp).level;
      state.rentPerDay = plot.rentPerDay;
    } else {
      state.shopName = overrideShopName || group.name;
      state.level = getShopLevelInfo(state.xp).level;
    }
    this.syncWalkableGrid(state);
    this.refreshStoreRatingAndPower(state);
    if (state === this.state) {
      this.evaluateQuestsRetroactively(true);
    }
  }

  private syncWalkableGrid(targetState = this.state) {
    const out: PlacedFurnitureRecord[] = [];
    targetState.furniture.forEach((f) => {
      out.push({
        id: f.id,
        kind: f.kind,
        gx: f.gx,
        gz: f.gz,
        rot: f.rot,
        tier: normalizeFurnitureTier(f.tier),
        productA: f.productA,
        countA: f.countA,
        productB: f.productB,
        countB: f.countB,
      });
    });
    targetState.meta.walkableGridJson = JSON.stringify(getWalkableGrid(out, targetState.gridSize));
    this.refreshStoreRatingAndPower(targetState);
  }

  private recalculateTotalStock(targetState = this.state) {
    let totalShelf = 0;
    targetState.products.forEach((p) => {
      p.shelfStock = 0;
    });
    targetState.furniture.forEach((f) => {
      if (
        f.kind === "shelf_mint" ||
        f.kind === "fridge_double" ||
        f.kind === "stand_produce" ||
        f.kind.startsWith("dept_")
      ) {
        const slots = this.getFurnitureSlots(f);
        if (slots.length > 0) {
          for (const sl of slots) {
            if (sl.productId && sl.count > 0) {
              const p = targetState.products.get(sl.productId);
              if (p) p.shelfStock += sl.count;
              totalShelf += sl.count;
            }
          }
          return;
        }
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
        tier: normalizeFurnitureTier(f.tier),
        productA: f.productA,
        countA: f.countA,
        productB: f.productB,
        countB: f.countB,
        slots: this.getFurnitureSlots(f),
      });
    });
    return out;
  }

  private initDefaultSlots(
    productA: string,
    countA: number,
    productB: string,
    countB: number,
    maxPerSlot: number,
    slotCount = 4,
  ): ShelfSlotRecord[] {
    const count = Math.max(2, slotCount);
    const out: ShelfSlotRecord[] = [];
    for (let i = 0; i < count; i++) out.push({ productId: "", count: 0, maxCount: maxPerSlot });
    if (productA || countA > 0) out[0] = { productId: productA, count: countA, maxCount: maxPerSlot };
    if (productB || countB > 0) {
      const idxB = count >= 5 ? 4 : 1;
      out[idxB] = { productId: productB, count: countB, maxCount: maxPerSlot };
    }
    return out;
  }

  private getFurnitureSlots(f: FurnitureSlotState): ShelfSlotRecord[] {
    if (
      f.kind !== "shelf_mint" &&
      f.kind !== "fridge_double" &&
      f.kind !== "stand_produce" &&
      f.kind !== "ice_cream_freezer" &&
      f.kind !== "bakery_rack" &&
      f.kind !== "coffee_station" &&
      !f.kind.startsWith("dept_")
    ) {
      return [];
    }
    const expectedCount = getFurnitureTierSlotCount(f.kind, normalizeFurnitureTier(f.tier));
    try {
      const parsed = JSON.parse(f.slotsJson || "[]") as ShelfSlotRecord[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const normalized = parsed.map((sl) => ({ ...sl, maxCount: sl.maxCount || f.maxPerSlot || MAX_UNITS_PER_FURNITURE_SLOT }));
        while (normalized.length < expectedCount) {
          normalized.push({ productId: "", count: 0, maxCount: f.maxPerSlot || MAX_UNITS_PER_FURNITURE_SLOT });
        }
        return normalized;
      }
    } catch {
      // fall through
    }
    return this.initDefaultSlots(f.productA, f.countA, f.productB, f.countB, f.maxPerSlot, expectedCount);
  }

  private saveFurnitureSlots(f: FurnitureSlotState, slots: ShelfSlotRecord[]) {
    f.slotsJson = JSON.stringify(slots);
    const nonEmpty = slots.filter((s) => s.productId && s.count > 0);
    f.productA = nonEmpty[0]?.productId || "";
    f.countA = nonEmpty.filter((s) => s.productId === f.productA).reduce((sum, s) => sum + s.count, 0);
    const secondProd = nonEmpty.find((s) => s.productId !== f.productA)?.productId || "";
    f.productB = secondProd;
    f.countB = secondProd
      ? nonEmpty.filter((s) => s.productId === secondProd).reduce((sum, s) => sum + s.count, 0)
      : 0;
  }

  private refreshAmbience() {
    const props = Array.from(this.state.meta.decorProps).filter((x): x is string => Boolean(x));
    let furnTierBonus = 0;
    this.state.furniture.forEach((f) => {
      const spec = getFurnitureTierSpec(f.kind, f.tier);
      if (spec) furnTierBonus += spec.ambienceBonus;
    });
    const baseAmbience = calcAmbienceScore(
      this.state.meta.floorTheme,
      this.state.meta.wallTheme,
      props,
      this.state.cleanliness,
    );
    this.state.meta.ambienceScore = clamp(baseAmbience + Math.min(20, furnTierBonus), 0, 100);
    this.advanceLiveTasks(
      "rep_ambience_45",
      Math.round((this.state.reputation + this.state.meta.ambienceScore) * 0.5),
      true,
    );
    this.refreshStoreRatingAndPower(this.state);
  }

  private refreshStoreRatingAndPower(targetState = this.state) {
    const furnList = Array.from(targetState.furniture.values()).map((f) => ({
      id: f.id,
      kind: f.kind,
      gx: f.gx,
      gz: f.gz,
      rot: f.rot,
      tier: normalizeFurnitureTier(f.tier),
      productA: f.productA,
      countA: f.countA,
      productB: f.productB,
      countB: f.countB,
    }));
    const gridSize = targetState.gridSize;
    const grid = getWalkableGrid(furnList, gridSize);
    let walkableCount = 0;
    let crampedCount = 0;
    for (let z = 0; z < gridSize; z++) {
      for (let x = 0; x < gridSize; x++) {
        if (!grid[z]?.[x]) continue;
        walkableCount += 1;
        let blockedAdj = 0;
        if (x === 0 || !grid[z]?.[x - 1]) blockedAdj += 1;
        if (x === gridSize - 1 || !grid[z]?.[x + 1]) blockedAdj += 1;
        if (z === 0 || !grid[z - 1]?.[x]) blockedAdj += 1;
        if (z === gridSize - 1 || !grid[z + 1]?.[x]) blockedAdj += 1;
        if (blockedAdj >= 3) crampedCount += 1;
      }
    }

    const stockedProductIds: string[] = [];
    const stockedCategories = new Set<string>();
    targetState.products.forEach((p) => {
      if (p.shelfStock > 0) {
        stockedProductIds.push(p.id);
        stockedCategories.add(p.category || "shelf");
      }
    });

    const props = Array.from(targetState.meta.decorProps).filter((x): x is string => Boolean(x));
    const uniqueDecor = new Set<string>(props);
    for (const d of this.placedDecor) {
      if (d?.propId) uniqueDecor.add(d.propId);
    }

    const fridgeCountByTier = { lvl1: 0, lvl2: 0, lvl3: 0 };
    let deluxeFurnitureCount = 0;
    let hasBakeryOven = false;
    let hasCoffeeSlushie = false;
    targetState.furniture.forEach((f) => {
      const ftier = normalizeFurnitureTier(f.tier);
      if (ftier >= 3) deluxeFurnitureCount += 1;
      if (f.kind === "fridge_double" || f.kind === "ice_cream_freezer") {
        if (ftier <= 1) fridgeCountByTier.lvl1 += 1;
        else if (ftier === 2) fridgeCountByTier.lvl2 += 1;
        else fridgeCountByTier.lvl3 += 1;
      }
      if (f.kind === "dept_bakery_oven" || f.kind === "bakery_rack") hasBakeryOven = true;
      if (f.kind === "dept_coffee_slushie" || f.kind === "coffee_station") hasCoffeeSlushie = true;
    });

    const specialtyAppeal = calcSpecialtySectionsBoost(this.exportFurnitureList());
    const effectivePowerOn = targetState.meta.nonEssentialPowerOn && !targetState.meta.electricityCutOff;
    const acCount = targetState.meta.acUnitInstalled
      ? Math.max(1, this.placedDecor.filter((d) => d.propId === "ac_unit" || d.propId === "util_ac_unit").length)
      : 0;
    const pwr = calcShiftElectricityRates({
      isOpen: targetState.shopOpen,
      nonEssentialPowerOn: effectivePowerOn,
      fridgeCountByTier,
      acCount,
      hasBakeryOven,
      hasCoffeeSlushie,
      securityActive: Boolean(targetState.cameraInstalled || targetState.meta.antiTheftGatesInstalled),
    });

    targetState.meta.electricityShiftRate = pwr.totalShiftRate;
    targetState.meta.electricityBreakdownJson = JSON.stringify(pwr);

    const unlockedDeptCount = Object.values(this.deptLevels).filter((lvl) => (lvl || 0) >= 1).length;
    const rating = calcStoreStarRating({
      decorCount: props.length + this.placedDecor.length,
      uniqueDecorKinds: uniqueDecor.size,
      floorThemeId: targetState.meta.floorTheme,
      wallThemeId: targetState.meta.wallTheme,
      gridTier: targetState.gridTier,
      walkableTilesCount: walkableCount,
      totalTilesCount: gridSize * gridSize,
      crampedTilesCount: crampedCount,
      hasLightsOn: pwr.lightsActive || !targetState.meta.electricityCutOff,
      cleanliness: targetState.cleanliness,
      floorEmptyBoxes: targetState.meta.emptyBoxesOnFloor,
      activeSpills: targetState.activeEventId === "spill" && !targetState.eventResolved ? 1 : 0,
      stockedProductIds,
      stockedCategoriesCount: stockedCategories.size,
      unlockedDepartmentCount: unlockedDeptCount,
      deluxeFurnitureCount,
      specialtyAppealBonus: specialtyAppeal.ambienceBonus,
    });

    targetState.meta.starRating = rating.starRating;
    targetState.meta.ratingBreakdownJson = JSON.stringify(rating);
  }

  private buildCashierCtx(): CashierRoomContext {
    return {
      cash: this.state.cash,
      shiftRevenue: this.state.shiftRevenue,
      tipsEarned: this.state.meta.tipsEarned,
      customersServed: this.state.customersServed,
      mistakeCount: this.state.meta.mistakeCount,
      xp: this.state.xp,
      starRating: this.state.meta.starRating,
      reputation: this.state.reputation,
      hype: this.state.hype,
      cleanliness: this.state.cleanliness,
      checkoutDurations: this.checkoutDurations,
      getCustomer: (id) => this.state.customers.get(id),
      getCartUnitCount: (id) => this.custMeta.get(id)?.cart?.reduce((s, c) => s + c.qty, 0) || 0,
      getCartWholesaleCost: (id) =>
        this.custMeta.get(id)?.cart?.reduce((sum, line) => {
          const prod = MARKET_PRODUCT_MAP[line.productId];
          return sum + (prod ? prod.wholesaleCost : 12) * Math.max(1, line.qty);
        }, 0) || 0,
      removeCustomer: (id) => {
        this.custMeta.delete(id);
        this.state.customers.delete(id);
        this.compactCounterQueues();
      },
      addCash: (amt) => {
        this.state.cash += amt;
      },
      addShiftRevenue: (amt) => {
        this.state.shiftRevenue += amt;
      },
      addTipsEarned: (amt) => {
        this.state.meta.tipsEarned += amt;
      },
      recordCheckoutFinancials: (salesAmount, tipBonus, cogsCost, customerName) => {
        this.shiftCogs += cogsCost;
        if (salesAmount > 0) {
          this.recordLedger("income", "sales", `مبيعات (${customerName})`, salesAmount);
          this.advanceWeeklyQuests("earn_revenue", salesAmount);
        }
        if (tipBonus > 0) this.recordLedger("income", "tips", `بقشيش (${customerName})`, tipBonus);
      },
      incrementCustomersServed: () => {
        this.state.customersServed += 1;
        this.advanceWeeklyQuests("checkout_customers", 1);
        const owned = Array.from(this.state.meta.decorProps).filter((x): x is string => Boolean(x));
        const fee = calcRealismDecorBonuses(owned).passiveIncomePerCheckout;
        if (fee > 0) {
          this.state.cash += fee;
          this.state.shiftRevenue += fee;
          this.recordLedger("income", "sales", "عمولة ماكينة دفع الفواتير 💳", fee);
        }
        this.markOnboardingStep("checkout");
        this.advanceLiveTasks("checkout_customers", 1);
      },
      incrementMistakeCount: () => {
        this.state.meta.mistakeCount += 1;
      },
      addXp: (amt) => {
        this.grantShopXp(amt);
      },
      adjustMoodMetrics: (repDelta, hypeDelta, cleanDelta) => {
        if (repDelta !== 0) this.state.reputation = clamp(this.state.reputation + repDelta, 0, 100);
        if (hypeDelta !== 0) this.state.hype = clamp(this.state.hype + hypeDelta, 0, 100);
        this.state.cleanliness = clamp(this.state.cleanliness + cleanDelta, 10, 100);
      },
      onVipCheckout: (cust, totalEarned, tipBonus) => {
        this.bridge.broadcastToStore(this.state.storeId, "vip_checkout", {
          customerName: cust.nameAr,
          totalEarned,
          tipBonus,
          storeId: this.state.storeId,
        });
      },
      pushLog: (m) => this.pushLog(m),
      persistGroup: () => this.persistGroup(true),
    };
  }

  private findOpenGridCell(
    list: PlacedFurnitureRecord[],
    kind: FurnitureKind | string = "shelf_mint",
    rot = 0,
  ): { gx: number; gz: number } | null {
    for (let z = 1; z < this.state.gridSize - 2; z++) {
      for (let x = 0; x < this.state.gridSize; x++) {
        if (isValidGridPlacement(list, this.state.gridSize, x, z, undefined, kind, rot)) {
          return { gx: x, gz: z };
        }
      }
    }
    return null;
  }

  private recordLedger(
    kind: LedgerEntry["kind"],
    category: LedgerEntry["category"],
    labelAr: string,
    amount: number,
  ) {
    const safeAmt = Math.round(Math.max(0, amount));
    if (safeAmt <= 0) return;
    const group = gameStore.getGroup(this.state.groupId);
    if (!group) return;
    const sm = ensureSupermarketData(group);
    const entry: LedgerEntry = {
      id: `ldg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      timestamp: Date.now(),
      shiftNumber: this.state.shiftNumber,
      kind,
      category,
      labelAr,
      amount: safeAmt,
    };
    sm.ledger = [entry, ...(sm.ledger || [])].slice(0, 120);
    this.state.meta.ledgerJson = JSON.stringify(sm.ledger);
  }

  private startShift(client: Client) {
    this.state.shopOpen = true;
    this.state.isClosing = false;
    this.state.shiftActive = true;
    this.shiftStartMs = Date.now();
    this.markOnboardingStep("open");
    this.refreshStoreRatingAndPower();
    this.state.shiftTimeLeft = 180;
    this.state.dayClockMinutes = 540;
    this.state.customersServed = 0;
    this.state.customersLost = 0;
    this.state.shiftRevenue = 0;
    this.state.shiftCosts = 0;
    this.shiftCogs = 0;
    this.shiftWholesaleSpent = 0;
    this.shiftEventDelta = 0;
    this.state.meta.tipsEarned = 0;
    this.state.meta.mistakeCount = 0;
    this.checkoutDurations = [];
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

    if (this.state.meta.warehousePorterHired && this.state.shiftNumber > 1 && this.state.shiftNumber % 7 === 1) {
      const weeklySalary = 350;
      const paid = Math.min(this.state.cash, weeklySalary);
      this.state.cash = Math.max(0, this.state.cash - paid);
      this.state.shiftCosts += paid;
      this.recordLedger("expense", "wages", `مرتب أسبوعي لموظف المخزن (أسبوع ${Math.ceil(this.state.shiftNumber / 7)})`, paid);
      this.pushLog(`👷 مرتب أول الأسبوع لموظف المخزن: -${paid} ج.م`);
      client.send("toast", { type: "info", text: `👷 خصم المرتب الأسبوعي لموظف المخزن (-${paid} ج.م)` });
    }

    const pool = this.getCustomerDemandPool();
    const trendProd = pool[Math.floor(Math.random() * pool.length)];
    this.state.meta.trendingProductId = trendProd.id;
    this.state.products.forEach((p) => {
      p.isTrending = p.id === trendProd.id;
    });

    this.pushLog(`🚀 المحل مفتوح! الشيفت #${this.state.shiftNumber} · ترند اليوم: ${trendProd.emoji} ${trendProd.labelAr}`);
    this.spawnCustomerAgent();
    this.bridge.onStoreMetricsUpdated();
    client.send("toast", { type: "success", text: "🟢 اللوحة الآن (مفتوح)! الزباين داخلين المحل." });
  }

  private spawnCustomerAgent() {
    const boostActive = (this.state.meta.marketingBoostEndsAt || 0) > Date.now();
    const maxCusts = (this.state.meta.ambienceScore >= 65 ? 9 : 7) + (boostActive ? 4 : 0);
    if (!this.state.shopOpen || this.state.customers.size >= maxCusts) return;
    const doorX = Math.floor(this.state.gridSize / 2);
    const doorZ = this.state.gridSize - 1;

    this.orderSeq += 1;
    const id = `cust_${this.orderSeq}`;
    const c = new CustomerSimState();
    c.id = id;
    const roll = Math.random();
    const vipNames = ["🌟 إياد (إنفلونسر)", "👑 يايا (بلوجر)", "🎩 مستر حازم"];
    if (roll < 0.16) {
      c.mood = "vip";
      c.isVip = true;
      c.nameAr = vipNames[Math.floor(Math.random() * vipNames.length)];
      c.avatarEmoji = "🌟";
    } else if (roll < 0.34) {
      c.mood = "impatient";
      c.nameAr = CUSTOMER_NAMES[Math.floor(Math.random() * CUSTOMER_NAMES.length)];
      c.avatarEmoji = "⚡";
    } else if (roll < 0.52) {
      c.mood = "coupon";
      c.hasCoupon = true;
      c.couponDiscount = [5, 10, 15][Math.floor(Math.random() * 3)];
      c.nameAr = CUSTOMER_NAMES[Math.floor(Math.random() * CUSTOMER_NAMES.length)];
      c.avatarEmoji = "🎟️";
    } else {
      c.mood = "normal";
      c.nameAr = CUSTOMER_NAMES[Math.floor(Math.random() * CUSTOMER_NAMES.length)];
      c.avatarEmoji = CUSTOMER_EMOJIS[Math.floor(Math.random() * CUSTOMER_EMOJIS.length)];
    }

    c.state = "shopping";
    c.gx = doorX;
    c.gz = doorZ;
    const ambienceBonus = Math.round(this.state.meta.ambienceScore * 0.12);
    c.maxPatience = (c.mood === "impatient" ? 24 : this.state.hype > 70 ? 30 : 38) + ambienceBonus;
    c.patience = c.maxPatience;
    c.isShoplifter = c.mood === "normal" && Math.random() < 0.09;
    c.thoughtBubble = c.isShoplifter
      ? "👀 ..."
      : c.mood === "impatient"
        ? "⚡ مستعجل!"
        : c.mood === "coupon"
          ? "🎟️ معايا كوبون"
          : c.isVip
            ? "📸 بصوّر المحل"
            : "🛒 بيدوّر على طلباته";

    const activePool = this.getCustomerDemandPool();
    const stockedPool = MARKET_PRODUCTS.filter(
      (p) => !HIDDEN_LEGACY_ORDER_IDS.has(p.id) && (this.state.products.get(p.id)?.shelfStock || 0) > 0,
    );
    const inOpeningWindow =
      this.state.shiftNumber === 1 || (this.shiftStartMs > 0 && Date.now() - this.shiftStartMs <= 120_000);
    const countWanted = 1 + Math.floor(Math.random() * 3);
    const wantedIds: string[] = [];
    for (let i = 0; i < countWanted; i++) {
      let pick: (typeof MARKET_PRODUCTS)[number] | undefined;
      if (inOpeningWindow && stockedPool.length > 0) {
        pick = stockedPool[Math.floor(Math.random() * stockedPool.length)];
      } else if (i === 0 && stockedPool.length > 0 && Math.random() < 0.65) {
        pick = stockedPool[Math.floor(Math.random() * stockedPool.length)];
      } else {
        const trendPick =
          i === 0 && this.state.meta.trendingProductId && Math.random() < 0.45
            ? activePool.find((p) => p.id === this.state.meta.trendingProductId)
            : undefined;
        pick = trendPick ?? activePool[Math.floor(Math.random() * activePool.length)];
      }
      if (pick) wantedIds.push(pick.id);
    }
    for (const pid of wantedIds) {
      this.bumpMarketInsight(pid, { requests: 1 });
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

  /**
   * Returns products customers can legitimately ask for or trend:
   * excludes hidden legacy SKUs and respects both category licenses
   * and installed floor equipment (falling back to licensed items if floor is empty).
   */
  private getCustomerDemandPool(): typeof MARKET_PRODUCTS {
    const furnitureList = this.exportFurnitureList();
    const active = MARKET_PRODUCTS.filter((p) => !HIDDEN_LEGACY_ORDER_IDS.has(p.id));
    const accessible = active.filter(
      (p) => checkProductOrderAccess(p.id, this.unlockedCategories, furnitureList).allowed,
    );
    if (accessible.length > 0) return accessible;
    const licensedOnly = active.filter(
      (p) => checkProductOrderAccess(p.id, this.unlockedCategories, furnitureList).lockReason !== "license",
    );
    return licensedOnly.length > 0 ? licensedOnly : active;
  }

  private findShelfTargetForProduct(productId: string): { gx: number; gz: number } | null {
    const list = this.exportFurnitureList();
    const blocked = buildBlockedTilesSet(list, this.state.gridSize);
    let exactStockMatch: PlacedFurnitureRecord | null = null;
    let assignedMatch: PlacedFurnitureRecord | null = null;
    let fallbackDisplay: PlacedFurnitureRecord | null = null;

    for (const f of list) {
      if (
        f.kind !== "shelf_mint" &&
        f.kind !== "fridge_double" &&
        f.kind !== "stand_produce" &&
        !f.kind.startsWith("dept_")
      ) {
        continue;
      }
      if (!fallbackDisplay) fallbackDisplay = f;
      const slots = f.slots || [];
      if (
        slots.some((sl) => sl.productId === productId && sl.count > 0) ||
        (f.productA === productId && f.countA > 0) ||
        (f.productB === productId && f.countB > 0)
      ) {
        exactStockMatch = f;
        break;
      }
      if (
        !assignedMatch &&
        (slots.some((sl) => sl.productId === productId) || f.productA === productId || f.productB === productId)
      ) {
        assignedMatch = f;
      }
    }
    const chosen = exactStockMatch || assignedMatch || fallbackDisplay;
    if (!chosen) return null;
    return getFurnitureInteractionAnchor(chosen, this.state.gridSize, blocked);
  }

  private findCheckoutCounterPos(): { id: string; gx: number; gz: number; slotIndex: number } {
    const list = this.exportFurnitureList();
    const blocked = buildBlockedTilesSet(list, this.state.gridSize);
    const counters = list.filter((f) => f.kind === "counter_coral");
    if (counters.length === 0) {
      return { id: "furn_counter_1", gx: 2, gz: Math.min(this.state.gridSize - 1, 8), slotIndex: 0 };
    }
    let bestCounter = counters[0];
    let bestLoad = 999;
    for (const f of counters) {
      let load = 0;
      this.state.customers.forEach((cust) => {
        if ((cust.state === "queued" || cust.state === "checking_out") && cust.queueCounterId === f.id) {
          load += 1;
        }
      });
      if (load < bestLoad) {
        bestLoad = load;
        bestCounter = f;
      }
    }
    const anchors = getCheckoutQueueAnchors(bestCounter, this.state.gridSize, 8, blocked);
    const slot = anchors[Math.min(anchors.length - 1, Math.max(0, bestLoad))];
    return { id: bestCounter.id, gx: slot.gx, gz: slot.gz, slotIndex: bestLoad };
  }

  private compactCounterQueues() {
    const list = this.exportFurnitureList();
    const blocked = buildBlockedTilesSet(list, this.state.gridSize);
    const counters = list.filter((f) => f.kind === "counter_coral");
    if (counters.length === 0) return;

    const entries: Array<{ customerId: string; counterId: string; joinedOrder: number }> = [];
    this.state.customers.forEach((cust, cid) => {
      if (cust.state !== "queued" && cust.state !== "checking_out") return;
      const meta = this.custMeta.get(cid);
      const cidCounter = cust.queueCounterId || meta?.counterId || counters[0].id;
      const order = meta?.queueOrder ?? 0;
      entries.push({ customerId: cid, counterId: cidCounter, joinedOrder: order });
    });

    const compacted = compactSingleFileQueue(entries);
    for (const [cid, assigned] of compacted.entries()) {
      const cust = this.state.customers.get(cid);
      const meta = this.custMeta.get(cid);
      const counter = counters.find((f) => f.id === assigned.counterId) ?? counters[0];
      if (!cust || !meta || !counter) continue;

      const anchors = getCheckoutQueueAnchors(counter, this.state.gridSize, 8, blocked);
      const slotCoord = anchors[Math.min(anchors.length - 1, Math.max(0, assigned.slotIndex))];
      cust.queueCounterId = counter.id;
      meta.counterId = counter.id;
      cust.queueSlot = assigned.slotIndex;

      if (slotCoord && (cust.targetGx !== slotCoord.gx || cust.targetGz !== slotCoord.gz)) {
        cust.targetGx = slotCoord.gx;
        cust.targetGz = slotCoord.gz;
        meta.path = [];
      }
      if (cust.state === "queued" && assigned.slotIndex === 0) {
        const dist = Math.abs(cust.gx - cust.targetGx) + Math.abs(cust.gz - cust.targetGz);
        if (dist <= 1) cust.state = "checking_out";
      }
    }
  }

  private stepCustomerAI() {
    const blocked = buildBlockedTilesSet(this.exportFurnitureList(), this.state.gridSize);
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
          const prodId = meta.wantedProductIds[meta.wantedIdx];
          const prodState = this.state.products.get(prodId);
          const prodDef = MARKET_PRODUCT_MAP[prodId];

          let picked = false;
          this.state.furniture.forEach((f) => {
            if (picked) return;
            const slots = this.getFurnitureSlots(f);
            const matchIdx = slots.findIndex((sl) => sl.productId === prodId && sl.count > 0);
            if (matchIdx >= 0) {
              slots[matchIdx].count -= 1;
              if (slots[matchIdx].count <= 0) {
                slots[matchIdx].count = 0;
                slots[matchIdx].productId = "";
              }
              this.saveFurnitureSlots(f, slots);
              picked = true;
            } else if (f.productA === prodId && f.countA > 0) {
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
              const owned = Array.from(this.state.meta.decorProps).filter((x): x is string => Boolean(x));
              const mirrorCaught = calcRealismDecorBonuses(owned).securityBonus > 0 && Math.random() < 0.5;
              if (this.state.cameraInstalled || mirrorCaught) {
                c.thoughtBubble = mirrorCaught ? "🪞 مرآة الأمان قفشتني!" : "📹 الكاميرا قفشتني!";
                this.pushLog(
                  mirrorCaught
                    ? `🪞 مرآة الأمان المحدبة كشفت السارق ${c.nameAr} عند الرف!`
                    : `📹 الكاميرا وقفت السارق ${c.nameAr} عند الرف!`,
                );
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
              this.applyReputationPenalty(
                "overpriced",
                1,
                `💸 ${c.nameAr} حسّ إن ${prodDef.labelAr} غالي (-1 سمعة)`,
                `💸 ${c.nameAr}: سعر ${prodDef.labelAr} غالي! (-1 سمعة)`,
              );
              this.bumpMarketInsight(prodId, { overpricedWalks: 1 });
            } else {
              c.thoughtBubble = sentiment.sentiment === "cheap" ? "😍 سعر ممتاز!" : `🛍️ أخذ ${prodDef.emoji}`;
              this.bumpMarketInsight(prodId, { sold: 1 });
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
            const missingLabel = prodDef?.labelAr || prodId || "منتج";
            this.applyReputationPenalty(
              "stockout",
              1,
              `❌ ${c.nameAr} مالقاش ${missingLabel} على الرف (-1 سمعة)`,
              `📦 ${c.nameAr}: ${missingLabel} خلص من الرف! (-1 سمعة)`,
            );
            if (prodId) {
              this.bumpMarketInsight(prodId, { missedStock: 1 });
              this.recordMissingComment(c.nameAr, prodId, missingLabel);
            }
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

          if (meta.cart.length === 0) {
            c.state = "leaving";
            c.targetGx = Math.floor(this.state.gridSize / 2);
            c.targetGz = this.state.gridSize - 1;
            this.state.customersLost += 1;
          } else {
            const counter = this.findCheckoutCounterPos();
            this.queueOrderSeq += 1;
            meta.queueOrder = this.queueOrderSeq;
            meta.counterId = counter.id;
            c.queueCounterId = counter.id;
            c.queueSlot = counter.slotIndex;
            c.state = "queued";
            c.targetGx = counter.gx;
            c.targetGz = counter.gz;

            // Impulse-Buy Checkout Proximity Bonus (<= 3.5 tiles to Coffee/Bakery/Ice Cream station)
            if (Math.random() < 0.42) {
              const offer = findCheckoutImpulseOffer(
                this.exportFurnitureList(),
                { gx: counter.gx, gz: counter.gz },
                3.5,
              );
              const impFurn = offer ? this.state.furniture.get(offer.furnitureId) : undefined;
              const impProdState = offer ? this.state.products.get(offer.productId) : undefined;
              const impProdDef = offer ? MARKET_PRODUCT_MAP[offer.productId] : undefined;
              if (offer && impFurn && impProdState && impProdDef) {
                const slots = this.getFurnitureSlots(impFurn);
                const sl = slots[offer.slotIndex];
                if (sl && sl.productId === offer.productId && sl.count > 0) {
                  sl.count -= 1;
                  if (sl.count <= 0) {
                    sl.count = 0;
                    sl.productId = "";
                  }
                  this.saveFurnitureSlots(impFurn, slots);
                  const existingImp = meta.cart.find((x) => x.productId === offer.productId);
                  if (existingImp) existingImp.qty += 1;
                  else {
                    meta.cart.push({
                      productId: offer.productId,
                      labelAr: impProdDef.labelAr,
                      emoji: impProdDef.emoji,
                      unitPrice: impProdState.retailPrice,
                      qty: 1,
                    });
                  }
                  c.totalPrice += impProdState.retailPrice;
                  c.cartItemsJson = JSON.stringify(meta.cart);
                  this.bumpMarketInsight(offer.productId, { requests: 1, sold: 1 });
                  this.recalculateTotalStock();
                  this.pushLog(`🥐 شراء فوري جنب الكاشير: ${c.nameAr} أخذ ${impProdDef.labelAr}!`);
                }
              }
            }

            c.paymentMethod = Math.random() < 0.58 ? "cash" : "card";
            c.cashTendered = c.paymentMethod === "cash" ? pickCashTendered(c.totalPrice) : c.totalPrice;
            c.thoughtBubble = c.paymentMethod === "cash" ? "💵 جاهز للدفع" : "💳 فيزا عند الكاشير";
            meta.path = [];
            this.compactCounterQueues();
            return;
          }
          meta.path = [];
          return;
        }
      } else if (c.state === "queued") {
        const dist = Math.abs(c.gx - c.targetGx) + Math.abs(c.gz - c.targetGz);
        if (dist <= 1 && c.queueSlot === 0) {
          c.state = "checking_out";
          return;
        }
        if (dist === 0) return;
      } else if (c.state === "checking_out") {
        const dist = Math.abs(c.gx - c.targetGx) + Math.abs(c.gz - c.targetGz);
        if (dist === 0) return;
      } else if (c.state === "leaving") {
        const dist = Math.abs(c.gx - c.targetGx) + Math.abs(c.gz - c.targetGz);
        if (dist <= 1) {
          if (c.isShoplifter) {
            if (this.state.meta.antiTheftGatesInstalled && !meta.frozenByGate) {
              meta.frozenByGate = true;
              meta.pauseTicks = 12;
              c.thoughtBubble = "🚨 بوابات السكيورتي صفرت!";
              this.bridge.broadcastToStore(this.state.storeId, "security_alarm", {
                customerId: id,
                caughtAuto: this.state.cameraInstalled,
              });
              if (this.state.cameraInstalled) {
                this.state.cash += 50;
                this.grantShopXp(20);
                this.pushLog(`🚨📹 السكيورتي والكاميرا قبضوا على ${c.nameAr} عند البوابة (+50 ج.م)!`);
                toRemove.push(id);
                return;
              }
              this.pushLog(`🚨 إنذار بوابات السكيورتي! اضغط على ${c.nameAr} للقبض عليه!`);
              return;
            }
            this.state.cash = Math.max(0, this.state.cash - 40);
            this.pushLog(`🏃 السارق ${c.nameAr} هرب ببضاعة (-40 ج.م)!`);
          }
          toRemove.push(id);
          return;
        }
      }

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
    if (toRemove.length > 0) this.compactCounterQueues();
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

    this.bridge.broadcastToStore(this.state.storeId, "vote_result", {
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
    this.state.isClosing = false;
    this.state.orders.clear();
    this.state.customers.clear();
    this.custMeta.clear();

    this.refreshStoreRatingAndPower();
    const electricityBill = Math.max(10, Math.round(this.electricityAccumFloat || this.state.meta.electricityShiftRate));
    const totalDueElectricity = electricityBill + this.state.meta.unpaidElectricityBill;
    const hiredStaff = Math.max(0, this.state.staffCount - 1);
    const cleanerWageCost = this.state.meta.storeCleanerHired ? 150 : 0;
    const wagesCost = hiredStaff * 45 + (this.state.meta.aiCashierHired ? 50 : 0) + cleanerWageCost;
    const rentCost = Math.min(90, Math.max(45, Math.round(this.state.rentPerDay * 0.45)));
    const fixedCosts = wagesCost + rentCost;
    this.state.cash = Math.max(0, this.state.cash - fixedCosts);
    this.state.shiftCosts += fixedCosts;

    this.recordLedger("expense", "rent", `إيجار الشيفت #${this.state.shiftNumber}`, rentCost);
    if (wagesCost > 0) this.recordLedger("expense", "wages", `مرتبات الشيفت #${this.state.shiftNumber}`, wagesCost);

    // Overnight freshness check for perishable Bakery & Coffee items
    const spoilage = evaluatePerishableSpoilage(
      this.exportFurnitureList(),
      (pid) => MARKET_PRODUCT_MAP[pid]?.wholesaleCost ?? 12,
    );
    if (spoilage.totalSpoiledUnits > 0) {
      for (const ded of spoilage.deductions) {
        const furn = this.state.furniture.get(ded.furnitureId);
        if (!furn) continue;
        const slots = this.getFurnitureSlots(furn);
        const sl = slots[ded.slotIndex];
        if (sl && sl.productId === ded.productId && sl.count > 0) {
          sl.count = Math.max(0, sl.count - ded.spoiledUnits);
          if (sl.count === 0) sl.productId = "";
          this.saveFurnitureSlots(furn, slots);
        }
      }
      this.recalculateTotalStock();
      this.pushLog(spoilage.warningTextAr);
    }

    let paidElectricity = 0;
    if (this.state.cash >= totalDueElectricity) {
      this.state.cash -= totalDueElectricity;
      this.state.shiftCosts += totalDueElectricity;
      paidElectricity = totalDueElectricity;
      this.state.meta.unpaidElectricityBill = 0;
      this.state.meta.electricityGraceWarning = false;
      this.state.meta.electricityCutOff = false;
      this.recordLedger("expense", "electricity", `كهرباء الشيفت #${this.state.shiftNumber}`, totalDueElectricity);
    } else if (!this.state.meta.electricityGraceWarning) {
      this.state.meta.unpaidElectricityBill = totalDueElectricity;
      this.state.meta.electricityGraceWarning = true;
      this.pushLog(`⚠️ تنبيه فاتورة الكهرباء (${totalDueElectricity} ج.م): رصيد المحل منخفض — مهلة شيفت واحد قبل فصل الكهرباء!`);
      this.bridge.broadcastToStore(this.state.storeId, "toast", {
        type: "error",
        text: `⚠️ إنذار كهرباء: متأخر ${totalDueElectricity} ج.م! ادفعها قبل الشيفت الجاي.`,
      });
    } else {
      this.state.meta.unpaidElectricityBill = totalDueElectricity;
      this.state.meta.electricityCutOff = true;
      this.pushLog(`🔌⚡ تم فصل كهرباء الإضاءة والتكييف لتأخر سداد ${totalDueElectricity} ج.م — ادفعها من MarketOS!`);
      this.bridge.broadcastToStore(this.state.storeId, "toast", {
        type: "error",
        text: `🔌 تم فصل الإضاءة والتكييف لعدم سداد ${totalDueElectricity} ج.م!`,
      });
    }
    this.electricityAccumFloat = 0;
    this.state.meta.currentElectricityBill = 0;

    const totalEndDeduction = fixedCosts + paidElectricity;
    const operatingExpenses = this.shiftCogs + totalEndDeduction;
    const netProfit = Math.round(this.state.shiftRevenue - operatingExpenses + this.shiftEventDelta);

    const cleanPenalty = this.state.meta.emptyBoxesOnFloor * 3;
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
    // Route shift XP through grantShopXp so crossing a threshold actually levels up the shop
    this.grantShopXp(xpEarned);

    if (this.state.meta.mistakeCount === 0 && netProfit > 0) {
      this.advanceLiveTasks("profit_2500", netProfit, true);
    }

    const avgSec =
      this.checkoutDurations.length > 0
        ? Math.round(this.checkoutDurations.reduce((a, b) => a + b, 0) / this.checkoutDurations.length)
        : 0;

    const summary: ShiftSummary = {
      shiftNumber: this.state.shiftNumber,
      customersServed: this.state.customersServed,
      customersLost: this.state.customersLost,
      revenue: this.state.shiftRevenue,
      stockCost: this.shiftCogs,
      cogsCost: this.shiftCogs,
      wholesaleSpent: this.shiftWholesaleSpent,
      wagesCost,
      rentCost,
      electricityBill,
      eventDelta: this.shiftEventDelta,
      netProfit,
      reputationBefore: this.repBeforeShift,
      reputationAfter: this.state.reputation,
      hypeBefore: this.hypeBeforeShift,
      hypeAfter: this.state.hype,
      xpEarned,
      chapterLevel: this.state.chapter,
      sabersNoteAr: SABER_QUOTES[Math.floor(Math.random() * SABER_QUOTES.length)],
      eventsTriggered: [
        ...this.shiftEvents,
        `⚡ كهرباء: ${electricityBill} ج.م`,
        `🪙 بقشيش: +${this.state.meta.tipsEarned} ج.م`,
        `✨ ديكور: ${this.state.meta.ambienceScore}%`,
        ...(this.state.meta.emptyBoxesOnFloor > 0 ? [`📦 كراتين عالأرض: ${this.state.meta.emptyBoxesOnFloor}`] : []),
      ],
      tipsEarned: this.state.meta.tipsEarned,
      averageCheckoutSeconds: avgSec,
      mistakeCount: this.state.meta.mistakeCount,
      ambienceScore: this.state.meta.ambienceScore,
      spoiledUnits: spoilage.totalSpoiledUnits,
      spoilageWarningAr: spoilage.warningTextAr,
      cleanerWageCost,
    };

    this.pushLog(
      `📊 نهاية شيفت #${summary.shiftNumber}: إيراد +${summary.revenue}ج · مصاريف -${operatingExpenses}ج · صافي ${netProfit >= 0 ? "+" : ""}${netProfit}ج`,
    );

    const group = gameStore.getGroup(this.state.groupId);
    if (group) {
      group.shiftsCompleted += 1;
      const sm = ensureSupermarketData(group);
      sm.shiftHistory = [summary, ...(sm.shiftHistory || [])].slice(0, 30);
      this.state.meta.shiftHistoryJson = JSON.stringify(sm.shiftHistory);
    }
    // Auto-grant any completed-but-unclaimed quest rewards before rolling to the new day
    this.autoClaimCompletedLiveTasks();
    this.state.shiftNumber += 1;
    // Advance to the next day and rotate 3 fresh daily quests (milestones + endless recurring dailies)
    this.currentDay += 1;
    this.state.meta.currentDay = this.currentDay;
    this.previousDayQuestIds = this.liveTasks.map((t) => t.milestoneId || t.id);
    const rotated = rotateDailyQuests(
      this.currentDay,
      this.buildQuestContext(),
      this.previousDayQuestIds,
      3,
    );
    this.liveTasks = rotated.tasks;
    this.state.meta.liveTasksJson = JSON.stringify(this.liveTasks);
    if (this.currentDay % 7 === 1) {
      this.weeklyQuests = createWeeklyQuestBatch(Math.max(1, Math.ceil(this.currentDay / 7)));
      this.claimedWeeklyQuestIds = [];
      this.state.meta.weeklyQuestsJson = JSON.stringify(this.weeklyQuests);
      this.state.meta.claimedWeeklyQuestIdsJson = "[]";
    }
    if ((this.state.meta.orderBanShiftsLeft || 0) > 0) {
      this.state.meta.orderBanShiftsLeft = Math.max(0, this.state.meta.orderBanShiftsLeft - 1);
      if (this.state.meta.orderBanShiftsLeft === 0) {
        this.pushLog("✅ انتهى حظر طلب البضاعة عن المحل — تقدر تطلب جملة تاني!");
      } else {
        this.pushLog(`🚫 متبقي ${this.state.meta.orderBanShiftsLeft} شيفت على رفع حظر طلب البضاعة.`);
      }
    }
    this.persistGroup(true);
    this.bridge.broadcastToStore(this.state.storeId, "shift_summary", summary);
  }

  private parseExtraBoxes(held: HeldBoxState): Array<{ productId: string; labelAr: string; emoji: string; units: number; maxUnits: number }> {
    try {
      const parsed = JSON.parse(held.extraBoxesJson || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private saveExtraBoxes(
    held: HeldBoxState,
    extras: Array<{ productId: string; labelAr: string; emoji: string; units: number; maxUnits: number }>,
  ) {
    held.extraBoxesJson = JSON.stringify(extras);
    held.boxCount = 1 + extras.length;
  }

  private promoteNextTrolleyBox(held: HeldBoxState): boolean {
    const extras = this.parseExtraBoxes(held);
    if (extras.length === 0) {
      held.boxCount = 1;
      return false;
    }
    const next = extras.shift()!;
    held.productId = next.productId;
    held.labelAr = next.labelAr;
    held.emoji = next.emoji;
    held.units = next.units;
    held.maxUnits = next.maxUnits;
    this.saveExtraBoxes(held, extras);
    return true;
  }

  private advanceNextBoxOrClear(sessionId: string, held: HeldBoxState) {
    if (!this.promoteNextTrolleyBox(held)) {
      this.state.heldBoxes.delete(sessionId);
    }
  }

  private markOnboardingStep(step: "order" | "pickup" | "stock" | "open" | "checkout") {
    let steps: Record<string, boolean> = {};
    try {
      steps = JSON.parse(this.state.meta.onboardingStepsJson || "{}");
    } catch {
      steps = {};
    }
    if (steps[step]) return;
    steps[step] = true;
    this.state.meta.onboardingStepsJson = JSON.stringify(steps);
  }

  private grantShopXp(amount: number) {
    const safeAmt = Math.max(0, Math.round(amount));
    if (safeAmt <= 0) return;
    const prevLevel = this.state.level;
    this.state.xp += safeAmt;
    this.state.chapter = getChapterForXp(this.state.xp).level;
    const nextLevel = getShopLevelInfo(this.state.xp).level;
    if (nextLevel > prevLevel) {
      this.state.level = nextLevel;
      this.state.reputation = clamp(this.state.reputation + 5, 0, 100);
      this.pushLog(`👑 مبروك! السوبر ماركت ارتقى إلى مستوى ${nextLevel}!`);
      this.bridge.broadcastToStore(this.state.storeId, "level_up", { level: nextLevel, xp: this.state.xp });
    }
  }

  private buildQuestContext(targetState = this.state): StoreQuestContext {
    const furniture: StoreQuestContext["furniture"] = [];
    targetState.furniture.forEach((f) => {
      furniture.push({
        kind: f.kind,
        tier: f.tier,
        slots: this.getFurnitureSlots(f),
      });
    });
    const unlockedDepartments = Object.entries(this.deptLevels)
      .filter(([, lvl]) => Number(lvl) > 0)
      .map(([id]) => id);
    return {
      furniture,
      unlockedDepartments,
      unlockedCategories: this.unlockedCategories,
      currentDay: this.currentDay,
      claimedQuestIds: this.claimedQuestIds,
      previousDayQuestIds: this.previousDayQuestIds,
      gridTier: targetState.gridTier,
      level: targetState.level,
      reputation: targetState.reputation,
      ambienceScore: targetState.meta.ambienceScore,
      starRating: targetState.meta.starRating,
      cash: targetState.cash,
      cleanliness: targetState.cleanliness,
      decorCount: this.placedDecor.length,
      cameraInstalled: targetState.cameraInstalled,
      acInstalled: targetState.meta.acUnitInstalled,
      securityGatesInstalled: targetState.meta.antiTheftGatesInstalled,
      aiCashierHired: targetState.meta.aiCashierHired,
      porterHired: targetState.meta.warehousePorterHired,
      customersServedToday: targetState.customersServed,
      shiftProfit: targetState.shiftRevenue - this.shiftCogs - targetState.shiftCosts,
      overpricedComplaints: targetState.meta.mistakeCount,
      completedMilestoneIds: this.completedTaskIds,
    };
  }

  private evaluateQuestsRetroactively(fillMissing = true) {
    const result = syncAndPickSmartQuests(
      this.liveTasks,
      this.buildQuestContext(),
      3,
    );
    for (const skippedId of result.newlySkippedStarterIds) {
      if (!this.completedTaskIds.includes(skippedId)) {
        this.completedTaskIds.push(skippedId);
      }
    }
    this.liveTasks = fillMissing ? result.tasks : result.tasks.slice(0, this.liveTasks.length || 3);
    this.state.meta.liveTasksJson = JSON.stringify(this.liveTasks);
  }

  private bumpMarketInsight(
    productId: string,
    delta: Partial<Omit<ProductMarketInsight, "productId">>,
  ) {
    if (!productId) return;
    const cur = this.marketInsights[productId] || {
      productId,
      requests: 0,
      sold: 0,
      missedStock: 0,
      overpricedWalks: 0,
    };
    cur.requests += delta.requests ?? 0;
    cur.sold += delta.sold ?? 0;
    cur.missedStock += delta.missedStock ?? 0;
    cur.overpricedWalks += delta.overpricedWalks ?? 0;
    this.marketInsights[productId] = cur;
    this.state.meta.marketInsightsJson = JSON.stringify(this.marketInsights);
  }

  /**
   * Server-authoritative single settlement path for quest rewards (manual claim or
   * automatic end-of-day claim). Marks the quest claimed, guards against duplicate
   * grants, pays cash + XP, records the ledger entry, and persists claim state.
   */
  private settleLiveTask(task: LiveTaskRecord, auto = false): void {
    const taskDay = task.dayNumber ?? this.currentDay;
    const questKey = makeQuestKey(taskDay, task.milestoneId || task.id);
    if (task.claimed || this.claimedQuestIds.includes(questKey)) return;

    task.claimed = true;
    if (!this.claimedQuestIds.includes(questKey)) {
      this.claimedQuestIds.push(questKey);
    }
    // Recurring daily templates must never be recorded as completed one-time milestones
    if (!task.daily && task.milestoneId && !this.completedTaskIds.includes(task.milestoneId)) {
      this.completedTaskIds.push(task.milestoneId);
    }
    this.state.meta.claimedQuestIdsJson = JSON.stringify(this.claimedQuestIds);
    this.state.meta.liveTasksJson = JSON.stringify(this.liveTasks);

    this.state.cash += task.rewardCash;
    this.recordLedger(
      "income",
      "sales",
      `${auto ? "مكافأة مهمة (تلقائي)" : "مكافأة مهمة"}: ${task.titleAr}`,
      task.rewardCash,
    );
    this.grantShopXp(task.rewardXp);
    if (task.perkTextAr?.includes("سمعة")) {
      this.state.reputation = clamp(this.state.reputation + 2, 0, 100);
    } else if (task.perkTextAr?.includes("هايب")) {
      this.state.hype = clamp(this.state.hype + 3, 0, 200);
    }
    this.pushLog(
      `🏆 ${auto ? "تم استلام مكافأة مهمة تلقائيًا" : "تم استلام مكافأة مهمة"} "${task.titleAr}": +${task.rewardCash} ج.م و +${task.rewardXp} XP!`,
    );
    this.bridge.broadcastToStore(this.state.storeId, "task_claimed", {
      cash: task.rewardCash,
      xp: task.rewardXp,
      titleAr: task.titleAr,
      auto,
    });
    void databaseService.markQuestClaimed(this.state.projectId, task.id, taskDay);
  }

  /**
   * End-of-day safety net: completed quests that the player didn't manually claim
   * are granted automatically before the daily rotation replaces them.
   */
  private autoClaimCompletedLiveTasks(): void {
    const pending = this.liveTasks.filter((task) => {
      if (!task.completed || task.claimed) return false;
      const taskDay = task.dayNumber ?? this.currentDay;
      const questKey = makeQuestKey(taskDay, task.milestoneId || task.id);
      return !this.claimedQuestIds.includes(questKey);
    });
    if (pending.length === 0) return;
    for (const task of pending) {
      this.settleLiveTask(task, true);
      this.bridge.broadcastToStore(this.state.storeId, "toast", {
        type: "success",
        text: `🎁 استلمت تلقائيًا مكافأة "${task.titleAr}": +${task.rewardCash} ج.م و +${task.rewardXp} XP`,
      });
    }
    this.state.meta.claimedQuestIdsJson = JSON.stringify(this.claimedQuestIds);
    this.state.meta.liveTasksJson = JSON.stringify(this.liveTasks);
  }

  private advanceLiveTasks(kind: LiveTaskRecord["kind"], delta = 1, isAbsolute = false) {
    if (this.liveTasks.length === 0) return;
    let changed = false;
    for (const t of this.liveTasks) {
      if (t.kind === kind && !t.completed) {
        t.progress = isAbsolute
          ? Math.min(t.target, Math.max(t.progress, Math.round(delta)))
          : Math.min(t.target, t.progress + delta);
        if (t.progress >= t.target) {
          t.completed = true;
          this.pushLog(`✅ مهمة مكتملة: ${t.titleAr} — اضغط «استلم المكافأة»!`);
          this.bridge.broadcastToStore(this.state.storeId, "toast", {
            type: "success",
            text: `🎯 خلصت مهمة! استلم +${t.rewardCash} ج.م`,
          });
        }
        changed = true;
      }
    }
    this.evaluateQuestsRetroactively(false);
    if (changed) {
      this.state.meta.liveTasksJson = JSON.stringify(this.liveTasks);
    }
  }

  private activateMarketingBoost(durationMs = 60_000) {
    const endsAt = Date.now() + Math.max(1000, durationMs);
    this.state.meta.marketingBoostEndsAt = endsAt;
    this.state.meta.marketingBoostSecondsLeft = Math.ceil(durationMs / 1000);
  }

  private applyReputationPenalty(
    reasonKey: "stockout" | "overpriced" | "queue",
    delta: number,
    logText: string,
    toastText?: string,
  ) {
    const now = Date.now();
    const cooldownMs = reasonKey === "queue" ? 25_000 : 30_000;
    if (now - (this.repCooldowns[reasonKey] || 0) < cooldownMs) {
      return;
    }
    this.repCooldowns[reasonKey] = now;
    this.state.reputation = clamp(this.state.reputation - Math.abs(delta), 0, 100);
    this.pushLog(logText);
    if (toastText) {
      this.bridge.broadcastToStore(this.state.storeId, "toast", {
        type: "warning",
        text: toastText,
      });
    }
  }

  private recordMissingComment(customerName: string, productId: string, productNameAr: string) {
    if (!productId) return;
    const now = Date.now();
    const cleanName = String(customerName || "زبون").trim().slice(0, 24) || "زبون";
    const existingIdx = this.missingComments.findIndex((m) => m.productId === productId);
    if (existingIdx >= 0) {
      const existing = this.missingComments[existingIdx];
      const updated: MissingCommentRecord = {
        ...existing,
        customerName: cleanName,
        productNameAr: productNameAr || existing.productNameAr,
        count: (existing.count || 1) + 1,
        timestamp: now,
      };
      this.missingComments.splice(existingIdx, 1);
      this.missingComments.unshift(updated);
    } else {
      this.missingComments.unshift({
        id: `mc_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        customerName: cleanName,
        productId,
        productNameAr: productNameAr || productId,
        count: 1,
        timestamp: now,
      });
    }
    if (this.missingComments.length > 25) {
      this.missingComments = this.missingComments.slice(0, 25);
    }
    this.state.meta.missingCommentsJson = JSON.stringify(this.missingComments);
  }

  private advanceWeeklyQuests(kind: string, amount: number) {
    if (!amount || amount <= 0) return;
    const prev = this.weeklyQuests;
    const next = advanceWeeklyQuestList(prev, kind, amount);
    if (next !== prev) {
      this.weeklyQuests = next;
      this.state.meta.weeklyQuestsJson = JSON.stringify(this.weeklyQuests);
    }
  }

  public stealSidewalkBox(boxId?: string): {
    productId: string;
    labelAr: string;
    emoji: string;
    units: number;
    maxUnits: number;
    value: number;
  } | null {
    const targetBox =
      (boxId ? this.state.sidewalkBoxes.get(boxId) : undefined) ||
      Array.from(this.state.sidewalkBoxes.values())[0];
    if (!targetBox || targetBox.units <= 0) return null;
    this.state.sidewalkBoxes.delete(targetBox.id);
    this.recalculateTotalStock();
    const prod = MARKET_PRODUCT_MAP[targetBox.productId];
    const value = Math.max(40, (prod?.wholesaleCost ?? 15) * targetBox.units);
    this.pushLog(`🚨 تم سرقة كرتونة ${targetBox.labelAr} من الرصيف أمام المحل!`);
    this.persistGroup();
    return {
      productId: targetBox.productId,
      labelAr: targetBox.labelAr,
      emoji: targetBox.emoji,
      units: targetBox.units,
      maxUnits: targetBox.maxUnits,
      value,
    };
  }

  public stealInteriorBox(furnitureId?: string): {
    productId: string;
    labelAr: string;
    emoji: string;
    units: number;
    maxUnits: number;
    value: number;
  } | null {
    if (furnitureId === "__backroom__") {
      for (const ps of this.state.products.values()) {
        if (ps.storageBoxes > 0) {
          ps.storageBoxes -= 1;
          this.recalculateTotalStock();
          const value = Math.max(50, ps.wholesaleCost * ps.boxCapacity);
          this.pushLog(`🚨 حرامي سرق كرتونة ${ps.labelAr} من المخزن!`);
          this.persistGroup();
          return {
            productId: ps.id,
            labelAr: ps.labelAr,
            emoji: ps.emoji,
            units: ps.boxCapacity,
            maxUnits: ps.boxCapacity,
            value,
          };
        }
      }
    }

    const candidates = furnitureId
      ? ([this.state.furniture.get(furnitureId)].filter(Boolean) as FurnitureSlotState[])
      : Array.from(this.state.furniture.values());
    for (const f of candidates) {
      if (f.kind === "counter_coral" || f.kind === "storage_rack") continue;
      const slots = this.getFurnitureSlots(f);
      const slIdx = slots.findIndex((sl) => Boolean(sl.productId) && sl.count > 0);
      if (slIdx >= 0) {
        const sl = slots[slIdx];
        const prod = MARKET_PRODUCT_MAP[sl.productId];
        const taken = Math.min(sl.count, Math.max(2, Math.ceil((prod?.boxCapacity || 8) / 2)));
        sl.count -= taken;
        const pid = sl.productId;
        if (sl.count <= 0) {
          sl.count = 0;
          sl.productId = "";
        }
        this.saveFurnitureSlots(f, slots);
        this.recalculateTotalStock();
        const value = Math.max(40, (prod?.wholesaleCost ?? 15) * taken);
        this.pushLog(`🚨 حرامي سرق ${taken}× ${prod?.labelAr || pid} من رفوف المحل!`);
        this.persistGroup();
        return {
          productId: pid,
          labelAr: prod?.labelAr || pid,
          emoji: prod?.emoji || "📦",
          units: taken,
          maxUnits: prod?.boxCapacity || 12,
          value,
        };
      }
    }

    // Fallback to any storage box inside the shop
    for (const ps of this.state.products.values()) {
      if (ps.storageBoxes > 0) {
        ps.storageBoxes -= 1;
        this.recalculateTotalStock();
        const value = Math.max(50, ps.wholesaleCost * ps.boxCapacity);
        this.pushLog(`🚨 حرامي سرق كرتونة ${ps.labelAr} من المخزن!`);
        this.persistGroup();
        return {
          productId: ps.id,
          labelAr: ps.labelAr,
          emoji: ps.emoji,
          units: ps.boxCapacity,
          maxUnits: ps.boxCapacity,
          value,
        };
      }
    }
    return null;
  }

  public grantStolenHeldBox(
    sessionId: string,
    box: { productId: string; labelAr: string; emoji: string; units: number; maxUnits: number },
  ): boolean {
    if (this.state.heldBoxes.has(sessionId)) return false;
    const held = new HeldBoxState();
    held.sessionId = sessionId;
    held.productId = box.productId;
    held.labelAr = box.labelAr;
    held.emoji = box.emoji;
    held.units = box.units;
    held.maxUnits = box.maxUnits;
    held.boxCount = 1;
    held.extraBoxesJson = "[]";
    this.state.heldBoxes.set(sessionId, held);
    return true;
  }

  public confiscateHeldBox(sessionId: string): boolean {
    if (!this.state.heldBoxes.has(sessionId)) return false;
    this.state.heldBoxes.delete(sessionId);
    return true;
  }

  public restoreStolenBox(box: { productId: string; labelAr: string; emoji: string; units: number; maxUnits: number }) {
    this.boxSeq += 1;
    const sb = new SidewalkBoxState();
    sb.id = `box_${this.boxSeq}`;
    sb.productId = box.productId;
    sb.labelAr = box.labelAr;
    sb.emoji = box.emoji;
    sb.units = box.units;
    sb.maxUnits = box.maxUnits;
    this.state.sidewalkBoxes.set(sb.id, sb);
    this.recalculateTotalStock();
    this.persistGroup(true);
  }

  public applyTheftCatchPenalty(fineCash: number, banShifts: number, victimShopName: string): number {
    this.state.meta.theftOffenseCount = Math.max(0, Number(this.state.meta.theftOffenseCount || 0)) + 1;
    const deducted = Math.min(this.state.cash, Math.max(0, Math.round(fineCash)));
    this.state.cash = Math.max(0, this.state.cash - deducted);
    if (deducted > 0) {
      this.recordLedger("expense", "event", `غرامة سرقة (${victimShopName})`, deducted);
    }
    this.state.reputation = clamp(this.state.reputation - 5, 0, 100);
    if (banShifts > 0) {
      this.state.meta.orderBanShiftsLeft = Math.max(this.state.meta.orderBanShiftsLeft || 0, banShifts);
      this.pushLog(
        `🚫 اتقبض عليك في سرقة متكررة! غرامة -${deducted} ج.م + حظر طلب بضاعة لمدة ${banShifts} شيفت!`,
      );
    } else {
      this.pushLog(`🚓 اتقبض عليك أثناء السرقة! غرامة -${deducted} ج.م لمحل ${victimShopName}`);
    }
    this.persistGroup(true);
    return deducted;
  }

  public receiveTheftCompensation(amount: number, thiefName: string) {
    const safeAmt = Math.max(0, Math.round(amount));
    if (safeAmt > 0) {
      this.state.cash += safeAmt;
      this.recordLedger("income", "event", `تعويض ضبط حرامي (${thiefName})`, safeAmt);
    }
    this.state.reputation = clamp(this.state.reputation + 2, 0, 100);
    this.pushLog(`🚓 تم ضبط الحرامي ${thiefName} واسترداد البضاعة (+${safeAmt} ج.م تعويض)!`);
    this.persistGroup(true);
  }

  public grantFakkaReward(cashDelta: number, repDelta: number, xpDelta: number, labelAr: string) {
    const safeCash = Math.max(0, Math.round(cashDelta));
    if (safeCash > 0) {
      this.state.cash += safeCash;
      this.recordLedger("income", "tips", labelAr, safeCash);
    }
    if (repDelta !== 0) {
      this.state.reputation = clamp(this.state.reputation + repDelta, 0, 100);
    }
    if (xpDelta > 0) {
      this.grantShopXp(xpDelta);
    }
    this.state.meta.fakkaCompletedCount = Math.max(0, Number(this.state.meta.fakkaCompletedCount || 0)) + 1;
    this.pushLog(`${labelAr} (+${safeCash} ج.م)`);
    this.persistGroup(true);
  }

  private pushLog(msg: string) {
    this.state.logFeed.unshift(msg);
    while (this.state.logFeed.length > 12) {
      this.state.logFeed.pop();
    }
  }
}

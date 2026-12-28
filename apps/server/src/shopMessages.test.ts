import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Client } from "colyseus";
import {
  HIDDEN_LEGACY_ORDER_IDS,
  checkProductOrderAccess,
  getProductCategoryId,
} from "@mashro3/shared";
import { gameStore, ensureSupermarketData } from "./store";
import { StoreController, type StoreRoomBridge } from "./rooms/StoreController";
import { StoreState } from "./rooms/StoreSchemas";
import { STORE_MESSAGE_TYPES } from "./rooms/shopMessageTypes";
import {
  PUBLIC_CHAT_MAX_HISTORY,
  PUBLIC_CHAT_MAX_LENGTH,
  processPublicChatMessage,
} from "./rooms/publicChatHelper";

function createTestController() {
  const state = new StoreState();
  state.storeId = "store_lot_A";
  state.level = 2;
  state.cash = 2000;
  const toasts: Array<{ type: string; text: string }> = [];
  const bridge: StoreRoomBridge = {
    getPlayer: () => undefined,
    getStorePlayerCount: () => 1,
    broadcastToStore: () => {},
    onStoreMetricsUpdated: () => {},
  };
  const client = {
    send: (type: string, payload: unknown) => {
      if (type === "toast" && payload && typeof payload === "object") {
        const t = payload as { type?: string; text?: string };
        toasts.push({ type: String(t.type || ""), text: String(t.text || "") });
      }
    },
  } as unknown as Client;
  const controller = new StoreController(state, bridge);
  return { controller, state, client, toasts };
}

describe("ShopRoom store message forwarding", () => {
  it("forwards every message handled by StoreController.handleMessage (incl. unlock_category)", () => {
    const source = readFileSync(new URL("./rooms/StoreController.ts", import.meta.url), "utf8");
    const handledCases = [...source.matchAll(/case\s+"([a-z_]+)"\s*:/g)].map((m) => m[1]);
    assert.ok(handledCases.length > 40, "expected to discover StoreController message cases");

    const forwarded = new Set<string>([...STORE_MESSAGE_TYPES]);
    const missing = handledCases.filter((type) => !forwarded.has(type));
    assert.deepEqual(missing, [], `StoreController cases missing from STORE_MESSAGE_TYPES: ${missing.join(", ")}`);
    assert.equal(forwarded.size, STORE_MESSAGE_TYPES.length, "STORE_MESSAGE_TYPES must not contain duplicates");
    assert.ok(forwarded.has("unlock_category"), "unlock_category must be forwarded to StoreController");
  });
});

describe("StoreController unlock_category handler", () => {
  it("unlocks a category license, deducts cash, and persists it in state meta", () => {
    const { controller, state, client, toasts } = createTestController();
    const handled = controller.handleMessage("unlock_category", client, { categoryId: "bakery" });
    assert.equal(handled, true);
    assert.equal(state.cash, 1400);
    const unlocked = JSON.parse(state.meta.unlockedCategoriesJson) as string[];
    assert.ok(unlocked.includes("bakery"));
    assert.ok(unlocked.includes("dairy_drinks"));
    assert.ok(unlocked.includes("snacks_grocery"));
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].type, "success");
    assert.ok(toasts[0].text.includes("تم فتح رخصة"));
  });

  it("rejects unlocking when the shop level is too low", () => {
    const { controller, state, client, toasts } = createTestController();
    state.level = 1;
    state.cash = 5000;
    controller.handleMessage("unlock_category", client, { categoryId: "bakery" });
    assert.equal(state.cash, 5000);
    assert.ok(!(JSON.parse(state.meta.unlockedCategoriesJson) as string[]).includes("bakery"));
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].type, "error");
    assert.ok(toasts[0].text.includes("مستوى محل 2"));
  });

  it("rejects unlocking when cash is insufficient", () => {
    const { controller, state, client, toasts } = createTestController();
    state.cash = 500;
    controller.handleMessage("unlock_category", client, { categoryId: "bakery" });
    assert.equal(state.cash, 500);
    assert.ok(!(JSON.parse(state.meta.unlockedCategoriesJson) as string[]).includes("bakery"));
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].type, "error");
    assert.ok(toasts[0].text.includes("600"));
  });

  it("does not charge twice for an already unlocked category", () => {
    const { controller, state, client, toasts } = createTestController();
    controller.handleMessage("unlock_category", client, { categoryId: "bakery" });
    const cashAfterFirst = state.cash;
    toasts.length = 0;
    controller.handleMessage("unlock_category", client, { categoryId: "bakery" });
    assert.equal(state.cash, cashAfterFirst);
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].type, "info");
    assert.ok(toasts[0].text.includes("مفعّلة بالفعل"));
  });

  it("unlocks deli_cheese and meat_poultry_fish cleanly without double-lock", () => {
    const { controller, state, client } = createTestController();
    state.level = 2;
    state.cash = 10_000;

    // Unlocking deli_cheese syncs dairy dept and lets player buy dept_deli_cheese + order rhodes_cheese
    controller.handleMessage("unlock_category", client, { categoryId: "deli_cheese" });
    const unlocked = JSON.parse(state.meta.unlockedCategoriesJson) as string[];
    const depts = JSON.parse(state.meta.departmentsJson) as Record<string, number>;
    assert.ok(unlocked.includes("deli_cheese"));
    assert.equal(depts.dairy, 1);

    controller.handleMessage("buy_furniture", client, { kind: "dept_deli_cheese", gx: 2, gz: 4, rot: 0 });
    controller.handleMessage("pc_place_order", client, { items: [{ productId: "rhodes_cheese", boxes: 1 }] });
    assert.equal(state.deliveries.size, 1);

    // Unlocking meat_poultry_fish + dept_butcher_fish lets player order baladi_beef
    controller.handleMessage("unlock_category", client, { categoryId: "meat_poultry_fish" });
    controller.handleMessage("buy_furniture", client, { kind: "dept_butcher_fish", gx: 5, gz: 4, rot: 0 });
    controller.handleMessage("pc_place_order", client, { items: [{ productId: "baladi_beef", boxes: 1 }] });
    assert.equal(state.deliveries.size, 2);
  });

  it("activates 60s marketing boost on run_post and prevents double-claiming weekly quests", () => {
    const { controller, state, client, toasts } = createTestController();
    state.cash = 5000;

    controller.handleMessage("run_post", client, {});
    assert.ok(state.meta.marketingBoostEndsAt > Date.now() + 50_000);
    assert.ok(state.meta.marketingBoostSecondsLeft > 0);

    // Ensure store has a shelf so pc_place_order equipment check passes
    controller.handleMessage("buy_furniture", client, { kind: "shelf_mint", gx: 2, gz: 4, rot: 0 });

    // Complete order_boxes weekly quest (target = 10)
    const weekly = JSON.parse(state.meta.weeklyQuestsJson) as Array<{ id: string; kind: string; progress: number; target: number; rewardCash: number; claimed: boolean }>;
    const orderQuest = weekly.find((q) => q.kind === "order_boxes")!;
    assert.ok(orderQuest);
    controller.handleMessage("pc_place_order", client, { items: [{ productId: "chipsy_bag", boxes: 10 }] });
    const afterOrder = JSON.parse(state.meta.weeklyQuestsJson) as typeof weekly;
    const updatedOrderQuest = afterOrder.find((q) => q.id === orderQuest.id)!;
    assert.equal(updatedOrderQuest.progress, updatedOrderQuest.target);

    const cashBeforeClaim = state.cash;
    toasts.length = 0;
    controller.handleMessage("claim_weekly_quest", client, { questId: orderQuest.id });
    assert.equal(state.cash, cashBeforeClaim + orderQuest.rewardCash);

    // Second claim attempt must NOT add cash twice
    controller.handleMessage("claim_weekly_quest", client, { questId: orderQuest.id });
    assert.equal(state.cash, cashBeforeClaim + orderQuest.rewardCash);
  });

  it("enforces server-authoritative sender/role, length cap, rate limit & bounded history in public_chat", () => {
    const lastSent = new Map<string, number>();
    let history: ReturnType<typeof processPublicChatMessage> extends infer R
      ? R extends { ok: true; history: infer H }
        ? H
        : never
      : never = [];

    const longText = "أ".repeat(PUBLIC_CHAT_MAX_LENGTH + 30);
    const res1 = processPublicChatMessage({
      sessionId: "s1",
      senderName: "أحمد_السيرفر",
      role: "manager",
      rawText: longText,
      lastSentBySession: lastSent,
      history,
      now: 10_000,
    });
    assert.equal(res1.ok, true);
    if (res1.ok) {
      assert.equal(res1.entry.senderName, "أحمد_السيرفر");
      assert.equal(res1.entry.role, "manager");
      assert.equal(res1.entry.text.length, PUBLIC_CHAT_MAX_LENGTH);
      history = res1.history;
    }

    // Rate limit rejects immediate second message
    const resSpam = processPublicChatMessage({
      sessionId: "s1",
      senderName: "أحمد_السيرفر",
      role: "manager",
      rawText: "رسالة سريعة",
      lastSentBySession: lastSent,
      history,
      now: 10_500,
    });
    assert.equal(resSpam.ok, false);

    // History cap never exceeds PUBLIC_CHAT_MAX_HISTORY
    for (let i = 0; i < PUBLIC_CHAT_MAX_HISTORY + 10; i++) {
      const r = processPublicChatMessage({
        sessionId: "s1",
        senderName: "أحمد_السيرفر",
        role: "manager",
        rawText: `msg_${i}`,
        lastSentBySession: lastSent,
        history,
        now: 20_000 + i * 2000,
      });
      if (r.ok) history = r.history;
    }
    assert.equal(history.length, PUBLIC_CHAT_MAX_HISTORY);
  });

  it("enforces fine on 1st catch, 2-shift pc_place_order ban on 2nd catch, and fakka rewards", () => {
    const { controller, state, client, toasts } = createTestController();
    state.cash = 5000;
    controller.handleMessage("buy_furniture", client, { kind: "shelf_mint", gx: 2, gz: 4, rot: 0 });

    // 1st offense caught: fine deducted, no order ban yet
    const fine1 = controller.applyTheftCatchPenalty(400, 0, "ماركت الصديق");
    assert.equal(fine1, 400);
    assert.equal(state.meta.theftOffenseCount, 1);
    assert.equal(state.meta.orderBanShiftsLeft, 0);

    // 2nd offense caught: 2-shift wholesale order ban applied
    const fine2 = controller.applyTheftCatchPenalty(420, 2, "ماركت الصديق");
    assert.equal(fine2, 420);
    assert.equal(state.meta.theftOffenseCount, 2);
    assert.equal(state.meta.orderBanShiftsLeft, 2);

    // pc_place_order must be blocked during those 2 shifts
    toasts.length = 0;
    controller.handleMessage("pc_place_order", client, { items: [{ productId: "chipsy_bag", boxes: 1 }] });
    assert.equal(state.deliveries.size, 0);
    assert.equal(toasts[0]?.type, "error");
    assert.ok(toasts[0]?.text.includes("محظور"));

    // End 2 shifts -> ban clears and order works again
    controller.handleMessage("start_shift", client, {});
    controller.handleMessage("end_shift_early", client, {});
    assert.equal(state.meta.orderBanShiftsLeft, 1);
    controller.handleMessage("start_shift", client, {});
    controller.handleMessage("end_shift_early", client, {});
    assert.equal(state.meta.orderBanShiftsLeft, 0);

    controller.handleMessage("pc_place_order", client, { items: [{ productId: "chipsy_bag", boxes: 1 }] });
    assert.equal(state.deliveries.size, 1);

    // Stealing sidewalk box & restoring it + granting fakka reward
    controller.restoreStolenBox({
      productId: "chipsy_bag",
      labelAr: "كيس شيبسي",
      emoji: "🥔",
      units: 12,
      maxUnits: 12,
    });
    assert.equal(state.sidewalkBoxes.size, 1);
    const stolen = controller.stealSidewalkBox();
    assert.ok(stolen);
    assert.equal(stolen.productId, "chipsy_bag");
    assert.equal(state.sidewalkBoxes.size, 0);

    const cashBeforeFakka = state.cash;
    controller.grantFakkaReward(35, 2, 20, "فكة 100 ج.م");
    assert.equal(state.cash, cashBeforeFakka + 35);
    assert.equal(state.meta.fakkaCompletedCount, 1);
  });

  it("never assigns or requests locked-category or hidden legacy products at Lv 1, and unlocks meat demand once licensed + equipped", () => {
    const group = gameStore.createGroup("Lv1 Demand Guard");
    const sm = ensureSupermarketData(group);
    assert.equal(sm.storageBoxes.baladi_beef || 0, 0);
    assert.equal(sm.storageBoxes.apple_fresh || 0, 0);
    assert.equal(sm.storageBoxes.baladi_bread || 0, 0);

    const { controller, state, client } = createTestController();
    controller.initFromGroupAndPlot(group);
    // Simulate shift 2 after opening window to exercise activePool + trend selection
    state.shiftNumber = 2;
    state.cash = 10_000;

    const internal = controller as unknown as {
      spawnCustomerAgent: () => void;
      getCustomerDemandPool: () => Array<{ id: string }>;
      exportFurnitureList: () => Array<{ kind: string }>;
    };

    for (let s = 0; s < 5; s++) {
      controller.handleMessage("start_shift", client, {});
      assert.ok(state.meta.trendingProductId);
      assert.equal(HIDDEN_LEGACY_ORDER_IDS.has(state.meta.trendingProductId), false);
      assert.notEqual(getProductCategoryId(state.meta.trendingProductId), "meat_poultry_fish");
      for (let i = 0; i < 6; i++) {
        internal.spawnCustomerAgent();
      }
      controller.handleMessage("end_shift_early", client, {});
    }

    const insights = JSON.parse(state.meta.marketInsightsJson) as Record<string, { requests: number }>;
    const unlocked = JSON.parse(state.meta.unlockedCategoriesJson) as string[];
    const furn = internal.exportFurnitureList();
    for (const pid of Object.keys(insights)) {
      assert.equal(HIDDEN_LEGACY_ORDER_IDS.has(pid), false, `Hidden legacy SKU ${pid} should not be requested`);
      assert.equal(
        checkProductOrderAccess(pid, unlocked, furn).allowed,
        true,
        `Locked SKU ${pid} should not be requested at Lv 1`,
      );
    }

    // Unlock meat_poultry_fish + place dept_butcher_fish -> meat products enter demand pool
    state.level = 2;
    controller.handleMessage("unlock_category", client, { categoryId: "meat_poultry_fish" });
    controller.handleMessage("buy_furniture", client, { kind: "dept_butcher_fish", gx: 2, gz: 4, rot: 0 });
    const poolIds = new Set(internal.getCustomerDemandPool().map((p) => p.id));
    assert.ok(poolIds.has("baladi_beef"));
    assert.ok(poolIds.has("fresh_shrimp"));
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Client } from "colyseus";
import { MARKET_PRODUCTS, type LiveTaskRecord } from "@mashro3/shared";
import { gameStore, ensureSupermarketData } from "./store";
import { StoreController, type StoreRoomBridge } from "./rooms/StoreController";
import { StoreState } from "./rooms/StoreSchemas";

function createControllerWithTasks(xp = 450) {
  const group = gameStore.createGroup("Test Recurring Quests");
  group.xp = xp;
  group.cash = 5000;
  const sm = ensureSupermarketData(group);
  const dailyTask: LiveTaskRecord = {
    id: `day_1:d_update_prices_${Math.random().toString(36).slice(2, 6)}`,
    milestoneId: "d_update_prices",
    kind: "update_prices",
    titleAr: "عدّل أسعار 2 منتجات من MarketOS",
    emoji: "🏷️",
    target: 2,
    progress: 0,
    rewardCash: 250,
    rewardXp: 120,
    completed: false,
    claimed: false,
    dayNumber: 1,
    daily: true,
  };
  sm.liveTasks = [dailyTask, ...(sm.liveTasks || []).filter((t) => !t.daily).slice(0, 2)];
  sm.currentDay = 1;
  sm.completedTaskIds = [];
  sm.claimedQuestIds = [];
  sm.previousDayQuestIds = [];

  const state = new StoreState();
  const toasts: Array<{ type: string; text: string }> = [];
  const bridge: StoreRoomBridge = {
    getPlayer: () => undefined,
    getStorePlayerCount: () => 1,
    broadcastToStore: (_storeId, type, data) => {
      if (type === "toast" && data && typeof data === "object") {
        const t = data as { type?: string; text?: string };
        toasts.push({ type: String(t.type || ""), text: String(t.text || "") });
      }
    },
    onStoreMetricsUpdated: () => {},
  };
  const client = {
    sessionId: "sess_test",
    send: (type: string, payload: unknown) => {
      if (type === "toast" && payload && typeof payload === "object") {
        const t = payload as { type?: string; text?: string };
        toasts.push({ type: String(t.type || ""), text: String(t.text || "") });
      }
    },
  } as unknown as Client;
  const controller = new StoreController(state, bridge);
  controller.initFromGroupAndPlot(group);
  return { controller, state, group, sm, client, toasts, dailyTask };
}

function readLiveTasks(state: StoreState): LiveTaskRecord[] {
  return JSON.parse(state.meta.liveTasksJson || "[]") as LiveTaskRecord[];
}

function completeDailyPriceTask(controller: StoreController, client: Client) {
  const product = MARKET_PRODUCTS[0];
  for (let i = 0; i < 2; i++) {
    controller.handleMessage("set_product_price", client, {
      productId: product.id,
      price: product.recommendedPrice,
    });
  }
}

describe("new groups start with recurring daily quests", () => {
  it("creates a 3-task starter batch mixing milestones with a scaleable daily quest", () => {
    const group = gameStore.createGroup("Fresh Daily Quest Shop");
    const tasks = ensureSupermarketData(group).liveTasks || [];
    assert.equal(tasks.length, 3);
    const daily = tasks.filter((t) => t.daily);
    assert.ok(daily.length >= 1, "new groups should see a recurring daily quest on day 1");
    assert.ok(daily.every((t) => t.progress === 0 && !t.completed && !t.claimed));
    assert.ok(tasks.filter((t) => !t.daily).length <= 2);
  });
});

describe("StoreController recurring daily quest flow", () => {
  it("tracks daily progress via store actions, pays cash + XP, levels up, and blocks double claims", () => {
    const { controller, state, client, dailyTask } = createControllerWithTasks(450);
    assert.equal(state.level, 1);
    const cashBefore = state.cash;

    controller.handleMessage("set_product_price", client, {
      productId: MARKET_PRODUCTS[0].id,
      price: MARKET_PRODUCTS[0].recommendedPrice,
    });
    let task = readLiveTasks(state).find((t) => t.id === dailyTask.id)!;
    assert.equal(task.progress, 1);
    assert.equal(task.completed, false);

    controller.handleMessage("set_product_price", client, {
      productId: MARKET_PRODUCTS[0].id,
      price: MARKET_PRODUCTS[0].recommendedPrice,
    });
    task = readLiveTasks(state).find((t) => t.id === dailyTask.id)!;
    assert.equal(task.progress, 2);
    assert.equal(task.completed, true);

    // Cannot claim before completion? verify with fresh task would be separate; here claim completed
    controller.handleMessage("claim_live_task", client, { taskId: dailyTask.id });
    assert.equal(state.cash, cashBefore + dailyTask.rewardCash);
    assert.equal(state.level, 2, "claiming a daily quest must be able to level up the shop");
    assert.equal(state.xp, 450 + 8 + dailyTask.rewardXp);
    const claimedKeys = JSON.parse(state.meta.claimedQuestIdsJson) as string[];
    assert.ok(claimedKeys.includes("day_1:d_update_prices"));
    const settled = readLiveTasks(state).find((t) => t.id === dailyTask.id)!;
    assert.equal(settled.claimed, true);
    assert.equal(settled.completed, true);

    // Double claim must be ignored (single atomic side effect)
    const cashAfterClaim = state.cash;
    const xpAfterClaim = state.xp;
    controller.handleMessage("claim_live_task", client, { taskId: dailyTask.id });
    assert.equal(state.cash, cashAfterClaim);
    assert.equal(state.xp, xpAfterClaim);
  });

  it("auto-grants completed unclaimed daily rewards at shift end and rotates fresh daily quests", () => {
    const { controller, state, client, dailyTask } = createControllerWithTasks(450);
    completeDailyPriceTask(controller, client);

    state.shiftActive = true;
    controller.handleMessage("end_shift_early", client, {});

    // Day advanced and fresh quests (with at least one recurring daily) were generated
    assert.equal(state.meta.currentDay, 2);
    const nextTasks = readLiveTasks(state);
    assert.equal(nextTasks.length, 3);
    assert.ok(nextTasks.every((t) => t.dayNumber === 2 && !t.claimed));
    assert.ok(nextTasks.some((t) => t.daily), "new day must include a recurring daily quest");
    assert.ok(!nextTasks.some((t) => t.id === dailyTask.id));

    // The completed-but-unclaimed daily task was auto-settled before rotation
    const claimedKeys = JSON.parse(state.meta.claimedQuestIdsJson) as string[];
    assert.ok(claimedKeys.includes("day_1:d_update_prices"));
    const ledger = JSON.parse(state.meta.ledgerJson || "[]") as Array<{ labelAr: string; amount: number }>;
    assert.ok(
      ledger.some((e) => e.labelAr.includes("تلقائي") && e.amount === dailyTask.rewardCash),
      "auto-claimed reward must be recorded in the ledger",
    );
    // 450 start + 8 pricing XP + 120 reward XP + 25 shift XP
    assert.equal(state.xp, 450 + 8 + dailyTask.rewardXp + 25);
    assert.equal(state.level, 2, "shift XP + quest XP crossing 500 must raise the shop level");
    // Recurring templates must never be persisted as completed one-time milestones
    const sm = ensureSupermarketData(gameStore.getGroup(state.groupId)!);
    assert.ok(!sm.completedTaskIds?.includes("d_update_prices"));
  });
});

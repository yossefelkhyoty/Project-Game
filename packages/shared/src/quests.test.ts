import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MILESTONE_QUEST_POOL } from "./progression";
import {
  DAILY_QUEST_TEMPLATES,
  computeDailyQuestScale,
  createDailyQuestFromTemplate,
  makeQuestKey,
  rotateDailyQuests,
  syncAndPickSmartQuests,
  type StoreQuestContext,
} from "./QuestManager";

function baseContext(overrides: Partial<StoreQuestContext> = {}): StoreQuestContext {
  return {
    furniture: [],
    unlockedDepartments: ["essentials"],
    unlockedCategories: ["dairy_drinks", "snacks_grocery"],
    gridTier: 1,
    level: 1,
    reputation: 25,
    ambienceScore: 38,
    starRating: 3.2,
    cash: 3000,
    cleanliness: 82,
    decorCount: 0,
    cameraInstalled: false,
    aiCashierHired: false,
    porterHired: false,
    completedMilestoneIds: [],
    currentDay: 1,
    claimedQuestIds: [],
    previousDayQuestIds: [],
    ...overrides,
  };
}

describe("recurring daily quests", () => {
  it("keeps at least one endless daily quest in every new-day rotation alongside milestones", () => {
    const rotated = rotateDailyQuests(
      2,
      baseContext({ level: 2 }),
      ["m_buy_shelf", "m_stock_full", "m_order_wholesale"],
      3,
    );
    assert.equal(rotated.tasks.length, 3);
    const dailyTasks = rotated.tasks.filter((t) => t.daily);
    const milestoneTasks = rotated.tasks.filter((t) => !t.daily);
    assert.ok(dailyTasks.length >= 1, "expected at least one recurring daily quest");
    assert.ok(milestoneTasks.length <= 2, "milestones must leave room for a recurring daily quest");
    assert.ok(!rotated.tasks.some((t) => t.milestoneId === "m_buy_shelf"));
    assert.ok(rotated.tasks.every((t) => t.dayNumber === 2 && !t.claimed));
    for (const task of dailyTasks) {
      assert.equal(task.progress, 0);
      assert.equal(task.completed, false);
      assert.ok(!task.titleAr.includes("{target}"), "title template must be interpolated");
      assert.ok(task.rewardCash > 0 && task.rewardXp > 0);
    }
  });

  it("never runs out of quests after all milestones are completed", () => {
    const allMilestones = MILESTONE_QUEST_POOL.map((q) => q.milestoneId || q.id);
    const ctx = baseContext({
      level: 3,
      completedMilestoneIds: allMilestones,
      currentDay: 12,
    });
    const rotated = rotateDailyQuests(
      12,
      ctx,
      ["d_checkout", "d_stock_items", "d_profit"],
      3,
    );
    assert.equal(rotated.tasks.length, 3);
    assert.ok(rotated.tasks.every((t) => t.daily === true));
    const ids = rotated.tasks.map((t) => t.milestoneId);
    assert.equal(new Set(ids).size, 3, "daily quests in a batch must be distinct");
    assert.ok(!ids.includes("d_checkout"));
    assert.ok(!ids.includes("d_stock_items"));
    assert.ok(!ids.includes("d_profit"));
    assert.ok(rotated.tasks.every((t) => t.progress === 0 && !t.completed && !t.claimed));
  });

  it("scales daily quest targets and cash/XP rewards with shop level and respects caps", () => {
    const profit = DAILY_QUEST_TEMPLATES.find((t) => t.id === "d_profit")!;
    const lvl1 = computeDailyQuestScale(profit, 1);
    const lvl3 = computeDailyQuestScale(profit, 3);
    const lvl6 = computeDailyQuestScale(profit, 6);
    const capped = computeDailyQuestScale(profit, 99);

    assert.equal(lvl1.target, 700);
    assert.ok(lvl3.target > lvl1.target);
    assert.ok(lvl6.target > lvl3.target);
    assert.ok(lvl6.rewardCash > lvl3.rewardCash && lvl3.rewardCash > lvl1.rewardCash);
    assert.ok(lvl6.rewardXp > lvl3.rewardXp && lvl3.rewardXp > lvl1.rewardXp);
    assert.equal(capped.target, profit.maxTarget);
    assert.ok(capped.target % (profit.targetStep || 1) === 0);

    const quest = createDailyQuestFromTemplate(profit, baseContext({ level: 2 }), 4);
    assert.equal(quest.daily, true);
    assert.equal(quest.milestoneId, "d_profit");
    assert.equal(quest.dayNumber, 4);
    assert.ok(quest.id.startsWith(makeQuestKey(4, "d_profit")));
    assert.ok(quest.titleAr.includes(String(quest.target)));
  });

  it("never retro-completes recurring daily quests from existing store state", () => {
    const fullFurniture = Array.from({ length: 5 }, () => ({
      kind: "shelf_mint",
      slots: [{ productId: "milk", count: 12, maxCount: 12 }],
    }));
    const daily = createDailyQuestFromTemplate(
      DAILY_QUEST_TEMPLATES.find((t) => t.id === "d_full_shelf")!,
      baseContext({ level: 3 }),
      2,
    );
    assert.equal(daily.target, 2);
    const inProgress = { ...daily, progress: 1 };
    const res = syncAndPickSmartQuests(
      [inProgress],
      baseContext({
        furniture: fullFurniture,
        level: 3,
        currentDay: 2,
        customersServedToday: 99,
      }),
      3,
    );
    const kept = res.tasks.find((t) => t.id === inProgress.id);
    assert.ok(kept, "existing daily quest must stay in the active batch");
    assert.equal(kept.progress, 1, "daily progress must stay delta-based, not overwritten by store totals");
    assert.equal(kept.completed, false);
    assert.equal(res.tasks.length, 3);
  });
});

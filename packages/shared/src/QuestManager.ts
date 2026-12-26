import { clamp } from "./economy";
import { MILESTONE_QUEST_POOL } from "./progression";
import type { LiveTaskRecord } from "./types";

export type QuestStage = "starter" | "growth" | "mastery";

export interface StoreQuestSlotSnapshot {
  productId?: string;
  count?: number;
  maxCount?: number;
}

export interface StoreQuestContext {
  furniture: Array<{
    kind: string;
    tier?: number;
    slots?: StoreQuestSlotSnapshot[];
  }>;
  unlockedDepartments: string[];
  unlockedCategories?: string[];
  gridTier: number;
  level: number;
  reputation: number;
  ambienceScore: number;
  starRating: number;
  cash: number;
  cleanliness: number;
  decorCount: number;
  cameraInstalled: boolean;
  acInstalled?: boolean;
  securityGatesInstalled?: boolean;
  aiCashierHired: boolean;
  porterHired: boolean;
  customersServedToday?: number;
  shiftProfit?: number;
  overpricedComplaints?: number;
  completedMilestoneIds: string[];
  currentDay?: number;
  claimedQuestIds?: string[];
  previousDayQuestIds?: string[];
}

export function makeQuestKey(dayNumber: number, questId: string): string {
  const safeDay = Math.max(1, Math.floor(dayNumber || 1));
  return `day_${safeDay}:${questId}`;
}

const STARTER_MILESTONE_IDS = new Set([
  "m_buy_shelf",
  "m_unlock_license",
  "m_stock_full",
  "m_trash_clean",
  "m_order_wholesale",
]);

const GROWTH_MILESTONE_IDS = new Set([
  "m_expand_or_fridge",
  "m_serve_customers",
  "m_decor_custom",
  "m_hire_security",
]);

export function getQuestStage(milestoneId: string): QuestStage {
  if (STARTER_MILESTONE_IDS.has(milestoneId)) return "starter";
  if (GROWTH_MILESTONE_IDS.has(milestoneId)) return "growth";
  return "mastery";
}

export function computeRetroactiveQuestProgress(
  kind: LiveTaskRecord["kind"],
  ctx: StoreQuestContext,
  existingProgress = 0,
): number {
  const furn = ctx.furniture || [];
  switch (kind) {
    case "buy_shelf": {
      const shelfCount = furn.filter((f) => f.kind === "shelf_mint").length;
      return Math.max(existingProgress, Math.max(0, shelfCount - 1));
    }
    case "unlock_dept": {
      const unlockedExtra = (ctx.unlockedDepartments || []).filter((d) => d !== "essentials").length;
      return Math.max(existingProgress, unlockedExtra);
    }
    case "stock_full_shelf": {
      let fullSlots = 0;
      for (const f of furn) {
        for (const sl of f.slots || []) {
          const cap = Math.max(1, sl.maxCount ?? 12);
          if (sl.productId && (sl.count ?? 0) >= cap) fullSlots += 1;
        }
      }
      return Math.max(existingProgress, fullSlots);
    }
    case "expand_or_fridge": {
      const fridgeCount = furn.filter((f) => f.kind === "fridge_double").length;
      const expanded = Math.max(0, (ctx.gridTier || 1) - 1);
      const extraFridges = Math.max(0, fridgeCount - 1);
      return Math.max(existingProgress, expanded + extraFridges);
    }
    case "rep_ambience_45": {
      const combined = Math.round(((ctx.reputation || 0) + (ctx.ambienceScore || 0)) * 0.5);
      return Math.max(existingProgress, combined);
    }
    case "buy_decor": {
      return Math.max(existingProgress, Math.max(0, ctx.decorCount || 0));
    }
    case "hire_helper": {
      const hasAnyUtility = Boolean(
        ctx.securityGatesInstalled ||
          ctx.acInstalled ||
          ctx.porterHired ||
          ctx.aiCashierHired ||
          ctx.cameraInstalled,
      );
      return Math.max(existingProgress, hasAnyUtility ? 1 : 0);
    }
    case "buy_specialty": {
      const specCount = furn.filter(
        (f) =>
          String(f.kind || "").startsWith("dept_") ||
          f.kind === "ice_cream_freezer" ||
          f.kind === "bakery_rack" ||
          f.kind === "coffee_station",
      ).length;
      return Math.max(existingProgress, specCount);
    }
    case "profit_2500": {
      if ((ctx.overpricedComplaints ?? 0) > 0) return existingProgress;
      return Math.max(existingProgress, Math.max(0, Math.round(ctx.shiftProfit ?? 0)));
    }
    case "checkout_customers": {
      return Math.max(existingProgress, Math.max(0, ctx.customersServedToday ?? 0));
    }
    case "keep_clean": {
      return Math.max(existingProgress, Math.round(ctx.cleanliness ?? 0));
    }
    default:
      return existingProgress;
  }
}

export interface QuestSyncResult {
  tasks: LiveTaskRecord[];
  newlySkippedStarterIds: string[];
}

/**
 * Evaluates active quests retroactively against current store state, skips trivial starter quests
 * whose conditions are already completely satisfied before assignment, and fills remaining slots
 * strictly from non-repeating progression-ordered milestones (Starter -> Growth -> Mastery).
 */
export function syncAndPickSmartQuests(
  currentTasks: LiveTaskRecord[],
  ctx: StoreQuestContext,
  desiredCount = 3,
): QuestSyncResult {
  const currentDay = Math.max(1, Math.floor(ctx.currentDay || 1));
  const doneSet = new Set<string>(ctx.completedMilestoneIds || []);
  const claimedSet = new Set<string>(ctx.claimedQuestIds || []);
  const prevDaySet = new Set<string>(ctx.previousDayQuestIds || []);
  const unlockedCats = new Set<string>(ctx.unlockedCategories || ["dairy_drinks", "snacks_grocery"]);
  const newlySkippedStarterIds: string[] = [];

  // 1. Update all currently active tasks retroactively
  const updatedTasks: LiveTaskRecord[] = currentTasks.map((t) => {
    const baseId = t.milestoneId || t.id;
    const dayNum = t.dayNumber ?? currentDay;
    const questKey = makeQuestKey(dayNum, baseId);
    const alreadyClaimed = Boolean(t.claimed || claimedSet.has(questKey));
    const rawProgress = computeRetroactiveQuestProgress(t.kind, ctx, t.progress);
    const nextProgress = clamp(rawProgress, 0, t.target);
    return {
      ...t,
      dayNumber: dayNum,
      progress: nextProgress,
      completed: t.completed || nextProgress >= t.target,
      claimed: alreadyClaimed,
    };
  });

  if (updatedTasks.length >= desiredCount) {
    return { tasks: updatedTasks.slice(0, desiredCount), newlySkippedStarterIds };
  }

  const activeMilestoneIds = new Set(updatedTasks.map((t) => t.milestoneId || t.id));
  const stageWeight = (stage: QuestStage): number => (stage === "starter" ? 0 : stage === "growth" ? 1 : 2);

  const orderedPool = [...MILESTONE_QUEST_POOL].sort((a, b) => {
    const wa = stageWeight(getQuestStage(a.milestoneId || a.id));
    const wb = stageWeight(getQuestStage(b.milestoneId || b.id));
    return wa - wb;
  });

  const pickCandidate = (allowCompletedRecycle: boolean, allowPrevDayRecycle = false): void => {
    for (const tpl of orderedPool) {
      if (updatedTasks.length >= desiredCount) break;
      const mId = tpl.milestoneId || tpl.id;
      if (activeMilestoneIds.has(mId)) continue;
      if (tpl.requiredCategory && !unlockedCats.has(tpl.requiredCategory)) continue;
      const questKey = makeQuestKey(currentDay, mId);
      if (claimedSet.has(questKey)) continue;
      if (!allowCompletedRecycle && doneSet.has(mId)) continue;
      if (!allowPrevDayRecycle && prevDaySet.has(mId)) continue;

      const stage = getQuestStage(mId);
      // Gate mastery quests slightly unless earlier quests are done or player already leveled up
      if (!allowCompletedRecycle && stage === "mastery" && ctx.level < 2 && doneSet.size < 2) {
        continue;
      }

      const retro = computeRetroactiveQuestProgress(tpl.kind, ctx, 0);
      // Skip already-satisfied trivial starter quests so players aren't handed busywork they outgrew
      if (!allowCompletedRecycle && stage === "starter" && retro >= tpl.target) {
        doneSet.add(mId);
        newlySkippedStarterIds.push(mId);
        continue;
      }

      const clampedProgress = clamp(retro, 0, tpl.target);
      updatedTasks.push({
        ...tpl,
        id: `${questKey}_${Date.now().toString(36).slice(-4)}`,
        milestoneId: mId,
        dayNumber: currentDay,
        progress: clampedProgress,
        completed: clampedProgress >= tpl.target,
        claimed: false,
      });
      activeMilestoneIds.add(mId);
    }
  };

  // Pass 1: pick fresh uncompleted quests excluding previous day & locked categories
  pickCandidate(false, false);
  // Pass 2: relax mastery gating if needed while still avoiding doneSet & prevDaySet
  if (updatedTasks.length < desiredCount) {
    for (const tpl of orderedPool) {
      if (updatedTasks.length >= desiredCount) break;
      const mId = tpl.milestoneId || tpl.id;
      const questKey = makeQuestKey(currentDay, mId);
      if (activeMilestoneIds.has(mId) || doneSet.has(mId) || prevDaySet.has(mId) || claimedSet.has(questKey)) {
        continue;
      }
      if (tpl.requiredCategory && !unlockedCats.has(tpl.requiredCategory)) continue;
      const retro = clamp(computeRetroactiveQuestProgress(tpl.kind, ctx, 0), 0, tpl.target);
      updatedTasks.push({
        ...tpl,
        id: `${questKey}_${Date.now().toString(36).slice(-4)}`,
        milestoneId: mId,
        dayNumber: currentDay,
        progress: retro,
        completed: retro >= tpl.target,
        claimed: false,
      });
      activeMilestoneIds.add(mId);
    }
  }
  // Pass 3: recycle least-recently-used avoiding previous day first
  if (updatedTasks.length < desiredCount) {
    pickCandidate(true, false);
  }
  // Pass 4: absolute fallback if pool smaller than desiredCount
  if (updatedTasks.length < desiredCount) {
    pickCandidate(true, true);
  }

  return {
    tasks: updatedTasks,
    newlySkippedStarterIds,
  };
}

/**
 * Generates a fresh non-repeating batch of daily quests when advancing to a new day,
 * excluding quests completed/assigned on the previous day and filtering locked categories.
 */
export function rotateDailyQuests(
  currentDay: number,
  ctx: StoreQuestContext,
  previousDayQuestIds: string[],
  desiredCount = 3,
): QuestSyncResult {
  return syncAndPickSmartQuests(
    [],
    {
      ...ctx,
      currentDay,
      previousDayQuestIds,
    },
    desiredCount,
  );
}

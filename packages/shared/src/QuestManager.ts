import { clamp } from "./economy";
import { MILESTONE_QUEST_POOL } from "./progression";
import type { LiveTaskRecord, WeeklyQuestRecord } from "./types";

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

export interface DailyQuestTemplate {
  id: string;
  kind: LiveTaskRecord["kind"];
  emoji: string;
  /** Arabic title template; `{target}` is replaced with the scaled target. */
  titleAr: string;
  baseTarget: number;
  targetPerLevel: number;
  maxTarget: number;
  targetStep?: number;
  baseRewardCash: number;
  rewardCashPerLevel: number;
  baseRewardXp: number;
  rewardXpPerLevel: number;
  requiredCategory?: string;
  minLevel?: number;
}

/**
 * Endless pool of repeatable daily quests. Unlike MILESTONE_QUEST_POOL (a one-time
 * progression deck), these rotate every in-game day forever, scale with shop level,
 * and only count progress made during their own day (delta-tracked, never retroactive).
 */
export const DAILY_QUEST_TEMPLATES: DailyQuestTemplate[] = [
  {
    id: "d_checkout",
    kind: "checkout_customers",
    emoji: "🧾",
    titleAr: "حاسب {target} زباين على الكاشير",
    baseTarget: 4,
    targetPerLevel: 1,
    maxTarget: 12,
    baseRewardCash: 180,
    rewardCashPerLevel: 50,
    baseRewardXp: 100,
    rewardXpPerLevel: 35,
  },
  {
    id: "d_stock_items",
    kind: "stock_items",
    emoji: "📦",
    titleAr: "رصّ {target} قطعة بضاعة على الرفوف",
    baseTarget: 16,
    targetPerLevel: 8,
    maxTarget: 64,
    baseRewardCash: 160,
    rewardCashPerLevel: 40,
    baseRewardXp: 90,
    rewardXpPerLevel: 30,
  },
  {
    id: "d_order_boxes",
    kind: "order_boxes",
    emoji: "🚚",
    titleAr: "اطلب {target} كراتين بضاعة من جهاز MarketOS",
    baseTarget: 2,
    targetPerLevel: 0.75,
    maxTarget: 6,
    baseRewardCash: 200,
    rewardCashPerLevel: 45,
    baseRewardXp: 100,
    rewardXpPerLevel: 30,
  },
  {
    id: "d_trash_boxes",
    kind: "trash_boxes",
    emoji: "🗑️",
    titleAr: "ارمِ {target} كراتين فاضية في صندوق الزبالة بره",
    baseTarget: 2,
    targetPerLevel: 0.5,
    maxTarget: 5,
    baseRewardCash: 140,
    rewardCashPerLevel: 35,
    baseRewardXp: 80,
    rewardXpPerLevel: 25,
  },
  {
    id: "d_update_prices",
    kind: "update_prices",
    emoji: "🏷️",
    titleAr: "عدّل أسعار {target} منتجات من MarketOS",
    baseTarget: 2,
    targetPerLevel: 0.5,
    maxTarget: 5,
    baseRewardCash: 150,
    rewardCashPerLevel: 35,
    baseRewardXp: 85,
    rewardXpPerLevel: 25,
  },
  {
    id: "d_full_shelf",
    kind: "stock_full_shelf",
    emoji: "🗄️",
    titleAr: "املأ {target} خانات رفوف بالكامل (12/12)",
    baseTarget: 1,
    targetPerLevel: 0.5,
    maxTarget: 4,
    baseRewardCash: 220,
    rewardCashPerLevel: 55,
    baseRewardXp: 120,
    rewardXpPerLevel: 35,
  },
  {
    id: "d_profit",
    kind: "profit_2500",
    emoji: "💰",
    titleAr: "حقق صافي ربح {target} ج.م في شيفت واحد",
    baseTarget: 700,
    targetPerLevel: 400,
    maxTarget: 5000,
    targetStep: 50,
    baseRewardCash: 280,
    rewardCashPerLevel: 70,
    baseRewardXp: 150,
    rewardXpPerLevel: 45,
  },
];

export function computeDailyQuestScale(
  template: DailyQuestTemplate,
  level: number,
): { target: number; rewardCash: number; rewardXp: number } {
  const lvl = Math.max(1, Math.floor(level || 1));
  const rawTarget = template.baseTarget + Math.floor((lvl - 1) * template.targetPerLevel);
  let target = clamp(rawTarget, template.baseTarget, template.maxTarget);
  if (template.targetStep && template.targetStep > 1) {
    target = Math.max(template.targetStep, Math.round(target / template.targetStep) * template.targetStep);
    target = Math.min(target, template.maxTarget);
  }
  return {
    target: Math.max(1, Math.round(target)),
    rewardCash: Math.round(template.baseRewardCash + (lvl - 1) * template.rewardCashPerLevel),
    rewardXp: Math.round(template.baseRewardXp + (lvl - 1) * template.rewardXpPerLevel),
  };
}

export function createDailyQuestFromTemplate(
  template: DailyQuestTemplate,
  ctx: StoreQuestContext,
  dayNumber: number,
): LiveTaskRecord {
  const day = Math.max(1, Math.floor(dayNumber || 1));
  const questKey = makeQuestKey(day, template.id);
  const scaled = computeDailyQuestScale(template, ctx.level);
  return {
    id: `${questKey}_${Date.now().toString(36).slice(-4)}_${Math.random().toString(36).slice(2, 5)}`,
    milestoneId: template.id,
    kind: template.kind,
    titleAr: template.titleAr.replace("{target}", String(scaled.target)),
    emoji: template.emoji,
    target: scaled.target,
    progress: 0,
    rewardCash: scaled.rewardCash,
    rewardXp: scaled.rewardXp,
    completed: false,
    claimed: false,
    dayNumber: day,
    daily: true,
    requiredCategory: template.requiredCategory,
  };
}

/**
 * Evaluates active quests retroactively against current store state, skips trivial starter quests
 * whose conditions are already completely satisfied before assignment, and fills remaining slots
 * from non-repeating progression-ordered milestones (Starter -> Growth -> Mastery) plus at least
 * one endless recurring daily quest. Recurring daily quests never use retroactive progress.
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

  // 1. Update all currently active tasks. Recurring daily quests only use their own
  //    per-day delta progress, never retroactive full-store totals.
  const updatedTasks: LiveTaskRecord[] = currentTasks.map((t) => {
    const baseId = t.milestoneId || t.id;
    const dayNum = t.dayNumber ?? currentDay;
    const questKey = makeQuestKey(dayNum, baseId);
    const alreadyClaimed = Boolean(t.claimed || claimedSet.has(questKey));
    const rawProgress = t.daily ? t.progress : computeRetroactiveQuestProgress(t.kind, ctx, t.progress);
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

  const hasDailyPool = DAILY_QUEST_TEMPLATES.length > 0;
  // Always keep room for recurring daily quests: milestones are a one-time deck
  // (never auto-recycled) while daily templates fill the remaining slots forever.
  const maxMilestones = hasDailyPool ? Math.max(0, desiredCount - 1) : desiredCount;
  let pickedMilestones = 0;

  const pickMilestone = (
    allowCompletedRecycle: boolean,
    allowPrevDayRecycle: boolean,
    ignoreGating: boolean,
  ): void => {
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
      if (!allowCompletedRecycle && !ignoreGating && stage === "mastery" && ctx.level < 2 && doneSet.size < 2) {
        continue;
      }

      const retro = computeRetroactiveQuestProgress(tpl.kind, ctx, 0);
      // Skip already-satisfied trivial starter quests so players aren't handed busywork they outgrew
      if (!allowCompletedRecycle && stage === "starter" && retro >= tpl.target) {
        doneSet.add(mId);
        newlySkippedStarterIds.push(mId);
        continue;
      }

      if (pickedMilestones >= maxMilestones) continue;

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
      pickedMilestones += 1;
    }
  };

  // Pass 1: fresh progression-ordered milestones excluding previous day & locked categories
  pickMilestone(false, false, false);
  // Pass 2: relax mastery gating if needed while still avoiding doneSet & prevDaySet
  if (updatedTasks.length < desiredCount && pickedMilestones < maxMilestones) {
    pickMilestone(false, false, true);
  }
  // Pass 3: fill remaining slots with endless recurring daily quests (day-rotated, level-scaled)
  if (updatedTasks.length < desiredCount && hasDailyPool) {
    const eligible = DAILY_QUEST_TEMPLATES.filter((tpl) => {
      if (tpl.requiredCategory && !unlockedCats.has(tpl.requiredCategory)) return false;
      if (tpl.minLevel && (ctx.level || 1) < tpl.minLevel) return false;
      return true;
    });
    const activeDailyIds = new Set(updatedTasks.map((t) => t.milestoneId || t.id));
    const startIdx =
      eligible.length > 0 ? (currentDay * Math.max(1, desiredCount)) % eligible.length : 0;
    const tryFillDaily = (allowPrevDay: boolean): void => {
      if (eligible.length === 0) return;
      for (let step = 0; step < eligible.length && updatedTasks.length < desiredCount; step++) {
        const tpl = eligible[(startIdx + step) % eligible.length];
        if (activeDailyIds.has(tpl.id)) continue;
        if (!allowPrevDay && prevDaySet.has(tpl.id)) continue;
        if (claimedSet.has(makeQuestKey(currentDay, tpl.id))) continue;
        updatedTasks.push(createDailyQuestFromTemplate(tpl, ctx, currentDay));
        activeDailyIds.add(tpl.id);
      }
    };
    tryFillDaily(false);
    if (updatedTasks.length < desiredCount) tryFillDaily(true);
  }
  // Pass 4: absolute fallback if the daily pool is somehow smaller than desiredCount
  if (updatedTasks.length < desiredCount) {
    pickMilestone(true, false, true);
  }
  if (updatedTasks.length < desiredCount) {
    pickMilestone(true, true, true);
  }

  return {
    tasks: updatedTasks,
    newlySkippedStarterIds,
  };
}

/**
 * Generates a fresh non-repeating batch of daily quests when advancing to a new day:
 * up to 2 one-time progression milestones plus endless recurring daily quests (level-scaled),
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

export interface WeeklyQuestTemplate {
  id: string;
  kind: string;
  titleAr: string;
  descAr: string;
  target: number;
  rewardCash: number;
}

export const WEEKLY_QUEST_TEMPLATES: WeeklyQuestTemplate[] = [
  {
    id: "wq_checkout_30",
    kind: "checkout_customers",
    titleAr: "خدمة 30 زبون في الشارع",
    descAr: "حاسب 30 زبون بنجاح في الكاشير خلال الأسبوع.",
    target: 30,
    rewardCash: 900,
  },
  {
    id: "wq_restock_60",
    kind: "restock_units",
    titleAr: "توريد ورص 60 قطعة على الرفوف",
    descAr: "املأ رفوف وثلاجات المحل بـ 60 قطعة بضاعة.",
    target: 60,
    rewardCash: 750,
  },
  {
    id: "wq_order_10",
    kind: "order_boxes",
    titleAr: "طلب 10 كراتين جملة",
    descAr: "اطلب 10 كراتين بضاعة عبر كمبيوتر MarketOS.",
    target: 10,
    rewardCash: 650,
  },
  {
    id: "wq_revenue_6000",
    kind: "earn_revenue",
    titleAr: "تحقيق مبيعات 6,000 ج.م",
    descAr: "اجمع 6,000 ج.م إجمالي مبيعات للمحل هذا الأسبوع.",
    target: 6000,
    rewardCash: 1200,
  },
];

export function createWeeklyQuestBatch(weekNumber = 1): WeeklyQuestRecord[] {
  const scale = 1 + Math.max(0, weekNumber - 1) * 0.2;
  return WEEKLY_QUEST_TEMPLATES.map((tpl) => ({
    id: `${tpl.id}_w${Math.max(1, Math.floor(weekNumber))}`,
    kind: tpl.kind,
    titleAr: tpl.titleAr,
    descAr: tpl.descAr,
    progress: 0,
    target: Math.round(tpl.target * scale),
    rewardCash: Math.round(tpl.rewardCash * scale),
    claimed: false,
  }));
}

export function advanceWeeklyQuestList(
  quests: WeeklyQuestRecord[],
  kind: string,
  amount: number,
): WeeklyQuestRecord[] {
  if (!Array.isArray(quests) || quests.length === 0 || amount <= 0) return quests;
  return quests.map((q) => {
    if (q.claimed || q.kind !== kind) return q;
    const nextProgress = Math.min(q.target, Math.max(0, Math.round((q.progress || 0) + amount)));
    if (nextProgress === q.progress) return q;
    return { ...q, progress: nextProgress };
  });
}

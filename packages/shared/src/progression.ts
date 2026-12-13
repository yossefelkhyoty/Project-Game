import { clamp } from "./economy";
import type { LiveTaskRecord, ShopLevelUnlockDef } from "./types";

/**
 * Steep exponential progression curve:
 * Level 1 -> 2: 500 XP
 * Level 2 -> 3: 1,802 XP
 * Level 3 -> 4: 3,816 XP
 * Level 4 -> 5: 6,496 XP
 * Level 5 -> 6: 9,814 XP
 */
export function requiredXP(level: number): number {
  const safeLvl = Math.max(1, Math.floor(level));
  return Math.floor(500 * Math.pow(safeLvl, 1.85));
}

export function getLevelThresholdXp(level: number): number {
  if (level <= 1) return 0;
  return requiredXP(level - 1);
}

export const SHOP_LEVEL_UNLOCKS: ShopLevelUnlockDef[] = [
  {
    level: 1,
    xpRequired: getLevelThresholdXp(1),
    titleAr: "بداية المشروع",
    emoji: "🏪",
    unlockTextAr: "الرفوف الأساسية، الكاشير، قسم الأساسيات والشوكولاتة",
  },
  {
    level: 2,
    xpRequired: getLevelThresholdXp(2),
    titleAr: "توسّع الخضار والوزن",
    emoji: "⚖️",
    unlockTextAr: "فتح قسم الفاكهة والميزان + قسم المشروبات الغازية (500 XP)",
  },
  {
    level: 3,
    xpRequired: getLevelThresholdXp(3),
    titleAr: "ريحته مخبز!",
    emoji: "🥖",
    unlockTextAr: "فتح قسم المخبز والفرن (+15% هايب) + واجهة المحل المزدوجة (1,802 XP)",
  },
  {
    level: 4,
    xpRequired: getLevelThresholdXp(4),
    titleAr: "سوبر ماركت متكامل",
    emoji: "🧀",
    unlockTextAr: "فتح ركن الأجبان والزيتون + قسم القهوة والصوصات (3,816 XP)",
  },
  {
    level: 5,
    xpRequired: getLevelThresholdXp(5),
    titleAr: "ماركت الحي الأشهر",
    emoji: "🥤",
    unlockTextAr: "فتح ركن القهوة والسلاش + واجهة VIP الفاخرة بالشارع (6,496 XP)",
  },
  {
    level: 6,
    xpRequired: getLevelThresholdXp(6),
    titleAr: "إمبراطورية هايبر النصر",
    emoji: "👑",
    unlockTextAr: "+20% بونص بقشيش وسمعة ذهبية في شارع النصر (9,814 XP)",
  },
];

export function getShopLevelInfo(xp: number): {
  level: number;
  currentXp: number;
  curLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
  isMax: boolean;
} {
  const safeXp = Math.max(0, Math.round(xp || 0));
  let cur = SHOP_LEVEL_UNLOCKS[0];
  let next: ShopLevelUnlockDef | undefined;
  for (let i = 0; i < SHOP_LEVEL_UNLOCKS.length; i++) {
    if (safeXp >= SHOP_LEVEL_UNLOCKS[i].xpRequired) {
      cur = SHOP_LEVEL_UNLOCKS[i];
      next = SHOP_LEVEL_UNLOCKS[i + 1];
    }
  }
  if (!next) {
    return {
      level: cur.level,
      currentXp: safeXp,
      curLevelXp: cur.xpRequired,
      nextLevelXp: cur.xpRequired,
      progressPct: 100,
      isMax: true,
    };
  }
  const span = Math.max(1, next.xpRequired - cur.xpRequired);
  const pct = clamp(Math.round(((safeXp - cur.xpRequired) / span) * 100), 0, 100);
  return {
    level: cur.level,
    currentXp: safeXp,
    curLevelXp: cur.xpRequired,
    nextLevelXp: next.xpRequired,
    progressPct: pct,
    isMax: false,
  };
}

export const MILESTONE_QUEST_POOL: Array<Omit<LiveTaskRecord, "progress" | "completed">> = [
  {
    id: "m_buy_shelf",
    milestoneId: "m_buy_shelf",
    kind: "buy_shelf",
    titleAr: "اشترِ رف بضاعة جديد من MarketOS وركّبه في المحل",
    emoji: "🗄️",
    target: 1,
    rewardCash: 350,
    rewardXp: 140,
    perkTextAr: "+2 سمعة دائمة",
  },
  {
    id: "m_unlock_license",
    milestoneId: "m_unlock_license",
    kind: "unlock_dept",
    titleAr: "افتح رخصة قسم جديد (الشوكولاتة أو المشروبات) في MarketOS",
    emoji: "🔓",
    target: 1,
    rewardCash: 450,
    rewardXp: 180,
    perkTextAr: "+3 هايب",
  },
  {
    id: "m_stock_full",
    milestoneId: "m_stock_full",
    kind: "stock_full_shelf",
    titleAr: "املأ 3 خانات رفوف بالكامل (12/12 قطعة في الخانة)",
    emoji: "📦",
    target: 3,
    rewardCash: 320,
    rewardXp: 130,
    perkTextAr: "+2 نظافة",
  },
  {
    id: "m_expand_or_fridge",
    milestoneId: "m_expand_or_fridge",
    kind: "expand_or_fridge",
    titleAr: "وسّع مساحة السوبر ماركت أو اشترِ ثلاجة عرض جديدة",
    emoji: "🧊",
    target: 1,
    rewardCash: 520,
    rewardXp: 210,
    perkTextAr: "+4 سمعة",
  },
  {
    id: "m_serve_customers",
    milestoneId: "m_serve_customers",
    kind: "checkout_customers",
    titleAr: "حاسب 8 زباين في الكاشير بسرعة وبدون أخطاء",
    emoji: "🧾",
    target: 8,
    rewardCash: 420,
    rewardXp: 170,
    perkTextAr: "+3 هايب",
  },
  {
    id: "m_rep_ambience_45",
    milestoneId: "m_rep_ambience_45",
    kind: "rep_ambience_45",
    titleAr: "ارفع تقييم الديكور والسمعة إلى 45 نقطة أو أكثر",
    emoji: "✨",
    target: 45,
    rewardCash: 480,
    rewardXp: 190,
    perkTextAr: "+سعة عملاء",
  },
  {
    id: "m_decor_custom",
    milestoneId: "m_decor_custom",
    kind: "buy_decor",
    titleAr: "أضف قطعة ديكور وحطّها بدقة داخل المحل",
    emoji: "🪴",
    target: 1,
    rewardCash: 340,
    rewardXp: 150,
    perkTextAr: "+3 راحة",
  },
  {
    id: "m_hire_security",
    milestoneId: "m_hire_security",
    kind: "hire_helper",
    titleAr: "ركّب بوابات السكيورتي أو التكييف أو وظّف شيّال للمخزن",
    emoji: "🚨",
    target: 1,
    rewardCash: 460,
    rewardXp: 185,
    perkTextAr: "+حماية وكاش",
  },
  {
    id: "m_profit_2500",
    milestoneId: "m_profit_2500",
    kind: "profit_2500",
    titleAr: "حقق صافي ربح 2,500 جنيه في شيفت واحد بدون شكاوى أسعار",
    emoji: "💰",
    target: 2500,
    rewardCash: 750,
    rewardXp: 320,
    perkTextAr: "+5 سمعة",
  },
  {
    id: "m_buy_specialty",
    milestoneId: "m_buy_specialty",
    kind: "buy_specialty",
    titleAr: "افتح وركّب أحد الأقسام المتخصصة (الميزان أو المخبز أو الديلي)",
    emoji: "🥖",
    target: 1,
    rewardCash: 680,
    rewardXp: 280,
    perkTextAr: "+5 هايب",
  },
  {
    id: "m_trash_clean",
    milestoneId: "m_trash_clean",
    kind: "trash_boxes",
    titleAr: "تخلص من 3 كراتين فاضية في صندوق الزبالة بره المحل",
    emoji: "🗑️",
    target: 3,
    rewardCash: 260,
    rewardXp: 110,
  },
  {
    id: "m_order_wholesale",
    milestoneId: "m_order_wholesale",
    kind: "order_boxes",
    titleAr: "اطلب 5 كراتين بضاعة جديدة من جهاز MarketOS",
    emoji: "🚚",
    target: 5,
    rewardCash: 360,
    rewardXp: 150,
  },
];

/**
 * Selects up to `count` unique milestone tasks that have NEVER been completed yet by this group,
 * falling back to least-recently-used milestones only once the entire milestone deck is exhausted.
 */
export function pickNonRepetitiveTasks(
  count = 3,
  completedIds: string[] = [],
  activeIds: string[] = [],
): LiveTaskRecord[] {
  const doneSet = new Set(completedIds);
  const activeSet = new Set(activeIds);

  const unseen = MILESTONE_QUEST_POOL.filter((q) => !doneSet.has(q.id) && !activeSet.has(q.id));
  const fallback = MILESTONE_QUEST_POOL.filter((q) => !activeSet.has(q.id));
  const source = unseen.length >= count ? unseen : [...unseen, ...fallback.filter((f) => !unseen.some((u) => u.id === f.id))];

  return source.slice(0, count).map((t) => ({
    ...t,
    id: `${t.id}_${Date.now().toString(36).slice(-4)}_${Math.random().toString(36).slice(2, 5)}`,
    progress: 0,
    completed: false,
  }));
}

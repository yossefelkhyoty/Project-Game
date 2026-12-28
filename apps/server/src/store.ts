import { createRequire } from "node:module";
import type {
  BusinessType,
  DistrictDefinition,
  LedgerEntry,
  LiveTaskRecord,
  MissingCommentRecord,
  PlacedDecorRecord,
  PlacedFurnitureRecord,
  PlotSnapshot,
  ShiftSummary,
  SidewalkBoxRecord,
  VoteRecord,
  WeeklyQuestRecord,
} from "@mashro3/shared/types";
import { calcRentPerDay, getChapterForXp } from "@mashro3/shared/economy";
import {
  DEFAULT_UNLOCKED_CATEGORIES,
  HIDDEN_LEGACY_ORDER_IDS,
  MARKET_PRODUCTS,
  createStarterFurniture,
  getProductCategoryId,
  getShopLevelInfo,
  syncAndPickSmartQuests,
} from "@mashro3/shared";

const require = createRequire(import.meta.url);
const districtData = require("../../../packages/shared/src/world/district.json") as DistrictDefinition;

export interface PersistedSupermarketData {
  gridTier: number;
  retailPrices: Record<string, number>;
  storageBoxes: Record<string, number>;
  furniture: PlacedFurnitureRecord[];
  sidewalkBoxes: SidewalkBoxRecord[];
  emptyBoxesOnFloor: number;
  aiCashierHired: boolean;
  warehousePorterHired?: boolean;
  storeCleanerHired?: boolean;
  antiTheftGatesInstalled?: boolean;
  acUnitInstalled?: boolean;
  departmentLevels?: Record<string, number>;
  unlockedCategories?: string[];
  currentDay?: number;
  claimedQuestIds?: string[];
  previousDayQuestIds?: string[];
  weeklyQuests?: WeeklyQuestRecord[];
  claimedWeeklyQuestIds?: string[];
  missingComments?: MissingCommentRecord[];
  theftOffenseCount?: number;
  orderBanShiftsLeft?: number;
  fakkaCompletedCount?: number;
  floorTheme?: string;
  wallTheme?: string;
  decorProps?: string[];
  placedDecor?: PlacedDecorRecord[];
  ledger?: LedgerEntry[];
  shiftHistory?: ShiftSummary[];
  liveTasks?: LiveTaskRecord[];
  completedTaskIds?: string[];
  onboardingSteps?: Record<string, boolean>;
  onboardingClaimed?: boolean;
  onboardingSkipped?: boolean;
  currentElectricityBill?: number;
  unpaidElectricityBill?: number;
  electricityGraceWarning?: boolean;
  electricityCutOff?: boolean;
  nonEssentialPowerOn?: boolean;
  starRating?: number;
}

export interface GroupRecord {
  id: string;
  name: string;
  inviteCode: string;
  cash: number;
  debt: number;
  reputation: number;
  hype: number;
  xp: number;
  chapter: number;
  shiftsCompleted: number;
  stock: number;
  stockQuality: number;
  cleanliness: number;
  priceMultiplier: number;
  staffCount: number;
  cameraInstalled: boolean;
  voteHistory: VoteRecord[];
  supermarket?: PersistedSupermarketData;
}

function buildQuestBatchForGroup(group: GroupRecord, sm: PersistedSupermarketData): LiveTaskRecord[] {
  const unlockedDepartments = Object.entries(sm.departmentLevels || {})
    .filter(([, lvl]) => Number(lvl) > 0)
    .map(([id]) => id);
  const result = syncAndPickSmartQuests(
    [],
    {
      furniture: (sm.furniture || []).map((f) => ({
        kind: f.kind,
        tier: f.tier,
        slots: Array.isArray(f.slots) ? f.slots : [],
      })),
      unlockedDepartments: unlockedDepartments.length > 0 ? unlockedDepartments : ["essentials"],
      unlockedCategories: sm.unlockedCategories || ["dairy_drinks", "snacks_grocery"],
      gridTier: sm.gridTier || 1,
      level: getShopLevelInfo(group.xp).level,
      reputation: group.reputation,
      ambienceScore: 38,
      starRating: sm.starRating ?? 3.2,
      cash: group.cash,
      cleanliness: group.cleanliness,
      decorCount: (sm.placedDecor || []).length,
      cameraInstalled: group.cameraInstalled,
      acInstalled: Boolean(sm.acUnitInstalled),
      securityGatesInstalled: Boolean(sm.antiTheftGatesInstalled),
      aiCashierHired: Boolean(sm.aiCashierHired),
      porterHired: Boolean(sm.warehousePorterHired),
      completedMilestoneIds: sm.completedTaskIds || [],
      currentDay: sm.currentDay || 1,
      claimedQuestIds: sm.claimedQuestIds || [],
      previousDayQuestIds: sm.previousDayQuestIds || [],
    },
    3,
  );
  return result.tasks;
}

export function createDefaultSupermarketData(): PersistedSupermarketData {
  const retailPrices: Record<string, number> = {};
  const storageBoxes: Record<string, number> = {};
  for (const p of MARKET_PRODUCTS) {
    retailPrices[p.id] = p.recommendedPrice;
    const catId = getProductCategoryId(p.id);
    const isStarterUnlocked = (DEFAULT_UNLOCKED_CATEGORIES as readonly string[]).includes(catId);
    storageBoxes[p.id] = !HIDDEN_LEGACY_ORDER_IDS.has(p.id) && isStarterUnlocked && p.department === "essentials" ? 1 : 0;
  }
  const furniture = createStarterFurniture();
  const initialTasks = syncAndPickSmartQuests(
    [],
    {
      furniture: furniture.map((f) => ({ kind: f.kind, tier: f.tier, slots: [] })),
      unlockedDepartments: ["essentials"],
      unlockedCategories: ["dairy_drinks", "snacks_grocery"],
      gridTier: 1,
      level: 1,
      reputation: 25,
      ambienceScore: 38,
      starRating: 3.2,
      cash: 5000,
      cleanliness: 82,
      decorCount: 0,
      cameraInstalled: false,
      aiCashierHired: false,
      porterHired: false,
      completedMilestoneIds: [],
      currentDay: 1,
    },
    3,
  ).tasks;
  return {
    gridTier: 1,
    retailPrices,
    storageBoxes,
    furniture,
    sidewalkBoxes: [],
    emptyBoxesOnFloor: 0,
    aiCashierHired: false,
    warehousePorterHired: false,
    storeCleanerHired: false,
    antiTheftGatesInstalled: false,
    acUnitInstalled: false,
    departmentLevels: { essentials: 1 },
    unlockedCategories: ["dairy_drinks", "snacks_grocery"],
    currentDay: 1,
    claimedQuestIds: [],
    previousDayQuestIds: [],
    floorTheme: "terracotta_cream",
    wallTheme: "pastel_cream",
    decorProps: [],
    placedDecor: [],
    ledger: [],
    shiftHistory: [],
    liveTasks: initialTasks,
    completedTaskIds: [],
    onboardingSteps: { order: false, pickup: false, stock: false, open: false, checkout: false },
    onboardingClaimed: false,
    onboardingSkipped: false,
  };
}

export function ensureSupermarketData(group: GroupRecord): PersistedSupermarketData {
  if (!group.supermarket) {
    group.supermarket = createDefaultSupermarketData();
  }
  if (!group.supermarket.floorTheme) group.supermarket.floorTheme = "terracotta_cream";
  if (!group.supermarket.wallTheme) group.supermarket.wallTheme = "pastel_cream";
  if (!Array.isArray(group.supermarket.decorProps)) group.supermarket.decorProps = [];
  if (!Array.isArray(group.supermarket.placedDecor)) group.supermarket.placedDecor = [];
  if (!Array.isArray(group.supermarket.completedTaskIds)) group.supermarket.completedTaskIds = [];
  if (!Array.isArray(group.supermarket.unlockedCategories) || group.supermarket.unlockedCategories.length === 0) {
    group.supermarket.unlockedCategories = ["dairy_drinks", "snacks_grocery"];
  }
  if (typeof group.supermarket.currentDay !== "number" || group.supermarket.currentDay < 1) {
    group.supermarket.currentDay = 1;
  }
  if (!Array.isArray(group.supermarket.claimedQuestIds)) group.supermarket.claimedQuestIds = [];
  if (!Array.isArray(group.supermarket.previousDayQuestIds)) group.supermarket.previousDayQuestIds = [];
  if (!group.supermarket.onboardingSteps || typeof group.supermarket.onboardingSteps !== "object") {
    group.supermarket.onboardingSteps = { order: false, pickup: false, stock: false, open: false, checkout: false };
  }
  if (typeof group.supermarket.onboardingClaimed !== "boolean") group.supermarket.onboardingClaimed = false;
  if (typeof group.supermarket.onboardingSkipped !== "boolean") group.supermarket.onboardingSkipped = false;
  if (typeof group.supermarket.warehousePorterHired !== "boolean") group.supermarket.warehousePorterHired = false;
  if (typeof group.supermarket.antiTheftGatesInstalled !== "boolean") group.supermarket.antiTheftGatesInstalled = false;
  if (typeof group.supermarket.acUnitInstalled !== "boolean") group.supermarket.acUnitInstalled = false;
  if (!Array.isArray(group.supermarket.liveTasks) || group.supermarket.liveTasks.length < 3) {
    group.supermarket.liveTasks = buildQuestBatchForGroup(group, group.supermarket);
  }
  if (!group.supermarket.departmentLevels || typeof group.supermarket.departmentLevels !== "object") {
    group.supermarket.departmentLevels = { essentials: 1 };
  }
  if (!group.supermarket.departmentLevels.essentials) group.supermarket.departmentLevels.essentials = 1;
  if (!Array.isArray(group.supermarket.ledger)) group.supermarket.ledger = [];
  if (!Array.isArray(group.supermarket.shiftHistory)) group.supermarket.shiftHistory = [];
  return group.supermarket;
}

export interface PersistedState {
  groups: Record<string, GroupRecord>;
  inviteToGroupId: Record<string, string>;
  plots: Record<string, PlotSnapshot>;
}

function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

class GameStore {
  private state: PersistedState;

  constructor() {
    this.state = this.loadOrInit();
  }

  private createInitialState(): PersistedState {
    const plots: Record<string, PlotSnapshot> = {};

    for (const def of districtData.plots) {
      const isRival = Boolean(def.isRival);
      const isDemoMarket = def.id === "p_006";
      const businessType: BusinessType = isRival
        ? def.rivalBusiness ?? "supermarket"
        : isDemoMarket
          ? "supermarket"
          : def.id === "p_002"
            ? "bakery"
            : def.id === "p_005"
              ? "bookstore"
              : "empty";

      const isNpcNeighbor = def.id === "p_002" || def.id === "p_005";

      plots[def.id] = {
        id: def.id,
        nameAr: def.nameAr,
        ownerId: isRival ? "npc_fotouh" : isDemoMarket ? "grp_demo01" : isNpcNeighbor ? `npc_${def.id}` : "",
        groupId: isRival ? "grp_fotouh" : isDemoMarket ? "grp_demo01" : isNpcNeighbor ? `grp_${def.id}` : "",
        groupName: isRival
          ? "سلسلة الفتوح"
          : isDemoMarket
            ? "سوبر ماركت الصحاب"
            : def.id === "p_002"
              ? "مخبز عم حسن"
              : def.id === "p_005"
                ? "مكتبة النور"
                : "",
        businessType,
        shopName: isRival
          ? "الفتوح ماركت"
          : isDemoMarket
            ? "سوبر ماركت الصحاب"
            : def.id === "p_002"
              ? "مخبز عم حسن"
              : def.id === "p_005"
                ? "مكتبة النور"
                : "",
        level: isRival ? 3 : isDemoMarket ? 1 : isNpcNeighbor ? 2 : 0,
        rentPerDay: calcRentPerDay(def.baseTraffic, def.position),
        reputation: isRival ? 64 : isDemoMarket ? 25 : isNpcNeighbor ? 72 : 0,
        hype: isRival ? 40 : isDemoMarket ? 15 : isNpcNeighbor ? 25 : 0,
        zone: def.zone,
        position: def.position,
        baseTraffic: def.baseTraffic,
        x: def.x,
        y: def.y,
        w: def.w,
        h: def.h,
        doorX: def.door.x,
        doorY: def.door.y,
        isRival,
        reviewsCount: isRival ? 14 : isNpcNeighbor ? 8 : 0,
        avgRating: isRival ? 3.8 : isNpcNeighbor ? 4.6 : 0,
      };
    }

    const demoGroup: GroupRecord = {
      id: "grp_demo01",
      name: "سوبر ماركت الصحاب",
      inviteCode: "MASH33",
      cash: 5000,
      debt: 0,
      reputation: 25,
      hype: 15,
      xp: 0,
      chapter: 1,
      shiftsCompleted: 0,
      stock: 40,
      stockQuality: 78,
      cleanliness: 82,
      priceMultiplier: 1.0,
      staffCount: 1,
      cameraInstalled: false,
      voteHistory: [],
      supermarket: createDefaultSupermarketData(),
    };

    return {
      groups: { [demoGroup.id]: demoGroup },
      inviteToGroupId: { [demoGroup.inviteCode]: demoGroup.id },
      plots,
    };
  }

  private loadOrInit(): PersistedState {
    return this.createInitialState();
  }

  public save() {
    // Persistence is handled authoritatively by DatabaseService (Supabase)
  }

  public getDistrict(): DistrictDefinition {
    return districtData;
  }

  public getPlots(): Record<string, PlotSnapshot> {
    return this.state.plots;
  }

  public getGroup(groupId: string): GroupRecord | undefined {
    return this.state.groups[groupId];
  }

  public getGroupByInvite(code: string): GroupRecord | undefined {
    const normalized = code.trim().toUpperCase();
    const id = this.state.inviteToGroupId[normalized];
    if (id && this.state.groups[id]) return this.state.groups[id];
    const direct = Object.values(this.state.groups).find(
      (g) => g.inviteCode.trim().toUpperCase() === normalized,
    );
    if (direct) {
      this.state.inviteToGroupId[normalized] = direct.id;
      return direct;
    }
    return undefined;
  }

  public registerGroupInviteCode(groupId: string, inviteCode: string) {
    const normalized = inviteCode.trim().toUpperCase();
    if (!normalized) return;
    this.state.inviteToGroupId[normalized] = groupId;
    this.save();
  }

  public createGroup(name: string, customId?: string, customInviteCode?: string): GroupRecord {
    const cleanName = name.trim().slice(0, 32) || "مشروع الصحاب";
    let code = customInviteCode ? customInviteCode.trim().toUpperCase() : generateInviteCode();
    while (!customInviteCode && this.state.inviteToGroupId[code]) {
      code = generateInviteCode();
    }
    const id = customId || `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const existing = this.state.groups[id];
    if (existing) return existing;
    const group: GroupRecord = {
      id,
      name: cleanName,
      inviteCode: code,
      cash: 5000,
      debt: 0,
      reputation: 25,
      hype: 15,
      xp: 0,
      chapter: 1,
      shiftsCompleted: 0,
      stock: 40,
      stockQuality: 78,
      cleanliness: 82,
      priceMultiplier: 1.0,
      staffCount: 1,
      cameraInstalled: false,
      voteHistory: [],
      supermarket: createDefaultSupermarketData(),
    };
    this.state.groups[id] = group;
    this.state.inviteToGroupId[code] = id;
    return group;
  }

  public updateGroupProgress(group: GroupRecord) {
    group.chapter = getChapterForXp(group.xp).level;
  }

  public resetAllData(): PersistedState {
    this.state = this.createInitialState();
    return this.state;
  }
}

export const gameStore = new GameStore();

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import type {
  BusinessType,
  DistrictDefinition,
  PlacedFurnitureRecord,
  PlotSnapshot,
  SidewalkBoxRecord,
  VoteRecord,
} from "@mashro3/shared/types";
import { calcRentPerDay, getChapterForXp } from "@mashro3/shared/economy";
import { MARKET_PRODUCTS, createStarterFurniture } from "@mashro3/shared";

const require = createRequire(import.meta.url);
const districtData = require("../../../packages/shared/src/world/district.json") as DistrictDefinition;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../../data");
const STATE_FILE = path.join(DATA_DIR, "mashro3-state.json");

export interface PersistedSupermarketData {
  gridTier: 1 | 2 | 3;
  retailPrices: Record<string, number>;
  storageBoxes: Record<string, number>;
  furniture: PlacedFurnitureRecord[];
  sidewalkBoxes: SidewalkBoxRecord[];
  emptyBoxesOnFloor: number;
  aiCashierHired: boolean;
  floorTheme?: string;
  wallTheme?: string;
  decorProps?: string[];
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

export function createDefaultSupermarketData(): PersistedSupermarketData {
  const retailPrices: Record<string, number> = {};
  const storageBoxes: Record<string, number> = {};
  for (const p of MARKET_PRODUCTS) {
    retailPrices[p.id] = p.recommendedPrice;
    storageBoxes[p.id] = 1;
  }
  return {
    gridTier: 1,
    retailPrices,
    storageBoxes,
    furniture: createStarterFurniture(),
    sidewalkBoxes: [],
    emptyBoxesOnFloor: 0,
    aiCashierHired: false,
    floorTheme: "terracotta_cream",
    wallTheme: "pastel_cream",
    decorProps: [],
  };
}

export function ensureSupermarketData(group: GroupRecord): PersistedSupermarketData {
  if (!group.supermarket) {
    group.supermarket = createDefaultSupermarketData();
  }
  if (!group.supermarket.floorTheme) group.supermarket.floorTheme = "terracotta_cream";
  if (!group.supermarket.wallTheme) group.supermarket.wallTheme = "pastel_cream";
  if (!Array.isArray(group.supermarket.decorProps)) group.supermarket.decorProps = [];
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
    try {
      if (fs.existsSync(STATE_FILE)) {
        const raw = fs.readFileSync(STATE_FILE, "utf8");
        const parsed = JSON.parse(raw) as PersistedState;
        if (parsed && parsed.plots && parsed.groups) return parsed;
      }
    } catch {
      // ignore corrupted file and recreate clean state
    }
    const fresh = this.createInitialState();
    this.persist(fresh);
    return fresh;
  }

  public save() {
    this.persist(this.state);
  }

  private persist(data: PersistedState) {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(STATE_FILE, JSON.stringify(data, null, 2));
    } catch {
      // Non-fatal in read-only environments
    }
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
    return id ? this.state.groups[id] : undefined;
  }

  public createGroup(name: string): GroupRecord {
    const cleanName = name.trim().slice(0, 32) || "مشروع الصحاب";
    let code = generateInviteCode();
    while (this.state.inviteToGroupId[code]) {
      code = generateInviteCode();
    }
    const id = `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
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
    this.save();
    return group;
  }

  public updateGroupProgress(group: GroupRecord) {
    group.chapter = getChapterForXp(group.xp).level;
    this.save();
  }
}

export const gameStore = new GameStore();

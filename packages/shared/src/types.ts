export type RoleId = "manager" | "marketing" | "ops" | "finance";

export type BusinessType =
  | "empty"
  | "cafe"
  | "bakery"
  | "supermarket"
  | "gaming"
  | "bookstore";

export type PlotPosition = "corner" | "mid" | "end" | "alley";

export interface PlotDefinition {
  id: string;
  nameAr: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zone: "plaza" | "main_street" | "side_alley" | "corner_strip";
  position: PlotPosition;
  baseTraffic: number;
  rentPerDay: number;
  tier: number;
  door: { x: number; y: number };
  neighbors: string[];
  isRival?: boolean;
  rivalBusiness?: BusinessType;
}

export interface DistrictDefinition {
  id: string;
  name: string;
  tileSize: { w: number; h: number };
  grid: { cols: number; rows: number };
  plots: PlotDefinition[];
  synergy: Record<string, number>;
}

export interface PlotSnapshot {
  id: string;
  nameAr: string;
  ownerId: string;
  groupId: string;
  groupName: string;
  businessType: BusinessType;
  shopName: string;
  level: number;
  rentPerDay: number;
  reputation: number;
  hype: number;
  zone: string;
  position: PlotPosition;
  baseTraffic: number;
  x: number;
  y: number;
  w: number;
  h: number;
  doorX: number;
  doorY: number;
  isRival: boolean;
  reviewsCount: number;
  avgRating: number;
}

export interface ChaosEventDef {
  id: string;
  titleAr: string;
  descAr: string;
  icon: string;
  targetRole: RoleId | "all";
  severity: "minor" | "major";
  hypeDelta: number;
  reputationDelta: number;
  cashDelta: number;
  trafficMultiplier: number;
  requiresAction: boolean;
  actionLabelAr: string;
  failPenaltyCash: number;
  failPenaltyRep: number;
}

export interface VoteOption {
  id: string;
  labelAr: string;
}

export interface ActiveVote {
  id: string;
  titleAr: string;
  proposedBy: string;
  proposedByRole: RoleId;
  actionType: "upgrade_shop" | "take_loan" | "price_hike" | "marketing_blitz" | "hire_staff";
  payloadValue: number;
  options: VoteOption[];
  votes: Record<string, string>; // playerName -> optionId
  endsAt: number;
}

export interface VoteRecord {
  titleAr: string;
  winnerLabelAr: string;
  breakdown: Array<{ playerName: string; choiceLabelAr: string }>;
  timestamp: number;
}

export interface LedgerEntry {
  id: string;
  timestamp: number;
  shiftNumber: number;
  kind: "income" | "expense";
  category:
    | "sales"
    | "tips"
    | "wholesale"
    | "furniture"
    | "decor"
    | "rent"
    | "wages"
    | "electricity"
    | "event"
    | "loan";
  labelAr: string;
  amount: number;
}

export interface ShiftSummary {
  shiftNumber: number;
  customersServed: number;
  customersLost: number;
  revenue: number;
  stockCost: number;
  cogsCost?: number;
  wholesaleSpent?: number;
  wagesCost: number;
  rentCost: number;
  electricityBill?: number;
  eventDelta: number;
  netProfit: number;
  reputationBefore: number;
  reputationAfter: number;
  hypeBefore: number;
  hypeAfter: number;
  xpEarned: number;
  chapterLevel: number;
  sabersNoteAr: string;
  eventsTriggered: string[];
  tipsEarned?: number;
  averageCheckoutSeconds?: number;
  mistakes?: number;
  mistakeCount?: number;
  ambienceScore?: number;
  spoiledUnits?: number;
  spoilageWarningAr?: string;
  cleanerWageCost?: number;
}

export interface CustomerOrder {
  id: string;
  nameAr: string;
  avatarEmoji: string;
  itemId: string;
  itemLabelAr: string;
  itemEmoji: string;
  price: number;
  patience: number;
  maxPatience: number;
  isVip?: boolean;
}

export type ProductCategory = "shelf" | "fridge" | "produce";

export type DepartmentId = "essentials" | "snacks" | "drinks" | "dairy" | "pantry" | "cleaning";

export interface DepartmentDef {
  id: DepartmentId;
  titleAr: string;
  emoji: string;
  unlockCost: number;
  requiredLevel: number;
  maxUpgradeLevel: number;
  upgradeBaseCost: number;
  descAr: string;
}

export interface MarketProductDef {
  id: string;
  labelAr: string;
  emoji: string;
  category: ProductCategory;
  department: DepartmentId;
  wholesaleCost: number;
  wholesaleBoxCost?: number;
  recommendedPrice: number;
  boxCapacity: number;
  colorHex: string;
  categoryId?: string;
}

export type FurnitureKind =
  | "shelf_mint"
  | "fridge_double"
  | "stand_produce"
  | "counter_coral"
  | "storage_rack"
  | "dept_produce_scale"
  | "dept_bakery_oven"
  | "dept_deli_cheese"
  | "dept_coffee_slushie"
  | "dept_butcher_fish"
  | "ice_cream_freezer"
  | "bakery_rack"
  | "coffee_station";

export interface PublicChatMessage {
  id: string;
  senderName: string;
  role: string;
  text: string;
  timestamp: number;
}

export interface MissingCommentRecord {
  id: string;
  customerName: string;
  productId: string;
  productNameAr: string;
  count: number;
  timestamp: number;
}

export interface WeeklyQuestRecord {
  id: string;
  kind?: string;
  titleAr: string;
  descAr?: string;
  progress: number;
  target: number;
  rewardCash: number;
  claimed: boolean;
}

export type EmoteKind =
  | "emote_heart"
  | "emote_angry"
  | "emote_coin"
  | "emote_alert"
  | "emote_check"
  | "emote_empty_box"
  | "emote_crown"
  | "emote_sleep";

export interface PlacedDecorRecord {
  id: string;
  propId: string;
  x: number;
  z: number;
  rot: number;
}

export interface LiveTaskRecord {
  id: string;
  milestoneId?: string;
  kind:
    | "stock_items"
    | "checkout_customers"
    | "trash_boxes"
    | "update_prices"
    | "order_boxes"
    | "keep_clean"
    | "buy_shelf"
    | "unlock_dept"
    | "stock_full_shelf"
    | "expand_or_fridge"
    | "profit_2500"
    | "rep_ambience_45"
    | "buy_decor"
    | "hire_helper"
    | "buy_specialty";
  titleAr: string;
  emoji: string;
  target: number;
  progress: number;
  rewardCash: number;
  rewardXp: number;
  perkTextAr?: string;
  completed: boolean;
  claimed?: boolean;
  dayNumber?: number;
  requiredCategory?: string;
  /** True for repeatable daily quests that rotate every in-game day and track per-day delta progress. */
  daily?: boolean;
}

export interface ShopLevelUnlockDef {
  level: number;
  xpRequired: number;
  titleAr: string;
  emoji: string;
  unlockTextAr: string;
}

export interface ShelfSlotRecord {
  productId: string;
  count: number;
  maxCount?: number;
}

export interface ProductMarketInsight {
  productId: string;
  requests: number;
  sold: number;
  missedStock: number;
  overpricedWalks: number;
}

export interface PlacedFurnitureRecord {
  id: string;
  kind: FurnitureKind;
  gx: number;
  gz: number;
  rot: number; // 0..3 (90 deg steps)
  tier?: number; // 1..3 for upgradeable display units
  productA: string;
  countA: number;
  productB: string;
  countB: number;
  slots?: ShelfSlotRecord[];
}

export interface PendingDeliveryRecord {
  id: string;
  productId: string;
  units: number;
  arrivesAt: number;
}

export interface SidewalkBoxRecord {
  id: string;
  productId: string;
  units: number;
  maxUnits: number;
}

export interface CustomerCartItem {
  productId: string;
  labelAr: string;
  emoji: string;
  unitPrice: number;
  qty: number;
}

export interface CustomerSimSnapshot {
  id: string;
  nameAr: string;
  avatarEmoji: string;
  state: "shopping" | "queued" | "checking_out" | "leaving";
  gx: number;
  gz: number;
  targetGx: number;
  targetGz: number;
  cartItems: CustomerCartItem[];
  totalPrice: number;
  paymentMethod: "cash" | "card";
  cashTendered: number;
  patience: number;
  maxPatience: number;
  thoughtBubble: string;
  isShoplifter: boolean;
  isVip: boolean;
  mood?: "normal" | "impatient" | "coupon" | "vip";
  hasCoupon?: boolean;
  couponApplied?: boolean;
  couponDiscount?: number;
}

export type FakkaAmount = 50 | 100 | 200;

export interface ThiefAlertRecord {
  thiefSessionId: string;
  thiefName: string;
  thiefStoreId: string;
  victimStoreId: string;
  victimShopName: string;
  productLabelAr: string;
  stolenValue: number;
  source: "inside" | "outside";
  startedAt: number;
  expiresAt: number;
}

export interface FakkaRequestRecord {
  id: string;
  requesterSessionId: string;
  requesterName: string;
  storeId: string;
  shopName: string;
  amount: FakkaAmount;
  rewardCash: number;
  x: number;
  z: number;
  isNpc?: boolean;
  createdAt: number;
}

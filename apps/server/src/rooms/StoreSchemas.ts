import { Schema, type, MapSchema, ArraySchema } from "@colyseus/schema";
import type { BusinessType, FurnitureKind, RoleId } from "@mashro3/shared/types";

export class OrderState extends Schema {
  @type("string") id = "";
  @type("string") nameAr = "";
  @type("string") avatarEmoji = "🧑";
  @type("string") itemId = "";
  @type("string") itemLabelAr = "";
  @type("string") itemEmoji = "☕";
  @type("number") price = 45;
  @type("number") patience = 18;
  @type("number") maxPatience = 18;
  @type("boolean") isVip = false;
}

export class VoteEntryState extends Schema {
  @type("string") playerName = "";
  @type("string") role: RoleId = "manager";
  @type("string") choice = "";
}

export class ProductState extends Schema {
  @type("string") id = "";
  @type("string") labelAr = "";
  @type("string") emoji = "";
  @type("string") category = "shelf";
  @type("string") department = "essentials";
  @type("number") wholesaleCost = 16;
  @type("number") marketPrice = 26;
  @type("number") retailPrice = 26;
  @type("number") boxCapacity = 12;
  @type("number") shelfStock = 0;
  @type("number") storageBoxes = 0;
  @type("boolean") isTrending = false;
}

export class DeliveryOrderState extends Schema {
  @type("string") id = "";
  @type("string") productId = "";
  @type("string") labelAr = "";
  @type("string") emoji = "📦";
  @type("number") units = 12;
  @type("number") secondsLeft = 12;
  @type("number") totalSeconds = 12;
}

export class SidewalkBoxState extends Schema {
  @type("string") id = "";
  @type("string") productId = "";
  @type("string") labelAr = "";
  @type("string") emoji = "📦";
  @type("number") units = 12;
  @type("number") maxUnits = 12;
}

export class HeldBoxState extends Schema {
  @type("string") sessionId = "";
  @type("string") productId = "";
  @type("string") labelAr = "";
  @type("string") emoji = "📦";
  @type("number") units = 0;
  @type("number") maxUnits = 12;
  @type("number") boxCount = 1;
  @type("string") extraBoxesJson = "[]";
}

export class FurnitureSlotState extends Schema {
  @type("string") id = "";
  @type("string") kind: FurnitureKind = "shelf_mint";
  @type("number") gx = 0;
  @type("number") gz = 0;
  @type("number") rot = 0;
  @type("number") tier = 1;
  @type("string") productA = "";
  @type("number") countA = 0;
  @type("string") productB = "";
  @type("number") countB = 0;
  @type("number") maxPerSlot = 12;
  @type("string") slotsJson = "[]";
}

export class CustomerSimState extends Schema {
  @type("string") id = "";
  @type("string") nameAr = "";
  @type("string") avatarEmoji = "🧑";
  @type("string") state: "shopping" | "queued" | "checking_out" | "leaving" = "shopping";
  @type("number") gx = 5;
  @type("number") gz = 9;
  @type("number") targetGx = 5;
  @type("number") targetGz = 5;
  @type("string") cartItemsJson = "[]";
  @type("number") totalPrice = 0;
  @type("string") paymentMethod: "cash" | "card" = "cash";
  @type("number") cashTendered = 0;
  @type("number") patience = 35;
  @type("number") maxPatience = 35;
  @type("string") thoughtBubble = "";
  @type("boolean") isShoplifter = false;
  @type("boolean") isVip = false;
  @type("string") mood = "normal";
  @type("boolean") hasCoupon = false;
  @type("boolean") couponApplied = false;
  @type("number") couponDiscount = 0;
  @type("string") queueCounterId = "";
  @type("number") queueSlot = -1;
}

export class ShopPlayerState extends Schema {
  @type("string") sessionId = "";
  @type("string") userId = "";
  @type("string") name = "لاعب";
  @type("string") selectedSkin = "manager";
  @type("string") role: RoleId = "ops";
  @type("number") x = 0;
  @type("number") z = 3.2;
  @type("number") yaw = 0;
  @type("boolean") holdingTrolley = false;
  @type("string") storeId = "store_lot_A";
  @type("string") viewingStoreId = "store_lot_A";
  @type("string") joinMode = "coop";
  @type("string") lotId = "lot_A";
  @type("boolean") inStreet = false;
  @type("boolean") isThief = false;
  @type("string") thiefTargetStoreId = "";
  @type("number") thiefExpiresAt = 0;
  @type("boolean") requestingFakka = false;
  @type("number") fakkaAmount = 0;
}

export class ShopMetaState extends Schema {
  @type("number") emptyBoxesOnFloor = 0;
  @type("boolean") aiCashierHired = false;
  @type("boolean") warehousePorterHired = false;
  @type("boolean") storeCleanerHired = false;
  @type("boolean") antiTheftGatesInstalled = false;
  @type("boolean") acUnitInstalled = false;
  @type("string") porterStatus: "idle" | "carrying" | "returning" = "idle";
  @type("string") cleanerStatus: "idle" | "cleaning" | "returning" = "idle";
  @type("string") porterProductId = "";
  @type("string") departmentsJson = '{"essentials":1}';
  @type("string") trendingProductId = "";
  @type("string") floorTheme = "terracotta_cream";
  @type("string") wallTheme = "pastel_cream";
  @type("number") ambienceScore = 38;
  @type("number") tipsEarned = 0;
  @type("number") mistakeCount = 0;
  @type("boolean") onboardingClaimed = false;
  @type("boolean") onboardingSkipped = false;
  @type("string") onboardingStepsJson = '{"order":false,"pickup":false,"stock":false,"open":false,"checkout":false}';
  @type("string") ledgerJson = "[]";
  @type("string") shiftHistoryJson = "[]";
  @type("string") liveTasksJson = "[]";
  @type("string") placedDecorJson = "[]";
  @type("string") marketInsightsJson = "{}";
  @type("string") walkableGridJson = "[]";
  @type(["string"]) decorProps = new ArraySchema<string>();
  @type("number") starRating = 3.2;
  @type("string") ratingBreakdownJson = "{}";
  @type("number") currentElectricityBill = 0;
  @type("number") unpaidElectricityBill = 0;
  @type("number") electricityShiftRate = 45;
  @type("boolean") electricityGraceWarning = false;
  @type("boolean") electricityCutOff = false;
  @type("boolean") nonEssentialPowerOn = true;
  @type("string") electricityBreakdownJson = "{}";
  @type("string") unlockedCategoriesJson = '["dairy_drinks","snacks_grocery"]';
  @type("number") currentDay = 1;
  @type("string") claimedQuestIdsJson = "[]";
  @type("string") ownerId = "";
  @type("string") ownerName = "فريق الصحاب";
  @type("string") teamTag = "أ";
  @type("number") marketingBoostEndsAt = 0;
  @type("number") marketingBoostSecondsLeft = 0;
  @type("string") missingCommentsJson = "[]";
  @type("string") weeklyQuestsJson = "[]";
  @type("string") claimedWeeklyQuestIdsJson = "[]";
  @type("number") theftOffenseCount = 0;
  @type("number") orderBanShiftsLeft = 0;
  @type("number") fakkaCompletedCount = 0;
}

/**
 * Per-store isolated state synced inside `ShopRoomState.stores` (49 @type fields < 64 Colyseus limit).
 */
export class StoreState extends Schema {
  @type("string") storeId = "store_lot_A";
  @type("string") lotId = "lot_A";
  @type("string") projectId = "";
  @type("string") groupId = "";
  @type("string") groupName = "";
  @type("string") inviteCode = "";
  @type("string") plotId = "p_006";
  @type("string") shopName = "سوبر ماركت الصحاب";
  @type("string") businessType: BusinessType = "supermarket";
  @type("number") level = 1;
  @type("number") cash = 5000;
  @type("number") debt = 0;
  @type("number") reputation = 25;
  @type("number") hype = 15;
  @type("number") xp = 0;
  @type("number") chapter = 1;
  @type("number") stock = 40;
  @type("number") stockQuality = 78;
  @type("number") cleanliness = 82;
  @type("number") priceMultiplier = 1.0;
  @type("number") staffCount = 1;
  @type("boolean") cameraInstalled = false;

  @type("boolean") shopOpen = false;
  @type("boolean") isClosing = false;
  @type("number") boomboxTrack = 0;
  @type("number") gridTier = 1;
  @type("number") gridSize = 10;
  @type("number") dayClockMinutes = 540;
  @type(ShopMetaState) meta = new ShopMetaState();

  @type("number") shiftNumber = 1;
  @type("boolean") shiftActive = false;
  @type("number") shiftTimeLeft = 180;
  @type("number") customersServed = 0;
  @type("number") customersLost = 0;
  @type("number") shiftRevenue = 0;
  @type("number") shiftCosts = 0;
  @type("number") rentPerDay = 200;

  @type("string") activeEventId = "";
  @type("boolean") eventResolved = true;
  @type("number") eventTimer = 0;
  @type("string") activeDisputeId = "";

  @type("string") voteId = "";
  @type("string") voteTitleAr = "";
  @type("string") voteActionType = "";
  @type("number") voteEndsAt = 0;
  @type({ map: VoteEntryState }) votes = new MapSchema<VoteEntryState>();

  @type({ map: OrderState }) orders = new MapSchema<OrderState>();
  @type({ map: ProductState }) products = new MapSchema<ProductState>();
  @type({ map: DeliveryOrderState }) deliveries = new MapSchema<DeliveryOrderState>();
  @type({ map: SidewalkBoxState }) sidewalkBoxes = new MapSchema<SidewalkBoxState>();
  @type({ map: HeldBoxState }) heldBoxes = new MapSchema<HeldBoxState>();
  @type({ map: FurnitureSlotState }) furniture = new MapSchema<FurnitureSlotState>();
  @type({ map: CustomerSimState }) customers = new MapSchema<CustomerSimState>();
  @type(["string"]) logFeed = new ArraySchema<string>();
}

export class ShopRoomState extends Schema {
  @type("string") cityId = "masharee_01";
  @type("string") cityName = "حي المشاريع الموسّع";
  @type("string") cityRoomKey = "city_default";
  @type("string") primaryStoreId = "store_lot_A";
  @type("string") leaderboardJson = "[]";
  @type("string") cityPedestriansJson = "[]";
  @type("string") trafficLightPhase = "ew_green";
  @type("string") publicChatJson = "[]";
  @type("boolean") thiefModeEnabled = false;
  @type("string") activeThiefAlertsJson = "[]";
  @type("string") fakkaRequestsJson = "[]";
  @type({ map: StoreState }) stores = new MapSchema<StoreState>();
  @type({ map: ShopPlayerState }) players = new MapSchema<ShopPlayerState>();
}

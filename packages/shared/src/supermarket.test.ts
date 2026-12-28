import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  HAND_TROLLEY_CAPACITY,
  SHOP_EXPANSIONS,
  SHOP_FLOOR_BOUNDS,
  SHOP_FURNITURE_CATALOG,
  calcAmbienceScore,
  calcRealismDecorBonuses,
  calcWholesaleBoxCost,
  createStarterFurniture,
  evaluatePriceSentiment,
  findGridPath,
  getShopFloorBoundsForGrid,
  isValidGridPlacement,
  pickCashTendered,
  snapShopWorldPosition,
  validateCardAmount,
  validateCashChange,
} from "./supermarket";
import { getFurnitureTierSpec, getNextFurnitureTierSpec } from "./FurnitureUpgradeSystem";
import {
  syncAndPickSmartQuests,
  computeRetroactiveQuestProgress,
  makeQuestKey,
  rotateDailyQuests,
  createWeeklyQuestBatch,
  advanceWeeklyQuestList,
} from "./QuestManager";
import { calcTheftCatchPenalty, normalizeFakkaAmount, THIEF_REPEAT_ORDER_BAN_SHIFTS } from "./thiefAndFakka";
import {
  CATEGORY_REQUIREMENTS,
  checkProductOrderAccess,
  checkProductRestockCompatibility,
} from "./categoryRequirements";
import { evaluateShiftClosingTransition, getDoorSignState, getShiftClosingBannerText } from "./ShiftSystem";
import { buildExteriorStaticColliders, getVehicleWorldAABB, resolveSlidingCircleVsBoxes } from "./exteriorCollision";
import { pickNonRepetitiveTasks, requiredXP } from "./progression";
import {
  calcShiftElectricityRates,
  calcStarTrafficMultiplier,
  calcStoreStarRating,
  compactSingleFileQueue,
} from "./ratingAndPower";
import {
  CITY_ISLAND_BOUNDS,
  CITY_LANDMARKS,
  CITY_SUPERMARKET_LOTS,
  buildExpandedCityColliders,
  getTrafficSignalState,
  pickBestStoreForPedestrian,
  rankCityStoresLeaderboard,
  resolveLotDef,
  stepTrafficCyclePhase,
  storeLocalToWorld,
} from "./cityAndStores";
import {
  calcSpecialtySectionsBoost,
  evaluatePerishableSpoilage,
  findCheckoutImpulseOffer,
} from "./SpecialtySectionsLogic";
import { computeStoreBuildingFootprint } from "./StoreLotLayout";
import { calcBagCount, calcCashierTip, calcComboMultiplier, validateExactChange, validatePosCardAmount } from "./cashier";
import {
  buildBlockedTilesSet,
  getDirectionalSpriteKey,
  getFurnitureFrontTile,
  getFurnitureInteractionAnchor,
  getRotatedFootprint,
  getWalkableGrid,
  validateFurniturePlacement,
} from "./gridValidation";

describe("supermarket simulator shared formulas", () => {
  it("computes wholesale box cost safely and clamps invalid box counts", () => {
    const oneBoxMilk = calcWholesaleBoxCost("milk", 1);
    assert.equal(oneBoxMilk, 16 * 12);
    assert.equal(calcWholesaleBoxCost("milk", -5), 16 * 12);
    assert.equal(calcWholesaleBoxCost("unknown_item", 3), 0);
  });

  it("evaluates pricing sentiment and penalizes overpriced items", () => {
    const cheap = evaluatePriceSentiment(20, 26);
    const fair = evaluatePriceSentiment(27, 26);
    const high = evaluatePriceSentiment(45, 26);

    assert.equal(cheap.sentiment, "cheap");
    assert.ok(cheap.conversionFactor > 1);
    assert.equal(fair.sentiment, "fair");
    assert.equal(high.sentiment, "overpriced");
    assert.ok(high.conversionFactor < 0.8);
  });

  it("validates exact cash change and card payment amounts", () => {
    const tendered = pickCashTendered(74);
    assert.equal(tendered, 100);
    assert.equal(validateCashChange(74, 100, 26), true);
    assert.equal(validateCashChange(74, 100, 20), false);
    assert.equal(validateCardAmount(74, 74), true);
    assert.equal(validateCardAmount(74, 75), false);
  });

  it("validates grid placement and routes A* around obstacles", () => {
    const starter = createStarterFurniture();
    assert.equal(isValidGridPlacement(starter, 10, 2, 7), false); // occupied by counter
    assert.equal(isValidGridPlacement(starter, 10, 5, 9), false); // doorway kept clear
    assert.equal(isValidGridPlacement(starter, 10, 4, 4), true);

    const blocked = new Set(["2,1", "2,2", "2,3"]);
    const path = findGridPath(10, blocked, { x: 1, z: 2 }, { x: 3, z: 2 });
    assert.ok(path.length > 2);
    assert.deepEqual(path[path.length - 1], { x: 3, z: 2 });
    for (const step of path) {
      assert.equal(blocked.has(`${step.x},${step.z}`), false);
    }
  });

  it("computes cashier speed combos, tips, bagging, and decimal EGP validation", () => {
    assert.equal(calcComboMultiplier(1), 1.0);
    assert.equal(calcComboMultiplier(2), 1.2);
    assert.equal(calcComboMultiplier(3), 1.5);
    assert.equal(calcComboMultiplier(5), 2.0);
    assert.equal(calcBagCount(1), 1);
    assert.equal(calcBagCount(5), 2);
    assert.ok(calcCashierTip(100, 0.9, 5, "vip", true) > 15);
    assert.equal(calcCashierTip(100, 0.9, 5, "normal", false), 0); // AI cashier earns 0 tip
    assert.equal(validateExactChange(74.5, 100, 25.5), true);
    assert.equal(validatePosCardAmount(89.5, 89.5), true);
  });

  it("blocks placements that seal off aisles using A* reachability and scores ambience", () => {
    const starter = createStarterFurniture();
    // Surround a shelf tightly in test scenario
    const cramped = [
      ...starter,
      { id: "wall_1", kind: "shelf_mint" as const, gx: 5, gz: 5, rot: 0, productA: "", countA: 0, productB: "", countB: 0 },
      { id: "wall_2", kind: "shelf_mint" as const, gx: 7, gz: 5, rot: 0, productA: "", countA: 0, productB: "", countB: 0 },
      { id: "wall_3", kind: "shelf_mint" as const, gx: 6, gz: 4, rot: 0, productA: "", countA: 0, productB: "", countB: 0 },
    ];
    const sealing = validateFurniturePlacement(cramped, 10, 6, 6);
    assert.equal(sealing.valid, false);
    assert.ok(calcAmbienceScore("luxury_marble", "deep_teal", ["potted_plant", "neon_open_sign"], 90) > 65);
  });

  it("snaps shelves flush against back and side walls with 0 gap and rejects rotated OBB collisions", () => {
    const starter = createStarterFurniture();
    // Snap horizontal shelf to back wall near left side
    const backWallSnap = snapShopWorldPosition(-5.8, -17.7, "shelf_mint", 0, 10);
    assert.equal(backWallSnap.wallFlush.back, true);
    assert.ok(Math.abs(backWallSnap.cz - backWallSnap.halfZ - SHOP_FLOOR_BOUNDS.minZ) < 0.01);
    const backRes = validateFurniturePlacement(starter, 10, backWallSnap.gx, backWallSnap.gz, undefined, "shelf_mint", 0);
    assert.equal(backRes.valid, true);

    // Snap 90-deg rotated shelf flush against right wall
    const rightWallSnap = snapShopWorldPosition(6.8, -10.5, "shelf_mint", 1, 10);
    assert.equal(rightWallSnap.wallFlush.right, true);
    assert.ok(Math.abs(rightWallSnap.cx + rightWallSnap.halfX - SHOP_FLOOR_BOUNDS.maxX) < 0.01);
    const rightRes = validateFurniturePlacement(starter, 10, rightWallSnap.gx, rightWallSnap.gz, undefined, "shelf_mint", 1);
    assert.equal(rightRes.valid, true);

    // Overlapping existing shelf must fail even at slightly offset coordinates
    const overlapCheck = validateFurniturePlacement(
      starter,
      10,
      starter[1].gx + 0.3,
      starter[1].gz,
      undefined,
      "shelf_mint",
      0,
    );
    assert.equal(overlapCheck.valid, false);

    // Placing inside backroom doorway must fail
    const doorwaySnap = snapShopWorldPosition(4.1, -17.5, "shelf_mint", 0, 10);
    const doorwayCheck = validateFurniturePlacement(starter, 10, doorwaySnap.gx, doorwaySnap.gz, undefined, "shelf_mint", 0);
    assert.equal(doorwayCheck.valid, false);
  });

  it("enforces exponential XP curve, non-repetitive quests, walkable grid & front anchor tiles", () => {
    assert.equal(requiredXP(1), 500);
    assert.equal(requiredXP(2), Math.floor(500 * Math.pow(2, 1.85)));
    assert.ok(requiredXP(5) > 9000);

    const completed = ["m_buy_shelf", "m_unlock_license"];
    const nextBatch = pickNonRepetitiveTasks(3, completed, []);
    assert.equal(nextBatch.length, 3);
    assert.ok(!nextBatch.some((q) => completed.includes(q.milestoneId || "")));

    const starter = createStarterFurniture();
    const walkable = getWalkableGrid(starter, 10);
    assert.equal(walkable.length, 10);
    // Entrance doorway tile remains walkable
    assert.equal(walkable[9][5], true);
    // Interaction anchor for shelf_mint must be unblocked in front
    const blocked = buildBlockedTilesSet(starter, 10);
    const anchor = getFurnitureInteractionAnchor(starter[1], 10, blocked);
    assert.equal(blocked.has(`${anchor.gx},${anchor.gz}`), false);
  });

  it("expands 4-tier single-story shop bounds dynamically and resolves exterior sliding collisions", () => {
    assert.equal(SHOP_EXPANSIONS.length, 4);
    const b10 = getShopFloorBoundsForGrid(10);
    const b14 = getShopFloorBoundsForGrid(14);
    const b24 = getShopFloorBoundsForGrid(24);
    assert.deepEqual(b10, SHOP_FLOOR_BOUNDS);
    assert.ok(b14.maxX > b10.maxX && b24.maxX > b14.maxX);
    assert.ok(b14.minZ < b10.minZ && b24.minZ < b14.minZ);
    assert.equal(b24.maxZ, SHOP_FLOOR_BOUNDS.maxZ); // front doorway stays flush on North Ave

    const colliders = buildExteriorStaticColliders([{ x: 24.5, z: -8.5 }], 14, true);
    assert.ok(colliders.some((c) => c.tag === "fountain"));
    assert.ok(colliders.some((c) => c.tag?.startsWith("parked_")));
    assert.ok(colliders.some((c) => c.tag === "produce_crates"));
    assert.ok(colliders.some((c) => c.tag === "street_tree"));

    // Walking into the dumpster must smoothly push player outside instead of overlapping
    const dumpster = colliders.find((c) => c.tag === "dumpster")!;
    const resolved = resolveSlidingCircleVsBoxes(-5.7, (dumpster.minZ + dumpster.maxZ) * 0.5, 0.35, [dumpster]);
    const inside =
      resolved.x > dumpster.minX &&
      resolved.x < dumpster.maxX &&
      resolved.z > dumpster.minZ &&
      resolved.z < dumpster.maxZ;
    assert.equal(inside, false);

    // Moving & parked vans/cars orient multi-tile footprint cleanly along yaw
    const vanEast = getVehicleWorldAABB(0, 2.35, Math.PI / 2, "van_mint", "moving_van_mint");
    const vanWidthX = vanEast.maxX - vanEast.minX;
    const vanDepthZ = vanEast.maxZ - vanEast.minZ;
    assert.ok(vanWidthX > 3.0 && vanDepthZ > 1.5);
    const carSlide = resolveSlidingCircleVsBoxes(0.3, 2.5, 0.35, [vanEast]);
    assert.equal(
      carSlide.x > vanEast.minX && carSlide.x < vanEast.maxX && carSlide.z > vanEast.minZ && carSlide.z < vanEast.maxZ,
      false,
    );
  });

  it("maps 4-direction isometric sprite keys, swaps odd footprints, and updates front interaction tiles", () => {
    assert.equal(getDirectionalSpriteKey("counter_coral", 0), "counter_coral_dir0");
    assert.equal(getDirectionalSpriteKey("counter_coral", 3), "counter_coral_dir3");
    assert.equal(getDirectionalSpriteKey("counter_coral", -1), "counter_coral_dir3");

    const f0 = getRotatedFootprint("counter_coral", 0);
    const f1 = getRotatedFootprint("counter_coral", 1);
    assert.deepEqual(f0, { w: 3, d: 1 });
    assert.deepEqual(f1, { w: 1, d: 3 });

    const shelf = { id: "test_shelf", kind: "shelf_mint" as const, gx: 5, gz: 5, rot: 0 };
    const front0 = getFurnitureFrontTile({ ...shelf, rot: 0 }, 10);
    const front1 = getFurnitureFrontTile({ ...shelf, rot: 1 }, 10);
    const front2 = getFurnitureFrontTile({ ...shelf, rot: 2 }, 10);
    const front3 = getFurnitureFrontTile({ ...shelf, rot: 3 }, 10);
    assert.deepEqual([front0.frontDirX, front0.frontDirZ], [0, 1]);
    assert.deepEqual([front1.frontDirX, front1.frontDirZ], [1, 0]);
    assert.deepEqual([front2.frontDirX, front2.frontDirZ], [0, -1]);
    assert.deepEqual([front3.frontDirX, front3.frontDirZ], [-1, 0]);
    assert.ok(front0.gz > shelf.gz);
    assert.ok(front1.gx > shelf.gx);
    assert.ok(front2.gz < shelf.gz);
    assert.ok(front3.gx < shelf.gx);
  });

  it("computes MarketOS realism bonuses, trolley capacity, and exterior utility/cat colliders", () => {
    assert.equal(HAND_TROLLEY_CAPACITY, 3);
    const bonuses = calcRealismDecorBonuses(["fawry_kiosk", "chalkboard_easel", "convex_mirror", "pvc_curtain"]);
    assert.equal(bonuses.hypeBonus, 11);
    assert.equal(bonuses.securityBonus, 0.5);
    assert.equal(bonuses.cleanlinessBonus, 8);
    assert.equal(bonuses.passiveIncomePerCheckout, 15);

    const ext = buildExteriorStaticColliders([], 10, false);
    assert.ok(ext.some((b) => b.tag === "utility_box"));
    assert.ok(ext.some((b) => b.tag === "street_bollards"));
    assert.ok(ext.some((b) => b.tag === "street_cats"));
  });

  it("compacts single-file checkout queues without gaps and preserves FIFO order", () => {
    const slots = compactSingleFileQueue([
      { customerId: "c3", counterId: "ctr1", joinedOrder: 30 },
      { customerId: "c1", counterId: "ctr1", joinedOrder: 10 },
      { customerId: "c2", counterId: "ctr1", joinedOrder: 20 },
      { customerId: "c4", counterId: "ctr2", joinedOrder: 15 },
    ]);
    assert.equal(slots.get("c1")?.slotIndex, 0);
    assert.equal(slots.get("c2")?.slotIndex, 1);
    assert.equal(slots.get("c3")?.slotIndex, 2);
    assert.equal(slots.get("c4")?.slotIndex, 0);
  });

  it("computes 5-star store rating from weighted factors and scales traffic boost", () => {
    const high = calcStoreStarRating({
      decorCount: 6,
      uniqueDecorKinds: 5,
      floorThemeId: "mint_ceramic",
      wallThemeId: "soft_sage",
      gridTier: 2,
      walkableTilesCount: 160,
      totalTilesCount: 256,
      crampedTilesCount: 0,
      hasLightsOn: true,
      cleanliness: 95,
      floorEmptyBoxes: 0,
      activeSpills: 0,
      stockedProductIds: ["milk", "chips", "cola", "bread", "tea", "cheese", "coffee", "juice"],
      stockedCategoriesCount: 4,
      unlockedDepartmentCount: 3,
    });
    assert.ok(high.starRating >= 4.5 && high.starRating <= 5.0);
    assert.ok(calcStarTrafficMultiplier(high.starRating) >= 1.4);

    const low = calcStoreStarRating({
      decorCount: 0,
      uniqueDecorKinds: 0,
      floorThemeId: "terracotta_check",
      wallThemeId: "warm_cream",
      gridTier: 1,
      walkableTilesCount: 30,
      totalTilesCount: 100,
      crampedTilesCount: 6,
      hasLightsOn: false,
      cleanliness: 40,
      floorEmptyBoxes: 4,
      activeSpills: 1,
      stockedProductIds: [],
      stockedCategoriesCount: 0,
      unlockedDepartmentCount: 1,
    });
    assert.ok(low.starRating < high.starRating);
    assert.ok(low.tipsAr.length >= 2);
  });

  it("calculates appliance electricity shift rates and supports power-saver mode", () => {
    const full = calcShiftElectricityRates({
      isOpen: true,
      nonEssentialPowerOn: true,
      fridgeCountByTier: { lvl1: 1, lvl2: 0, lvl3: 0 },
      acCount: 1,
      hasBakeryOven: true,
      hasCoffeeSlushie: false,
      securityActive: true,
    });
    assert.equal(full.lightsCost, 15);
    assert.equal(full.fridgesCost, 25);
    assert.equal(full.acCost, 35);
    assert.equal(full.departmentsCost, 30);
    assert.equal(full.securityCost, 10);
    assert.equal(full.totalShiftRate, 115);

    const saver = calcShiftElectricityRates({
      isOpen: false,
      nonEssentialPowerOn: false,
      fridgeCountByTier: { lvl1: 1, lvl2: 0, lvl3: 0 },
      acCount: 1,
      hasBakeryOven: false,
      hasCoffeeSlushie: false,
      securityActive: true,
    });
    assert.equal(saver.lightsCost, 0);
    assert.equal(saver.acCost, 0);
    assert.equal(saver.totalShiftRate, 35);
  });

  it("defines 2.5x expanded city bounds, 4 supermarket lots, competitive AI routing, and leaderboard ranking", () => {
    const area = CITY_ISLAND_BOUNDS.width * CITY_ISLAND_BOUNDS.depth;
    assert.ok(area >= 14500);
    assert.equal(CITY_SUPERMARKET_LOTS.length, 4);
    assert.ok(CITY_LANDMARKS.some((l) => l.kind === "warehouse_depot"));
    assert.ok(CITY_LANDMARKS.some((l) => l.kind === "residential"));
    assert.ok(CITY_LANDMARKS.some((l) => l.kind === "park"));

    const colliders = buildExpandedCityColliders(["lot_A", "lot_B", "lot_C", "lot_D"], 10);
    assert.ok(colliders.some((c) => c.tag === "city_bound_w"));
    assert.ok(colliders.some((c) => c.tag === "lot_B_body"));

    const storeA = {
      storeId: "store_lot_A",
      lotId: "lot_A" as const,
      projectId: "p1",
      groupId: "g1",
      shopName: "سوبر ماركت أ",
      ownerName: "يوسف",
      teamTag: "A",
      cash: 6000,
      shiftRevenue: 1500,
      starRating: 4.8,
      shopLevel: 3,
      shopXP: 2400,
      customersServed: 18,
      shopOpen: true,
      hype: 30,
      totalStock: 60,
      avgPriceRatio: 0.95,
      playerCount: 2,
    };
    const storeB = {
      ...storeA,
      storeId: "store_lot_B",
      lotId: "lot_B" as const,
      shopName: "سوبر ماركت ب",
      ownerName: "حازم",
      cash: 4500,
      shiftRevenue: 400,
      starRating: 2.1,
      shopLevel: 1,
      customersServed: 5,
      shopOpen: false,
    };
    const picked = pickBestStoreForPedestrian([storeA, storeB], 0.5);
    assert.equal(picked?.storeId, "store_lot_A");

    const board = rankCityStoresLeaderboard([storeB, storeA]);
    assert.equal(board[0].storeId, "store_lot_A");
    assert.equal(board[0].rank, 1);
    assert.equal(board[1].rank, 2);

    // Spacious backroom & isolated plot spawn transforms across all 4 lots
    const fpMax = computeStoreBuildingFootprint(24);
    assert.ok(fpMax.backroomWidth * fpMax.backroomDepth >= 38);
    assert.ok(fpMax.backroomMinZ >= -20.0);
    const spawnA = storeLocalToWorld(fpMax.spawnLocalX, fpMax.spawnLocalZ, resolveLotDef("lot_A"));
    const spawnB = storeLocalToWorld(fpMax.spawnLocalX, fpMax.spawnLocalZ, resolveLotDef("lot_B"));
    const spawnC = storeLocalToWorld(fpMax.spawnLocalX, fpMax.spawnLocalZ, resolveLotDef("lot_C"));
    const spawnD = storeLocalToWorld(fpMax.spawnLocalX, fpMax.spawnLocalZ, resolveLotDef("lot_D"));
    assert.ok(Math.abs(spawnB.x - spawnA.x) > 45);
    assert.ok(Math.abs(spawnC.x - spawnA.x) > 45);
    assert.ok(spawnD.z > 28);
  });

  it("supports Tier 1->2->3 furniture upgrade specs, slot-expansion counts, costs, and expanded footprint checks", () => {
    const t1 = getFurnitureTierSpec("shelf_mint", 1)!;
    const t2 = getNextFurnitureTierSpec("shelf_mint", 1)!;
    const t3 = getNextFurnitureTierSpec("shelf_mint", 2)!;
    assert.equal(t1.slotCount, 4);
    assert.equal(t2.slotCount, 8);
    assert.equal(t3.slotCount, 12);
    assert.equal(t1.slotCapacity, 12);
    assert.equal(t2.slotCapacity, 12);
    assert.equal(t3.slotCapacity, 12);
    assert.equal(t2.requiredShopLevel, 2);
    assert.equal(t3.requiredShopLevel, 4);
    assert.equal(getNextFurnitureTierSpec("shelf_mint", 3), null);
    assert.ok(t3.dims.w > t2.dims.w && t2.dims.w > t1.dims.w);

    const fridgeT1 = getFurnitureTierSpec("fridge_double", 1)!;
    const fridgeT2 = getFurnitureTierSpec("fridge_double", 2)!;
    const fridgeT3 = getFurnitureTierSpec("fridge_double", 3)!;
    assert.equal(fridgeT1.slotCount, 4);
    assert.equal(fridgeT2.slotCount, 8);
    assert.equal(fridgeT3.slotCount, 12);
    assert.equal(fridgeT3.slotCapacity, 12);

    const produceT1 = getFurnitureTierSpec("stand_produce", 1)!;
    const produceT2 = getFurnitureTierSpec("stand_produce", 2)!;
    const produceT3 = getFurnitureTierSpec("stand_produce", 3)!;
    assert.equal(produceT1.slotCount, 2);
    assert.equal(produceT2.slotCount, 6);
    assert.equal(produceT3.slotCount, 9);
    assert.equal(produceT3.starBonusPct, 5);

    const starter = createStarterFurniture();
    // Upgrading shelf in clear center space must validate cleanly at Tier 2 & Tier 3
    const tier2Check = validateFurniturePlacement(starter, 10, 4, 4, undefined, "shelf_mint", 0, 2);
    assert.equal(tier2Check.valid, true);
  });

  it("evaluates retroactive quest progress, skips satisfied starter quests, and never repeats completed IDs", () => {
    const res = syncAndPickSmartQuests(
      [],
      {
        furniture: [
          { kind: "shelf_mint", slots: [{ productId: "milk", count: 12, maxCount: 12 }] },
          { kind: "shelf_mint", slots: [{ productId: "chipsy", count: 12, maxCount: 12 }] },
          { kind: "shelf_mint", slots: [] },
        ],
        unlockedDepartments: ["essentials", "snacks"],
        gridTier: 1,
        level: 2,
        reputation: 40,
        ambienceScore: 30,
        starRating: 3.5,
        cash: 3200,
        cleanliness: 95,
        decorCount: 0,
        cameraInstalled: false,
        aiCashierHired: false,
        porterHired: false,
        completedMilestoneIds: ["m_trash_clean"],
      },
      3,
    );
    // m_buy_shelf (3 shelves > 1) and m_unlock_license (snacks unlocked) are already satisfied -> auto-skipped!
    assert.ok(res.newlySkippedStarterIds.includes("m_buy_shelf"));
    assert.ok(res.newlySkippedStarterIds.includes("m_unlock_license"));
    assert.equal(res.tasks.length, 3);
    assert.ok(res.tasks.every((t) => t.milestoneId !== "m_trash_clean"));
    // m_stock_full should reflect 2/3 full slots retroactively!
    const stockQuest = res.tasks.find((t) => t.milestoneId === "m_stock_full");
    assert.ok(stockQuest);
    assert.equal(stockQuest.progress, 2);
    assert.equal(stockQuest.completed, false);
    assert.equal(computeRetroactiveQuestProgress("buy_decor", {
      furniture: [],
      unlockedDepartments: ["essentials"],
      gridTier: 1,
      level: 1,
      reputation: 20,
      ambienceScore: 20,
      starRating: 3,
      cash: 1000,
      cleanliness: 100,
      decorCount: 2,
      cameraInstalled: false,
      aiCashierHired: false,
      porterHired: false,
      completedMilestoneIds: [],
    }), 2);
  });

  it("handles graceful shift closing until remaining customers finish checkout", () => {
    const enterClosing = evaluateShiftClosingTransition({
      shopOpen: true,
      isClosing: false,
      shiftTimeLeft: 0,
      dayClockMinutes: 1260,
      customersInsideCount: 2,
      shiftActive: true,
    });
    assert.equal(enterClosing.enteredClosingNow, true);
    assert.equal(enterClosing.nextIsClosing, true);
    assert.equal(enterClosing.nextShopOpen, false);
    assert.equal(enterClosing.allowNewSpawns, false);
    assert.equal(enterClosing.shouldFinalizeShift, false);

    const stillWaiting = evaluateShiftClosingTransition({
      shopOpen: false,
      isClosing: true,
      shiftTimeLeft: 0,
      dayClockMinutes: 1265,
      customersInsideCount: 1,
      shiftActive: true,
    });
    assert.equal(stillWaiting.shouldFinalizeShift, false);
    assert.equal(stillWaiting.nextIsClosing, true);

    const doneNow = evaluateShiftClosingTransition({
      shopOpen: false,
      isClosing: true,
      shiftTimeLeft: 0,
      dayClockMinutes: 1268,
      customersInsideCount: 0,
      shiftActive: true,
    });
    assert.equal(doneNow.shouldFinalizeShift, true);
    assert.equal(doneNow.nextIsClosing, false);

    assert.equal(getDoorSignState(false, true).labelAr, "مغلق — جاري إنهاء الحسابات");
    assert.ok(getShiftClosingBannerText(2).includes("متبقي: 2"));
  });

  it("cycles synchronized city traffic lights and evaluates specialty perishable/impulse bonuses", () => {
    assert.equal(stepTrafficCyclePhase(0), "ew_green");
    assert.equal(stepTrafficCyclePhase(8500), "ew_amber");
    assert.equal(stepTrafficCyclePhase(11000), "ns_green");
    assert.equal(stepTrafficCyclePhase(19000), "ns_amber");

    const ewGreen = getTrafficSignalState("ew_green");
    assert.equal(ewGreen.ewVehicle, "green");
    assert.equal(ewGreen.nsVehicle, "red");
    assert.equal(ewGreen.nsPedWalk, true);
    assert.equal(ewGreen.ewPedWalk, false);

    const specFurn = [
      {
        id: "f_bak",
        kind: "dept_bakery_oven" as const,
        gx: 4,
        gz: 7,
        rot: 0,
        productA: "croissant_fresh",
        countA: 10,
        productB: "",
        countB: 0,
        slots: [{ productId: "croissant_fresh", count: 10, maxCount: 12 }],
      },
      {
        id: "f_ice",
        kind: "ice_cream_freezer" as const,
        gx: 8,
        gz: 2,
        rot: 0,
        productA: "ice_cream_cup",
        countA: 6,
        productB: "",
        countB: 0,
        slots: [{ productId: "ice_cream_cup", count: 6, maxCount: 12 }],
      },
    ];

    const appeal = calcSpecialtySectionsBoost(specFurn);
    assert.equal(appeal.stockedSpecialtyCount, 2);
    assert.equal(appeal.ambienceBonus, 10);

    // Near checkout (dist <= 3.5 tiles) finds impulse offer; far counter returns null
    const nearOffer = findCheckoutImpulseOffer(specFurn, { gx: 2, gz: 7 }, 3.5);
    assert.ok(nearOffer);
    assert.equal(nearOffer?.productId, "croissant_fresh");
    assert.equal(findCheckoutImpulseOffer(specFurn, { gx: 0, gz: 0 }, 3.5), null);

    // Perishable spoilage at shift end removes ~35% of unsold fresh bakery/coffee units
    const spoilage = evaluatePerishableSpoilage(specFurn, () => 12);
    assert.equal(spoilage.totalSpoiledUnits, 3);
    assert.ok(spoilage.warningTextAr.includes("تلف 3 وحدة"));
  });

  it("enforces category licenses, floor equipment requirements, strict 3D restocking & anti-repeat daily quests", () => {
    assert.equal(CATEGORY_REQUIREMENTS.ice_cream.requiredFurnitureType, "ice_cream_freezer");
    assert.equal(CATEGORY_REQUIREMENTS.bakery.requiredFurnitureType, "bakery_rack");
    assert.equal(CATEGORY_REQUIREMENTS.coffee.requiredFurnitureType, "coffee_station");

    const starterFurn = createStarterFurniture();
    // Ice cream locked by license initially
    const licLock = checkProductOrderAccess("kimo_kono", ["dairy_drinks", "snacks_grocery"], starterFurn);
    assert.equal(licLock.allowed, false);
    assert.equal(licLock.lockReason, "license");

    // Unlocked license without physical freezer -> locked by equipment
    const eqLock = checkProductOrderAccess("kimo_kono", ["dairy_drinks", "snacks_grocery", "ice_cream"], starterFurn);
    assert.equal(eqLock.allowed, false);
    assert.equal(eqLock.lockReason, "equipment");

    // With physical ice_cream_freezer active -> allowed
    const withFreezer = [
      ...starterFurn,
      { id: "f_ice", kind: "ice_cream_freezer" as const, gx: 4, gz: 4, rot: 0, productA: "", countA: 0, productB: "", countB: 0 },
    ];
    const okOrder = checkProductOrderAccess("kimo_kono", ["dairy_drinks", "snacks_grocery", "ice_cream"], withFreezer);
    assert.equal(okOrder.allowed, true);

    // Strict restock rules: Kimo Kono rejected on shelf/fridge, allowed only on ice_cream_freezer
    const badRestock = checkProductRestockCompatibility("kimo_kono", "shelf_mint", "كيمو كونو");
    assert.equal(badRestock.allowed, false);
    assert.ok(badRestock.reasonAr?.includes("ثلاجة آيس كريم"));
    assert.equal(checkProductRestockCompatibility("kimo_kono", "ice_cream_freezer").allowed, true);

    const badCoffee = checkProductRestockCompatibility("nescafe_classic", "fridge_double", "نسكافيه كلاسيك");
    assert.equal(badCoffee.allowed, false);
    assert.equal(checkProductRestockCompatibility("nescafe_classic", "coffee_station").allowed, true);
    assert.equal(checkProductRestockCompatibility("molto_croissant", "bakery_rack").allowed, true);

    // Daily quest rotation excludes previous day quests and respects composite quest key
    assert.equal(makeQuestKey(3, "m_buy_shelf"), "day_3:m_buy_shelf");
    const day2 = rotateDailyQuests(
      2,
      {
        furniture: starterFurn,
        unlockedDepartments: ["essentials"],
        unlockedCategories: ["dairy_drinks", "snacks_grocery"],
        gridTier: 1,
        level: 2,
        reputation: 25,
        ambienceScore: 38,
        starRating: 3.2,
        cash: 4000,
        cleanliness: 82,
        decorCount: 0,
        cameraInstalled: false,
        aiCashierHired: false,
        porterHired: false,
        completedMilestoneIds: [],
      },
      ["m_buy_shelf", "m_stock_full", "m_order_wholesale"],
      3,
    );
    assert.equal(day2.tasks.length, 3);
    assert.ok(!day2.tasks.some((t) => t.milestoneId === "m_buy_shelf"));
    assert.ok(day2.tasks.every((t) => t.dayNumber === 2 && !t.claimed));
  });

  it("unifies deli_cheese license and equipment at level 2 and supports meat_poultry_fish", () => {
    assert.equal(CATEGORY_REQUIREMENTS.deli_cheese.minShopLevel, 2);
    assert.equal(CATEGORY_REQUIREMENTS.deli_cheese.requiredFurnitureType, "deli_cheese_fridge");
    const cheeseCatalog = SHOP_FURNITURE_CATALOG.find((c) => c.id === "dept_deli_cheese");
    assert.equal(cheeseCatalog?.requiredLevel, 2);

    const starterFurn = createStarterFurniture();
    // Unlocking deli_cheese without furniture -> equipment lock; placing dept_deli_cheese resolves it cleanly
    const deliEqLock = checkProductOrderAccess("rhodes_cheese", ["dairy_drinks", "snacks_grocery", "deli_cheese"], starterFurn);
    assert.equal(deliEqLock.allowed, false);
    assert.equal(deliEqLock.lockReason, "equipment");

    const withCheeseFridge = [
      ...starterFurn,
      { id: "f_cheese", kind: "dept_deli_cheese" as const, gx: 3, gz: 4, rot: 0, productA: "", countA: 0, productB: "", countB: 0 },
    ];
    assert.equal(checkProductOrderAccess("rhodes_cheese", ["dairy_drinks", "snacks_grocery", "deli_cheese"], withCheeseFridge).allowed, true);
    assert.equal(checkProductRestockCompatibility("rhodes_cheese", "dept_deli_cheese").allowed, true);
    assert.equal(checkProductRestockCompatibility("rhodes_cheese", "shelf_mint").allowed, false);

    // meat_poultry_fish requires license + dept_butcher_fish
    assert.equal(CATEGORY_REQUIREMENTS.meat_poultry_fish.requiredFurnitureType, "butcher_fish_fridge");
    const meatLicLock = checkProductOrderAccess("baladi_beef", ["dairy_drinks", "snacks_grocery"], starterFurn);
    assert.equal(meatLicLock.allowed, false);
    assert.equal(meatLicLock.lockReason, "license");

    const meatEqLock = checkProductOrderAccess(
      "baladi_beef",
      ["dairy_drinks", "snacks_grocery", "meat_poultry_fish"],
      starterFurn,
    );
    assert.equal(meatEqLock.allowed, false);
    assert.equal(meatEqLock.lockReason, "equipment");

    const withButcherFridge = [
      ...starterFurn,
      { id: "f_meat", kind: "dept_butcher_fish" as const, gx: 4, gz: 4, rot: 0, productA: "", countA: 0, productB: "", countB: 0 },
    ];
    assert.equal(
      checkProductOrderAccess("baladi_beef", ["dairy_drinks", "snacks_grocery", "meat_poultry_fish"], withButcherFridge).allowed,
      true,
    );
    assert.equal(checkProductRestockCompatibility("baladi_beef", "dept_butcher_fish").allowed, true);
    assert.equal(checkProductRestockCompatibility("fresh_shrimp", "dept_butcher_fish").allowed, true);
    assert.equal(checkProductRestockCompatibility("bolti_fish", "shelf_mint").allowed, false);

    // Weekly quests batch & progress advancement
    const weekly = createWeeklyQuestBatch(1);
    assert.equal(weekly.length, 4);
    assert.equal(weekly.every((w) => w.progress === 0 && !w.claimed), true);
    const updatedWeekly = advanceWeeklyQuestList(weekly, "checkout_customers", 12);
    const checkoutQuest = updatedWeekly.find((w) => w.kind === "checkout_customers");
    assert.equal(checkoutQuest?.progress, 12);
  });

  it("computes thief catch fines and 2-shift wholesale order ban on repeat offense + fakka tiers", () => {
    const first = calcTheftCatchPenalty(0, 140);
    assert.ok(first.fineCash >= 350);
    assert.equal(first.banShifts, 0);
    assert.equal(first.isRepeatOffense, false);

    const repeat = calcTheftCatchPenalty(1, 200);
    assert.ok(repeat.fineCash >= 400);
    assert.equal(repeat.banShifts, THIEF_REPEAT_ORDER_BAN_SHIFTS);
    assert.equal(repeat.isRepeatOffense, true);

    assert.equal(normalizeFakkaAmount(40), 50);
    assert.equal(normalizeFakkaAmount(100), 100);
    assert.equal(normalizeFakkaAmount(200), 200);
  });
});

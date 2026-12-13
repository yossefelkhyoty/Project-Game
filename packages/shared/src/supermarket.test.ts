import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SHOP_FLOOR_BOUNDS,
  calcWholesaleBoxCost,
  createStarterFurniture,
  evaluatePriceSentiment,
  findGridPath,
  isValidGridPlacement,
  pickCashTendered,
  snapShopWorldPosition,
  validateCardAmount,
  validateCashChange,
  calcAmbienceScore,
} from "./supermarket";
import { pickNonRepetitiveTasks, requiredXP } from "./progression";
import { calcBagCount, calcCashierTip, calcComboMultiplier, validateExactChange, validatePosCardAmount } from "./cashier";
import { buildBlockedTilesSet, getFurnitureInteractionAnchor, getWalkableGrid, validateFurniturePlacement } from "./gridValidation";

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
});

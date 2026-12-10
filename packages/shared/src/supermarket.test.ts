import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calcWholesaleBoxCost,
  createStarterFurniture,
  evaluatePriceSentiment,
  findGridPath,
  isValidGridPlacement,
  pickCashTendered,
  validateCardAmount,
  validateCashChange,
} from "./supermarket";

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
});

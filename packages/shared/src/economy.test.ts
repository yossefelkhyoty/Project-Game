import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calcNeighborModifier,
  calcTraffic,
  calcRentPerDay,
  calcConversionRate,
  calcSafePurchaseCost,
  calcOrderSale,
  calcHypeAfterShift,
  calcReputationDelta,
  calcPostTrendScore,
  getChapterForXp,
} from "./economy";

const SYNERGY = {
  "cafe|bookstore": 1.15,
  "cafe|cafe": 0.8,
  "cafe|bakery": 1.2,
  "*|empty": 0.95,
};

describe("economy formulas & anti-exploit guards", () => {
  it("penalizes duplicate adjacent businesses and boosts complementary ones", () => {
    const comp = calcNeighborModifier(
      "cafe",
      [
        { businessType: "bakery", reputation: 50 },
        { businessType: "bookstore", reputation: 85 },
      ],
      SYNERGY,
    );
    const same = calcNeighborModifier(
      "cafe",
      [
        { businessType: "cafe", reputation: 40 },
        { businessType: "cafe", reputation: 40 },
      ],
      SYNERGY,
    );
    assert.ok(comp > 1.2);
    assert.equal(same, 0.8);
  });

  it("computes corner rent higher than alley rent", () => {
    const corner = calcRentPerDay(120, "corner");
    const alley = calcRentPerDay(120, "alley");
    assert.ok(corner > alley);
    assert.equal(corner, 360);
    assert.equal(alley, 240);
  });

  it("prevents negative prices, negative quantities, and excessive discounts", () => {
    const cost = calcSafePurchaseCost(-500, -10, 0.99);
    // unitPrice clamped to 1, qty clamped to 1, discount clamped to 0.4 => 1 * 1 * 0.6 => rounded 1
    assert.equal(cost, 1);

    const sale = calcOrderSale(-100, -5, -20);
    assert.ok(sale >= 1);
  });

  it("drops reputation when hype creates huge traffic that shop fails to serve", () => {
    const trafficLowRep = calcTraffic({
      baseTraffic: 100,
      position: "mid",
      neighborModifier: 1,
      reputation: 10,
      hype: 120,
    });
    assert.ok(trafficLowRep > 100);

    const repDelta = calcReputationDelta({
      customersServed: 10,
      customersLost: 30,
      qualityScore: 50,
      cleanliness: 50,
      priceMultiplier: 1.0,
    });
    assert.ok(repDelta < 0);
  });

  it("decays hype rapidly after shift", () => {
    assert.equal(calcHypeAfterShift(100), 45);
  });

  it("calculates conversion rate and trend score within valid bounds", () => {
    const conv = calcConversionRate(1.0, 80, 0.1);
    assert.ok(conv > 0.5 && conv < 1.0);
    const score = calcPostTrendScore(1.5, 1.4, 1.3, 5);
    assert.ok(score >= 5 && score <= 100);
  });

  it("progresses through 5 story chapters", () => {
    assert.equal(getChapterForXp(0).level, 1);
    assert.equal(getChapterForXp(200).level, 2);
    assert.equal(getChapterForXp(500).level, 3);
    assert.equal(getChapterForXp(1000).level, 4);
    assert.equal(getChapterForXp(1500).level, 5);
  });
});

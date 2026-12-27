import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeSelectedSkin } from "./rooms/playerPresence";

describe("normalizeSelectedSkin", () => {
  it("accepts known skin id values and trims surrounding whitespace", () => {
    assert.equal(normalizeSelectedSkin("mr_hazem"), "mr_hazem");
    assert.equal(normalizeSelectedSkin("  abdelaty  "), "abdelaty");
  });

  it("falls back to the provided role/skin when the value is missing or unsafe", () => {
    assert.equal(normalizeSelectedSkin("", "marketing"), "marketing");
    assert.equal(normalizeSelectedSkin("Bad Skin!", "finance"), "finance");
    assert.equal(normalizeSelectedSkin("a".repeat(40), "ops"), "ops");
  });

  it("falls back to manager when both primary and fallback values are invalid", () => {
    assert.equal(normalizeSelectedSkin(undefined, ""), "manager");
    assert.equal(normalizeSelectedSkin("../../etc/passwd", "Bad Fallback"), "manager");
  });
});

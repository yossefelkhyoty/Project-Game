import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { gameStore } from "./store";

describe("gameStore", () => {
  it("loads Masharee District with 16 plots including rival Al-Fotouh Market", () => {
    const district = gameStore.getDistrict();
    assert.equal(district.id, "masharee_01");
    assert.equal(district.plots.length, 16);

    const plots = gameStore.getPlots();
    assert.equal(plots["p_003"].isRival, true);
    assert.equal(plots["p_003"].shopName, "الفتوح ماركت");
  });

  it("creates a group with a 6-char invite code and retrieves it case-insensitively", () => {
    const g = gameStore.createGroup("كافيه الاختبار");
    assert.equal(g.inviteCode.length, 6);
    assert.equal(g.cash, 5000);
    const fetched = gameStore.getGroupByInvite(g.inviteCode.toLowerCase());
    assert.equal(fetched?.id, g.id);
  });
});

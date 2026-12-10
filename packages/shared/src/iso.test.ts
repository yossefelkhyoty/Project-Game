import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isoToScreen, screenToIso, depthOf, worldToTile, clampToGrid, TILE_W, TILE_H } from "./iso";

describe("iso math", () => {
  it("maps origin (0,0) to screen (0,0)", () => {
    assert.deepEqual(isoToScreen(0, 0), { x: 0, y: 0 });
  });

  it("round-trips integer tile coordinates cleanly", () => {
    for (const [tx, ty] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [10, 12],
      [25, 8],
      [39, 39],
    ]) {
      const s = isoToScreen(tx, ty);
      assert.deepEqual(screenToIso(s.x, s.y), { x: tx, y: ty });
    }
  });

  it("orders depth front-to-back along tx + ty", () => {
    assert.ok(depthOf(5, 5) > depthOf(4, 5));
    assert.ok(depthOf(5, 5, 0.5) > depthOf(5, 5));
  });

  it("worldToTile accounts for camera scroll and zoom", () => {
    const s = isoToScreen(10, 15);
    const tile = worldToTile(s.x, s.y + TILE_H / 2, 0, 0, 1, 0, 0);
    assert.deepEqual(tile, { x: 10, y: 15 });

    // With zoom = 2 centered on (0,0)
    const zoomed = worldToTile(s.x * 2, (s.y + TILE_H / 2) * 2, 0, 0, 2, 0, 0);
    assert.deepEqual(zoomed, { x: 10, y: 15 });
  });

  it("clamps coordinates inside 40x40 grid", () => {
    assert.deepEqual(clampToGrid(-5, 99, 40, 40), { x: 0, y: 39 });
    assert.equal(TILE_W, 64);
    assert.equal(TILE_H, 32);
  });
});

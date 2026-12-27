import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Client } from "colyseus";
import { StoreController, type StoreRoomBridge } from "./rooms/StoreController";
import { StoreState } from "./rooms/StoreSchemas";
import { STORE_MESSAGE_TYPES } from "./rooms/shopMessageTypes";

function createTestController() {
  const state = new StoreState();
  state.storeId = "store_lot_A";
  state.level = 2;
  state.cash = 2000;
  const toasts: Array<{ type: string; text: string }> = [];
  const bridge: StoreRoomBridge = {
    getPlayer: () => undefined,
    getStorePlayerCount: () => 1,
    broadcastToStore: () => {},
    onStoreMetricsUpdated: () => {},
  };
  const client = {
    send: (type: string, payload: unknown) => {
      if (type === "toast" && payload && typeof payload === "object") {
        const t = payload as { type?: string; text?: string };
        toasts.push({ type: String(t.type || ""), text: String(t.text || "") });
      }
    },
  } as unknown as Client;
  const controller = new StoreController(state, bridge);
  return { controller, state, client, toasts };
}

describe("ShopRoom store message forwarding", () => {
  it("forwards every message handled by StoreController.handleMessage (incl. unlock_category)", () => {
    const source = readFileSync(new URL("./rooms/StoreController.ts", import.meta.url), "utf8");
    const handledCases = [...source.matchAll(/case\s+"([a-z_]+)"\s*:/g)].map((m) => m[1]);
    assert.ok(handledCases.length > 40, "expected to discover StoreController message cases");

    const forwarded = new Set<string>([...STORE_MESSAGE_TYPES]);
    const missing = handledCases.filter((type) => !forwarded.has(type));
    assert.deepEqual(missing, [], `StoreController cases missing from STORE_MESSAGE_TYPES: ${missing.join(", ")}`);
    assert.equal(forwarded.size, STORE_MESSAGE_TYPES.length, "STORE_MESSAGE_TYPES must not contain duplicates");
    assert.ok(forwarded.has("unlock_category"), "unlock_category must be forwarded to StoreController");
  });
});

describe("StoreController unlock_category handler", () => {
  it("unlocks a category license, deducts cash, and persists it in state meta", () => {
    const { controller, state, client, toasts } = createTestController();
    const handled = controller.handleMessage("unlock_category", client, { categoryId: "bakery" });
    assert.equal(handled, true);
    assert.equal(state.cash, 1400);
    const unlocked = JSON.parse(state.meta.unlockedCategoriesJson) as string[];
    assert.ok(unlocked.includes("bakery"));
    assert.ok(unlocked.includes("dairy_drinks"));
    assert.ok(unlocked.includes("snacks_grocery"));
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].type, "success");
    assert.ok(toasts[0].text.includes("تم فتح رخصة"));
  });

  it("rejects unlocking when the shop level is too low", () => {
    const { controller, state, client, toasts } = createTestController();
    state.level = 1;
    state.cash = 5000;
    controller.handleMessage("unlock_category", client, { categoryId: "bakery" });
    assert.equal(state.cash, 5000);
    assert.ok(!(JSON.parse(state.meta.unlockedCategoriesJson) as string[]).includes("bakery"));
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].type, "error");
    assert.ok(toasts[0].text.includes("مستوى محل 2"));
  });

  it("rejects unlocking when cash is insufficient", () => {
    const { controller, state, client, toasts } = createTestController();
    state.cash = 500;
    controller.handleMessage("unlock_category", client, { categoryId: "bakery" });
    assert.equal(state.cash, 500);
    assert.ok(!(JSON.parse(state.meta.unlockedCategoriesJson) as string[]).includes("bakery"));
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].type, "error");
    assert.ok(toasts[0].text.includes("600"));
  });

  it("does not charge twice for an already unlocked category", () => {
    const { controller, state, client, toasts } = createTestController();
    controller.handleMessage("unlock_category", client, { categoryId: "bakery" });
    const cashAfterFirst = state.cash;
    toasts.length = 0;
    controller.handleMessage("unlock_category", client, { categoryId: "bakery" });
    assert.equal(state.cash, cashAfterFirst);
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0].type, "info");
    assert.ok(toasts[0].text.includes("مفعّلة بالفعل"));
  });
});

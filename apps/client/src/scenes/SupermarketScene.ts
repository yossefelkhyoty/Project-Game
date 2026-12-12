import { depthOf, isoToScreen } from "@mashro3/shared/iso";
import { PRODUCT_TO_SPRITE_KEY, shelfSpriteForRatio } from "../assets/supermarketSprites";
import { SUPERMARKET_ATLAS_KEY } from "./BootScene";

/**
 * Phaser 3 SupermarketScene integration layer.
 * Binds dynamic shelf stock ratios (`shelf_empty -> shelf_25 -> shelf_60 -> shelf_100`),
 * miniature item slot icons, held delivery boxes, isometric origins (0.5, 0.85), and depthOf sorting.
 */

export interface PhaserSpriteHandle {
  setTexture(key: string, frame?: string): this;
  setFrame(frame: string): this;
  setOrigin(x: number, y?: number): this;
  setDepth(value: number): this;
  setPosition(x: number, y: number): this;
  setScale(scale: number): this;
  setVisible(visible: boolean): this;
  destroy(): void;
}

export interface PhaserAddFactory {
  sprite(x: number, y: number, texture: string, frame?: string): PhaserSpriteHandle;
}

export interface ShelfRenderState {
  id: string;
  kind: "shelf_mint" | "fridge_double" | "counter_coral" | "storage_rack";
  gx: number;
  gz: number;
  stock: number;
  capacity: number;
  slots?: Array<{ productId: string; count: number }>;
}

export class SupermarketScene {
  private furnitureSprites = new Map<string, PhaserSpriteHandle>();
  private slotItemSprites = new Map<string, PhaserSpriteHandle[]>();
  private heldBoxSprites = new Map<string, PhaserSpriteHandle>();

  constructor(private readonly add: PhaserAddFactory) {}

  public syncFurnitureState(f: ShelfRenderState): PhaserSpriteHandle {
    const screen = isoToScreen(f.gx, f.gz);
    const frameKey = this.resolveFurnitureFrame(f);
    let sprite = this.furnitureSprites.get(f.id);

    if (!sprite) {
      sprite = this.add
        .sprite(screen.x, screen.y, SUPERMARKET_ATLAS_KEY, frameKey)
        .setOrigin(0.5, 0.85)
        .setDepth(depthOf(f.gx, f.gz) + 2);
      this.furnitureSprites.set(f.id, sprite);
    } else {
      sprite
        .setPosition(screen.x, screen.y)
        .setOrigin(0.5, 0.85)
        .setDepth(depthOf(f.gx, f.gz) + 2)
        .setFrame(frameKey);
    }

    this.syncSlotItemIcons(f, screen.x, screen.y);
    return sprite;
  }

  public resolveFurnitureFrame(f: ShelfRenderState): string {
    if (f.kind === "counter_coral") return "checkout_front";
    if (f.kind === "storage_rack") return "storage_rack";
    const ratio = f.capacity > 0 ? Math.max(0, Math.min(1, f.stock / f.capacity)) : 0;
    if (f.kind === "fridge_double") {
      if (ratio <= 0.01) return "fridge_single_empty";
      if (ratio < 0.65) return "fridge_single_full";
      return "fridge_double_full";
    }
    return shelfSpriteForRatio(ratio);
  }

  private syncSlotItemIcons(f: ShelfRenderState, baseX: number, baseY: number) {
    const existing = this.slotItemSprites.get(f.id) ?? [];
    for (const s of existing) s.destroy();
    if (!f.slots || f.slots.length === 0) {
      this.slotItemSprites.set(f.id, []);
      return;
    }

    const created: PhaserSpriteHandle[] = [];
    f.slots.slice(0, 8).forEach((sl, idx) => {
      if (!sl.productId || sl.count <= 0) return;
      const frame = PRODUCT_TO_SPRITE_KEY[sl.productId] ?? "item_milk";
      const tier = Math.floor(idx / 2);
      const col = idx % 2;
      const ox = col === 0 ? -14 : 14;
      const oy = -26 - tier * 16;
      const icon = this.add
        .sprite(baseX + ox, baseY + oy, SUPERMARKET_ATLAS_KEY, frame)
        .setOrigin(0.5, 0.85)
        .setScale(0.14)
        .setDepth(depthOf(f.gx, f.gz) + 4 + tier);
      created.push(icon);
    });
    this.slotItemSprites.set(f.id, created);
  }

  public syncPlayerHeldBox(sessionId: string, gx: number, gz: number, holdingBoxId: string, units: number) {
    const existing = this.heldBoxSprites.get(sessionId);
    if (!holdingBoxId) {
      if (existing) existing.setVisible(false);
      return;
    }
    const screen = isoToScreen(gx, gz);
    const frame = units > 0 ? "box_open" : "box_closed";
    if (!existing) {
      const box = this.add
        .sprite(screen.x, screen.y - 46, SUPERMARKET_ATLAS_KEY, frame)
        .setOrigin(0.5, 0.85)
        .setScale(0.24)
        .setDepth(depthOf(gx, gz) + 8);
      this.heldBoxSprites.set(sessionId, box);
    } else {
      existing
        .setVisible(true)
        .setFrame(frame)
        .setPosition(screen.x, screen.y - 46)
        .setDepth(depthOf(gx, gz) + 8);
    }
  }
}


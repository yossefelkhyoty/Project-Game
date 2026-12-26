import type { Room } from "colyseus.js";

type SchemaLike = {
  onChange?: (cb: () => void) => void;
  onAdd?: (cb: (item: unknown, key: string) => void) => void;
  onRemove?: (cb: (item: unknown, key: string) => void) => void;
  forEach?: (cb: (item: unknown, key: string) => void) => void;
};

/**
 * Granular Colyseus Schema listener binder.
 * Subscribes directly to `state.players`, `state.stores`, and the active/owned store's nested
 * collections (`furniture`, `products`, `deliveries`, `sidewalkBoxes`, `heldBoxes`, `customers`,
 * `orders`, `logFeed`, `votes`, and `meta`), coalescing burst diffs into one UI/scene refresh
 * per microtask so Co-op partners always render an identical source of truth immediately.
 */
export class StateSyncBinder {
  private boundObjects = new WeakSet<object>();
  private queued = false;
  private disposed = false;
  private currentRoom: Room | null = null;
  private lastMyStoreId = "";
  private lastViewingStoreId = "";

  constructor(private readonly onSyncNeeded: () => void) {}

  public bindRoom(room: Room, myStoreId: string, viewingStoreId: string): void {
    if (this.disposed) return;
    this.currentRoom = room;
    this.lastMyStoreId = myStoreId;
    this.lastViewingStoreId = viewingStoreId;

    const root = room.state as unknown as {
      players?: SchemaLike;
      stores?: SchemaLike & { get?: (key: string) => unknown };
    };
    if (!root) return;

    this.bindMap(root.players, true);
    this.bindMap(root.stores, false, () => {
      this.bindTargetStores(root);
    });
    this.bindTargetStores(root);
  }

  private bindTargetStores(root: {
    stores?: SchemaLike & { get?: (key: string) => unknown };
  }): void {
    if (!root.stores?.get) return;
    const ids = new Set<string>();
    if (this.lastMyStoreId) ids.add(this.lastMyStoreId);
    if (this.lastViewingStoreId) ids.add(this.lastViewingStoreId);
    ids.forEach((storeId) => {
      const storeObj = root.stores?.get?.(storeId);
      if (storeObj && typeof storeObj === "object") {
        this.bindStoreSchema(storeObj as Record<string, unknown>);
      }
    });
  }

  private bindStoreSchema(store: Record<string, unknown>): void {
    this.bindSingle(store as SchemaLike);
    if (store.meta && typeof store.meta === "object") {
      this.bindSingle(store.meta as SchemaLike);
    }
    const collectionKeys = [
      "furniture",
      "products",
      "deliveries",
      "sidewalkBoxes",
      "heldBoxes",
      "customers",
      "orders",
      "logFeed",
      "votes",
    ];
    for (const key of collectionKeys) {
      const col = store[key];
      if (col && typeof col === "object") {
        this.bindMap(col as SchemaLike, true);
      }
    }
  }

  private bindSingle(schema: SchemaLike | undefined): void {
    if (!schema || typeof schema !== "object" || this.boundObjects.has(schema)) return;
    this.boundObjects.add(schema);
    if (typeof schema.onChange === "function") {
      schema.onChange(() => this.scheduleSync());
    }
  }

  private bindMap(
    map: SchemaLike | undefined,
    bindItemChanges: boolean,
    onMutate?: () => void,
  ): void {
    if (!map || typeof map !== "object") return;
    const firstBind = !this.boundObjects.has(map);
    if (firstBind) {
      this.boundObjects.add(map);
      if (typeof map.onAdd === "function") {
        map.onAdd((item) => {
          if (bindItemChanges && item && typeof item === "object") {
            this.bindSingle(item as SchemaLike);
          }
          onMutate?.();
          this.scheduleSync();
        });
      }
      if (typeof map.onRemove === "function") {
        map.onRemove(() => {
          onMutate?.();
          this.scheduleSync();
        });
      }
      if (typeof map.onChange === "function") {
        map.onChange(() => {
          onMutate?.();
          this.scheduleSync();
        });
      }
    }
    if (bindItemChanges && typeof map.forEach === "function") {
      map.forEach((item) => {
        if (item && typeof item === "object") {
          this.bindSingle(item as SchemaLike);
        }
      });
    }
  }

  public refreshBindings(myStoreId: string, viewingStoreId: string): void {
    if (!this.currentRoom || this.disposed) return;
    if (myStoreId === this.lastMyStoreId && viewingStoreId === this.lastViewingStoreId) return;
    this.bindRoom(this.currentRoom, myStoreId, viewingStoreId);
  }

  private scheduleSync(): void {
    if (this.disposed || this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      if (!this.disposed) {
        this.onSyncNeeded();
      }
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.currentRoom = null;
  }
}

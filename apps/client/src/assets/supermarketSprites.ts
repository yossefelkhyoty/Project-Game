export type SupermarketSpriteKey =
  | "pc_desk"
  | "security_cam"
  | "security_gates"
  | "dumpster"
  | "wet_floor_cone"
  | "ac_unit"
  | "item_milk"
  | "item_milk_pouch"
  | "item_spiro"
  | "item_fayrouz"
  | "item_soda"
  | "item_juice"
  | "item_cheese"
  | "item_domty"
  | "item_danette"
  | "item_yogurt"
  | "item_water"
  | "item_coffee"
  | "item_chips"
  | "item_molto"
  | "item_hohos"
  | "item_borio"
  | "item_shamadan"
  | "item_karate"
  | "item_indomie"
  | "item_freska"
  | "item_windows"
  | "item_bread"
  | "item_leb"
  | "item_biscuits"
  | "box_closed"
  | "box_open"
  | "box_flat_trash"
  | "storage_rack"
  | "shopping_cart"
  | "shopping_baskets"
  | "item_tea"
  | "item_lipton"
  | "item_ghee"
  | "item_oil"
  | "item_pasta"
  | "item_rice"
  | "item_tuna"
  | "item_sauce"
  | "item_soap"
  | "item_detergent"
  | "item_tissues"
  | "item_beans"
  | "tile_terracotta"
  | "tile_wood"
  | "tile_mint"
  | "tile_marble"
  | "tile_mosaic"
  | "tile_cobble"
  | "checkout_front"
  | "checkout_side"
  | "register_drawer_open"
  | "pos_terminal"
  | "plant_pot"
  | "neon_icon"
  | "pendant_lamps"
  | "spice_shelf"
  | "wall_posters"
  | "bunting_flags"
  | "fridge_single_empty"
  | "fridge_single_full"
  | "fridge_double_full"
  | "freezer_chest"
  | "stand_produce"
  | "stand_promo_island"
  | "cabinet_bakery"
  | "rack_chips"
  | "shelf_empty"
  | "shelf_25"
  | "shelf_60"
  | "shelf_100"
  | "char_cake"
  | "char_gamer"
  | "char_manager"
  | "char_drink"
  | "char_boss"
  | "char_hero"
  | "char_director";

export const ROLE_TO_CHAR_KEY: Record<string, SupermarketSpriteKey> = {
  manager: "char_manager",
  marketing: "char_hero",
  ops: "char_gamer",
  finance: "char_boss",
};

export const PRODUCT_TO_SPRITE_KEY: Record<string, SupermarketSpriteKey> = {
  milk: "item_milk",
  bread: "item_bread",
  chips: "item_chips",
  soda: "item_soda",
  rice: "item_rice",
  coffee: "item_coffee",
  snacks: "item_biscuits",
  cleaning: "item_soap",
  tea: "item_tea",
  juice: "item_juice",
  cheese: "item_cheese",
  water: "item_water",
  oil: "item_oil",
  beans: "item_beans",
  pasta: "item_pasta",
  detergent: "item_detergent",
  tissues: "item_tissues",
  yogurt: "item_yogurt",
};

export const FURNITURE_TO_SPRITE_KEY: Record<string, SupermarketSpriteKey> = {
  shelf_mint: "shelf_100",
  fridge_double: "fridge_double_full",
  counter_coral: "checkout_front",
  storage_rack: "storage_rack",
  security_camera: "security_cam",
  ai_cashier: "pos_terminal",
};

export const DECOR_TO_SPRITE_KEY: Record<string, SupermarketSpriteKey> = {
  terracotta_cream: "tile_terracotta",
  wood_parquet: "tile_wood",
  mint_ceramic: "tile_mint",
  luxury_marble: "tile_marble",
  egyptian_mosaic: "tile_mosaic",
  potted_plant: "plant_pot",
  neon_open_sign: "neon_icon",
  pendant_lamps: "pendant_lamps",
  wall_poster: "wall_posters",
  fairy_lights: "bunting_flags",
  banner_arch: "bunting_flags",
};

export function spriteUrl(key: SupermarketSpriteKey): string {
  return `/assets/supermarket/${key}.png`;
}

export function productSpriteUrl(productId: string): string {
  const key = PRODUCT_TO_SPRITE_KEY[productId];
  return key ? spriteUrl(key) : "";
}

export function characterSpriteUrl(roleOrPreset: string): string {
  const key = ROLE_TO_CHAR_KEY[roleOrPreset] ?? (roleOrPreset.startsWith("char_") ? (roleOrPreset as SupermarketSpriteKey) : "char_hero");
  return spriteUrl(key);
}

export function shelfSpriteForRatio(ratio: number): SupermarketSpriteKey {
  if (ratio <= 0.01) return "shelf_empty";
  if (ratio < 0.4) return "shelf_25";
  if (ratio < 0.85) return "shelf_60";
  return "shelf_100";
}

export function renderSpriteThumb(
  keyOrProductId: string,
  fallbackEmoji: string,
  size = 38,
  kind: "product" | "furniture" | "decor" | "raw" = "product",
): string {
  const key =
    kind === "raw"
      ? (keyOrProductId as SupermarketSpriteKey)
      : kind === "furniture"
        ? FURNITURE_TO_SPRITE_KEY[keyOrProductId]
        : kind === "decor"
          ? DECOR_TO_SPRITE_KEY[keyOrProductId]
          : PRODUCT_TO_SPRITE_KEY[keyOrProductId];

  if (!key) {
    return `<span style="font-size:${Math.round(size * 0.72)}px; line-height:1;">${fallbackEmoji}</span>`;
  }
  return `<img src="${spriteUrl(key)}" alt="${fallbackEmoji}" style="width:${size}px; height:${size}px; object-fit:contain; filter:drop-shadow(0 3px 4px rgba(31,75,79,0.18)); flex-shrink:0;" onerror="this.replaceWith(document.createTextNode('${fallbackEmoji}'))" />`;
}


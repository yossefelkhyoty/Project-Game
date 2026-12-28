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
  | "checkout_bagging_rack"
  | "checkout_divider"
  | "checkout_candy_rack"
  | "checkout_receipt_printer"
  | "checkout_floor_mat"
  | "hand_trolley"
  | "step_ladder"
  | "mop_bucket"
  | "fire_extinguisher"
  | "stock_stool_scanner"
  | "chalkboard_easel"
  | "fawry_kiosk"
  | "outdoor_table_set"
  | "sanitizer_stand"
  | "chip_magazine_rack"
  | "convex_mirror"
  | "pvc_curtain"
  | "water_pallet"
  | "wall_clock"
  | "mini_counter_fridge"
  | "street_lamppost"
  | "utility_box"
  | "street_cats"
  | "delivery_tricycle"
  | "street_bollards"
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
  | "item_tomato"
  | "item_fruits"
  | "item_galaxy_choc"
  | "item_dairymilk_choc"
  | "item_moro_bar"
  | "item_todo_brownie"
  | "item_bimbo_biscuit"
  | "item_chipsy_cheese"
  | "item_chipsy_chili"
  | "item_tiger_chips"
  | "item_lays_classic"
  | "item_big_chips"
  | "item_pepsi_can"
  | "item_cocacola_can"
  | "item_sevenup_can"
  | "item_mirinda_orange"
  | "item_spiro_grape"
  | "item_ariel_gel"
  | "item_downy_softener"
  | "item_clorox_colors"
  | "item_dettol_liquid"
  | "item_fairy_dish"
  | "item_rhodes_cheese"
  | "item_president_triangles"
  | "item_kiri_squares"
  | "item_labnita_tub"
  | "item_dina_farms_milk"
  | "item_abu_auf_coffee"
  | "item_al_ameed_coffee"
  | "item_nescafe_jar"
  | "item_ahmad_tea"
  | "item_corona_cocoa"
  | "item_heinz_mayo"
  | "item_gardino_ketchup"
  | "item_maggi_cubes"
  | "item_white_vinegar"
  | "item_el_rashidi_tahini"
  | "item_lotus_biscuit"
  | "item_oreo_pack"
  | "item_biskrem_pack"
  | "item_flake_choc"
  | "item_chupa_chups"
  | "item_lamar_juice"
  | "item_rani_float"
  | "item_redbull_can"
  | "item_sting_energy"
  | "item_aquafina_water"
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
  | "char_director"
  | "dept_deli_cheese"
  | "dept_bakery_oven"
  | "dept_coffee_slushie"
  | "dept_produce_scale"
  | "util_pc_desk"
  | "util_security_cam"
  | "util_anti_theft_gates"
  | "util_trash_dumpster"
  | "util_caution_cone"
  | "util_ac_unit"
  | "emote_heart"
  | "emote_angry"
  | "emote_coin"
  | "emote_alert"
  | "emote_check"
  | "emote_empty_box"
  | "emote_crown"
  | "emote_sleep";

export const ROLE_TO_CHAR_KEY: Record<string, SupermarketSpriteKey> = {
  mr_hazem: "char_manager",
  abdelaty: "char_boss",
  eyad_elmogy: "char_hero",
  ahmed_magdy: "char_director",
  marwan_serry: "char_cake",
  abdo_elbalf: "char_drink",
  karim_play: "char_gamer",
  manager: "char_manager",
  marketing: "char_hero",
  ops: "char_gamer",
  finance: "char_boss",
  cake_cap: "char_cake",
  drink_cap: "char_drink",
  director: "char_director",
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
  tomato: "item_tomato",
  fruits: "item_fruits",
  galaxy_choc: "item_galaxy_choc",
  dairymilk_choc: "item_dairymilk_choc",
  moro_bar: "item_moro_bar",
  todo_brownie: "item_todo_brownie",
  bimbo_biscuit: "item_bimbo_biscuit",
  chipsy_cheese: "item_chipsy_cheese",
  chipsy_chili: "item_chipsy_chili",
  tiger_chips: "item_tiger_chips",
  lays_classic: "item_lays_classic",
  big_chips: "item_big_chips",
  pepsi_can: "item_pepsi_can",
  cocacola_can: "item_cocacola_can",
  sevenup_can: "item_sevenup_can",
  mirinda_orange: "item_mirinda_orange",
  spiro_grape: "item_spiro_grape",
  ariel_gel: "item_ariel_gel",
  downy_softener: "item_downy_softener",
  clorox_colors: "item_clorox_colors",
  dettol_liquid: "item_dettol_liquid",
  fairy_dish: "item_fairy_dish",
  rhodes_cheese: "item_rhodes_cheese",
  president_triangles: "item_president_triangles",
  kiri_squares: "item_kiri_squares",
  labnita_tub: "item_labnita_tub",
  dina_farms_milk: "item_dina_farms_milk",
  abu_auf_coffee: "item_abu_auf_coffee",
  al_ameed_coffee: "item_al_ameed_coffee",
  nescafe_jar: "item_nescafe_jar",
  ahmad_tea: "item_ahmad_tea",
  corona_cocoa: "item_corona_cocoa",
  heinz_mayo: "item_heinz_mayo",
  gardino_ketchup: "item_gardino_ketchup",
  maggi_cubes: "item_maggi_cubes",
  white_vinegar: "item_white_vinegar",
  el_rashidi_tahini: "item_el_rashidi_tahini",
  lotus_biscuit: "item_lotus_biscuit",
  oreo_pack: "item_oreo_pack",
  biskrem_pack: "item_biskrem_pack",
  flake_choc: "item_flake_choc",
  chupa_chups: "item_chupa_chups",
  lamar_juice: "item_lamar_juice",
  rani_float: "item_rani_float",
  redbull_can: "item_redbull_can",
  sting_energy: "item_sting_energy",
  aquafina_water: "item_aquafina_water",
  croissant_fresh: "item_molto",
  espresso_cup: "item_coffee",
  ice_cream_cup: "item_danette",
  kimo_kono: "item_chupa_chups",
  mega_icecream: "item_moro_bar",
  dolphin_mango: "item_mirinda_orange",
  nestle_family_tub: "item_danette",
  baladi_bread: "item_bread",
  fino_bread: "item_bread",
  molto_croissant: "item_molto",
  richbake_sesame: "item_biscuits",
  nescafe_classic: "item_nescafe_jar",
  nescafe_3in1: "item_coffee",
  takeaway_cup: "item_coffee",
  rani_juice: "item_rani_float",
  chipsy_bag: "item_chips",
  windows_snacks: "item_windows",
  cadbury_chocolate: "item_dairymilk_choc",
  biskrem_biscuit: "item_biskrem_pack",
  apple_fresh: "item_fruits",
  banana_fresh: "item_fruits",
  orange_fresh: "item_fruits",
  tomato_fresh: "item_tomato",
};

/** Category / department visual identity (icons + accent colors) for MarketOS. */
export const CATEGORY_ICON_EMOJI: Record<string, string> = {
  dairy_drinks: "🥛",
  snacks_grocery: "🛒",
  produce: "🥬",
  ice_cream: "🍦",
  bakery: "🥐",
  deli_cheese: "🧀",
  meat_poultry_fish: "🥩",
  coffee: "☕",
};

export const CATEGORY_ACCENT_HEX: Record<string, string> = {
  dairy_drinks: "#3b82c4",
  snacks_grocery: "#c47a1a",
  produce: "#2f8a4c",
  ice_cream: "#c65b9a",
  bakery: "#b06a24",
  deli_cheese: "#d0a21c",
  meat_poultry_fish: "#b8292f",
  coffee: "#6a4b32",
};

export const FURNITURE_ACCENT_HEX: Record<string, string> = {
  dept_butcher_fish: "#b8292f",
  butcher_fish_fridge: "#b8292f",
  dept_deli_cheese: "#d0a21c",
};

/** Emoji fallback for products that do not ship a dedicated PNG sprite yet. */
export const PRODUCT_EMOJI_FALLBACK: Record<string, string> = {
  meat: "🥩",
  poultry: "🍗",
  fish: "🐟",
  baladi_beef: "🥩",
  chicken_pane: "🍗",
  bolti_fish: "🐟",
  fresh_shrimp: "🦐",
};

export const FURNITURE_TO_SPRITE_KEY: Record<string, SupermarketSpriteKey> = {
  shelf_mint: "shelf_100",
  fridge_double: "fridge_double_full",
  stand_produce: "stand_produce",
  counter_coral: "checkout_front",
  storage_rack: "storage_rack",
  security_camera: "util_security_cam",
  anti_theft_gates: "util_anti_theft_gates",
  ac_unit: "util_ac_unit",
  ai_cashier: "pos_terminal",
  warehouse_porter: "char_gamer",
  store_cleaner: "mop_bucket",
  ice_cream_freezer: "freezer_chest",
  bakery_rack: "cabinet_bakery",
  coffee_station: "dept_coffee_slushie",
  dept_produce_scale: "dept_produce_scale",
  dept_bakery_oven: "dept_bakery_oven",
  dept_deli_cheese: "dept_deli_cheese",
  dept_coffee_slushie: "dept_coffee_slushie",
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
  wall_clock: "wall_clock",
  fawry_kiosk: "fawry_kiosk",
  chalkboard_easel: "chalkboard_easel",
  convex_mirror: "convex_mirror",
  pvc_curtain: "pvc_curtain",
  fairy_lights: "bunting_flags",
  banner_arch: "bunting_flags",
};

export const REALISM_ATLAS = {
  image: "/assets/supermarket_realism_atlas.png",
  data: "/assets/supermarket_realism_atlas.json",
  pivot: { x: 0.5, y: 0.85 },
} as const;

export function spriteUrl(key: SupermarketSpriteKey): string {
  return `/assets/supermarket/${key}.png`;
}

export const ROTATION_3D_ATLAS = {
  image: "/assets/supermarket_3d_rotations.png",
  data: "/assets/supermarket_3d_rotations.json",
  pivot: { x: 0.5, y: 0.85 },
} as const;

export function normalizeRotationIndex(rot: number): 0 | 1 | 2 | 3 {
  const rounded = Math.round(Number(rot) || 0);
  return (((rounded % 4) + 4) % 4) as 0 | 1 | 2 | 3;
}

export function directionalSpriteKey(kindOrAsset: string, rot: number): string {
  const dir = normalizeRotationIndex(rot);
  return `${kindOrAsset}_dir${dir}`;
}

export function directionalSpriteUrl(kindOrAsset: string, rot: number): string {
  return `/assets/supermarket/rotations/${directionalSpriteKey(kindOrAsset, rot)}.png`;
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

export const EGYPTIAN_CURRENCY_URLS: Record<number, string> = {
  200: "/assets/currency/200pound.jpg",
  100: "/assets/currency/100pound.jpg",
  50: "/assets/currency/50pound.jpg",
  20: "/assets/currency/20pound.jpg",
  10: "/assets/currency/10pound.jpg",
  5: "/assets/currency/5pound.jpg",
  1: "/assets/currency/coin.png",
};

export function currencyImgUrl(amount: number): string {
  const denom = [200, 100, 50, 20, 10, 5, 1].find((d) => amount >= d) ?? 1;
  return EGYPTIAN_CURRENCY_URLS[denom];
}

export function breakdownEgyptianCurrency(amount: number): number[] {
  let rem = Math.max(0, Math.round(amount));
  const out: number[] = [];
  for (const d of [200, 100, 50, 20, 10, 5, 1]) {
    while (rem >= d && out.length < 5) {
      out.push(d);
      rem -= d;
    }
  }
  if (out.length === 0) out.push(1);
  return out;
}

export function renderCurrencyThumb(denom: number, heightPx = 22): string {
  const safeDenom = denom <= 1 ? 1 : [200, 100, 50, 20, 10, 5].find((d) => denom >= d) ?? 1;
  const src = EGYPTIAN_CURRENCY_URLS[safeDenom];
  if (safeDenom === 1) {
    return `<img src="${src}" alt="1 ج.م" style="width:${heightPx}px; height:${heightPx}px; object-fit:contain; border-radius:50%; vertical-align:middle; filter:drop-shadow(0 1px 2px rgba(0,0,0,0.25)); flex-shrink:0;" />`;
  }
  const widthPx = Math.round(heightPx * 2.05);
  return `<img src="${src}" alt="${safeDenom} ج.م" style="width:${widthPx}px; height:${heightPx}px; object-fit:cover; border-radius:4px; border:1px solid rgba(31,75,79,0.28); vertical-align:middle; box-shadow:0 1px 3px rgba(0,0,0,0.18); flex-shrink:0;" />`;
}


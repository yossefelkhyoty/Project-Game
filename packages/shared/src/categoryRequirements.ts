export interface CategoryProductBlueprint {
  id: string;
  nameAr: string;
  brandEn: string;
  baseCost: number;
  sellPrice: number;
}

export interface CategoryRequirement {
  id: string;
  nameAr: string;
  requiredFurnitureType: string;
  furnitureNameAr: string;
  minShopLevel: number;
  unlockCost: number;
  products: CategoryProductBlueprint[];
}

export const DEFAULT_UNLOCKED_CATEGORIES = ["dairy_drinks", "snacks_grocery"] as const;

export const HIDDEN_LEGACY_ORDER_IDS = new Set([
  "chips",
  "tomato",
  "fruits",
  "bread",
  "coffee",
  "soda",
  "milk",
  "cheese",
  "snacks",
  "cleaning",
  "rani_float",
  "nescafe_jar",
  "croissant_fresh",
  "espresso_cup",
  "ice_cream_cup",
  "dairymilk_choc",
  "biskrem_pack",
]);

export function getProductSubGroupTitleAr(productId: string, categoryId: string): string {
  if (categoryId === "snacks_grocery") {
    if (
      productId.includes("chips") ||
      productId === "lays_classic" ||
      productId === "windows_snacks"
    ) {
      return "🍟 شيبسي ومقرمشات";
    }
    if (
      productId === "cadbury_chocolate" ||
      productId === "galaxy_choc" ||
      productId === "moro_bar" ||
      productId === "flake_choc" ||
      productId === "todo_brownie" ||
      productId === "biskrem_biscuit" ||
      productId === "oreo_pack" ||
      productId === "lotus_biscuit" ||
      productId === "bimbo_biscuit" ||
      productId === "chupa_chups"
    ) {
      return "🍫 شوكولاتة وبسكويت";
    }
    if (
      productId === "ariel_gel" ||
      productId === "downy_softener" ||
      productId === "clorox_colors" ||
      productId === "dettol_liquid" ||
      productId === "fairy_dish"
    ) {
      return "🧼 منظفات وعناية منزلية";
    }
    return "🍚 بقالة جافة وصوصات";
  }

  if (categoryId === "dairy_drinks") {
    if (productId === "dina_farms_milk" || productId === "yogurt") {
      return "🥛 ألبان وزبادي";
    }
    if (productId === "sting_energy" || productId === "redbull_can" || productId === "aquafina_water") {
      return "⚡ طاقة ومياه معدنية";
    }
    return "🥤 مشروبات وعصائر باردة";
  }

  return "";
}

export const CATEGORY_REQUIREMENTS: Record<string, CategoryRequirement> = {
  snacks_grocery: {
    id: "snacks_grocery",
    nameAr: "المقرمشات والبقالة الجافة",
    requiredFurnitureType: "shelf",
    furnitureNameAr: "رف بقالة",
    minShopLevel: 1,
    unlockCost: 0,
    products: [
      { id: "chipsy_bag", nameAr: "كيس شيبسي", brandEn: "Chipsy", baseCost: 5, sellPrice: 9 },
      { id: "windows_snacks", nameAr: "ويندوز مقرمشات", brandEn: "Windows", baseCost: 4, sellPrice: 7 },
      { id: "cadbury_chocolate", nameAr: "شوكولاتة كادبوري", brandEn: "Cadbury", baseCost: 12, sellPrice: 20 },
      { id: "biskrem_biscuit", nameAr: "بسكويت بسكريم", brandEn: "Biskrem", baseCost: 6, sellPrice: 10 },
    ],
  },
  dairy_drinks: {
    id: "dairy_drinks",
    nameAr: "الألبان والمشروبات الباردة",
    requiredFurnitureType: "fridge",
    furnitureNameAr: "ثلاجة عرض مشروبات",
    minShopLevel: 1,
    unlockCost: 0,
    products: [
      { id: "pepsi_can", nameAr: "كانز بيبسي", brandEn: "Pepsi", baseCost: 8, sellPrice: 14 },
      { id: "sting_energy", nameAr: "ستينج مشروب طاقة", brandEn: "Sting", baseCost: 10, sellPrice: 17 },
      { id: "sevenup_can", nameAr: "كانز سفن أب", brandEn: "7Up", baseCost: 8, sellPrice: 14 },
      { id: "mirinda_orange", nameAr: "كانز ميرندا برتقال", brandEn: "Mirinda", baseCost: 8, sellPrice: 14 },
      { id: "rani_juice", nameAr: "عصير راني حبيبات", brandEn: "Rani", baseCost: 10, sellPrice: 16 },
    ],
  },
  produce: {
    id: "produce",
    nameAr: "قسم الخضار والفاكهة الطازجة",
    requiredFurnitureType: "produce_stand",
    furnitureNameAr: "ستاند الخضار والفاكهة",
    minShopLevel: 2,
    unlockCost: 1000,
    products: [
      { id: "apple_fresh", nameAr: "تفاح طازج (كيلو)", brandEn: "Fresh Apples", baseCost: 15, sellPrice: 28 },
      { id: "banana_fresh", nameAr: "موز طازج (كيلو)", brandEn: "Fresh Bananas", baseCost: 12, sellPrice: 22 },
      { id: "orange_fresh", nameAr: "برتقال طازج (كيلو)", brandEn: "Fresh Oranges", baseCost: 8, sellPrice: 15 },
      { id: "tomato_fresh", nameAr: "طماطم طازجة (كيلو)", brandEn: "Fresh Tomatoes", baseCost: 7, sellPrice: 14 },
    ],
  },
  bakery: {
    id: "bakery",
    nameAr: "قسم المخبوزات والعيش الطازج",
    requiredFurnitureType: "bakery_rack",
    furnitureNameAr: "رف المخبوزات والعيش",
    minShopLevel: 2,
    unlockCost: 600,
    products: [
      { id: "baladi_bread", nameAr: "عيش بلدي طازج (ربطة)", brandEn: "Baladi Bread", baseCost: 8, sellPrice: 15 },
      { id: "fino_bread", nameAr: "عيش فينو طازج (كيس)", brandEn: "Fino Bread", baseCost: 10, sellPrice: 18 },
      { id: "molto_croissant", nameAr: "مولتو شوكولاتة", brandEn: "Molto", baseCost: 6, sellPrice: 11 },
      { id: "richbake_sesame", nameAr: "سميط وبقسماط ريتش بيك", brandEn: "Rich Bake", baseCost: 15, sellPrice: 28 },
    ],
  },
  ice_cream: {
    id: "ice_cream",
    nameAr: "قسم الآيس كريم والمجمدات",
    requiredFurnitureType: "ice_cream_freezer",
    furnitureNameAr: "ثلاجة آيس كريم",
    minShopLevel: 2,
    unlockCost: 800,
    products: [
      { id: "kimo_kono", nameAr: "كيمو كونو فانيليا وشوكولاتة", brandEn: "Kimo Kono", baseCost: 10, sellPrice: 18 },
      { id: "mega_icecream", nameAr: "ميجا آيس كريم شوكولاتة", brandEn: "MEGA", baseCost: 18, sellPrice: 32 },
      { id: "dolphin_mango", nameAr: "دولفين استيك مانجو", brandEn: "Dolphin", baseCost: 7, sellPrice: 12 },
      { id: "nestle_family_tub", nameAr: "علبة آيس كريم عائلي نستله", brandEn: "Nestlé", baseCost: 45, sellPrice: 75 },
    ],
  },
  deli_cheese: {
    id: "deli_cheese",
    nameAr: "تلاجات الجبن والديلي",
    requiredFurnitureType: "deli_cheese_fridge",
    furnitureNameAr: "تلاجة الجبن والديلي",
    minShopLevel: 2,
    unlockCost: 650,
    products: [
      { id: "rhodes_cheese", nameAr: "جبنة رودس 500جم", brandEn: "Rhodes", baseCost: 29, sellPrice: 37 },
      { id: "president_triangles", nameAr: "جبنة بريزيدون مثلثات", brandEn: "Président", baseCost: 23, sellPrice: 30 },
      { id: "kiri_squares", nameAr: "جبنة كيري مربعات", brandEn: "Kiri", baseCost: 30, sellPrice: 38 },
      { id: "labnita_tub", nameAr: "لبنة لبنيتا", brandEn: "Labnita", baseCost: 32, sellPrice: 40 },
    ],
  },
  meat_poultry_fish: {
    id: "meat_poultry_fish",
    nameAr: "قسم اللحوم والدواجن والأسماك",
    requiredFurnitureType: "butcher_fish_fridge",
    furnitureNameAr: "ثلاجة اللحوم والدواجن والأسماك",
    minShopLevel: 2,
    unlockCost: 950,
    products: [
      { id: "baladi_beef", nameAr: "لحم بلدي طازج (كيلو)", brandEn: "Baladi Beef", baseCost: 190, sellPrice: 265 },
      { id: "chicken_pane", nameAr: "بانيه ودواجن طازجة (كيلو)", brandEn: "Fresh Chicken", baseCost: 105, sellPrice: 150 },
      { id: "bolti_fish", nameAr: "سمك بلطي طازج (كيلو)", brandEn: "Fresh Tilapia", baseCost: 58, sellPrice: 88 },
      { id: "fresh_shrimp", nameAr: "جمبري طازج (نص كيلو)", brandEn: "Fresh Shrimp", baseCost: 145, sellPrice: 210 },
    ],
  },
  coffee: {
    id: "coffee",
    nameAr: "ركن القهوة والمشروبات الساخنة",
    requiredFurnitureType: "coffee_station",
    furnitureNameAr: "ركن القهوة والمشروبات",
    minShopLevel: 3,
    unlockCost: 1200,
    products: [
      { id: "abu_auf_coffee", nameAr: "بن أبو عوف محوج", brandEn: "Abu Auf", baseCost: 22, sellPrice: 40 },
      { id: "nescafe_classic", nameAr: "نسكافيه كلاسيك برطمان", brandEn: "Nescafé Classic", baseCost: 35, sellPrice: 62 },
      { id: "nescafe_3in1", nameAr: "نسكافيه 3 في 1 علبة", brandEn: "Nescafé 3in1", baseCost: 20, sellPrice: 35 },
      { id: "takeaway_cup", nameAr: "كوب قهوة جاهز تيك أواي", brandEn: "El-Mashro3 Café", baseCost: 12, sellPrice: 25 },
    ],
  },
};

export const CATEGORY_REQUIREMENTS_LIST: CategoryRequirement[] = Object.values(CATEGORY_REQUIREMENTS);

const DIRECT_PRODUCT_TO_CATEGORY: Record<string, string> = {};
for (const req of CATEGORY_REQUIREMENTS_LIST) {
  for (const prod of req.products) {
    DIRECT_PRODUCT_TO_CATEGORY[prod.id] = req.id;
  }
}

const LEGACY_PRODUCT_TO_CATEGORY: Record<string, string> = {
  ice_cream_cup: "ice_cream",
  croissant_fresh: "bakery",
  espresso_cup: "coffee",
  nescafe_jar: "coffee",
  al_ameed_coffee: "coffee",
  milk: "dairy_drinks",
  soda: "dairy_drinks",
  juice: "dairy_drinks",
  water: "dairy_drinks",
  yogurt: "dairy_drinks",
  cocacola_can: "dairy_drinks",
  spiro_grape: "dairy_drinks",
  cheese: "deli_cheese",
  dina_farms_milk: "dairy_drinks",
  lamar_juice: "dairy_drinks",
  rani_float: "dairy_drinks",
  redbull_can: "dairy_drinks",
  aquafina_water: "dairy_drinks",
  tomato: "produce",
  fruits: "produce",
};

/**
 * Normalizes both internal 3D furniture kinds (`shelf_mint`, `fridge_double`, etc.)
 * and canonical requirement types (`shelf`, `fridge`, `produce_stand`, `bakery_rack`,
 * `coffee_station`, `ice_cream_freezer`) to a single canonical requirement equipment key.
 */
export function normalizeEquipmentType(kindOrType: string): string {
  switch (kindOrType) {
    case "ice_cream_freezer":
      return "ice_cream_freezer";
    case "bakery_rack":
    case "dept_bakery_oven":
      return "bakery_rack";
    case "coffee_station":
    case "dept_coffee_slushie":
      return "coffee_station";
    case "fridge":
    case "fridge_double":
      return "fridge";
    case "dept_deli_cheese":
    case "deli_cheese_fridge":
      return "deli_cheese_fridge";
    case "dept_butcher_fish":
    case "butcher_fish_fridge":
      return "butcher_fish_fridge";
    case "produce_stand":
    case "stand_produce":
    case "dept_produce_scale":
      return "produce_stand";
    case "shelf":
    case "shelf_mint":
      return "shelf";
    default:
      return kindOrType;
  }
}

export function getCategoryRequirement(categoryId: string): CategoryRequirement | undefined {
  return CATEGORY_REQUIREMENTS[categoryId];
}

export function getProductCategoryId(productId: string): string {
  return DIRECT_PRODUCT_TO_CATEGORY[productId] || LEGACY_PRODUCT_TO_CATEGORY[productId] || "snacks_grocery";
}

export function getProductCategoryRequirement(productId: string): CategoryRequirement {
  const catId = getProductCategoryId(productId);
  return CATEGORY_REQUIREMENTS[catId] || CATEGORY_REQUIREMENTS.snacks_grocery;
}

export function getProductBlueprint(productId: string): CategoryProductBlueprint | undefined {
  const req = getProductCategoryRequirement(productId);
  return req.products.find((p) => p.id === productId);
}

export function hasRequiredEquipmentOnFloor(
  furniture: Array<{ kind?: string; type?: string; isStored?: boolean }>,
  categoryId: string,
): boolean {
  const req = CATEGORY_REQUIREMENTS[categoryId];
  if (!req) return true;
  return furniture.some(
    (f) => !f.isStored && normalizeEquipmentType(String(f.kind || f.type || "")) === req.requiredFurnitureType,
  );
}

export interface ProductOrderAccessResult {
  allowed: boolean;
  lockReason?: "license" | "equipment";
  req: CategoryRequirement;
  messageAr?: string;
}

export function checkProductOrderAccess(
  productId: string,
  unlockedCategories: string[],
  furniture: Array<{ kind?: string; type?: string; isStored?: boolean }>,
): ProductOrderAccessResult {
  const req = getProductCategoryRequirement(productId);
  if (!unlockedCategories.includes(req.id)) {
    return {
      allowed: false,
      lockReason: "license",
      req,
      messageAr: `🔒 يتطلب ترخيص ${req.nameAr} (${req.unlockCost} ج.م)`,
    };
  }
  if (!hasRequiredEquipmentOnFloor(furniture, req.id)) {
    return {
      allowed: false,
      lockReason: "equipment",
      req,
      messageAr: `🔒 غير متاح: يتطلب شراء وتركيب ${req.furnitureNameAr} أولاً!`,
    };
  }
  return { allowed: true, req };
}

export interface ProductRestockCheckResult {
  allowed: boolean;
  req: CategoryRequirement;
  reasonAr?: string;
}

export function checkProductRestockCompatibility(
  productId: string,
  furnitureKind: string,
  productNameAr?: string,
): ProductRestockCheckResult {
  const req = getProductCategoryRequirement(productId);
  const actualEqType = normalizeEquipmentType(furnitureKind);
  if (actualEqType === req.requiredFurnitureType) {
    return { allowed: true, req };
  }
  const prodLabel = productNameAr || getProductBlueprint(productId)?.nameAr || productId;
  return {
    allowed: false,
    req,
    reasonAr: `❌ لا يمكن وضع ${prodLabel} هنا! هذا المنتج مخصص لـ ${req.furnitureNameAr} فقط!`,
  };
}

import { clamp, safeInt } from "./economy";
import { getFurnitureTierSpec } from "./FurnitureUpgradeSystem";
import { pickNonRepetitiveTasks } from "./progression";
import type {
  DepartmentDef,
  DepartmentId,
  FurnitureKind,
  LiveTaskRecord,
  MarketProductDef,
  PlacedFurnitureRecord,
} from "./types";

export const PRODUCT_DEPARTMENTS: DepartmentDef[] = [
  {
    id: "essentials",
    titleAr: "الأساسيات والخضار",
    emoji: "🥫",
    unlockCost: 0,
    requiredLevel: 1,
    maxUpgradeLevel: 3,
    upgradeBaseCost: 350,
    descAr: "السلع اليومية الأساسية والخضار والفواكه.",
  },
  {
    id: "snacks",
    titleAr: "الشوكولاتة والشيبسي",
    emoji: "🍫",
    unlockCost: 450,
    requiredLevel: 1,
    maxUpgradeLevel: 3,
    upgradeBaseCost: 400,
    descAr: "جالاكسي، ديري ميلك، شيبسي، تايجر، أوريو ولوتس.",
  },
  {
    id: "drinks",
    titleAr: "المشروبات والعصائر",
    emoji: "🥤",
    unlockCost: 550,
    requiredLevel: 1,
    maxUpgradeLevel: 3,
    upgradeBaseCost: 450,
    descAr: "بيبسي، كوكاكولا، سبيرو سباتس، ريد بول، لمار وراني.",
  },
  {
    id: "dairy",
    titleAr: "الأجبان والألبان",
    emoji: "🧀",
    unlockCost: 650,
    requiredLevel: 2,
    maxUpgradeLevel: 3,
    upgradeBaseCost: 500,
    descAr: "رودس، بريزيدون، كيري، لبنيتا ولبن مزارع دينا.",
  },
  {
    id: "pantry",
    titleAr: "القهوة والصوصات",
    emoji: "☕",
    unlockCost: 750,
    requiredLevel: 2,
    maxUpgradeLevel: 3,
    upgradeBaseCost: 550,
    descAr: "أبو عوف، العميد، نسكافيه، هاينز، ماجي والرشيدي.",
  },
  {
    id: "cleaning",
    titleAr: "المنظفات والعناية",
    emoji: "🧼",
    unlockCost: 600,
    requiredLevel: 2,
    maxUpgradeLevel: 3,
    upgradeBaseCost: 500,
    descAr: "أريال جل، داوني، كلوركس، ديتول وفيري ليمون.",
  },
];

export const PRODUCT_DEPARTMENT_MAP: Record<DepartmentId, DepartmentDef> = Object.fromEntries(
  PRODUCT_DEPARTMENTS.map((d) => [d.id, d]),
) as Record<DepartmentId, DepartmentDef>;

export function calcDepartmentUpgradeCost(dept: DepartmentDef, currentLevel: number): number {
  return Math.round(dept.upgradeBaseCost * Math.max(1, currentLevel));
}

function extra(
  id: string,
  labelAr: string,
  emoji: string,
  category: "shelf" | "fridge",
  department: DepartmentId,
  wholesaleBoxCost: number,
  boxCapacity: number,
  recommendedPrice: number,
  colorHex: string,
): MarketProductDef {
  return {
    id,
    labelAr,
    emoji,
    category,
    department,
    wholesaleCost: Math.max(1, Math.round(wholesaleBoxCost / boxCapacity)),
    wholesaleBoxCost,
    recommendedPrice,
    boxCapacity,
    colorHex,
  };
}

export const MARKET_PRODUCTS: MarketProductDef[] = [
  {
    id: "milk",
    labelAr: "لبن طازج",
    emoji: "🥛",
    category: "fridge",
    department: "essentials",
    wholesaleCost: 16,
    recommendedPrice: 26,
    boxCapacity: 12,
    colorHex: "#42a5f5",
  },
  {
    id: "bread",
    labelAr: "عيش وباتيه",
    emoji: "🥐",
    category: "shelf",
    department: "essentials",
    wholesaleCost: 12,
    recommendedPrice: 22,
    boxCapacity: 12,
    colorHex: "#eab049",
  },
  {
    id: "chips",
    labelAr: "شيبسي عائلي",
    emoji: "🍿",
    category: "shelf",
    department: "essentials",
    wholesaleCost: 14,
    recommendedPrice: 25,
    boxCapacity: 12,
    colorHex: "#ef5350",
  },
  {
    id: "soda",
    labelAr: "مشروب غازي",
    emoji: "🥫",
    category: "fridge",
    department: "essentials",
    wholesaleCost: 15,
    recommendedPrice: 24,
    boxCapacity: 12,
    colorHex: "#e53935",
  },
  {
    id: "rice",
    labelAr: "أرز مصري",
    emoji: "🍚",
    category: "shelf",
    department: "essentials",
    wholesaleCost: 24,
    recommendedPrice: 38,
    boxCapacity: 10,
    colorHex: "#f5eedc",
  },
  {
    id: "coffee",
    labelAr: "قهوة تركي",
    emoji: "☕",
    category: "shelf",
    department: "essentials",
    wholesaleCost: 30,
    recommendedPrice: 48,
    boxCapacity: 10,
    colorHex: "#7b4b2a",
  },
  {
    id: "snacks",
    labelAr: "شوكولاتة وبسكوت",
    emoji: "🍫",
    category: "shelf",
    department: "essentials",
    wholesaleCost: 18,
    recommendedPrice: 30,
    boxCapacity: 12,
    colorHex: "#8d5524",
  },
  {
    id: "cleaning",
    labelAr: "منظفات بيت",
    emoji: "🧴",
    category: "shelf",
    department: "essentials",
    wholesaleCost: 28,
    recommendedPrice: 44,
    boxCapacity: 8,
    colorHex: "#4db6ac",
  },
  {
    id: "tomato",
    labelAr: "طماطم وخضار",
    emoji: "🍅",
    category: "produce",
    department: "essentials",
    wholesaleCost: 10,
    recommendedPrice: 18,
    boxCapacity: 12,
    colorHex: "#e54b38",
  },
  {
    id: "fruits",
    labelAr: "فواكه طازجة",
    emoji: "🍎",
    category: "produce",
    department: "essentials",
    wholesaleCost: 14,
    recommendedPrice: 24,
    boxCapacity: 12,
    colorHex: "#f29f33",
  },
  // Snacks & Chocolates (15)
  extra("galaxy_choc", "شوكولاتة جالاكسي سادة", "🍫", "shelf", "snacks", 360, 12, 36, "#704224"),
  extra("dairymilk_choc", "كادبوري ديري ميلك", "🍫", "shelf", "snacks", 340, 12, 35, "#5b3286"),
  extra("moro_bar", "شوكولاتة مورو", "🍫", "shelf", "snacks", 180, 12, 18, "#4b2c1a"),
  extra("todo_brownie", "كيك تودو براونيز", "🍰", "shelf", "snacks", 110, 12, 12, "#c63f2f"),
  extra("bimbo_biscuit", "بسكويت بيمبو", "🍪", "shelf", "snacks", 95, 12, 10, "#e6ad2f"),
  extra("chipsy_cheese", "شيبسي جبنة متبلة", "🧀", "shelf", "snacks", 110, 12, 12, "#f0a932"),
  extra("chipsy_chili", "شيبسي شطة وليمون", "🌶️", "shelf", "snacks", 110, 12, 12, "#73b843"),
  extra("tiger_chips", "شيبسي تايجر", "🐯", "shelf", "snacks", 105, 12, 11, "#e87826"),
  extra("lays_classic", "شيبسي لايز ملح", "🥔", "shelf", "snacks", 130, 12, 14, "#f4cf3e"),
  extra("big_chips", "بيج شيبس عائلي", "🍟", "shelf", "snacks", 140, 10, 17, "#7f4098"),
  extra("lotus_biscuit", "بسكويت لوتس", "🍪", "shelf", "snacks", 420, 10, 52, "#b8362a"),
  extra("oreo_pack", "بسكويت أوريو", "🍪", "shelf", "snacks", 150, 12, 16, "#2c7ac9"),
  extra("biskrem_pack", "بسكويت بسكريم", "🍪", "shelf", "snacks", 110, 12, 12, "#874896"),
  extra("flake_choc", "شوكولاتة فليك", "🍫", "shelf", "snacks", 260, 12, 28, "#f0c238"),
  extra("chupa_chups", "مصاصة شوبا شوبس", "🍭", "shelf", "snacks", 120, 24, 7, "#e84a5f"),
  // Drinks & Juices (10)
  extra("pepsi_can", "كانز بيبسي", "🥤", "fridge", "drinks", 260, 24, 14, "#1e63b8"),
  extra("cocacola_can", "كانز كوكاكولا", "🥤", "fridge", "drinks", 260, 24, 14, "#d92b2b"),
  extra("sevenup_can", "كانز سفن أب", "🍋", "fridge", "drinks", 250, 24, 14, "#4bb349"),
  extra("mirinda_orange", "كانز ميرندا برتقال", "🍊", "fridge", "drinks", 250, 24, 14, "#f07c26"),
  extra("spiro_grape", "سبيرو سباتس عنب", "🍇", "fridge", "drinks", 240, 24, 14, "#743b8c"),
  extra("lamar_juice", "عصير لمار جوافة 1 لتر", "🧃", "fridge", "drinks", 280, 12, 30, "#e67378"),
  extra("rani_float", "عصير راني حبيبات", "🍊", "fridge", "drinks", 240, 24, 14, "#f08e2d"),
  extra("redbull_can", "ريد بول مشروب طاقة", "⚡", "fridge", "drinks", 720, 24, 38, "#315fa8"),
  extra("sting_energy", "ستينج مشروب طاقة", "⚡", "fridge", "drinks", 260, 24, 15, "#c92b39"),
  extra("aquafina_water", "مياه معدنية أكوافينا", "💧", "fridge", "drinks", 120, 20, 8, "#4ba3db"),
  // Dairy & Cheese (5)
  extra("rhodes_cheese", "جبنة رودس 500جم", "🧀", "fridge", "dairy", 350, 12, 37, "#f0c945"),
  extra("president_triangles", "جبنة بريزيدون مثلثات", "🧀", "fridge", "dairy", 280, 12, 30, "#d13f36"),
  extra("kiri_squares", "جبنة كيري مربعات", "🧈", "fridge", "dairy", 360, 12, 38, "#70b7db"),
  extra("labnita_tub", "لبنة لبنيتا", "🥣", "fridge", "dairy", 320, 10, 40, "#68a346"),
  extra("dina_farms_milk", "لبن مزارع دينا طازج", "🥛", "fridge", "dairy", 450, 10, 54, "#5bb0de"),
  // Coffee & Pantry (10)
  extra("abu_auf_coffee", "بن أبو عوف محوج", "☕", "shelf", "pantry", 220, 10, 40, "#1F4B4F"),
  extra("nescafe_classic", "نسكافيه كلاسيك برطمان", "☕", "shelf", "pantry", 350, 10, 62, "#8f241e"),
  extra("nescafe_3in1", "نسكافيه 3 في 1 علبة", "☕", "shelf", "pantry", 240, 12, 35, "#d6312a"),
  extra("takeaway_cup", "كوب قهوة جاهز تيك أواي", "🥤", "shelf", "pantry", 144, 12, 25, "#1F4B4F"),
  extra("al_ameed_coffee", "بن العميد وسط", "☕", "shelf", "pantry", 600, 10, 75, "#236b48"),
  extra("nescafe_jar", "برطمان نسكافيه كلاسيك", "☕", "shelf", "pantry", 720, 8, 110, "#bd352c"),
  extra("ahmad_tea", "شاي أحمد إنجليزي", "🫖", "shelf", "pantry", 460, 10, 55, "#20593f"),
  extra("corona_cocoa", "كاكاو كورونا", "🍫", "shelf", "pantry", 340, 10, 42, "#d9ad3d"),
  extra("heinz_mayo", "مايونيز هاينز", "🫙", "shelf", "pantry", 320, 12, 34, "#ede2bf"),
  extra("gardino_ketchup", "كاتشب جاردينو", "🍅", "shelf", "pantry", 240, 12, 26, "#cf342a"),
  extra("maggi_cubes", "مرقة دجاج ماجي", "🍲", "shelf", "pantry", 180, 20, 12, "#ebbd34"),
  extra("white_vinegar", "زجاجة خل أبيض", "🧴", "shelf", "pantry", 140, 12, 16, "#58a665"),
  extra("el_rashidi_tahini", "طحينة الرشيدي الميزان", "🍯", "shelf", "pantry", 480, 10, 58, "#d6ccb8"),
  // Cleaning & Home Care (5)
  extra("ariel_gel", "مسحوق أريال أوتوماتيك", "🫧", "shelf", "cleaning", 560, 8, 82, "#3da854"),
  extra("downy_softener", "معطر ملابس داوني", "🌸", "shelf", "cleaning", 380, 10, 46, "#7ab8e6"),
  extra("clorox_colors", "كلوركس ألوان", "🧴", "shelf", "cleaning", 300, 12, 32, "#e87ea6"),
  extra("dettol_liquid", "مطهر ديتول 500مل", "🩺", "shelf", "cleaning", 480, 12, 50, "#995c26"),
  extra("fairy_dish", "سائل أطباق فيري ليمون", "🍋", "shelf", "cleaning", 320, 12, 34, "#67bd45"),
  // High-Margin Specialty Perishables & Ice Cream (3)
  {
    ...extra("croissant_fresh", "كرواسون زبدة طازج", "🥐", "shelf", "essentials", 144, 12, 24, "#e8b04b"),
    categoryId: "bakery",
  },
  {
    ...extra("espresso_cup", "إسبريسو وكابتشينو طازج", "☕", "shelf", "essentials", 180, 12, 30, "#7b4b2a"),
    categoryId: "coffee",
  },
  {
    ...extra("ice_cream_cup", "آيس كريم جيلاتو فانيليا", "🍨", "fridge", "essentials", 168, 12, 28, "#f07a5b"),
    categoryId: "ice_cream",
  },
  // Egyptian Ice Cream Line (4)
  extra("kimo_kono", "كيمو كونو فانيليا وشوكولاتة", "🍦", "fridge", "drinks", 120, 12, 18, "#1e4b8f"),
  extra("mega_icecream", "ميجا آيس كريم شوكولاتة", "🍫", "fridge", "drinks", 216, 12, 32, "#6e3e24"),
  extra("dolphin_mango", "دولفين استيك مانجو", "🥭", "fridge", "drinks", 84, 12, 12, "#f2a322"),
  extra("nestle_family_tub", "علبة آيس كريم عائلي نستله", "🍨", "fridge", "dairy", 360, 8, 75, "#d83b3e"),
  // Egyptian Bakery Line (4)
  {
    ...extra("baladi_bread", "عيش بلدي طازج (ربطة)", "🫓", "shelf", "essentials", 96, 12, 15, "#d8aa72"),
    categoryId: "bakery",
  },
  {
    ...extra("fino_bread", "عيش فينو طازج (كيس)", "🥖", "shelf", "essentials", 120, 12, 18, "#e6b462"),
    categoryId: "bakery",
  },
  extra("molto_croissant", "مولتو شوكولاتة", "🥐", "shelf", "snacks", 72, 12, 11, "#f2c230"),
  {
    ...extra("richbake_sesame", "سميط وبقسماط ريتش بيك", "🥨", "shelf", "essentials", 180, 12, 28, "#c78542"),
    categoryId: "bakery",
  },
  // Licensed Core & Produce Shortcuts
  extra("rani_juice", "عصير راني حبيبات", "🍊", "fridge", "drinks", 160, 16, 16, "#f08e2d"),
  extra("chipsy_bag", "كيس شيبسي", "🥔", "shelf", "snacks", 80, 16, 9, "#e63e32"),
  extra("windows_snacks", "ويندوز مقرمشات", "🍿", "shelf", "snacks", 64, 16, 7, "#3a89c9"),
  extra("cadbury_chocolate", "شوكولاتة كادبوري", "🍫", "shelf", "snacks", 144, 12, 20, "#5b3286"),
  extra("biskrem_biscuit", "بسكويت بسكريم", "🍪", "shelf", "snacks", 72, 12, 10, "#874896"),
  {
    id: "apple_fresh",
    labelAr: "تفاح طازج (كيلو)",
    emoji: "🍎",
    category: "produce",
    department: "essentials",
    categoryId: "produce",
    wholesaleCost: 15,
    wholesaleBoxCost: 150,
    recommendedPrice: 28,
    boxCapacity: 10,
    colorHex: "#d92f34",
  },
  {
    id: "banana_fresh",
    labelAr: "موز طازج (كيلو)",
    emoji: "🍌",
    category: "produce",
    department: "essentials",
    categoryId: "produce",
    wholesaleCost: 12,
    wholesaleBoxCost: 120,
    recommendedPrice: 22,
    boxCapacity: 10,
    colorHex: "#f2cc3d",
  },
  {
    id: "orange_fresh",
    labelAr: "برتقال طازج (كيلو)",
    emoji: "🍊",
    category: "produce",
    department: "essentials",
    categoryId: "produce",
    wholesaleCost: 8,
    wholesaleBoxCost: 96,
    recommendedPrice: 15,
    boxCapacity: 12,
    colorHex: "#f28c28",
  },
  {
    id: "tomato_fresh",
    labelAr: "طماطم طازجة (كيلو)",
    emoji: "🍅",
    category: "produce",
    department: "essentials",
    categoryId: "produce",
    wholesaleCost: 7,
    wholesaleBoxCost: 84,
    recommendedPrice: 14,
    boxCapacity: 12,
    colorHex: "#e53b2c",
  },
  // Meat, Poultry & Fish Department (4)
  {
    id: "baladi_beef",
    labelAr: "لحم بلدي طازج (كيلو)",
    emoji: "🥩",
    category: "fridge",
    department: "essentials",
    categoryId: "meat_poultry_fish",
    wholesaleCost: 190,
    wholesaleBoxCost: 1520,
    recommendedPrice: 265,
    boxCapacity: 8,
    colorHex: "#b8292f",
  },
  {
    id: "chicken_pane",
    labelAr: "بانيه ودواجن طازجة (كيلو)",
    emoji: "🍗",
    category: "fridge",
    department: "essentials",
    categoryId: "meat_poultry_fish",
    wholesaleCost: 105,
    wholesaleBoxCost: 840,
    recommendedPrice: 150,
    boxCapacity: 8,
    colorHex: "#e89c52",
  },
  {
    id: "bolti_fish",
    labelAr: "سمك بلطي طازج (كيلو)",
    emoji: "🐟",
    category: "fridge",
    department: "essentials",
    categoryId: "meat_poultry_fish",
    wholesaleCost: 58,
    wholesaleBoxCost: 580,
    recommendedPrice: 88,
    boxCapacity: 10,
    colorHex: "#5d9ec4",
  },
  {
    id: "fresh_shrimp",
    labelAr: "جمبري طازج (نص كيلو)",
    emoji: "🦐",
    category: "fridge",
    department: "essentials",
    categoryId: "meat_poultry_fish",
    wholesaleCost: 145,
    wholesaleBoxCost: 1160,
    recommendedPrice: 210,
    boxCapacity: 8,
    colorHex: "#e86a48",
  },
];

export const MARKET_PRODUCT_MAP: Record<string, MarketProductDef> = Object.fromEntries(
  MARKET_PRODUCTS.map((p) => [p.id, p]),
);

export interface FurnitureCatalogItem {
  id:
    | FurnitureKind
    | "security_camera"
    | "anti_theft_gates"
    | "ac_unit"
    | "ai_cashier"
    | "warehouse_porter"
    | "store_cleaner";
  titleAr: string;
  emoji: string;
  cost: number;
  descAr: string;
  slotCapacity: number;
  requiredLevel?: number;
  catalogGroup?: "furniture" | "utility" | "specialty";
  deprecatedHidden?: boolean;
}

export const SHOP_FURNITURE_CATALOG: FurnitureCatalogItem[] = [
  {
    id: "shelf_mint",
    titleAr: "رف جندولا نعناعي",
    emoji: "🗄️",
    cost: 450,
    descAr: "رف مزدوج يساع منتجين (12 قطعة لكل خانة).",
    slotCapacity: 12,
    catalogGroup: "furniture",
  },
  {
    id: "fridge_double",
    titleAr: "ثلاجة مشروبات زجاج",
    emoji: "🧊",
    cost: 750,
    descAr: "للألبان والمشروبات الباردة.",
    slotCapacity: 12,
    catalogGroup: "furniture",
  },
  {
    id: "stand_produce",
    titleAr: "ستاند الخضار والفاكهة بالميزان",
    emoji: "🥬",
    cost: 550,
    descAr: "لعرض التفاح والموز والبرتقال والطماطم الطازجة بميزان رقمي.",
    slotCapacity: 12,
    requiredLevel: 2,
    catalogGroup: "specialty",
  },
  {
    id: "counter_coral",
    titleAr: "كاونتر كاشير إضافي",
    emoji: "🧾",
    cost: 900,
    descAr: "بيفتح طابور دفع تاني لتقليل زحمة الكاشير.",
    slotCapacity: 0,
    catalogGroup: "furniture",
  },
  {
    id: "storage_rack",
    titleAr: "ستاند مخزن خلفي",
    emoji: "📦",
    cost: 350,
    descAr: "تخزين كراتين إضافية للرص السريع وقت الذروة.",
    slotCapacity: 24,
    catalogGroup: "furniture",
  },
  {
    id: "security_camera",
    titleAr: "كاميرا مراقبة",
    emoji: "📹",
    cost: 400,
    descAr: "تكشف الحرامية وتسترجع البضاعة المسروقة تلقائياً.",
    slotCapacity: 0,
    catalogGroup: "utility",
  },
  {
    id: "anti_theft_gates",
    titleAr: "بوابات السكيورتي للمدخل",
    emoji: "🚨",
    cost: 550,
    descAr: "تصفر وتجمّد الحرامي 3 ثواني عند الخروج لحماية الكاش!",
    slotCapacity: 0,
    catalogGroup: "utility",
  },
  {
    id: "ac_unit",
    titleAr: "تكييف المحل (خارجي + داخلي)",
    emoji: "❄️",
    cost: 600,
    descAr: "يلطف جو المحل ويبطّئ نفاد صبر الزباين بنسبة 25%!",
    slotCapacity: 0,
    catalogGroup: "utility",
  },
  {
    id: "ai_cashier",
    titleAr: "كاشير آلي (NPC)",
    emoji: "🤖",
    cost: 650,
    descAr: "يساعد في الكاشير لو الفريق مشغول (بدون بقشيش).",
    slotCapacity: 0,
    catalogGroup: "utility",
  },
  {
    id: "warehouse_porter",
    titleAr: "شيّال المخزن التلقائي",
    emoji: "👷",
    cost: 550,
    descAr: "ينقل الصناديق من الرصيف للمخزن تلقائياً (مرتب أسبوعي 350ج).",
    slotCapacity: 0,
    catalogGroup: "utility",
  },
  {
    id: "store_cleaner",
    titleAr: "عامل نظافة المحل",
    emoji: "🧹",
    cost: 480,
    descAr: "ينظف بقع الأرضية تلقائياً ويحافظ على تقييم 5 نجوم (أجر يومي 150ج).",
    slotCapacity: 0,
    catalogGroup: "utility",
  },
  {
    id: "dept_produce_scale",
    titleAr: "قسم الفاكهة والميزان",
    emoji: "⚖️",
    cost: 850,
    descAr: "وزن تفاح وموز وعنب طازج — بيع إضافي سريع (+سمعة).",
    slotCapacity: 12,
    requiredLevel: 2,
    catalogGroup: "specialty",
    deprecatedHidden: true,
  },
  {
    id: "dept_bakery_oven",
    titleAr: "قسم المخبز والفرن البلدي",
    emoji: "🥖",
    cost: 1250,
    descAr: "عيش وكرواسون طازج يرفع الهايب +15% ويزود زحمة الشارع!",
    slotCapacity: 12,
    requiredLevel: 3,
    catalogGroup: "specialty",
    deprecatedHidden: true,
  },
  {
    id: "dept_deli_cheese",
    titleAr: "تلاجة الجبن والديلي",
    emoji: "🧀",
    cost: 1200,
    descAr: "تلاجة عرض زجاجية مخصصة للجبن واللانشون والزيتون واللبنة.",
    slotCapacity: 12,
    requiredLevel: 2,
    catalogGroup: "specialty",
  },
  {
    id: "dept_butcher_fish",
    titleAr: "ثلاجة اللحوم والدواجن والأسماك",
    emoji: "🥩",
    cost: 1400,
    descAr: "ثلاجة تبريد مخصصة للحم البلدي والبانيه والسمك البلطي والجمبري الطازج.",
    slotCapacity: 12,
    requiredLevel: 2,
    catalogGroup: "specialty",
  },
  {
    id: "dept_coffee_slushie",
    titleAr: "ركن القهوة والسلاش السريع",
    emoji: "🥤",
    cost: 2100,
    descAr: "ركن مشروبات عند الخروج يزود دخل إضافي مع كل زبون!",
    slotCapacity: 12,
    requiredLevel: 5,
    catalogGroup: "specialty",
    deprecatedHidden: true,
  },
  {
    id: "ice_cream_freezer",
    titleAr: "ثلاجة الآيس كريم (فريزر عرض)",
    emoji: "🍨",
    cost: 950,
    descAr: "بوفيه آيس كريم بربح مضاعف (+تقييم المحل ويجذب الزبائن عند الكاشير!).",
    slotCapacity: 12,
    requiredLevel: 2,
    catalogGroup: "specialty",
  },
  {
    id: "bakery_rack",
    titleAr: "رف المخبوزات والعيش",
    emoji: "🥐",
    cost: 700,
    descAr: "رف خشبي بزجاج حماية لعرض العيش البلدي والفينو والمولتو وريتش بيك.",
    slotCapacity: 12,
    requiredLevel: 2,
    catalogGroup: "specialty",
  },
  {
    id: "coffee_station",
    titleAr: "ركن القهوة والمشروبات",
    emoji: "☕",
    cost: 1100,
    descAr: "ركن إسبريسو وقهوة تيك أواي لبيع بن أبو عوف ونسكافيه وكوب القهوة.",
    slotCapacity: 12,
    requiredLevel: 3,
    catalogGroup: "specialty",
  },
];

export function pickFreshLiveTasks(count = 3, excludeTitles: string[] = []): LiveTaskRecord[] {
  return pickNonRepetitiveTasks(count, [], excludeTitles);
}

export const SHOP_EXPANSIONS = [
  { tier: 1, gridSize: 10, labelAr: "مساحة 10×10 (الأساسية)", cost: 0 },
  { tier: 2, gridSize: 14, labelAr: "توسعة 14×14 (سوبر ماركت)", cost: 1600 },
  { tier: 3, gridSize: 18, labelAr: "توسعة 18×18 (ماركت كبير)", cost: 2600 },
  { tier: 4, gridSize: 24, labelAr: "توسعة 24×24 (هايبر ماركت)", cost: 4200 },
] as const;

export function getGridSizeForTier(tier: number): number {
  const found = SHOP_EXPANSIONS.find((e) => e.tier === tier);
  return found ? found.gridSize : 10;
}

export function createStarterFurniture(): PlacedFurnitureRecord[] {
  return [
    {
      id: "furn_counter_1",
      kind: "counter_coral",
      gx: 2,
      gz: 7,
      rot: 0,
      productA: "",
      countA: 0,
      productB: "",
      countB: 0,
    },
    {
      id: "furn_shelf_1",
      kind: "shelf_mint",
      gx: 6,
      gz: 5,
      rot: 0,
      productA: "chipsy_bag",
      countA: 8,
      productB: "windows_snacks",
      countB: 8,
    },
    {
      id: "furn_shelf_2",
      kind: "shelf_mint",
      gx: 6,
      gz: 3,
      rot: 0,
      productA: "cadbury_chocolate",
      countA: 6,
      productB: "biskrem_biscuit",
      countB: 8,
    },
    {
      id: "furn_fridge_1",
      kind: "fridge_double",
      gx: 8,
      gz: 3,
      rot: 3,
      productA: "pepsi_can",
      countA: 8,
      productB: "dina_farms_milk",
      countB: 8,
    },
  ];
}

export function evaluatePriceSentiment(
  retailPrice: number,
  marketPrice: number,
): { ratio: number; sentiment: "cheap" | "fair" | "overpriced"; conversionFactor: number } {
  const safeRetail = clamp(retailPrice, 1, 5000);
  const safeMarket = Math.max(1, marketPrice);
  const ratio = safeRetail / safeMarket;

  if (ratio <= 0.92) {
    return { ratio, sentiment: "cheap", conversionFactor: 1.18 };
  }
  if (ratio <= 1.2) {
    return { ratio, sentiment: "fair", conversionFactor: 1.0 };
  }
  // Overpriced steeply reduces conversion
  const penalty = clamp(1.0 - (ratio - 1.2) * 0.9, 0.2, 0.95);
  return { ratio, sentiment: "overpriced", conversionFactor: penalty };
}

export function calcWholesaleBoxCost(productId: string, boxes: number, departmentLevel = 1): number {
  const prod = MARKET_PRODUCT_MAP[productId];
  if (!prod) return 0;
  const safeBoxes = safeInt(boxes, 1, 20);
  const rawBox = prod.wholesaleBoxCost ?? prod.wholesaleCost * prod.boxCapacity;
  const discount = departmentLevel >= 3 ? 0.85 : departmentLevel === 2 ? 0.92 : 1;
  return Math.round(rawBox * discount) * safeBoxes;
}

export function pickCashTendered(totalDue: number): number {
  const safeTotal = safeInt(totalDue, 1, 50_000);
  const bills = [20, 50, 100, 200, 500, 1000];
  for (const b of bills) {
    if (b >= safeTotal) return b;
  }
  return Math.ceil(safeTotal / 50) * 50;
}

export function validateCashChange(totalDue: number, cashTendered: number, changeGiven: number): boolean {
  const expected = Math.max(0, Math.round(cashTendered - totalDue));
  return Math.round(changeGiven) === expected;
}

export function validateCardAmount(totalDue: number, enteredAmount: number): boolean {
  return Math.round(enteredAmount) === Math.round(totalDue);
}

/**
 * Interior wall-to-wall buildable floor coordinates (in meters, synced with SupermarketBuilder).
 * Allows placing shelves/fridges flush against Back, Left, Right, and Storefront walls with 0 gap.
 */
export const SHOP_FLOOR_BOUNDS = {
  minX: -6.85,
  maxX: 6.85,
  minZ: -15.6,
  maxZ: -4.82,
} as const;

export function getShopFloorBoundsForGrid(gridSize: number): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  const extra = Math.max(0, Math.round(gridSize) - 10);
  const expandX = extra * 0.14;
  const expandZ = extra * 0.03;
  return {
    minX: Math.round((SHOP_FLOOR_BOUNDS.minX - expandX) * 100) / 100,
    maxX: Math.round((SHOP_FLOOR_BOUNDS.maxX + expandX) * 100) / 100,
    minZ: Math.round((SHOP_FLOOR_BOUNDS.minZ - expandZ) * 100) / 100,
    maxZ: SHOP_FLOOR_BOUNDS.maxZ,
  };
}

export const FURNITURE_PHYSICAL_DIMS: Record<FurnitureKind, { w: number; d: number; h: number }> = {
  shelf_mint: { w: 1.71, d: 0.96, h: 1.65 },
  fridge_double: { w: 1.44, d: 0.84, h: 2.02 },
  stand_produce: { w: 1.42, d: 0.88, h: 1.38 },
  counter_coral: { w: 2.76, d: 1.14, h: 1.05 },
  storage_rack: { w: 1.82, d: 0.76, h: 2.15 },
  dept_produce_scale: { w: 2.05, d: 1.35, h: 1.42 },
  dept_bakery_oven: { w: 2.15, d: 1.22, h: 2.15 },
  dept_deli_cheese: { w: 2.25, d: 1.32, h: 1.32 },
  dept_butcher_fish: { w: 2.35, d: 1.32, h: 1.48 },
  dept_coffee_slushie: { w: 2.05, d: 1.12, h: 1.52 },
  ice_cream_freezer: { w: 1.75, d: 0.96, h: 1.18 },
  bakery_rack: { w: 1.95, d: 1.05, h: 1.85 },
  coffee_station: { w: 1.98, d: 1.08, h: 1.88 },
};

export function getShopExclusionZonesForGrid(gridSize: number): Array<{
  id: string;
  labelAr: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}> {
  const bounds = getShopFloorBoundsForGrid(gridSize);
  return [
    { id: "front_door", labelAr: "باب المحل الرئيسي", minX: -1.85, maxX: 1.85, minZ: bounds.maxZ - 1.37, maxZ: bounds.maxZ },
    { id: "backroom_door", labelAr: "باب غرفة المخزن", minX: 3.05, maxX: 5.15, minZ: bounds.minZ, maxZ: bounds.minZ + 1.01 },
    { id: "pc_desk", labelAr: "مكتب كمبيوتر MarketOS", minX: bounds.minX + 0.35, maxX: bounds.minX + 1.4, minZ: -13.65, maxZ: -11.95 },
  ];
}

export const SHOP_EXCLUSION_ZONES = getShopExclusionZonesForGrid(10);

export function getBlueprintGridCounts(gridSize: number): { cols: number; rows: number; cellW: number; cellD: number } {
  const bounds = getShopFloorBoundsForGrid(gridSize);
  const totalW = bounds.maxX - bounds.minX;
  const totalD = bounds.maxZ - bounds.minZ;
  const cols = Math.max(16, Math.round(totalW / 0.57));
  const rows = Math.max(14, Math.round(totalD / 0.574));
  return { cols, rows, cellW: totalW / cols, cellD: totalD / rows };
}

export function getFurniturePhysicalDims(
  kind: FurnitureKind | string,
  furnitureId?: string,
  tier = 1,
): { w: number; d: number; h: number } {
  if (furnitureId === "furn_counter_1" && kind === "counter_coral") {
    return { w: 3.85, d: 1.14, h: 1.05 };
  }
  const tierSpec = getFurnitureTierSpec(kind, tier);
  if (tierSpec) {
    return tierSpec.dims;
  }
  return FURNITURE_PHYSICAL_DIMS[kind as FurnitureKind] ?? { w: 1.4, d: 0.85, h: 1.5 };
}

export function shopGridToWorld(gx: number, gz: number, gridSize: number): { x: number; z: number } {
  const gs = Math.max(4, gridSize);
  const bounds = getShopFloorBoundsForGrid(gs);
  const totalW = bounds.maxX - bounds.minX;
  const totalD = bounds.maxZ - bounds.minZ;
  return {
    x: bounds.minX + ((gx + 0.5) / gs) * totalW,
    z: bounds.minZ + ((gz + 0.5) / gs) * totalD,
  };
}

export function worldToShopGrid(wx: number, wz: number, gridSize: number): { gx: number; gz: number } {
  const gs = Math.max(4, gridSize);
  const bounds = getShopFloorBoundsForGrid(gs);
  const totalW = bounds.maxX - bounds.minX;
  const totalD = bounds.maxZ - bounds.minZ;
  const gx = ((wx - bounds.minX) / totalW) * gs - 0.5;
  const gz = ((wz - bounds.minZ) / totalD) * gs - 0.5;
  return {
    gx: Math.round(clamp(gx, -0.5, gs - 0.5) * 1000) / 1000,
    gz: Math.round(clamp(gz, -0.5, gs - 0.5) * 1000) / 1000,
  };
}

export function getFurnitureWorldCenter(f: Pick<PlacedFurnitureRecord, "id" | "gx" | "gz">, gridSize: number): { x: number; z: number } {
  if (gridSize === 10 && f.id === "furn_counter_1" && Math.abs(f.gx - 2) < 0.01 && Math.abs(f.gz - 7) < 0.01) {
    return { x: -4.2, z: -8.0 };
  }
  return shopGridToWorld(f.gx, f.gz, gridSize);
}

export function getFurnitureRotatedAABB(
  kind: FurnitureKind | string,
  rot: number,
  furnitureId?: string,
  tier = 1,
): { w: number; d: number; halfX: number; halfZ: number; theta: number } {
  const dims = getFurniturePhysicalDims(kind, furnitureId, tier);
  const theta = (((rot % 4) + 4) % 4) * (Math.PI / 2);
  const c = Math.abs(Math.cos(theta));
  const s = Math.abs(Math.sin(theta));
  return {
    w: dims.w,
    d: dims.d,
    halfX: c * (dims.w / 2) + s * (dims.d / 2),
    halfZ: s * (dims.w / 2) + c * (dims.d / 2),
    theta,
  };
}

/**
 * Snaps a raw cursor world point to the blueprint graph squares AND performs
 * magnetic 0-gap wall-flush alignment against perimeter walls.
 */
export function snapShopWorldPosition(
  wx: number,
  wz: number,
  kind: FurnitureKind | string,
  rot: number,
  gridSize: number,
  furnitureId?: string,
  tier = 1,
): {
  cx: number;
  cz: number;
  gx: number;
  gz: number;
  halfX: number;
  halfZ: number;
  wallFlush: { left: boolean; right: boolean; back: boolean; front: boolean };
  cellSpan: { cols: number; rows: number };
} {
  const bounds = getShopFloorBoundsForGrid(gridSize);
  const { halfX, halfZ } = getFurnitureRotatedAABB(kind, rot, furnitureId, tier);
  const { cellW, cellD } = getBlueprintGridCounts(gridSize);
  const minCx = bounds.minX + halfX;
  const maxCx = bounds.maxX - halfX;
  const minCz = bounds.minZ + halfZ;
  const maxCz = bounds.maxZ - halfZ;

  const snapThreshold = 0.36;
  let cx = clamp(wx, minCx, maxCx);
  let cz = clamp(wz, minCz, maxCz);

  if (cx - minCx <= snapThreshold) {
    cx = minCx;
  } else if (maxCx - cx <= snapThreshold) {
    cx = maxCx;
  } else {
    // Snap outer left edge to graph-paper column line
    const snappedLeft = bounds.minX + Math.round((cx - halfX - bounds.minX) / cellW) * cellW;
    cx = clamp(snappedLeft + halfX, minCx, maxCx);
  }

  if (cz - minCz <= snapThreshold) {
    cz = minCz;
  } else if (maxCz - cz <= snapThreshold) {
    cz = maxCz;
  } else {
    // Snap outer back edge to graph-paper row line
    const snappedBack = bounds.minZ + Math.round((cz - halfZ - bounds.minZ) / cellD) * cellD;
    cz = clamp(snappedBack + halfZ, minCz, maxCz);
  }

  const grid = worldToShopGrid(cx, cz, gridSize);
  const tol = 0.035;
  return {
    cx,
    cz,
    gx: grid.gx,
    gz: grid.gz,
    halfX,
    halfZ,
    wallFlush: {
      left: Math.abs(cx - minCx) <= tol,
      right: Math.abs(cx - maxCx) <= tol,
      back: Math.abs(cz - minCz) <= tol,
      front: Math.abs(cz - maxCz) <= tol,
    },
    cellSpan: {
      cols: Math.max(1, Math.round((halfX * 2) / cellW)),
      rows: Math.max(1, Math.round((halfZ * 2) / cellD)),
    },
  };
}

function obbOverlapSAT(
  a: { cx: number; cz: number; hw: number; hd: number; theta: number },
  b: { cx: number; cz: number; hw: number; hd: number; theta: number },
): boolean {
  const dx = b.cx - a.cx;
  const dz = b.cz - a.cz;
  const aux = { x: Math.cos(a.theta), z: -Math.sin(a.theta) };
  const auz = { x: Math.sin(a.theta), z: Math.cos(a.theta) };
  const bux = { x: Math.cos(b.theta), z: -Math.sin(b.theta) };
  const buz = { x: Math.sin(b.theta), z: Math.cos(b.theta) };

  const axes = [aux, auz, bux, buz];
  for (const u of axes) {
    const dist = Math.abs(dx * u.x + dz * u.z);
    const ra = a.hw * Math.abs(aux.x * u.x + aux.z * u.z) + a.hd * Math.abs(auz.x * u.x + auz.z * u.z);
    const rb = b.hw * Math.abs(bux.x * u.x + bux.z * u.z) + b.hd * Math.abs(buz.x * u.x + buz.z * u.z);
    if (dist >= ra + rb) return false;
  }
  return true;
}

/**
 * Checks bounds against shop walls, exclusion zones (front door, backroom door, PC desk),
 * and rotated 2D OBB overlap against every existing furniture item.
 */
export function checkRotatedFootprintPlacement(
  furniture: PlacedFurnitureRecord[],
  gridSize: number,
  gx: number,
  gz: number,
  excludeId?: string,
  kind: FurnitureKind | string = "shelf_mint",
  rot = 0,
  tier = 1,
): { valid: boolean; reasonAr?: string; conflictId?: string } {
  if (!Number.isFinite(gx) || !Number.isFinite(gz)) {
    return { valid: false, reasonAr: "إحداثيات غير صالحة!" };
  }
  const bounds = getShopFloorBoundsForGrid(gridSize);
  const candCenter =
    gridSize === 10 && excludeId === "furn_counter_1" && Math.abs(gx - 2) < 0.01 && Math.abs(gz - 7) < 0.01
      ? { x: -4.2, z: -9.2 }
      : shopGridToWorld(gx, gz, gridSize);
  const candBox = getFurnitureRotatedAABB(kind, rot, excludeId, tier);

  const wallTol = 0.03;
  if (
    candCenter.x - candBox.halfX < bounds.minX - wallTol ||
    candCenter.x + candBox.halfX > bounds.maxX + wallTol ||
    candCenter.z - candBox.halfZ < bounds.minZ - wallTol ||
    candCenter.z + candBox.halfZ > bounds.maxZ + wallTol
  ) {
    return { valid: false, reasonAr: "القطعة خارجة بره حيطان المحل!" };
  }

  for (const zone of getShopExclusionZonesForGrid(gridSize)) {
    if (
      candCenter.x + candBox.halfX > zone.minX + 0.04 &&
      candCenter.x - candBox.halfX < zone.maxX - 0.04 &&
      candCenter.z + candBox.halfZ > zone.minZ + 0.04 &&
      candCenter.z - candBox.halfZ < zone.maxZ - 0.04
    ) {
      return { valid: false, reasonAr: `المكان ده محجوز لـ ${zone.labelAr}!` };
    }
  }

  const eps = 0.04; // 4cm touching allowance so neighboring shelves sit side-by-side cleanly
  const a = {
    cx: candCenter.x,
    cz: candCenter.z,
    hw: Math.max(0.1, candBox.w / 2 - eps),
    hd: Math.max(0.1, candBox.d / 2 - eps),
    theta: candBox.theta,
  };

  for (const f of furniture) {
    if (excludeId && f.id === excludeId) continue;
    const fc = getFurnitureWorldCenter(f, gridSize);
    const fb = getFurnitureRotatedAABB(f.kind, f.rot, f.id, f.tier || 1);
    const b = {
      cx: fc.x,
      cz: fc.z,
      hw: Math.max(0.1, fb.w / 2 - eps),
      hd: Math.max(0.1, fb.d / 2 - eps),
      theta: fb.theta,
    };
    if (obbOverlapSAT(a, b)) {
      return { valid: false, reasonAr: "متعارض مع قطعة أثاث تانية!", conflictId: f.id };
    }
  }

  return { valid: true };
}

/**
 * Validates whether placing furniture at (gx, gz) fits inside the shop walls,
 * avoids doorways/fixtures, and doesn't collide with any existing furniture.
 */
export function isValidGridPlacement(
  furniture: PlacedFurnitureRecord[],
  gridSize: number,
  gx: number,
  gz: number,
  excludeId?: string,
  kind: FurnitureKind | string = "shelf_mint",
  rot = 0,
  tier = 1,
): boolean {
  return checkRotatedFootprintPlacement(furniture, gridSize, gx, gz, excludeId, kind, rot, tier).valid;
}

/**
 * A* Grid Pathfinding for customer AI routing inside the supermarket.
 */
export function findGridPath(
  gridSize: number,
  blocked: Set<string>,
  start: { x: number; z: number },
  goal: { x: number; z: number },
): Array<{ x: number; z: number }> {
  const key = (x: number, z: number) => `${x},${z}`;
  const sx = clamp(Math.round(start.x), 0, gridSize - 1);
  const sz = clamp(Math.round(start.z), 0, gridSize - 1);
  const gx = clamp(Math.round(goal.x), 0, gridSize - 1);
  const gz = clamp(Math.round(goal.z), 0, gridSize - 1);

  if (sx === gx && sz === gz) return [{ x: gx, z: gz }];

  const open: Array<{ x: number; z: number; g: number; f: number }> = [
    { x: sx, z: sz, g: 0, f: Math.abs(gx - sx) + Math.abs(gz - sz) },
  ];
  const cameFrom = new Map<string, { x: number; z: number }>();
  const gScore = new Map<string, number>([[key(sx, sz), 0]]);
  const closed = new Set<string>();
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let iterations = 0;
  while (open.length > 0 && iterations++ < 600) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift()!;
    const ck = key(cur.x, cur.z);
    if (cur.x === gx && cur.z === gz) {
      const path: Array<{ x: number; z: number }> = [];
      let trace: { x: number; z: number } | undefined = { x: gx, z: gz };
      while (trace && !(trace.x === sx && trace.z === sz)) {
        path.unshift(trace);
        trace = cameFrom.get(key(trace.x, trace.z));
      }
      return path;
    }
    closed.add(ck);

    for (const [dx, dz] of dirs) {
      const nx = cur.x + dx;
      const nz = cur.z + dz;
      if (nx < 0 || nz < 0 || nx >= gridSize || nz >= gridSize) continue;
      const nk = key(nx, nz);
      if (closed.has(nk)) continue;
      if (blocked.has(nk) && !(nx === gx && nz === gz)) continue;

      const tentativeG = cur.g + 1;
      const prevG = gScore.get(nk);
      if (prevG === undefined || tentativeG < prevG) {
        cameFrom.set(nk, { x: cur.x, z: cur.z });
        gScore.set(nk, tentativeG);
        const h = Math.abs(gx - nx) + Math.abs(gz - nz);
        const existing = open.find((n) => n.x === nx && n.z === nz);
        if (existing) {
          existing.g = tentativeG;
          existing.f = tentativeG + h;
        } else {
          open.push({ x: nx, z: nz, g: tentativeG, f: tentativeG + h });
        }
      }
    }
  }

  return [];
}

export interface FloorThemeDef {
  id: string;
  titleAr: string;
  emoji: string;
  colorA: string;
  colorB: string;
  pattern: "checker" | "parquet" | "ceramic" | "marble" | "mosaic";
  cost: number;
  ambienceBonus: number;
}

export interface WallThemeDef {
  id: string;
  titleAr: string;
  emoji: string;
  wallHex: string;
  trimHex: string;
  cost: number;
  ambienceBonus: number;
}

export interface DecorPropDef {
  id: string;
  titleAr: string;
  emoji: string;
  cost: number;
  ambienceBonus: number;
  descAr: string;
}

export const FLOOR_THEMES: FloorThemeDef[] = [
  { id: "terracotta_cream", titleAr: "بلاط كريمة وتيراكوتا", emoji: "🟫", colorA: "#F4E8D2", colorB: "#D6825E", pattern: "checker", cost: 0, ambienceBonus: 4 },
  { id: "wood_parquet", titleAr: "باركيه خشبي دافئ", emoji: "🪵", colorA: "#D7A36E", colorB: "#BD844D", pattern: "parquet", cost: 420, ambienceBonus: 12 },
  { id: "mint_ceramic", titleAr: "سيراميك نعناعي عصري", emoji: "🟩", colorA: "#E7F5F2", colorB: "#7FBFB0", pattern: "ceramic", cost: 520, ambienceBonus: 15 },
  { id: "luxury_marble", titleAr: "رخام فاخر", emoji: "⬜", colorA: "#FAF7F2", colorB: "#D8D3CA", pattern: "marble", cost: 880, ambienceBonus: 22 },
  { id: "egyptian_mosaic", titleAr: "فسيفساء مصري أصيل", emoji: "🕌", colorA: "#F2E4CB", colorB: "#1F4B4F", pattern: "mosaic", cost: 740, ambienceBonus: 20 },
];

export const WALL_THEMES: WallThemeDef[] = [
  { id: "pastel_cream", titleAr: "كريمي دافئ", emoji: "🍦", wallHex: "#F7EEDF", trimHex: "#D17954", cost: 0, ambienceBonus: 4 },
  { id: "warm_terracotta", titleAr: "تيراكوتا مصري", emoji: "🧱", wallHex: "#DF9270", trimHex: "#9C4729", cost: 340, ambienceBonus: 10 },
  { id: "cozy_mint", titleAr: "نعناعي هادئ", emoji: "🌿", wallHex: "#C5E7DF", trimHex: "#4E9484", cost: 410, ambienceBonus: 13 },
  { id: "deep_teal", titleAr: "بترولي فاخر", emoji: "🌊", wallHex: "#2F666B", trimHex: "#E8B04B", cost: 560, ambienceBonus: 17 },
  { id: "exposed_brick", titleAr: "طوب أحمر عصري", emoji: "🏛️", wallHex: "#C87358", trimHex: "#4B352A", cost: 640, ambienceBonus: 19 },
];

export const HAND_TROLLEY_CAPACITY = 3;

export const DECOR_PROPS_CATALOG: DecorPropDef[] = [
  { id: "potted_plant", titleAr: "نباتات زينة داخلية", emoji: "🪴", cost: 220, ambienceBonus: 8, descAr: "أصص زرع طبيعية تحركها وتلفها بحرية." },
  { id: "neon_open_sign", titleAr: "لافتة نيون مضيئة", emoji: "✨", cost: 320, ambienceBonus: 10, descAr: "لافتة نيون جذابة تحطها في أي مكان." },
  { id: "welcome_mat", titleAr: "سجادة ترحيب أنيقة", emoji: "🧶", cost: 160, ambienceBonus: 7, descAr: "سجادة ديكور عند المدخل أو الممرات." },
  { id: "wall_clock", titleAr: "ساعة حائط كلاسيك", emoji: "🕰️", cost: 210, ambienceBonus: 7, descAr: "ساعة أنيقة تزين الحوائط بدقة." },
  { id: "fairy_lights", titleAr: "إضاءة زينة دافئة", emoji: "💡", cost: 290, ambienceBonus: 9, descAr: "حبل أنوار دافئ فوق الممرات." },
  { id: "pendant_lamps", titleAr: "نجف إضاءة مودرن", emoji: "🛋️", cost: 450, ambienceBonus: 14, descAr: "إضاءة احترافية للمنتجات." },
  { id: "wall_poster", titleAr: "بوسترات عروض الحي", emoji: "🖼️", cost: 180, ambienceBonus: 6, descAr: "لوحات دعائية أنيقة على الحوائط." },
  { id: "fawry_kiosk", titleAr: "ماكينة دفع فواتير (فوري)", emoji: "💳", cost: 380, ambienceBonus: 8, descAr: "+6 هايب · +15 ج.م عمولة فواتير مع كل زبون" },
  { id: "chalkboard_easel", titleAr: "سبورة عروض الشارع", emoji: "🪧", cost: 140, ambienceBonus: 6, descAr: "+5 هايب · بتجذب المارة لمدخل المحل" },
  { id: "convex_mirror", titleAr: "مرآة أمان محدبة للزوايا", emoji: "🪞", cost: 220, ambienceBonus: 5, descAr: "+حماية 50% · تكشف الحرامية قبل الهروب" },
  { id: "pvc_curtain", titleAr: "ستارة عزل للمخزن PVC", emoji: "🧊", cost: 190, ambienceBonus: 9, descAr: "+8 نظافة · تقلل الأتربة وتحافظ على برودة المحل" },
];

export function calcRealismDecorBonuses(ownedDecorIds: string[]): {
  hypeBonus: number;
  securityBonus: number;
  cleanlinessBonus: number;
  passiveIncomePerCheckout: number;
} {
  const has = (id: string) => ownedDecorIds.includes(id);
  return {
    hypeBonus: (has("fawry_kiosk") ? 6 : 0) + (has("chalkboard_easel") ? 5 : 0),
    securityBonus: has("convex_mirror") ? 0.5 : 0,
    cleanlinessBonus: has("pvc_curtain") ? 8 : 0,
    passiveIncomePerCheckout: has("fawry_kiosk") ? 15 : 0,
  };
}

export function calcAmbienceScore(
  floorThemeId: string,
  wallThemeId: string,
  ownedDecorIds: string[],
  cleanliness = 85,
): number {
  const fl = FLOOR_THEMES.find((f) => f.id === floorThemeId) ?? FLOOR_THEMES[0];
  const wl = WALL_THEMES.find((w) => w.id === wallThemeId) ?? WALL_THEMES[0];
  const decorSum = ownedDecorIds.reduce((sum, id) => {
    const d = DECOR_PROPS_CATALOG.find((x) => x.id === id);
    return sum + (d ? d.ambienceBonus : 0);
  }, 0);
  const cleanPart = Math.round(clamp(cleanliness, 0, 100) * 0.25);
  return Math.round(clamp(15 + fl.ambienceBonus + wl.ambienceBonus + decorSum + cleanPart, 0, 100));
}

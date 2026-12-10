import type { BusinessType, ChaosEventDef, RoleId } from "../types";

export interface RoleDefinition {
  id: RoleId;
  titleAr: string;
  emoji: string;
  color: string;
  shortDescAr: string;
  miniGameNameAr: string;
}

export const ROLES: Record<RoleId, RoleDefinition> = {
  manager: {
    id: "manager",
    titleAr: "المدير",
    emoji: "👔",
    color: "#C4623F",
    shortDescAr: "التسعير، الموظفين، كسر تعادل التصويت، وحل الخناقات.",
    miniGameNameAr: "حل الخناقة في 10 ثواني",
  },
  marketing: {
    id: "marketing",
    titleAr: "التسويق",
    emoji: "📣",
    color: "#F07A5B",
    shortDescAr: "الهايب، بوستات السوشيال، والتفاوض مع المؤثرين.",
    miniGameNameAr: "البوست الفيروسي + DM المشهور",
  },
  ops: {
    id: "ops",
    titleAr: "العمليات",
    emoji: "📦",
    color: "#7FBFB0",
    shortDescAr: "المخزون، الموردين، الجودة، ومنع نفاذ البضاعة.",
    miniGameNameAr: "المفاوضة مع المورد",
  },
  finance: {
    id: "finance",
    titleAr: "المالية والكاشير",
    emoji: "💰",
    color: "#E8B04B",
    shortDescAr: "الكاشير السريع، الكاش فلو، الكاميرات، والقروض.",
    miniGameNameAr: "كاشير ساعة الذروة",
  },
};

export interface MenuItemDef {
  id: string;
  labelAr: string;
  emoji: string;
  basePrice: number;
  stockCost: number;
}

export interface BusinessDefinition {
  id: Exclude<BusinessType, "empty">;
  titleAr: string;
  emoji: string;
  descAr: string;
  setupCost: number;
  accentColor: string;
  kenneyTile: string;
  items: MenuItemDef[];
}

export const BUSINESSES: Record<Exclude<BusinessType, "empty">, BusinessDefinition> = {
  cafe: {
    id: "cafe",
    titleAr: "كافيه الصحاب",
    emoji: "☕",
    descAr: "اسبريسو، آيس كوفي، وواي فاي بيلم شباب الحي كله.",
    setupCost: 800,
    accentColor: "#C4623F",
    kenneyTile: "tile_4",
    items: [
      { id: "espresso", labelAr: "اسبريسو مظبوط", emoji: "☕", basePrice: 45, stockCost: 14 },
      { id: "iced_latte", labelAr: "آيس لاتيه كراميل", emoji: "🥤", basePrice: 65, stockCost: 22 },
      { id: "croissant", labelAr: "كرواسون شوكولاتة", emoji: "🥐", basePrice: 55, stockCost: 18 },
    ],
  },
  bakery: {
    id: "bakery",
    titleAr: "مخبز البركة",
    emoji: "🥐",
    descAr: "فطاير، باتيه، وكحك موسمي بيشد ريحة الشارع.",
    setupCost: 950,
    accentColor: "#E8B04B",
    kenneyTile: "tile_19",
    items: [
      { id: "pate", labelAr: "باتيه بالجبنة", emoji: "🥐", basePrice: 35, stockCost: 11 },
      { id: "feteer", labelAr: "فطير مشلتت صغير", emoji: "🫓", basePrice: 70, stockCost: 24 },
      { id: "kahk", labelAr: "علبة كحك دافي", emoji: "🍪", basePrice: 90, stockCost: 30 },
    ],
  },
  supermarket: {
    id: "supermarket",
    titleAr: "ميني ماركت السعادة",
    emoji: "🛒",
    descAr: "مقرمشات، مشروبات ساقعة، ومنافسة شرسة مع الفتوح ماركت.",
    setupCost: 1200,
    accentColor: "#7FBFB0",
    kenneyTile: "tile_26",
    items: [
      { id: "soda", labelAr: "مشروب غازي ساقع", emoji: "🥫", basePrice: 25, stockCost: 9 },
      { id: "chips", labelAr: "شيبسي عائلي", emoji: "🍿", basePrice: 30, stockCost: 11 },
      { id: "chocolate", labelAr: "شوكولاتة مستوردة", emoji: "🍫", basePrice: 55, stockCost: 22 },
    ],
  },
  gaming: {
    id: "gaming",
    titleAr: "سايبر وبلايستيشن",
    emoji: "🎮",
    descAr: "بطولات فيفا وبلياردو ومشروبات طاقة طول الليل.",
    setupCost: 1450,
    accentColor: "#1F4B4F",
    kenneyTile: "tile_10",
    items: [
      { id: "hour_ps", labelAr: "ساعة بلايستيشن 5", emoji: "🎮", basePrice: 80, stockCost: 15 },
      { id: "energy", labelAr: "مشروب طاقة", emoji: "⚡", basePrice: 50, stockCost: 18 },
      { id: "indomie", labelAr: "نودلز سبايسي", emoji: "🍜", basePrice: 45, stockCost: 14 },
    ],
  },
  bookstore: {
    id: "bookstore",
    titleAr: "مكتبة وورك سبيس",
    emoji: "📚",
    descAr: "كتب، كشاكيل، وركن مذاكرة هادي بيجذب طلاب الجامعة.",
    setupCost: 1000,
    accentColor: "#8E5B3C",
    kenneyTile: "tile_27",
    items: [
      { id: "notebook", labelAr: "بلانر أسبوعي", emoji: "📓", basePrice: 60, stockCost: 20 },
      { id: "novel", labelAr: "رواية عربية", emoji: "📖", basePrice: 95, stockCost: 35 },
      { id: "desk_pass", labelAr: "تذكرة وورك سبيس", emoji: "💻", basePrice: 70, stockCost: 12 },
    ],
  },
};

export const CHAOS_EVENTS: ChaosEventDef[] = [
  {
    id: "influencer_visit",
    titleAr: "🎥 ملك المؤثرة دخلت المحل!",
    descAr: "فتحت لايف ومعاها 80 ألف متابع! الزحمة هتضرب في 2، بس لو الخدمة بطيئة هتبقى فضيحة!",
    icon: "🎥",
    targetRole: "marketing",
    severity: "major",
    hypeDelta: 45,
    reputationDelta: 0,
    cashDelta: 0,
    trafficMultiplier: 1.85,
    requiresAction: true,
    actionLabelAr: "اعمل لها مشروب VIP وصوّر ستوري",
    failPenaltyCash: 0,
    failPenaltyRep: -5,
  },
  {
    id: "health_inspection",
    titleAr: "🧾 تفتيش مفاجئ من الحي!",
    descAr: "المفتش واقف على الباب بيدور على النظافة وتراخيص المخزن!",
    icon: "🧾",
    targetRole: "ops",
    severity: "major",
    hypeDelta: 0,
    reputationDelta: 2,
    cashDelta: 0,
    trafficMultiplier: 1.0,
    requiresAction: true,
    actionLabelAr: "نضف الكاونتر وورّيه الفواتير",
    failPenaltyCash: -350,
    failPenaltyRep: -4,
  },
  {
    id: "tiktok_trend",
    titleAr: "📈 ترند تيك توك مجنون!",
    descAr: "فيديو عن محلكم وصل 200 ألف مشاهدة! الطلبات بتنهال.",
    icon: "📈",
    targetRole: "marketing",
    severity: "minor",
    hypeDelta: 30,
    reputationDelta: 2,
    cashDelta: 0,
    trafficMultiplier: 1.5,
    requiresAction: false,
    actionLabelAr: "استغل الترند",
    failPenaltyCash: 0,
    failPenaltyRep: 0,
  },
  {
    id: "shoplifter",
    titleAr: "🥷 حرامي بيحاول يسرق الدرج!",
    descAr: "حد بيلهّي الكاشير وبيمد إيده على الخزنة!",
    icon: "🥷",
    targetRole: "finance",
    severity: "minor",
    hypeDelta: 0,
    reputationDelta: 0,
    cashDelta: 0,
    trafficMultiplier: 1.0,
    requiresAction: true,
    actionLabelAr: "اقفل الدرج وشغّل الإنذار",
    failPenaltyCash: -300,
    failPenaltyRep: -1,
  },
  {
    id: "angry_customer",
    titleAr: "😤 عميل متعصب بيعلي صوته!",
    descAr: "بيقول القهوة باردة والسعر غالي وبيهدد يعمل ريفيو نجمة واحدة!",
    icon: "😤",
    targetRole: "manager",
    severity: "minor",
    hypeDelta: 0,
    reputationDelta: 3,
    cashDelta: -40,
    trafficMultiplier: 1.0,
    requiresAction: true,
    actionLabelAr: "راضيه بكوبون خصم وابتسامة",
    failPenaltyCash: 0,
    failPenaltyRep: -4,
  },
  {
    id: "power_outage",
    titleAr: "⚡ النور قطع في الشارع!",
    descAr: "تخفيف أحمال مفاجئ! الكل محتاج يشغّل المولد والكشافات حالًا.",
    icon: "⚡",
    targetRole: "all",
    severity: "major",
    hypeDelta: -5,
    reputationDelta: 1,
    cashDelta: -80,
    trafficMultiplier: 0.75,
    requiresAction: true,
    actionLabelAr: "شغّل المولد الاحتياطي",
    failPenaltyCash: -150,
    failPenaltyRep: -3,
  },
  {
    id: "fotouh_promo",
    titleAr: "🏪 الفتوح بيه عمل عرض نص السعر!",
    descAr: "المنافس حاطط سماعات قدام محله وبيشد الزباين!",
    icon: "🏪",
    targetRole: "marketing",
    severity: "minor",
    hypeDelta: -10,
    reputationDelta: 0,
    cashDelta: 0,
    trafficMultiplier: 0.78,
    requiresAction: true,
    actionLabelAr: "نزل عرض كومبو للصحاب",
    failPenaltyCash: 0,
    failPenaltyRep: -2,
  },
];

export const MARKETING_POST_PARTS = {
  platforms: [
    { id: "tiktok", labelAr: "تيك توك 🎵", weight: 1.45, cost: 140 },
    { id: "instagram", labelAr: "إنستجرام 📸", weight: 1.25, cost: 110 },
    { id: "facebook", labelAr: "جروب الحي 👥", weight: 1.05, cost: 60 },
  ],
  contents: [
    { id: "behind_scenes", labelAr: "فيديو خناقة على الكاشير 😂", weight: 1.4 },
    { id: "latte_art", labelAr: "تصوير سلو موشن للمنتج ✨", weight: 1.2 },
    { id: "discount", labelAr: "بوست خصم لأول 20 زبون 🏷️", weight: 1.25 },
  ],
  hashtags: [
    { id: "mashro3", labelAr: "#مشروع_الصحاب", synergy: 1.35 },
    { id: "nasr_st", labelAr: "#حي_المشاريع", synergy: 1.25 },
    { id: "fyp", labelAr: "#ترند_مصر", synergy: 1.3 },
  ],
};

export const SUPPLIERS = [
  {
    id: "hag_kamel",
    nameAr: "مخازن الحاج كامل (مضمون)",
    unitPrice: 18,
    quality: 88,
    patience: 3,
    descAr: "جودة عالية وبضاعة فرز أول، بس غالي شوية.",
  },
  {
    id: "souq_gomla",
    nameAr: "تاجر الجملة السريع (أوفر)",
    unitPrice: 12,
    quality: 66,
    patience: 2,
    descAr: "سعر ممتاز وبيقبل الفصال، بس الجودة متوسطة.",
  },
  {
    id: "el_shater",
    nameAr: "شركة الشاطر للتوريدات (رخيص جدًا)",
    unitPrice: 8,
    quality: 42,
    patience: 2,
    descAr: "أرخص سعر في السوق… بس ممكن يبوّظ سمعتك!",
  },
];

export const MANAGER_DISPUTES = [
  {
    id: "d1",
    titleAr: "خناقة على الوردية!",
    descAr: "بكر الكاشير وهالة الباريستا بيتخانقوا مين ينضف الترابيزات وقت الزحمة!",
    choices: [
      { labelAr: "اعمل جدول مناوبة عادل وبونص 50 ج.م", rep: 2, cash: -50, clean: 18 },
      { labelAr: "اشخط فيهم الاتنين يشتغلوا سكت", rep: -2, cash: 0, clean: 8 },
      { labelAr: "انزل ساعدهم بنفسك قدام الزباين", rep: 3, cash: -20, clean: 15 },
    ],
  },
  {
    id: "d2",
    titleAr: "صوت المزيكا عالي!",
    descAr: "الزبون اللي بيذاكر متضايق من أغاني المهرجانات اللي شغالة!",
    choices: [
      { labelAr: "حوّل لـ لو-في عربي هادي يرضي الكل", rep: 3, cash: 0, clean: 5 },
      { labelAr: "سيبها شغالة عشان الجو يبقى حماس", rep: -1, cash: 0, clean: 0 },
      { labelAr: "اعمل ركن هادي بسماعات هدية", rep: 2, cash: -40, clean: 5 },
    ],
  },
];

export const SABER_QUOTES = [
  "عم صابر: افتحوا بعقل يا ولاد… الهايب من غير بضاعة زي الفرح من غير عريس!",
  "عم صابر: الفتوح بيه عينه على ناصية الميدان، بس الخدمة الحلوة بتغلب.",
  "عم صابر: إياكم تأجلوا الإيجار… الحي مبيستناش على حد!",
  "عم صابر: لما تختلفوا اعملوا تصويت، وعلموا على اللي صوّت غلط عشان تفتكروها!",
  "عم صابر: الكاشير البطيء بيطفّش الزبون حتى لو قهوتك من إيطاليا.",
];

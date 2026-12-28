export const CAMPAIGN_TYPES = [
  { value: "popup", label: "إعلان منبثق" },
  { value: "banner", label: "بانر" },
  { value: "inline", label: "إعلان مدمج" },
  { value: "feed", label: "إعلان بين النتائج" },
  { value: "notice", label: "شريط تنبيه" },
  { value: "fullscreen", label: "شاشة كاملة" },
  { value: "service_card", label: "بطاقة خدمة أو شريك" },
  { value: "push", label: "إشعار المتصفح" },
  { value: "welcome", label: "حملة ترحيبية" },
  { value: "seasonal", label: "حملة موسمية" },
  { value: "feature_launch", label: "إطلاق ميزة" }
];

export const CAMPAIGN_STATUS = {
  draft: "مسودة",
  scheduled: "مجدولة",
  published: "نشطة",
  paused: "متوقفة",
  ended: "منتهية",
  archived: "مؤرشفة"
};

export const PLACEMENT_NAMES = {
  "home.hero": "الصفحة الرئيسية — البانر الرئيسي",
  "home.services": "الصفحة الرئيسية — خدمات سوقك",
  "home.partner": "الصفحة الرئيسية — الشركاء",
  "home.feed": "الصفحة الرئيسية — بين النتائج",
  "push.web": "إشعار متصفح للمستخدمين الموافقين",
  "push.native": "إشعار التطبيق للمستخدمين الموافقين",
  "service.secure-deal": "خدمات سوقك — الشراء الآمن",
  "service.store": "خدمات سوقك — إنشاء متجر",
  "service.family-production": "خدمات سوقك — صناعات سوقك",
  "service.wallet-services": "خدمات سوقك — الخدمات الرقمية",
  "service.verification": "خدمات سوقك — توثيق الحسابات",
  "service.seller-services": "خدمات سوقك — خدمات البائع",
  "service.wallet": "خدمات سوقك — المحفظة",
  "service.referrals": "خدمات سوقك — الإحالات",
  "service.auctions": "خدمات سوقك — المزادات",
  "service.quote-requests": "خدمات سوقك — تسعيرة سوقك",
  "category.top": "الفئات — أعلى الصفحة",
  "category.subcategory": "الفئات الفرعية — أعلى الصفحة",
  "category.feed": "الفئات — بين النتائج",
  "search.feed": "البحث — بين النتائج",
  "global.notice": "شريط تنبيه عام",
  "service.detail": "صفحات الخدمات",
  "popup.home": "منبثق — الصفحة الرئيسية",
  "popup.category": "منبثق — الفئات",
  "popup.search": "منبثق — البحث",
  "app.launch": "التطبيق — شاشة البداية",
  "web.session": "الموقع — بداية الجلسة"
};

export const PLATFORM_LABELS = { web: "الموقع", native: "التطبيق", both: "الموقع والتطبيق" };

export const SURFACE_LABELS = {
  home: "الصفحة الرئيسية",
  category: "الفئات",
  search: "البحث",
  service: "صفحات الخدمات",
  global: "عام",
  app: "التطبيق",
  web: "الموقع",
  push: "إشعارات المتصفح"
};

export const CAMPAIGN_TEMPLATE_CATEGORIES = [
  ["update", "تحديث جديد"],
  ["feature", "إطلاق ميزة"],
  ["welcome", "ترحيبية"],
  ["popup", "منبثق"],
  ["banner", "بانر رئيسي"],
  ["category", "بانر فئة"],
  ["feed", "بين النتائج"],
  ["service", "خدمة أو شريك"],
  ["notice", "تنبيه"],
  ["maintenance", "صيانة"],
  ["seasonal", "موسمية"],
  ["fullscreen", "شاشة كاملة"]
];

export const CAMPAIGN_PLACEMENT_DESCRIPTIONS = {
  "home.hero": "موضع بانر الحملة في أعلى الصفحة الرئيسية.",
  "home.services": "موضع حملة ضمن قسم خدمات سوقك.",
  "home.partner": "بطاقة حملة في قسم تعريف شركاء سوقك.",
  "home.feed": "موضع بين بطاقات المنتجات في موجز الصفحة الرئيسية.",
  "service.secure-deal": "موضع حملة الشراء الآمن في صفحة شرح الخدمة.",
  "service.store": "موضع حملة إنشاء متجر في صفحة طلب المتجر.",
  "service.family-production": "موضع حملة صناعات سوقك في صفحة التسجيل.",
  "service.wallet-services": "موضع حملة الخدمات الرقمية في صفحة الكتالوج.",
  "service.verification": "موضع حملة التوثيق في صفحة طلب التوثيق.",
  "service.seller-services": "موضع حملة خدمات البائع في صفحة الاشتراكات.",
  "service.wallet": "موضع حملة المحفظة في صفحة المحفظة.",
  "service.referrals": "موضع حملة الإحالات في صفحة سفراء سوقك.",
  "service.auctions": "موضع حملة المزادات في صفحات المزادات.",
  "service.quote-requests": "موضع حملة تسعيرة سوقك في صفحات طلبات التسعير.",
  "category.top": "موضع أعلى صفحة الفئة قبل نتائج المنتجات.",
  "category.subcategory": "موضع بعد شريط الفئات الفرعية.",
  "category.feed": "موضع بين نتائج المنتجات في صفحة الفئة.",
  "search.feed": "موضع بين نتائج البحث.",
  "global.notice": "شريط تنبيه إداري أعلى محتوى الصفحة.",
  "service.detail": "بطاقة تعريفية ضمن صفحة خدمة.",
  "popup.home": "نافذة حملة منبثقة على الصفحة الرئيسية.",
  "popup.category": "نافذة حملة منبثقة على صفحة الفئة.",
  "popup.search": "نافذة حملة منبثقة على نتائج البحث.",
  "app.launch": "شاشة حملة عند فتح التطبيق.",
  "web.session": "شاشة حملة عند بدء جلسة الموقع.",
  "push.web": "إشعار ويب لمستخدمين وافقوا على الإشعارات التسويقية.",
  "push.native": "إشعار للتطبيق على الأجهزة المسجلة لحسابات وافقت على حملات التطبيق."
};

export function campaignTypeLabel(value) {
  return CAMPAIGN_TYPES.find((item) => item.value === value)?.label || value || "غير محدد";
}

export function campaignStatusLabel(value) {
  return CAMPAIGN_STATUS[value] || value || "غير محدد";
}

export function formatCampaignDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ar-YE", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

export function toLocalDateTime(value, timezone = "Asia/Aden") {
  if (value == null || value === "") return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  try {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      calendar: "iso8601",
      numberingSystem: "latn",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
    const parts = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
    return `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  } catch (error) {
    if (error instanceof RangeError) return "";
    throw error;
  }
}

export function fromLocalDateTime(value, timezone = "Asia/Aden", previousValue) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value || "")) return null;
  if (previousValue && toLocalDateTime(previousValue, timezone) === value) {
    return new Date(previousValue).toISOString();
  }
  const wallTime = Date.parse(`${value}Z`);
  if (!Number.isFinite(wallTime) || new Date(wallTime).toISOString().slice(0, 16) !== value) return null;
  let instant = wallTime;
  // Recalculate the offset if the first estimate crosses a daylight-saving transition.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const localTime = toLocalDateTime(instant, timezone);
    if (!localTime) return null;
    if (localTime === value) return new Date(instant).toISOString();
    instant += wallTime - Date.parse(`${localTime}Z`);
  }
  return null;
}

export function flattenCategories(categories = []) {
  return categories.flatMap((category) => [
    category,
    ...(Array.isArray(category.children) ? flattenCategories(category.children) : [])
  ]);
}

export function campaignActionPermissions(user) {
  const isAdmin = user?.role === "admin";
  const permissions = new Set(user?.permissions || []);
  return {
    read: isAdmin || permissions.has("campaigns_read"),
    write: isAdmin || permissions.has("campaigns_write"),
    publish: isAdmin || permissions.has("campaigns_publish"),
    placements: isAdmin || permissions.has("campaigns_placements")
  };
}

export function statusTone(status) {
  return {
    draft: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
    scheduled: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
    published: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
    paused: "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
    ended: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
    archived: "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300"
  }[status] || "bg-slate-100 text-slate-700";
}

export function createCampaignKey(name = "") {
  const slug = String(name)
    .trim()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return slug || `campaign-${Date.now().toString(36)}`;
}

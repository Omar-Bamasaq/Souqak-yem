export const LEGACY_CAMPAIGN_MIGRATION_VERSION = 1;
export const LEGACY_CAMPAIGN_MIGRATION_SOURCE = "CAM-006 web promotional-content inventory";

const serviceCampaigns = [
  {
    migrationKey: "legacy-service-secure-deal",
    key: "legacy-service-secure-deal",
    name: "تعرّف على الشراء الآمن",
    sourcePaths: ["frontend/src/lib/serviceFeatureBanners.js", "frontend/src/components/ServiceFeatureCarousel.jsx"],
    placements: ["home.services", "service.secure-deal"],
    content: {
      eyebrow: "الشراء الآمن عبر أمانة",
      title: "تعرّف على الشراء الآمن",
      description: "تعرّف على خدمة الوساطة عبر أمانة، وتابع الطلب والشحن من سوقك.",
      detailHeading: "كيف تساعدك خدمة الشراء الآمن؟",
      detailPoints: [
        "سوقك للإعلانات والطلبات ومتابعة الشحن؛ وخدمة الوساطة المرتبطة بالشراء الآمن تحمل هوية أمانة.",
        "راجع آلية تأكيد الاستلام والتعامل مع حالات النزاع.",
        "اقرأ الشروط والتفاصيل قبل بدء صفقة مؤهلة."
      ],
      illustration: "secure-deal"
    },
    cta: { label: "اكتشف الشراء الآمن", url: "/secure-deal-explanation" },
    gradient: { start: "#047857", middle: "#0f766e", end: "#155e75" }
  },
  {
    migrationKey: "legacy-service-store",
    key: "legacy-service-store",
    name: "أنشئ مساحة خاصة لمتجرك",
    sourcePaths: ["frontend/src/lib/serviceFeatureBanners.js", "frontend/src/components/ServiceFeatureCarousel.jsx"],
    placements: ["home.services", "service.store"],
    content: {
      eyebrow: "خدمة من سوقك",
      title: "أنشئ مساحة خاصة لمتجرك",
      description: "قدّم طلب إنشاء متجر، وتعرّف على خيارات الباقات المتاحة.",
      detailHeading: "أنشئ واجهة لمتجرك داخل سوقك",
      detailPoints: [
        "قدّم بيانات المتجر واختر الباقة المتاحة المناسبة.",
        "تخضع طلبات إنشاء المتاجر لمراجعة الإدارة.",
        "تختلف خصائص المتجر وحدوده حسب الباقة المعتمدة."
      ],
      illustration: "store"
    },
    cta: { label: "إنشاء متجر", url: "/seller/store/create" },
    gradient: { start: "#ea580c", middle: "#d97706", end: "#be123c" }
  },
  {
    migrationKey: "legacy-service-family-production",
    key: "legacy-service-family-production",
    name: "منتجاتك المنزلية تستحق الظهور",
    sourcePaths: ["frontend/src/lib/serviceFeatureBanners.js", "frontend/src/components/ServiceFeatureCarousel.jsx"],
    placements: ["home.services", "service.family-production"],
    content: {
      eyebrow: "خدمة من سوقك",
      title: "منتجاتك المنزلية تستحق الظهور",
      description: "سجّل في صناعات سوقك لعرض منتجاتك ضمن مسارها المخصص.",
      detailHeading: "اعرض منتجاتك ضمن صناعات سوقك",
      detailPoints: [
        "قدّم طلب تسجيل نشاطك ومنتجاتك المنزلية.",
        "اختر من الباقات المتاحة عند إكمال خطوات التسجيل.",
        "تتم مراجعة الطلب قبل تفعيل ملف المشروع."
      ],
      illustration: "family-production"
    },
    cta: { label: "انضم إلى صناعات سوقك", url: "/family-production/register" },
    gradient: { start: "#a21caf", middle: "#7e22ce", end: "#3730a3" }
  },
  {
    migrationKey: "legacy-service-wallet-services",
    key: "legacy-service-wallet-services",
    name: "الخدمات الرقمية وتمام باي",
    sourcePaths: ["frontend/src/lib/serviceFeatureBanners.js", "frontend/src/components/ServiceFeatureCarousel.jsx"],
    placements: ["home.services", "service.wallet-services"],
    content: {
      eyebrow: "شريك مستقل: تمام باي",
      title: "الخدمات الرقمية وتمام باي",
      description: "تمام باي شريك مستقل لخدمات الدفع الإلكتروني؛ طلبات هذا الكتالوج لا تزال تستخدم طريقة الدفع الموضحة بكل طلب.",
      detailHeading: "تمام باي — شريك سوقك لخدمات الدفع الإلكتروني",
      detailPoints: [
        "تمام باي شريك مستقل لخدمات الدفع الإلكتروني في سوقك.",
        "الدفع عبر تمام باي غير مفعّل في مسارات الكتالوج الحالية؛ اتبع الطريقة الموضحة في كل طلب.",
        "تصفّح الخدمات والأسعار وأرسل طلبك لمراجعته وتنفيذه."
      ],
      illustration: "wallet-services"
    },
    cta: { label: "تصفّح الخدمات", url: "/wallet-services" },
    gradient: { start: "#0e7490", middle: "#0369a1", end: "#1e40af" }
  },
  {
    migrationKey: "legacy-service-verification",
    key: "legacy-service-verification",
    name: "وثّق حسابك في سوقك",
    sourcePaths: ["frontend/src/lib/serviceFeatureBanners.js", "frontend/src/components/ServiceFeatureCarousel.jsx"],
    placements: ["home.services", "service.verification"],
    content: {
      eyebrow: "خدمة من سوقك",
      title: "وثّق حسابك في سوقك",
      description: "أرسل طلب التوثيق واتبع خطوات تقديم بياناتك.",
      detailHeading: "أرسل طلب توثيق حسابك",
      detailPoints: [
        "أكمل بيانات الهوية المطلوبة وارفع المستندات الداعمة.",
        "تتم مراجعة الطلب من الإدارة قبل تحديث حالة الحساب.",
        "التوثيق مجاني وفق نموذج الطلب الحالي."
      ],
      illustration: "verification"
    },
    cta: { label: "طلب التوثيق", url: "/seller/verification" },
    gradient: { start: "#334155", middle: "#1e40af", end: "#312e81" }
  },
  {
    migrationKey: "legacy-service-seller-services",
    key: "legacy-service-seller-services",
    name: "خدمات البائع في سوقك",
    sourcePaths: ["frontend/src/lib/serviceFeatureBanners.js", "frontend/src/components/ServiceFeatureCarousel.jsx"],
    placements: ["home.services", "service.seller-services"],
    content: {
      eyebrow: "خدمة من سوقك",
      title: "خدمات البائع في سوقك",
      description: "أدوات وخدمات تساعدك على إدارة متجرك وتنمية أعمالك.",
      detailHeading: "اكتشف أدوات إدارة نشاطك",
      detailPoints: [
        "تابع طلباتك وخدمات البائع من لوحة واحدة.",
        "أنشئ متجرًا أو سجّل في صناعات سوقك.",
        "انتقل إلى الخدمة التي تحتاجها لمعرفة تفاصيلها وخياراتها."
      ],
      illustration: "seller-services"
    },
    cta: { label: "تصفّح الخدمات", url: "/seller/subscriptions" },
    gradient: { start: "#0369a1", middle: "#1d4ed8", end: "#3730a3" }
  },
  {
    migrationKey: "legacy-service-wallet",
    key: "legacy-service-wallet",
    name: "تابع محفظتك ومعاملاتك",
    sourcePaths: ["frontend/src/lib/serviceFeatureBanners.js", "frontend/src/components/ServiceFeatureCarousel.jsx"],
    placements: ["home.services", "service.wallet"],
    content: {
      eyebrow: "خدمة من سوقك",
      title: "تابع محفظتك ومعاملاتك",
      description: "راجع الأرصدة والحركات وطلبات السحب من محفظتك.",
      detailHeading: "إدارة رصيدك من صفحة المحفظة",
      detailPoints: [
        "راجع الأرصدة المتاحة حسب العملة.",
        "تابع سجل المعاملات وحالة طلباتك.",
        "قدّم طلب سحب وفق الحدود والبيانات المطلوبة."
      ],
      illustration: "wallet"
    },
    cta: { label: "عرض المحفظة", url: "/wallet" },
    gradient: { start: "#047857", middle: "#15803d", end: "#115e59" }
  },
  {
    migrationKey: "legacy-service-referrals",
    key: "legacy-service-referrals",
    name: "شارك سوقك واكسب من الإحالات",
    sourcePaths: ["frontend/src/lib/serviceFeatureBanners.js", "frontend/src/components/ServiceFeatureCarousel.jsx"],
    placements: ["home.services", "service.referrals"],
    content: {
      eyebrow: "خدمة من سوقك",
      title: "شارك سوقك واكسب من الإحالات",
      description: "تابع رابط الإحالة ونشاط الدعوات والعمولات من لوحة الإحالات.",
      detailHeading: "تابع إحالاتك من لوحة واحدة",
      detailPoints: [
        "اعثر على رابط الإحالة الخاص بك وشاركه.",
        "تابع الزيارات والعلاقات الإحالية المسجلة لحسابك.",
        "راجع العمولات المرتبطة بالإحالات وحالتها."
      ],
      illustration: "referrals"
    },
    cta: { label: "عرض الإحالات", url: "/referrals" },
    gradient: { start: "#6d28d9", middle: "#7e22ce", end: "#86198f" }
  },
  {
    migrationKey: "legacy-service-auctions",
    key: "legacy-service-auctions",
    name: "شارك في مزادات سوقك",
    sourcePaths: ["frontend/src/lib/serviceFeatureBanners.js", "frontend/src/components/ServiceFeatureCarousel.jsx"],
    placements: ["home.services", "service.auctions"],
    content: {
      eyebrow: "خدمة من سوقك",
      title: "شارك في مزادات سوقك",
      description: "استعرض المزادات المعتمدة، أو أنشئ مزادًا وتابع عروضك.",
      detailHeading: "اكتشف المزادات وتابعها",
      detailPoints: [
        "تصفّح المزادات المعتمدة وتفاصيلها.",
        "شارك بعروضك على المزادات المتاحة.",
        "أنشئ مزادًا أو تابع حالة مزاداتك من حسابك."
      ],
      illustration: "auctions"
    },
    cta: { label: "استعرض المزادات", url: "/auctions" },
    gradient: { start: "#d97706", middle: "#ea580c", end: "#b91c1c" }
  },
  {
    migrationKey: "legacy-service-quote-requests",
    key: "legacy-service-quote-requests",
    name: "تسعيرة سوقك للتجار والموردين",
    sourcePaths: ["frontend/src/lib/serviceFeatureBanners.js", "frontend/src/components/ServiceFeatureCarousel.jsx"],
    placements: ["home.services", "service.quote-requests"],
    content: {
      eyebrow: "خدمة من سوقك",
      title: "تسعيرة سوقك للتجار والموردين",
      description: "اطلب أسعار السلع أو قدّم عروضك كمورد، وتواصل مباشرة لإتمام الاتفاق.",
      detailHeading: "اربط المشترين بالتجار والموردين",
      detailPoints: [
        "أنشئ طلبًا يوضح السلعة والكمية والموقع والمواصفات.",
        "قدّم عرضك بسعرك والكمية المتاحة وتكلفة التوصيل.",
        "قارن العروض واختر الأنسب وتواصل مباشرة."
      ],
      illustration: "quote-requests"
    },
    cta: { label: "استعرض طلبات التسعير", url: "/quote-requests" },
    gradient: { start: "#4338ca", middle: "#1d4ed8", end: "#155e75" }
  }
];

export const LEGACY_CAMPAIGN_CATALOG = Object.freeze([
  ...serviceCampaigns,
  {
    migrationKey: "legacy-home-partners",
    key: "legacy-home-partners",
    name: "تعرّف على شركائنا",
    sourcePaths: ["frontend/src/pages/Home.jsx", "frontend/public/Amana-Logo.svg", "frontend/public/tmam-full-logo.png"],
    placements: ["home.partner"],
    content: {
      eyebrow: "",
      title: "تعرّف على شركائنا",
      description: "أمانة للوساطة، وتمام باي لخدمات الدفع الإلكتروني.",
      illustration: null
    },
    cta: { label: "عرض الشركاء", url: "/partners" },
    design: { layout: "partner", backgroundColor: "#ffffff", textColor: "#0f172a", accentColor: "#2563eb" },
    mediaAsset: {
      key: "partner-logos",
      name: "شعارا أمانة وتمام باي",
      description: "الصورة المركبة من شعاري الشريكين الموجودين في سوقك.",
      altText: "شعار أمانة وشعار تمام باي",
      sourcePaths: ["frontend/public/Amana-Logo.svg", "frontend/public/tmam-full-logo.png"]
    }
  },
  {
    migrationKey: "legacy-home-referrals-feed",
    key: "legacy-home-referrals-feed",
    name: "كن سفيرًا لسوقك واربح من دعواتك",
    sourcePaths: ["frontend/src/pages/Home.jsx"],
    placements: ["home.feed"],
    content: {
      title: "كن سفيرًا لسوقك واربح من دعواتك",
      description: "شارك رابطك الخاص واحصل على 10% من العمولات والرسوم المؤهلة."
    },
    cta: { label: "اكتشف سفراء سوقك", url: "/referrals" },
    design: { layout: "standard", backgroundColor: "#059669", textColor: "#ffffff", accentColor: "#047857" },
    type: "feed",
    priority: 200
  },
  {
    migrationKey: "legacy-home-secure-deal-feed",
    key: "legacy-home-secure-deal-feed",
    name: "وجدت منتجًا خارج سوقك؟ اشتره بأمان",
    sourcePaths: ["frontend/src/pages/Home.jsx"],
    placements: ["home.feed"],
    content: {
      title: "وجدت منتجًا خارج سوقك؟ اشتره بأمان",
      description: "اطلب من البائع إضافته إلى سوقك وأكمل الصفقة مع حماية الشراء الآمن."
    },
    cta: { label: "تعرّف على الشراء الآمن", url: "/secure-deal-explanation" },
    design: { layout: "standard", backgroundColor: "#2563eb", textColor: "#ffffff", accentColor: "#1d4ed8" },
    type: "feed",
    priority: 100
  }
]);

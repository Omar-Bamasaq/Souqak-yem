export const SYSTEM_CAMPAIGN_TEMPLATES = Object.freeze([
  {
    key: "system-feature-update",
    name: "إعلان تحديث جديد",
    description: "أخبر المستخدمين بتحديث مهم بطريقة مختصرة وواضحة.",
    type: "banner",
    category: "update",
    snapshot: {
      content: { title: "تحديث جديد في سوقك", description: "اكتشف التحديثات الجديدة التي تجعل تجربتك أسرع وأسهل.", icon: "✨" },
      design: { theme: "adaptive", layout: "hero", backgroundColor: "#0f172a", textColor: "#ffffff", accentColor: "#38bdf8" },
      cta: { label: "اكتشف التحديث", url: "/", kind: "internal" },
      links: [], placements: ["home.hero"], targeting: { audience: "all", categoryIds: [], platforms: ["web", "native"] },
      frequency: { mode: "always" }, schedule: { mode: "campaign_window" }
    }
  },
  {
    key: "system-feature-launch",
    name: "إطلاق ميزة",
    description: "قالب إطلاق ميزة مع تركيز على الفائدة الرئيسية.",
    type: "feature_launch",
    category: "feature",
    snapshot: {
      content: { title: "ميزة جديدة صُممت من أجلك", description: "جرّب الآن طريقة أكثر سهولة لإنجاز مهامك.", icon: "🚀" },
      design: { theme: "dark", layout: "modal", backgroundColor: "#111827", textColor: "#ffffff", accentColor: "#8b5cf6" },
      cta: { label: "جرّب الميزة", url: "/", kind: "internal" },
      links: [], placements: ["app.launch"], targeting: { audience: "all", categoryIds: [], platforms: ["native"] },
      frequency: { mode: "always" }, schedule: { mode: "campaign_window" }
    }
  },
  {
    key: "system-welcome",
    name: "حملة ترحيبية",
    description: "ترحيب موجّه للمستخدمين الجدد أو الزوار.",
    type: "welcome",
    category: "welcome",
    snapshot: {
      content: { title: "أهلًا بك في سوقك", description: "ابدأ بتصفح الخدمات والمنتجات المتاحة في يمنك.", icon: "👋" },
      design: { theme: "adaptive", layout: "hero", backgroundColor: "#1d4ed8", textColor: "#ffffff", accentColor: "#fbbf24" },
      cta: { label: "ابدأ التصفح", url: "/", kind: "internal" },
      links: [], placements: ["web.session"], targeting: { audience: "guest", categoryIds: [], platforms: ["web"] },
      frequency: { mode: "always" }, schedule: { mode: "campaign_window" }
    }
  },
  {
    key: "system-popup",
    name: "إعلان منبثق",
    description: "دعوة قصيرة قابلة للإغلاق لمساحة منبثقة محددة.",
    type: "popup",
    category: "popup",
    snapshot: {
      content: { title: "اكتشف فرصة جديدة", description: "تفاصيل مختصرة تشجع المستخدم على اتخاذ الإجراء.", icon: "🎯" },
      design: { theme: "light", layout: "modal", backgroundColor: "#ffffff", textColor: "#0f172a", accentColor: "#2563eb" },
      cta: { label: "عرض التفاصيل", url: "/", kind: "internal" },
      links: [], placements: ["popup.home"], targeting: { audience: "all", categoryIds: [], platforms: ["web", "native"] },
      frequency: { mode: "always" }, schedule: { mode: "campaign_window" }
    }
  },
  {
    key: "system-home-banner",
    name: "بانر رئيسي",
    description: "بانر واسع للصفحة الرئيسية.",
    type: "banner",
    category: "banner",
    snapshot: {
      content: { title: "كل ما تبحث عنه في سوقك", description: "تصفح المنتجات والخدمات من مكان واحد.", icon: "🏠" },
      design: { theme: "adaptive", layout: "hero", backgroundColor: "#1e3a8a", textColor: "#ffffff", accentColor: "#60a5fa" },
      cta: { label: "تصفّح الآن", url: "/", kind: "internal" },
      links: [], placements: ["home.hero"], targeting: { audience: "all", categoryIds: [], platforms: ["web", "native"] },
      frequency: { mode: "always" }, schedule: { mode: "campaign_window" }
    }
  },
  {
    key: "system-category-banner",
    name: "بانر مثبت داخل فئة",
    description: "محتوى مرتبط بفئة محددة.",
    type: "banner",
    category: "category",
    snapshot: {
      content: { title: "اختيارات مميزة داخل الفئة", description: "اكتشف المنتجات والخدمات ذات الصلة بهذه الفئة.", icon: "🏷️" },
      design: { theme: "light", layout: "standard", backgroundColor: "#f8fafc", textColor: "#0f172a", accentColor: "#0ea5e9" },
      cta: { label: "عرض الاختيارات", url: "/", kind: "internal" },
      links: [], placements: ["category.top"], targeting: { audience: "all", categoryIds: [], platforms: ["web", "native"] },
      frequency: { mode: "always" }, schedule: { mode: "campaign_window" }
    }
  },
  {
    key: "system-feed",
    name: "إعلان بين النتائج",
    description: "بطاقة مدمجة بين نتائج التصفح أو البحث.",
    type: "feed",
    category: "feed",
    snapshot: {
      content: { title: "هل وجدْت ما تبحث عنه؟", description: "اكتشف خيارات إضافية قد تناسب احتياجك.", icon: "🔎" },
      design: { theme: "adaptive", layout: "standard", backgroundColor: "#ffffff", textColor: "#0f172a", accentColor: "#2563eb" },
      cta: { label: "عرض الخيارات", url: "/", kind: "internal" },
      links: [], placements: ["search.feed"], targeting: { audience: "all", categoryIds: [], platforms: ["web", "native"] },
      frequency: { mode: "always" }, schedule: { mode: "campaign_window" }
    }
  },
  {
    key: "system-service-card",
    name: "بطاقة خدمة أو شريك",
    description: "بطاقة ترويجية لخدمة أو شريك مستقل.",
    type: "service_card",
    category: "service",
    snapshot: {
      content: { title: "خدمة تساعدك على النمو", description: "تعرّف على الخدمة ودورها من دون تغيير في مساراتها الحالية.", icon: "🤝" },
      design: { theme: "adaptive", layout: "card", backgroundColor: "#eff6ff", textColor: "#1e3a8a", accentColor: "#2563eb" },
      cta: { label: "تعرّف على الخدمة", url: "/", kind: "internal" },
      links: [], placements: ["home.services"], targeting: { audience: "all", categoryIds: [], platforms: ["web", "native"] },
      frequency: { mode: "always" }, schedule: { mode: "campaign_window" }
    }
  },
  {
    key: "system-notice",
    name: "شريط تنبيه",
    description: "تنبيه قصير وعام قابل للإغلاق.",
    type: "notice",
    category: "notice",
    snapshot: {
      content: { title: "تنبيه مهم", description: "معلومة مختصرة يحتاج المستخدم معرفتها.", icon: "ℹ️" },
      design: { theme: "adaptive", layout: "notice", backgroundColor: "#fff7ed", textColor: "#7c2d12", accentColor: "#f97316" },
      cta: { label: "المزيد", url: "/", kind: "internal" },
      links: [], placements: ["global.notice"], targeting: { audience: "all", categoryIds: [], platforms: ["web", "native"] },
      frequency: { mode: "always" }, schedule: { mode: "campaign_window" }
    }
  },
  {
    key: "system-maintenance",
    name: "إعلان صيانة",
    description: "إشعار واضح بموعد صيانة أو انقطاع مؤقت.",
    type: "notice",
    category: "maintenance",
    snapshot: {
      content: { title: "صيانة مجدولة", description: "قد تتوقف بعض الخدمات مؤقتًا خلال النافذة المحددة.", icon: "🛠️" },
      design: { theme: "light", layout: "notice", backgroundColor: "#f8fafc", textColor: "#334155", accentColor: "#f59e0b" },
      cta: { label: "تفاصيل الصيانة", url: "/", kind: "internal" },
      links: [], placements: ["global.notice"], targeting: { audience: "all", categoryIds: [], platforms: ["web", "native"] },
      frequency: { mode: "always" }, schedule: { mode: "campaign_window" }
    }
  },
  {
    key: "system-seasonal",
    name: "حملة موسمية",
    description: "قالب موسمي قابل لتعديل النصوص والتواريخ.",
    type: "seasonal",
    category: "seasonal",
    snapshot: {
      content: { title: "موسم مميز من سوقك", description: "اكتشف العروض والمحتوى الخاص بهذه المناسبة.", icon: "🎉" },
      design: { theme: "adaptive", layout: "hero", backgroundColor: "#312e81", textColor: "#ffffff", accentColor: "#facc15" },
      cta: { label: "اكتشف الموسم", url: "/", kind: "internal" },
      links: [], placements: ["home.hero"], targeting: { audience: "all", categoryIds: [], platforms: ["web", "native"] },
      frequency: { mode: "always" }, schedule: { mode: "campaign_window" }
    }
  },
  {
    key: "system-fullscreen",
    name: "شاشة كاملة",
    description: "مقدمة قابلة للتخطي لحدث أو إطلاق مهم.",
    type: "fullscreen",
    category: "fullscreen",
    snapshot: {
      content: { title: "حدث مهم من سوقك", description: "تعرف على الجديد قبل متابعة استخدام المنصة.", icon: "✨" },
      design: { theme: "dark", layout: "modal", backgroundColor: "#020617", textColor: "#ffffff", accentColor: "#22d3ee" },
      cta: { label: "متابعة", url: "/", kind: "internal" },
      links: [], placements: ["web.session"], targeting: { audience: "all", categoryIds: [], platforms: ["web"] },
      frequency: { mode: "always" }, schedule: { mode: "campaign_window" }
    }
  }
]);

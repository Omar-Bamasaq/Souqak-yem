import React, { useMemo } from "react";
import CampaignTypeIcon from "./CampaignTypeIcon.jsx";
import {
  CAMPAIGN_PLACEMENT_DESCRIPTIONS,
  PLACEMENT_NAMES,
  SURFACE_LABELS,
  campaignTypeLabel
} from "../lib/adminCampaigns.js";

const PAGE_LAYOUTS = {
  home: {
    web: [
      { kind: "section", label: "البانر الرئيسي وعبارة الترحيب والبحث" },
      { kind: "placement", key: "home.hero" },
      { kind: "placement", key: "popup.home" },
      { kind: "section", label: "شرائح الخدمات الترويجية" },
      { kind: "placement", key: "home.services" },
      { kind: "section", label: "المزادات وتقييم المنصة" },
      { kind: "placement", key: "home.partner" },
      { kind: "section", label: "بطاقات الثقة" },
      { kind: "section", label: "تصفح الفئات" },
      { kind: "section", label: "المتاجر الموثقة والعناصر التي شوهدت مؤخرًا" },
      { kind: "section", label: "الفئات الرئيسية وأحدث الإعلانات" },
      { kind: "placement", key: "home.feed" },
      { kind: "paid", label: "موضع الإعلان الممول بعد النتيجة الرابعة" },
      { kind: "paid", label: "موضع الإعلان الممول بين النتائج" }
    ],
    native: [
      { kind: "section", label: "شريط التطبيق والبحث والتنقل" },
      { kind: "section", label: "عروض الخدمات والمزادات المنتهية قريبًا" },
      { kind: "placement", key: "home.hero" },
      { kind: "section", label: "بطاقات الثقة والشركاء" },
      { kind: "placement", key: "home.partner" },
      { kind: "section", label: "تصفح الفئات" },
      { kind: "section", label: "خدمات سوقك" },
      { kind: "placement", key: "home.services" },
      { kind: "section", label: "المتاجر الموثقة" },
      { kind: "section", label: "عنوان أحدث الإعلانات وموجز المنتجات" },
      { kind: "placement", key: "home.feed" },
      { kind: "paid", label: "موضع الإعلان الممول بعد النتيجة الرابعة" },
      { kind: "section", label: "بعد النتيجة 10: بطاقة إحالة المستخدمين" },
      { kind: "paid", label: "موضع الإعلان الممول بين النتائج بعد النتيجة 12" },
      { kind: "section", label: "بعد النتيجة 20: بطاقة الشراء الآمن" }
    ]
  },
  category: {
    web: [
      { kind: "section", label: "رأس صفحة الفئة ومعلوماتها" },
      { kind: "placement", key: "category.top" },
      { kind: "placement", key: "popup.category" },
      { kind: "section", label: "الفئات الفرعية" },
      { kind: "placement", key: "category.subcategory" },
      { kind: "section", label: "عوامل التصفية السريعة" },
      { kind: "section", label: "عنوان قائمة المنتجات" },
      { kind: "section", label: "نتائج المنتجات" },
      { kind: "paid", label: "موضع الإعلان الممول بعد النتيجة الرابعة" },
      { kind: "placement", key: "category.feed" }
    ],
    native: [
      { kind: "section", label: "شاشة الفئات: العنوان وقائمة الفئات" },
      { kind: "section", label: "عند اختيار فئة: عنوان نتائجها" },
      { kind: "placement", key: "category.top" },
      { kind: "placement", key: "category.subcategory" },
      { kind: "section", label: "موجز نتائج المنتجات" },
      { kind: "paid", label: "موضع الإعلان الممول بعد النتيجة الرابعة" },
      { kind: "placement", key: "category.feed" }
    ]
  },
  search: {
    web: [
      { kind: "section", label: "عنوان النتائج وشريط البحث وعدد النتائج" },
      { kind: "placement", key: "popup.search" },
      { kind: "section", label: "أنواع النتائج والفلاتر" },
      { kind: "section", label: "قائمة نتائج البحث" },
      { kind: "paid", label: "موضع الإعلان الممول بعد النتيجة الرابعة" },
      { kind: "paid", label: "موضع الإعلان الممول بعد النتيجة الثامنة" },
      { kind: "placement", key: "search.feed" }
    ],
    native: [
      { kind: "section", label: "شاشة البحث: العنوان وحقل العبارة وزر البحث" },
      { kind: "placement", key: "popup.search" },
      { kind: "section", label: "بعد البحث: عنوان النتائج وقائمة الإعلانات" },
      { kind: "placement", key: "search.feed" },
      { kind: "section", label: "لا يوجد موضع إعلان مدفوع في نتائج البحث بالتطبيق حاليًا." }
    ]
  },
  service: {
    web: [
      { kind: "section", label: "عنوان صفحة الخدمة ووصفها" },
      { kind: "placement", key: "service.detail" },
      { kind: "placement", key: "service.secure-deal" },
      { kind: "placement", key: "service.store" },
      { kind: "placement", key: "service.family-production" },
      { kind: "placement", key: "service.wallet-services" },
      { kind: "placement", key: "service.verification" },
      { kind: "placement", key: "service.seller-services" },
      { kind: "placement", key: "service.wallet" },
      { kind: "placement", key: "service.referrals" },
      { kind: "placement", key: "service.auctions" },
      { kind: "placement", key: "service.quote-requests" },
      { kind: "section", label: "التفاصيل والإجراءات" }
    ],
    native: [
      { kind: "section", label: "عنوان الخدمة" },
      { kind: "placement", key: "service.detail" },
      { kind: "section", label: "تفاصيل الخدمة والإجراءات" }
    ]
  },
  global: {
    web: [{ kind: "placement", key: "global.notice" }, { kind: "section", label: "محتوى الصفحة الحالية" }],
    native: [{ kind: "placement", key: "global.notice" }, { kind: "section", label: "محتوى الشاشة الحالية" }]
  },
  app: {
    native: [
      { kind: "section", label: "شعار التطبيق وحالة التحميل" },
      { kind: "placement", key: "app.launch" },
      { kind: "section", label: "الصفحة الرئيسية ومحتواها" }
    ]
  },
  push: { web: [{ kind: "placement", key: "push.web" }], native: [{ kind: "placement", key: "push.native" }] },
  web: {
    web: [
      { kind: "section", label: "بداية جلسة الموقع" },
      { kind: "placement", key: "web.session" },
      { kind: "section", label: "الصفحة الحالية" }
    ]
  }
};

function platformLabel(client) {
  if (client === "both") return "الموقع والتطبيق";
  return client === "native" ? "التطبيق" : "الموقع";
}

export default function CampaignVisualMap({
  placements = [],
  selected = [],
  onSelect,
  page = "home",
  platform = "web",
  campaigns = [],
  campaignType,
  inspectOnly = false
}) {
  const placementByKey = useMemo(
    () => new Map(placements.map((placement) => [placement.key, placement])),
    [placements]
  );
  const layout = PAGE_LAYOUTS[page]?.[platform] || [];
  const pageLabel = SURFACE_LABELS[page] || page;

  return (
    <section className="min-w-0 rounded-3xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-950">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-black text-blue-600">تمثيل ترتيب الصفحة</p>
          <h3 className="mt-1 text-lg font-black text-slate-900 dark:text-white">{pageLabel}</h3>
        </div>
        <span className="rounded-full bg-white px-3 py-1 text-[10px] font-black text-slate-500 shadow-sm dark:bg-slate-900">{platform === "web" ? "الموقع" : "التطبيق"}</span>
      </div>

      <div className={`relative space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-inner dark:border-slate-700 dark:bg-slate-900 ${platform === "native" ? "mx-auto max-w-sm" : ""}`}>
        {layout.length === 0 && <p className="p-3 text-sm text-slate-500">لا توجد مساحة لهذه الصفحة على المنصة المحددة.</p>}
        {layout.map((item, index) => {
          if (item.kind === "section") {
            return (
              <div key={`${item.label}-${index}`} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-3 dark:border-slate-800 dark:bg-slate-800">
                <span className="block text-[10px] font-black text-slate-400">قسم فعلي في الصفحة</span>
                <span className="mt-1 block text-sm font-bold text-slate-700 dark:text-slate-200">{item.label}</span>
              </div>
            );
          }

          if (item.kind === "paid") {
            return (
              <div key={`${item.label}-${index}`} className="rounded-xl border border-dashed border-amber-400 bg-amber-50 px-3 py-3 dark:border-amber-700 dark:bg-amber-950/30">
                <span className="block text-[10px] font-black text-amber-800 dark:text-amber-200">مساحة محجوزة للإعلانات المدفوعة</span>
                <span className="mt-1 block text-xs font-bold text-amber-700 dark:text-amber-300">{item.label}</span>
                <span className="mt-1 block text-[10px] text-amber-700 dark:text-amber-300">خارج سجل الحملات الإدارية وغير قابلة للاختيار هنا.</span>
              </div>
            );
          }

          const placement = placementByKey.get(item.key);
          if (!placement) {
            return (
              <div key={item.key} className="rounded-xl border border-dashed border-slate-300 bg-slate-100 px-3 py-3 text-xs font-bold text-slate-500 dark:border-slate-700 dark:bg-slate-800">
                {PLACEMENT_NAMES[item.key] || item.key}: غير مسجلة في سجل الحملات الإدارية.
              </div>
            );
          }
          const matchesPlatform = placement.client === "both" || placement.client === platform;
          const matchesCampaignType = !campaignType || placement.allowedTypes.includes(campaignType);
          const available = Boolean(placement.enabled && matchesPlatform && matchesCampaignType);
          const active = selected.includes(placement.key);
          const canToggle = inspectOnly || available || active;
          const linked = campaigns.filter((campaign) => campaign.revisionSummary?.placements?.includes(placement.key));
          const disabledReason = !placement.enabled
            ? "المساحة متوقفة إداريًا"
            : !matchesPlatform
              ? "غير متاحة لهذه المنصة"
              : "غير متاحة لنوع الحملة الحالي";

          return (
            <button
              key={placement.key}
              type="button"
              disabled={!canToggle}
              onClick={() => onSelect?.(placement.key)}
              aria-pressed={active}
              className={`relative flex min-h-20 w-full items-center gap-3 rounded-2xl border p-3 text-right transition disabled:cursor-not-allowed disabled:opacity-70 ${active ? "border-blue-500 bg-blue-50 shadow-md dark:bg-blue-950" : available ? "border-slate-200 bg-white hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800" : "border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-800"}`}
            >
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${active ? "bg-blue-600 text-white" : "bg-blue-50 text-blue-700 dark:bg-slate-900 dark:text-blue-300"}`}>
                <CampaignTypeIcon type={placement.allowedTypes[0]} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-black text-slate-900 dark:text-white">{PLACEMENT_NAMES[placement.key] || placement.key}</span>
                <span className="mt-1 block text-xs font-bold text-slate-600 dark:text-slate-300">{CAMPAIGN_PLACEMENT_DESCRIPTIONS[placement.key] || "مساحة إدارية مسجلة."}</span>
                <span className="mt-1 block text-[10px] font-bold text-slate-500">
                  {placement.allowedTypes.map(campaignTypeLabel).join("، ")} · {platformLabel(placement.client)} · حد أقصى {placement.maxPerPage}
                </span>
                {linked.length > 0 && <span className="mt-1 block text-[10px] font-black text-emerald-700">{linked.length} حملة مرتبطة</span>}
                <span className={`mt-1 block text-[10px] font-black ${available ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}`}>
                  {available ? "متاحة للاختيار" : disabledReason}
                </span>
              </span>
              <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full ${available ? "bg-emerald-500" : "bg-slate-400"}`} />
            </button>
          );
        })}
      </div>

      <p className="mt-3 text-[10px] font-bold leading-5 text-slate-500">
        المخطط تقريبي وفق مصادر الصفحات المتاحة. توضح تفاصيل كل مساحة حالة ربطها. المساحات المدفوعة محجوزة لإعلانات المستخدمين.
      </p>
    </section>
  );
}

import React, { useMemo } from "react";
import CampaignTypeIcon from "./CampaignTypeIcon.jsx";
import { PLACEMENT_NAMES, SURFACE_LABELS } from "../lib/adminCampaigns.js";

const PAGE_SURFACES = {
  home: ["home.hero", "home.services", "home.partner", "home.feed"],
  category: ["category.top", "category.subcategory", "category.feed"],
  search: ["search.feed", "popup.search"],
  service: ["service.detail"],
  global: ["global.notice"],
  app: ["app.launch"],
  web: ["web.session"]
};

export default function CampaignVisualMap({
  placements = [],
  selected = [],
  onSelect,
  page = "home",
  platform = "web",
  campaigns = []
}) {
  const visible = useMemo(
    () => placements.filter((placement) =>
      placement.enabled
      && (placement.client === "both" || placement.client === platform)
      && (PAGE_SURFACES[page] || []).includes(placement.key)
    ),
    [placements, page, platform]
  );

  const pageLabel = SURFACE_LABELS[page] || page;
  return (
    <section className="min-w-0 rounded-3xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-950">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-black text-blue-600">خريطة المساحات التمثيلية</p>
          <h3 className="mt-1 text-lg font-black text-slate-900 dark:text-white">{pageLabel}</h3>
        </div>
        <span className="rounded-full bg-white px-3 py-1 text-[10px] font-black text-slate-500 shadow-sm dark:bg-slate-900">{platform === "web" ? "الموقع" : "التطبيق"}</span>
      </div>
      <div className={`relative min-h-96 overflow-hidden rounded-3xl border border-slate-200 bg-white p-4 shadow-inner dark:border-slate-700 dark:bg-slate-900 ${platform === "native" ? "mx-auto max-w-sm" : ""}`}>
        <div className="h-10 rounded-xl bg-slate-900/90 dark:bg-slate-700" />
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[1, 2, 3].map((item) => <div key={item} className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800" />)}
        </div>
        <div className="mt-4 space-y-3">
          {visible.map((placement) => {
            const active = selected.includes(placement.key);
            const linked = campaigns.filter((campaign) =>
              campaign.revisionSummary?.placements?.includes(placement.key)
            );
            return (
              <button
                key={placement.key}
                type="button"
                onClick={() => onSelect?.(placement.key)}
                className={`relative flex min-h-16 w-full items-center gap-3 rounded-2xl border p-3 text-right transition ${active ? "border-blue-500 bg-blue-50 shadow-md dark:bg-blue-950" : "border-slate-200 bg-slate-50 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800"}`}
              >
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${active ? "bg-blue-600 text-white" : "bg-white text-blue-700 dark:bg-slate-900 dark:text-blue-300"}`}>
                  <CampaignTypeIcon type={placement.allowedTypes[0]} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-black text-slate-900 dark:text-white">{PLACEMENT_NAMES[placement.key] || placement.key}</span>
                  <span className="mt-1 block text-[10px] font-bold text-slate-500">{placement.allowedTypes.join("، ")} · حد {placement.maxPerPage}</span>
                  {linked.length > 0 && <span className="mt-1 block text-[10px] font-black text-emerald-700">{linked.length} حملة مرتبطة</span>}
                </span>
                <span className={`h-3 w-3 shrink-0 rounded-full ${placement.enabled ? "bg-emerald-500" : "bg-slate-300"}`} />
              </button>
            );
          })}
        </div>
        {visible.length === 0 && <p className="p-8 text-center text-sm font-bold text-slate-400">لا توجد مساحات مفعلة لهذه الصفحة والمنصة.</p>}
      </div>
      <p className="mt-3 text-[10px] font-bold leading-5 text-slate-400">الخريطة تمثيلية للتخطيط وتستند إلى سجل المساحات الفعلي؛ لا تعرض مساحات الإعلانات المدفوعة.</p>
    </section>
  );
}

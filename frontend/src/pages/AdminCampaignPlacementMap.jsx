import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { useAuth } from "../store/AuthContext.jsx";
import CampaignVisualMap from "../components/CampaignVisualMap.jsx";
import {
  CAMPAIGN_PLACEMENT_DESCRIPTIONS,
  PLACEMENT_NAMES,
  campaignActionPermissions,
  campaignTypeLabel
} from "../lib/adminCampaigns.js";

const PAGE_OPTIONS = [
  { value: "home", label: "الصفحة الرئيسية" },
  { value: "category", label: "الفئات" },
  { value: "search", label: "البحث" },
  { value: "service", label: "صفحات الخدمات" },
  { value: "global", label: "عام" },
  { value: "app", label: "التطبيق" },
  { value: "web", label: "بداية جلسة الموقع" },
  { value: "push", label: "إشعارات المتصفح" }
];

export default function AdminCampaignPlacementMap() {
  const api = useApi();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { read: canReadCampaigns, write: canWriteCampaigns } = campaignActionPermissions(user);
  const details = useRef(null);
  const [placements, setPlacements] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [page, setPage] = useState("home");
  const [platform, setPlatform] = useState("web");
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [placementResponse, campaignResponse] = await Promise.all([
          api.get("/admin/campaigns/placements"),
          canReadCampaigns
            ? api.get("/admin/campaigns", { params: { limit: 100, sort: "updatedAt" } })
            : Promise.resolve({ data: { items: [] } })
        ]);
        if (!mounted) return;
        setPlacements(placementResponse.data || []);
        setCampaigns(campaignResponse.data.items || []);
      } catch (requestError) {
        if (mounted) setError(requestError.response?.data?.error || "تعذر تحميل خريطة المساحات.");
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [api, canReadCampaigns]);

  const activePlacement = useMemo(
    () => placements.find((placement) => placement.key === selected) || null,
    [placements, selected]
  );

  useEffect(() => {
    if (selected && window.matchMedia("(max-width: 1279px)").matches) details.current?.scrollIntoView({ block: "start" });
  }, [selected]);

  if (loading) return <div className="p-12 text-center text-sm font-bold text-slate-400">جاري تحميل خريطة المساحات...</div>;

  return (
    <div className="space-y-5">
      <div>
        <Link to="/admin/campaigns" className="text-xs font-black text-blue-600">← العودة إلى حملات سوقك</Link>
        <h1 className="mt-2 text-2xl font-black text-slate-900 dark:text-white">خريطة مساحات الحملات</h1>
        <p className="mt-2 text-sm font-medium text-slate-500">اختر صفحة ومنصة لعرض مواضع الحملات وحالة الربط لكل مساحة.</p>
      </div>
      {error && <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm font-bold text-red-700">{error}</div>}

      <section className="grid gap-3 rounded-3xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2">
        <div>
          <label htmlFor="campaign-map-page" className="text-xs font-black text-slate-500">الصفحة</label>
          <select id="campaign-map-page" value={page} onChange={(event) => { setPage(event.target.value); setSelected(null); }} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
            {PAGE_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-black text-slate-500">المنصة</label>
          <div className="mt-2 flex gap-2">
            <button type="button" aria-pressed={platform === "web"} onClick={() => { setPlatform("web"); setSelected(null); }} className={`min-h-11 flex-1 rounded-xl border text-sm font-black ${platform === "web" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-500"}`}>الموقع</button>
            <button type="button" aria-pressed={platform === "native"} onClick={() => { setPlatform("native"); setSelected(null); }} className={`min-h-11 flex-1 rounded-xl border text-sm font-black ${platform === "native" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-500"}`}>التطبيق</button>
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <CampaignVisualMap placements={placements} selected={selected ? [selected] : []} onSelect={setSelected} page={page} platform={platform} campaigns={campaigns} inspectOnly />
        <aside ref={details} className="scroll-mt-20 rounded-3xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {activePlacement ? (
            <div className="space-y-4">
              <h2 className="text-lg font-black text-slate-900 dark:text-white">{PLACEMENT_NAMES[activePlacement.key] || "مساحة حملة إدارية"}</h2>
              <p className="text-sm leading-6 text-slate-500">{CAMPAIGN_PLACEMENT_DESCRIPTIONS[activePlacement.key] || "مساحة مسجلة للحملات الإدارية."}</p>
              <dl className="grid gap-3">
                <div><dt className="text-[10px] font-black text-slate-400">حالة سجل المساحة</dt><dd className="mt-1 text-sm font-bold">{activePlacement.enabled ? "مفعلة لإعداد الحملات" : "متوقفة ولا يمكن اختيارها"}</dd></div>
                <div><dt className="text-[10px] font-black text-slate-400">حالة الربط بالموقع أو التطبيق</dt><dd className="mt-1 text-sm font-bold">{
                  activePlacement.key === "push.native" ? "تُدار من جدولة إشعارات التطبيق"
                    : platform === "native" ? "مساحة عرض داخل التطبيق"
                    : activePlacement.client === "native" ? "هذه المساحة مخصصة للتطبيق"
                    : activePlacement.key === "web.session" ? "ربط بداية الجلسة مؤجل"
                    : activePlacement.key === "push.web" ? "تُدار من جدولة إشعارات المتصفح"
                    : "مربوطة بموقع سوقك"
                }</dd></div>
                <div><dt className="text-[10px] font-black text-slate-400">المنصة</dt><dd className="mt-1 text-sm font-bold">{activePlacement.client === "both" ? "الموقع والتطبيق" : activePlacement.client === "native" ? "التطبيق" : "الموقع"}</dd></div>
                <div><dt className="text-[10px] font-black text-slate-400">أنواع الحملات المسموحة</dt><dd className="mt-1 text-sm font-bold">{activePlacement.allowedTypes.map(campaignTypeLabel).join("، ")}</dd></div>
                <div><dt className="text-[10px] font-black text-slate-400">الحد الأقصى للعناصر</dt><dd className="mt-1 text-sm font-bold">{activePlacement.maxPerPage} لكل صفحة</dd></div>
                <div><dt className="text-[10px] font-black text-slate-400">المفتاح الداخلي</dt><dd dir="ltr" className="mt-1 break-all text-xs font-mono text-slate-500">{activePlacement.key}</dd></div>
              </dl>
              {["push.web", "push.native"].includes(activePlacement.key) && canReadCampaigns && <Link to="/admin/campaigns/push" className="inline-flex min-h-11 items-center text-sm font-black text-blue-700 dark:text-blue-300">إدارة إشعارات الحملات</Link>}
              {activePlacement.key !== "push.web" && canWriteCampaigns && <button type="button" disabled={!activePlacement.enabled || (activePlacement.client !== "both" && activePlacement.client !== platform)} onClick={() => navigate(`/admin/campaigns/new?placement=${encodeURIComponent(activePlacement.key)}`)} className="min-h-11 w-full rounded-xl bg-blue-600 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-50">إنشاء حملة في هذه المساحة</button>}
            </div>
          ) : (
            <p className="p-8 text-center text-sm font-bold text-slate-400">اختر مساحة من الخريطة لعرض تفاصيلها.</p>
          )}
        </aside>
      </div>
    </div>
  );
}

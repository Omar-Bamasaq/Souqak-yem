import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useApi } from "../api/axios.js";
import CampaignVisualMap from "../components/CampaignVisualMap.jsx";

const PAGE_OPTIONS = [
  { value: "home", label: "الصفحة الرئيسية" },
  { value: "category", label: "الفئات" },
  { value: "search", label: "البحث" },
  { value: "service", label: "صفحات الخدمات" },
  { value: "global", label: "عام" },
  { value: "app", label: "التطبيق" },
  { value: "web", label: "الموقع" }
];

export default function AdminCampaignPlacementMap() {
  const api = useApi();
  const navigate = useNavigate();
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
          api.get("/admin/campaigns", { params: { limit: 100, sort: "updatedAt" } })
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
  }, [api]);

  const activePlacement = useMemo(
    () => placements.find((placement) => placement.key === selected) || null,
    [placements, selected]
  );

  if (loading) return <div className="p-12 text-center text-sm font-bold text-slate-400">جاري تحميل خريطة المساحات...</div>;

  return (
    <div className="space-y-5">
      <div>
        <Link to="/admin/campaigns" className="text-xs font-black text-blue-600">← العودة إلى حملات سوقك</Link>
        <h1 className="mt-2 text-2xl font-black text-slate-900 dark:text-white">خريطة مساحات الحملات</h1>
        <p className="mt-2 text-sm font-medium text-slate-500">خريطة تمثيلية تعتمد على سجل المساحات الفعلي. المساحات المدفوعة غير قابلة للاختيار للحملات الإدارية.</p>
      </div>
      {error && <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm font-bold text-red-700">{error}</div>}

      <section className="grid gap-3 rounded-3xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2">
        <div>
          <label className="text-xs font-black text-slate-500">الصفحة</label>
          <select value={page} onChange={(event) => { setPage(event.target.value); setSelected(null); }} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800">
            {PAGE_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-black text-slate-500">المنصة</label>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => { setPlatform("web"); setSelected(null); }} className={`min-h-11 flex-1 rounded-xl border text-sm font-black ${platform === "web" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-500"}`}>الموقع</button>
            <button type="button" onClick={() => { setPlatform("native"); setSelected(null); }} className={`min-h-11 flex-1 rounded-xl border text-sm font-black ${platform === "native" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-500"}`}>التطبيق</button>
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <CampaignVisualMap placements={placements} selected={selected ? [selected] : []} onSelect={setSelected} page={page} platform={platform} campaigns={campaigns} />
        <aside className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {activePlacement ? (
            <div className="space-y-4">
              <h2 className="text-lg font-black text-slate-900 dark:text-white">{activePlacement.key}</h2>
              <dl className="grid gap-3">
                <div><dt className="text-[10px] font-black text-slate-400">الحالة</dt><dd className="mt-1 text-sm font-bold">{activePlacement.enabled ? "مفعلة" : "متوقفة"}</dd></div>
                <div><dt className="text-[10px] font-black text-slate-400">الأنواع المسموحة</dt><dd className="mt-1 text-sm font-bold">{activePlacement.allowedTypes.join("، ")}</dd></div>
                <div><dt className="text-[10px] font-black text-slate-400">الحد الأقصى</dt><dd className="mt-1 text-sm font-bold">{activePlacement.maxPerPage}</dd></div>
              </dl>
              <button type="button" onClick={() => navigate(`/admin/campaigns/new?placement=${activePlacement.key}`)} className="min-h-11 w-full rounded-xl bg-blue-600 text-sm font-black text-white">إنشاء حملة في هذه المساحة</button>
            </div>
          ) : (
            <p className="p-8 text-center text-sm font-bold text-slate-400">اختر مساحة من الخريطة لعرض تفاصيلها.</p>
          )}
        </aside>
      </div>
    </div>
  );
}

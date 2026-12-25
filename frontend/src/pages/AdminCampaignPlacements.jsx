import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { campaignTypeLabel, PLACEMENT_NAMES, PLATFORM_LABELS, SURFACE_LABELS } from "../lib/adminCampaigns.js";

export default function AdminCampaignPlacements() {
  const api = useApi();
  const [placements, setPlacements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const response = await api.get("/admin/campaigns/placements");
      setPlacements(response.data || []);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل المساحات.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const update = async (placement, key, value) => {
    setSaving(placement.key);
    setError("");
    try {
      const response = await api.put(`/admin/campaigns/placements/${placement.key}`, { [key]: value });
      setPlacements((current) => current.map((item) => item.key === placement.key ? response.data : item));
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحديث المساحة.");
    } finally {
      setSaving("");
    }
  };

  if (loading) return <div className="p-12 text-center text-sm font-bold text-slate-400">جاري تحميل المساحات...</div>;

  return (
    <div className="space-y-5">
      <div>
        <Link to="/admin/campaigns" className="text-xs font-black text-blue-600">← العودة إلى الحملات</Link>
        <h1 className="mt-2 text-2xl font-black text-slate-900 dark:text-white">مساحات حملات سوقك الإدارية</h1>
        <p className="mt-2 text-sm font-medium text-slate-500">سجل المساحات المعتمدة فقط؛ لا تشمل مساحات الإعلانات المدفوعة.</p>
      </div>
      {error && <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm font-bold text-red-700">{error}</div>}
      <div className="grid min-w-0 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {placements.map((placement) => (
          <article key={placement.key} className="min-w-0 rounded-2xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><h2 className="break-words font-black text-slate-900 dark:text-white">{PLACEMENT_NAMES[placement.key] || placement.key}</h2><p className="mt-1 break-all font-mono text-[10px] font-bold text-slate-400">{placement.key}</p></div>
              <label className="flex items-center gap-2 text-xs font-black"><input type="checkbox" checked={placement.enabled} disabled={saving === placement.key} onChange={(event) => update(placement, "enabled", event.target.checked)} className="h-5 w-5 accent-blue-600" />مفعلة</label>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div><dt className="font-black text-slate-400">الموقع</dt><dd className="mt-1 font-bold">{SURFACE_LABELS[placement.surface] || placement.surface}</dd></div>
              <div><dt className="font-black text-slate-400">المنصة</dt><dd className="mt-1 font-bold">{PLATFORM_LABELS[placement.client]}</dd></div>
              <div className="col-span-2"><dt className="font-black text-slate-400">الأنواع المسموحة</dt><dd className="mt-2 flex flex-wrap gap-1">{placement.allowedTypes.map((type) => <span key={type} className="rounded-full bg-blue-50 px-2 py-1 font-bold text-blue-700">{campaignTypeLabel(type)}</span>)}</dd></div>
            </dl>
            <div className="mt-4"><label className="text-xs font-black text-slate-500">الحد الأقصى للعرض في الصفحة</label><input type="number" min="1" max="10" value={placement.maxPerPage} disabled={saving === placement.key} onChange={(event) => update(placement, "maxPerPage", Number(event.target.value))} className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-4 text-sm font-bold dark:border-slate-700 dark:bg-slate-800" /></div>
          </article>
        ))}
      </div>
    </div>
  );
}

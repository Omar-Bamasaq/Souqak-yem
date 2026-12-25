import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { useAuth } from "../store/AuthContext.jsx";
import { campaignActionPermissions } from "../lib/adminCampaigns.js";

const INITIAL_SETTINGS = {
  maxPopupsPerDay: 2,
  maxPopupsPerSession: 1,
  minPopupIntervalMinutes: 30,
  maxCampaignsPerPage: 20
};

const FIELDS = [
  ["maxPopupsPerDay", "حد النوافذ خلال اليوم", 0, 20, "عدد النوافذ المنبثقة الإدارية التي يراها المستخدم أو الزائر خلال اليوم."],
  ["maxPopupsPerSession", "حد النوافذ خلال الجلسة", 0, 10, "يقلل تتابع النوافذ في جلسة التصفح الواحدة."],
  ["minPopupIntervalMinutes", "الفاصل الأدنى بين النوافذ (دقيقة)", 0, 1440, "الفاصل الزمني الأدنى قبل السماح بنافذة أخرى."],
  ["maxCampaignsPerPage", "حد الحملات لكل صفحة", 1, 50, "سقف موحد للحملات الإدارية المؤهلة على صفحة واحدة."]
];

export default function AdminCampaignAttentionSettings() {
  const api = useApi();
  const { user } = useAuth();
  const canWrite = campaignActionPermissions(user).write;
  const [settings, setSettings] = useState(INITIAL_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    api.get("/admin/campaigns/attention-settings")
      .then(({ data }) => { if (active) setSettings({ ...INITIAL_SETTINGS, ...data }); })
      .catch((requestError) => { if (active) setError(requestError.response?.data?.error || "تعذر تحميل حدود العرض."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api]);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const { data } = await api.put("/admin/campaigns/attention-settings", settings);
      setSettings({ ...INITIAL_SETTINGS, ...data });
      setSuccess("تم حفظ حدود العرض الإدارية.");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر حفظ حدود العرض.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="rounded-3xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <Link to="/admin/campaigns/calendar" className="text-xs font-black text-blue-600">العودة إلى التقويم</Link>
        <p className="mt-3 text-xs font-black text-blue-600">مركز التسويق الإداري</p>
        <h1 className="mt-1 text-2xl font-black text-slate-900 dark:text-white">حدود العرض والانتباه</h1>
        <p className="mt-2 text-sm font-medium leading-6 text-slate-500 dark:text-slate-400">
          تمنع هذه الحدود تتابع الحملات الإدارية والنوافذ المنبثقة. لا تغيّر ترتيب الإعلانات المدفوعة أو أسعارها أو حقوق أصحابها.
        </p>
      </header>
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">{error}</div>}
      {success && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800">{success}</div>}
      <form onSubmit={save} className="space-y-4 rounded-3xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        {loading ? <p className="py-8 text-center text-sm font-bold text-slate-400">جاري تحميل الإعدادات...</p> : (
          <>
            {FIELDS.map(([key, label, min, max, description]) => (
              <label key={key} className="grid gap-2 rounded-xl border border-slate-100 p-4 dark:border-slate-800 sm:grid-cols-[minmax(0,1fr)_140px] sm:items-center">
                <span>
                  <span className="block text-sm font-black text-slate-800 dark:text-white">{label}</span>
                  <span className="mt-1 block text-xs font-medium leading-5 text-slate-500">{description}</span>
                </span>
                <input type="number" min={min} max={max} step="1" value={settings[key]} disabled={!canWrite} onChange={(event) => setSettings({ ...settings, [key]: Number(event.target.value) })} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-black disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:disabled:bg-slate-900" />
              </label>
            ))}
            {canWrite && <button type="submit" disabled={saving} className="min-h-11 rounded-xl bg-blue-600 px-5 text-sm font-black text-white disabled:opacity-60">{saving ? "جاري الحفظ..." : "حفظ الإعدادات"}</button>}
          </>
        )}
      </form>
    </div>
  );
}

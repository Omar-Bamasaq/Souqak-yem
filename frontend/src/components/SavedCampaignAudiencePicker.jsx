import React, { useEffect, useState } from "react";
import { useApi } from "../api/axios.js";
import { validateCampaignRuleSet } from "../lib/adminCampaignTargeting.js";

export default function SavedCampaignAudiencePicker({ targeting, onChange }) {
  const api = useApi();
  const [audiences, setAudiences] = useState([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const response = await api.get("/admin/campaigns/audiences");
      setAudiences(response.data || []);
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل الجماهير المحفوظة.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const selectAudience = (id) => {
    const audience = audiences.find((item) => String(item.audienceId) === id);
    if (!audience) {
      onChange({ ...targeting, savedAudience: null });
      return;
    }
    onChange({
      ...targeting,
      rules: audience.rules,
      savedAudience: { audienceId: audience.audienceId, version: audience.version }
    });
  };

  const saveAudience = async (event) => {
    event.preventDefault();
    const validationError = validateCampaignRuleSet(targeting.rules);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!name.trim()) {
      setError("اسم الجمهور مطلوب.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await api.post("/admin/campaigns/audiences", {
        name: name.trim(),
        description: description.trim(),
        rules: targeting.rules
      });
      const audience = response.data;
      setAudiences((current) => [{
        ...audience,
        audienceId: audience.audienceId,
        version: audience.version,
        name: audience.name,
        rules: audience.rules
      }, ...current]);
      onChange({
        ...targeting,
        savedAudience: { audienceId: audience.audienceId, version: audience.version }
      });
      setOpen(false);
      setName("");
      setDescription("");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر حفظ الجمهور.");
    } finally {
      setSaving(false);
    }
  };

  const selectedAudienceId = targeting.savedAudience?.audienceId
    ? String(targeting.savedAudience.audienceId)
    : "";

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
      <div>
        <h3 className="text-sm font-black text-slate-900 dark:text-white">جمهور محفوظ</h3>
        <p className="mt-1 text-xs font-medium leading-5 text-slate-500 dark:text-slate-400">
          تُنسخ قواعد الجمهور إلى نسخة الحملة عند الحفظ؛ أي تعديل لاحق على الجمهور المحفوظ لا يغيّر الحملات المنشورة.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <select
          value={selectedAudienceId}
          onChange={(event) => selectAudience(event.target.value)}
          disabled={loading}
          className="min-h-11 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="">{loading ? "جاري تحميل الجماهير..." : "بدون جمهور محفوظ"}</option>
          {audiences.map((audience) => (
            <option key={audience.audienceId} value={audience.audienceId}>
              {audience.name} — النسخة {audience.version}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => setOpen((value) => !value)} className="min-h-11 rounded-xl border border-blue-200 px-4 text-xs font-black text-blue-700 dark:border-blue-900 dark:text-blue-300">
          حفظ الشروط كجمهور
        </button>
      </div>
      {open && (
        <form onSubmit={saveAudience} className="grid gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800 sm:grid-cols-2">
          <label className="text-xs font-black text-slate-600 dark:text-slate-300">
            اسم الجمهور
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={100} className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" />
          </label>
          <label className="text-xs font-black text-slate-600 dark:text-slate-300">
            وصف اختياري
            <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="submit" disabled={saving} className="min-h-10 rounded-lg bg-blue-600 px-4 text-xs font-black text-white disabled:opacity-60">
              {saving ? "جاري الحفظ..." : "حفظ الجمهور"}
            </button>
            <button type="button" onClick={() => setOpen(false)} disabled={saving} className="min-h-10 rounded-lg border border-slate-200 px-4 text-xs font-black dark:border-slate-700">
              إلغاء
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="text-xs font-bold text-red-600">{error}</p>}
    </section>
  );
}

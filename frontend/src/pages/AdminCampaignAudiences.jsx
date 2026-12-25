import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { useAuth } from "../store/AuthContext.jsx";
import CampaignTargetingRules from "../components/CampaignTargetingRules.jsx";
import { campaignActionPermissions } from "../lib/adminCampaigns.js";
import { validateCampaignRuleSet } from "../lib/adminCampaignTargeting.js";

const EMPTY_FORM = { name: "", description: "", rules: null };

export default function AdminCampaignAudiences() {
  const api = useApi();
  const { user } = useAuth();
  const canWrite = campaignActionPermissions(user).write;
  const [audiences, setAudiences] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [details, setDetails] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editing, setEditing] = useState(false);
  const [duplicateName, setDuplicateName] = useState("");
  const [duplicating, setDuplicating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadAudiences = async (keepSelected = true) => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/admin/campaigns/audiences");
      const next = response.data || [];
      setAudiences(next);
      if (!keepSelected || !next.some((item) => String(item.audienceId) === selectedId)) {
        setSelectedId(next[0] ? String(next[0].audienceId) : "");
      }
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل الجماهير المحفوظة.");
    } finally {
      setLoading(false);
    }
  };

  const loadDetails = async (audienceId) => {
    if (!audienceId) {
      setDetails(null);
      return;
    }
    try {
      const response = await api.get(`/admin/campaigns/audiences/${audienceId}`);
      setDetails(response.data);
      if (!editing) {
        setForm({
          name: response.data.latest.name,
          description: response.data.latest.description || "",
          rules: response.data.latest.rules
        });
      }
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل تفاصيل الجمهور.");
    }
  };

  useEffect(() => { loadAudiences(false); }, [api]);
  useEffect(() => { loadDetails(selectedId); }, [api, selectedId]);

  const startNew = () => {
    setSelectedId("");
    setDetails(null);
    setForm(EMPTY_FORM);
    setEditing(true);
    setSuccess("");
    setError("");
  };

  const startEdit = () => {
    setForm({
      name: details?.latest?.name || "",
      description: details?.latest?.description || "",
      rules: details?.latest?.rules || null
    });
    setEditing(true);
    setSuccess("");
  };

  const save = async (event) => {
    event.preventDefault();
    const validationError = validateCampaignRuleSet(form.rules);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!form.name.trim()) {
      setError("اسم الجمهور مطلوب.");
      return;
    }
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const path = selectedId
        ? `/admin/campaigns/audiences/${selectedId}`
        : "/admin/campaigns/audiences";
      const response = await api.request({
        url: path,
        method: selectedId ? "PATCH" : "POST",
        data: { ...form, name: form.name.trim(), description: form.description.trim() }
      });
      const audienceId = String(response.data.audienceId);
      setEditing(false);
      setSuccess(selectedId
        ? "حُفظت نسخة جديدة؛ الحملات السابقة تحتفظ بنسخها."
        : "أُنشئ الجمهور المحفوظ.");
      await loadAudiences(false);
      setSelectedId(audienceId);
      await loadDetails(audienceId);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر حفظ الجمهور.");
    } finally {
      setSaving(false);
    }
  };

  const duplicate = async (event) => {
    event.preventDefault();
    if (!selectedId || !duplicateName.trim()) {
      setError("أدخل اسمًا للجمهور المنسوخ.");
      return;
    }
    setDuplicating(true);
    setError("");
    try {
      const response = await api.post(`/admin/campaigns/audiences/${selectedId}/duplicate`, { name: duplicateName.trim() });
      setDuplicateName("");
      const newAudienceId = String(response.data.audienceId);
      setSuccess("أُنشئت نسخة مستقلة من الجمهور.");
      await loadAudiences(false);
      setSelectedId(newAudienceId);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر نسخ الجمهور.");
    } finally {
      setDuplicating(false);
    }
  };

  const archive = async () => {
    if (!selectedId || !window.confirm("أرشفة هذا الجمهور؟ لن يُحذف أي إصدار أو حملة.")) return;
    setError("");
    setSuccess("");
    try {
      await api.post(`/admin/campaigns/audiences/${selectedId}/archive`);
      setDetails(null);
      setSelectedId("");
      setSuccess("تمت أرشفة الجمهور.");
      await loadAudiences(false);
    } catch (requestError) {
      const links = requestError.response?.data?.linkedCampaigns || [];
      const linkNames = links.map((item) => item.campaignName).filter(Boolean).join("، ");
      setError(linkNames
        ? `لا يمكن أرشفة جمهور مرتبط بحملات: ${linkNames}`
        : requestError.response?.data?.error || "تعذرت أرشفة الجمهور.");
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 rounded-3xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black text-blue-600">مركز التسويق الإداري</p>
          <h1 className="mt-1 text-2xl font-black text-slate-900 dark:text-white">الجماهير المحفوظة</h1>
          <p className="mt-1 text-xs font-medium text-slate-500">كل تعديل ينشئ إصدارًا جديدًا؛ الإصدارات المنشورة لا تتغير.</p>
        </div>
        {canWrite && <button type="button" onClick={startNew} className="min-h-11 rounded-xl bg-blue-600 px-4 text-sm font-black text-white">إنشاء جمهور</button>}
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">{error}</div>}
      {success && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800">{success}</div>}

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(240px,.75fr)_minmax(0,1.5fr)]">
        <aside className="min-w-0 space-y-3 rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-black text-slate-900 dark:text-white">قائمة الجماهير</h2>
          {loading ? <p className="text-xs font-bold text-slate-400">جاري التحميل...</p>
            : audiences.length === 0 ? <p className="text-xs font-bold text-slate-400">لا توجد جماهير محفوظة.</p>
              : audiences.map((audience) => (
                <button key={audience.audienceId} type="button" onClick={() => { setEditing(false); setSelectedId(String(audience.audienceId)); }} className={`block w-full min-w-0 rounded-xl border p-3 text-right ${selectedId === String(audience.audienceId) ? "border-blue-500 bg-blue-50 dark:bg-blue-950/30" : "border-slate-200 dark:border-slate-700"}`}>
                  <span className="block truncate text-sm font-black text-slate-800 dark:text-white">{audience.name}</span>
                  <span className="mt-1 block text-[11px] font-bold text-slate-500">الإصدار {audience.version} · {audience.linkedRevisionCount} ارتباط</span>
                </button>
              ))}
        </aside>

        <section className="min-w-0 rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
          {editing ? (
            <form onSubmit={save} className="space-y-4">
              <div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">{selectedId ? "إنشاء إصدار جديد" : "جمهور جديد"}</h2>
                <p className="mt-1 text-xs font-medium text-slate-500">حفظ إصدار جديد لا يغيّر الحملات التي حفظت لقطة سابقة من الشروط.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-black text-slate-600 dark:text-slate-300">اسم الجمهور<input required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-800" /></label>
                <label className="text-xs font-black text-slate-600 dark:text-slate-300">وصف اختياري<input maxLength={500} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-800" /></label>
              </div>
              <CampaignTargetingRules rules={form.rules} onChange={(rules) => setForm({ ...form, rules })} />
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={saving} className="min-h-11 rounded-xl bg-blue-600 px-5 text-sm font-black text-white disabled:opacity-60">{saving ? "جاري الحفظ..." : selectedId ? "حفظ إصدار جديد" : "إنشاء الجمهور"}</button>
                <button type="button" onClick={() => setEditing(false)} disabled={saving} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm font-black dark:border-slate-700">إلغاء</button>
              </div>
            </form>
          ) : details ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-black text-slate-900 dark:text-white">{details.latest.name}</h2>
                  <p className="mt-1 text-xs font-bold text-slate-500">{details.latest.description || "لا يوجد وصف"} · الإصدار {details.latest.version}</p>
                </div>
                {canWrite && <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={startEdit} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-black dark:border-slate-700">إصدار جديد</button>
                  <button type="button" onClick={archive} className="min-h-9 rounded-lg border border-red-200 px-3 text-xs font-black text-red-600 dark:border-red-900">أرشفة</button>
                </div>}
              </div>
              <section className="space-y-2">
                <h3 className="text-sm font-black">إصدارات الجمهور</h3>
                <div className="flex flex-wrap gap-2">{details.versions.map((version) => <span key={version._id} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold dark:bg-slate-800">الإصدار {version.version}{version.archivedAt ? " — مؤرشف" : ""}</span>)}</div>
              </section>
              <section className="space-y-2">
                <h3 className="text-sm font-black">الحملات المرتبطة بالإصدارات</h3>
                {details.links.length === 0 ? <p className="text-xs font-bold text-slate-500">لا توجد حملات مرتبطة.</p> : (
                  <ul className="space-y-2">{details.links.map((link) => <li key={`${link.revisionId}-${link.audienceVersion}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800">
                    <Link to={`/admin/campaigns/${link.campaignId}`} className="font-black text-blue-600">{link.campaignName}</Link>
                    <span className="font-bold text-slate-500">نسخة الحملة {link.revisionVersion} تستخدم نسخة الجمهور {link.audienceVersion}</span>
                  </li>)}</ul>
                )}
              </section>
              {canWrite && <form onSubmit={duplicate} className="grid gap-2 rounded-xl border border-dashed border-slate-300 p-3 sm:grid-cols-[1fr_auto] dark:border-slate-700">
                <input value={duplicateName} onChange={(event) => setDuplicateName(event.target.value)} maxLength={100} placeholder="اسم الجمهور المنسوخ" className="min-h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" />
                <button type="submit" disabled={duplicating} className="min-h-10 rounded-lg border border-slate-200 px-3 text-xs font-black dark:border-slate-700">{duplicating ? "جاري النسخ..." : "إنشاء نسخة مستقلة"}</button>
              </form>}
            </div>
          ) : <p className="py-12 text-center text-sm font-bold text-slate-400">اختر جمهورًا لعرض تفاصيله، أو أنشئ جمهورًا جديدًا.</p>}
        </section>
      </div>
    </div>
  );
}

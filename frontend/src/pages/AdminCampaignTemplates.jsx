import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { useAuth } from "../store/AuthContext.jsx";
import CampaignPreview from "../components/CampaignPreview.jsx";
import CampaignTypeIcon from "../components/CampaignTypeIcon.jsx";
import {
  CAMPAIGN_TEMPLATE_CATEGORIES,
  CAMPAIGN_TYPES,
  campaignActionPermissions,
  campaignTypeLabel,
  createCampaignKey,
  fromLocalDateTime,
  toLocalDateTime
} from "../lib/adminCampaigns.js";

export default function AdminCampaignTemplates() {
  const api = useApi();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [filters, setFilters] = useState({ q: "", type: "", category: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(null);
  const [editing, setEditing] = useState(null);
  const [creatingFrom, setCreatingFrom] = useState(null);
  const [createForm, setCreateForm] = useState({ key: "", name: "", startAt: "", endAt: "" });
  const [createErrors, setCreateErrors] = useState({});
  const [creatingCampaign, setCreatingCampaign] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const canWriteCampaigns = campaignActionPermissions(user).write;

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const params = { ...filters, limit: 100 };
      Object.keys(params).forEach((key) => {
        if (params[key] === "") delete params[key];
      });
      const response = await api.get("/admin/campaign-templates", { params });
      setItems(response.data.items || []);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل القوالب.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filtered = useMemo(
    () => items.filter((item) => !filters.q || `${item.name} ${item.description || ""}`.toLowerCase().includes(filters.q.toLowerCase())),
    [items, filters.q]
  );

  const openCreateCampaign = (template) => {
    const start = new Date(Date.now() + 5 * 60_000);
    setCreateForm({
      key: createCampaignKey(template.name),
      name: template.name,
      startAt: toLocalDateTime(start),
      endAt: toLocalDateTime(new Date(start.getTime() + 30 * 86400000))
    });
    setCreateErrors({});
    setCreatingFrom(template);
  };

  const createCampaign = async (event) => {
    event.preventDefault();
    if (!creatingFrom || creatingCampaign) return;
    const errors = {};
    if (!createForm.name.trim()) errors.name = "اسم الحملة مطلوب.";
    if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(createForm.key)) errors.key = "استخدم أحرفًا لاتينية صغيرة وأرقامًا و(- أو .).";
    if (!createForm.startAt || !createForm.endAt || new Date(createForm.endAt) <= new Date(createForm.startAt)) errors.endAt = "تاريخ النهاية يجب أن يكون بعد البداية.";
    setCreateErrors(errors);
    if (Object.keys(errors).length) return;

    setCreatingCampaign(true);
    setCreateErrors({});
    try {
      const response = await api.post(`/admin/campaign-templates/${creatingFrom._id}/create-campaign`, {
        key: createForm.key.trim(),
        name: createForm.name.trim(),
        startAt: fromLocalDateTime(createForm.startAt),
        endAt: fromLocalDateTime(createForm.endAt),
        timezone: "Asia/Aden"
      });
      navigate(`/admin/campaigns/${response.data.campaign._id}/edit`);
    } catch (requestError) {
      setCreateErrors({ request: requestError.response?.data?.error || "تعذر إنشاء الحملة من القالب." });
    } finally {
      setCreatingCampaign(false);
    }
  };

  const archive = async (template) => {
    if (!window.confirm(`أرشفة القالب ${template.name}؟`)) return;
    try {
      await api.post(`/admin/campaign-templates/${template._id}/archive`);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر أرشفة القالب.");
    }
  };

  const saveEdit = async (event) => {
    event.preventDefault();
    if (!editing || savingTemplate) return;
    setSavingTemplate(true);
    try {
      await api.patch(`/admin/campaign-templates/${editing._id}`, {
        name: editing.name,
        description: editing.description,
        category: editing.category,
        type: editing.type,
        snapshot: {
          ...editing.snapshot,
          content: editing.snapshot?.content || { title: editing.name, description: editing.description || "", icon: null },
          design: {
            ...(editing.snapshot?.design || {}),
            theme: editing.editTheme || editing.snapshot?.design?.theme || "adaptive"
          }
        }
      });
      setEditing(null);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحديث القالب.");
    } finally {
      setSavingTemplate(false);
    }
  };

  const copyTemplate = async (template) => {
    const key = window.prompt("مفتاح القالب المنسوخ:");
    if (!key?.trim()) return;
    const name = window.prompt("اسم النسخة:", `${template.name} - نسخة`);
    if (!name?.trim()) return;
    try {
      await api.post(`/admin/campaign-templates/${template._id}/duplicate`, { key: key.trim(), name: name.trim() });
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر نسخ القالب.");
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link to="/admin/campaigns" className="text-xs font-black text-blue-600">← العودة إلى حملات سوقك</Link>
          <h1 className="mt-2 text-2xl font-black text-slate-900 dark:text-white">قوالب حملات سوقك</h1>
          <p className="mt-2 text-sm font-medium text-slate-500">ابدأ من قالب جاهز أو عدّل قالبًا مخصصًا دون تغيير الحملات السابقة.</p>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm font-bold text-red-700">{error}</div>}

      <section className="grid min-w-0 grid-cols-1 gap-3 rounded-3xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2 lg:grid-cols-4">
        <input value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} placeholder="بحث..." className="min-h-11 w-full min-w-0 rounded-xl border px-4 text-sm font-bold dark:border-slate-700 dark:bg-slate-800" />
        <select value={filters.type} onChange={(event) => setFilters({ ...filters, type: event.target.value })} className="min-h-11 w-full min-w-0 rounded-xl border px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800">
          <option value="">كل الأنواع</option>{CAMPAIGN_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        <select value={filters.category} onChange={(event) => setFilters({ ...filters, category: event.target.value })} className="min-h-11 w-full min-w-0 rounded-xl border px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800">
          <option value="">كل التصنيفات</option>{CAMPAIGN_TEMPLATE_CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <button type="button" onClick={load} className="min-h-11 w-full min-w-0 rounded-xl bg-slate-900 px-5 text-sm font-black text-white dark:bg-blue-600">تصفية</button>
      </section>

      {loading ? (
        <p className="p-12 text-center text-sm font-bold text-slate-400">جاري تحميل القوالب...</p>
      ) : (
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((template) => (
            <article key={template._id} className="flex min-w-0 flex-col rounded-3xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                  <CampaignTypeIcon type={template.type} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="break-words text-base font-black text-slate-900 dark:text-white">{template.name}</h2>
                    {template.isSystem && <span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-black text-blue-700">أساسي</span>}
                  </div>
                  <p className="mt-1 text-xs font-bold text-slate-500">{campaignTypeLabel(template.type)} · {CAMPAIGN_TEMPLATE_CATEGORIES.find(([value]) => value === template.category)?.[1] || "تصنيف عام"}</p>
                </div>
              </div>
              <div className="mt-4 h-[220px] overflow-hidden rounded-2xl border border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                <CampaignPreview
                  campaign={{ type: template.type }}
                  revision={template.snapshot}
                  mediaId={template.snapshot?.content?.imageMediaId}
                  mode="mobile"
                  theme={template.snapshot?.design?.theme || "adaptive"}
                  context="page"
                />
              </div>
              <p className="mt-3 min-h-12 text-sm font-medium leading-6 text-slate-500">{template.description}</p>
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                <button type="button" onClick={() => setPreview(template)} className="min-h-10 rounded-xl border px-3 text-xs font-black">معاينة</button>
                {canWriteCampaigns && <button type="button" onClick={() => openCreateCampaign(template)} className="min-h-10 rounded-xl bg-blue-600 px-3 text-xs font-black text-white">إنشاء مسودة</button>}
                {canWriteCampaigns && !template.isSystem && (
                  <>
                    <button type="button" onClick={() => setEditing(template)} className="min-h-10 rounded-xl border px-3 text-xs font-black">تعديل</button>
                    <button type="button" onClick={() => archive(template)} className="min-h-10 rounded-xl bg-amber-50 px-3 text-xs font-black text-amber-700">أرشفة</button>
                    <button type="button" onClick={() => copyTemplate(template)} className="min-h-10 rounded-xl border px-3 text-xs font-black">نسخ</button>
                  </>
                )}
              </div>
            </article>
          ))}
        </section>
      )}

      {preview && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-3" role="dialog" aria-modal="true">
          <section className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-4 shadow-2xl dark:bg-slate-900">
            <div className="flex items-center justify-between"><h2 className="text-lg font-black">معاينة القالب</h2><button type="button" onClick={() => setPreview(null)} className="rounded-xl border px-3 py-2 text-xs font-black">إغلاق</button></div>
            <div className="mt-4"><CampaignPreview campaign={{ type: preview.type }} revision={preview.snapshot} mediaId={preview.snapshot?.content?.imageMediaId} mode="desktop" theme={preview.snapshot.design?.theme || "adaptive"} /></div>
          </section>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-3" role="dialog" aria-modal="true">
          <form onSubmit={saveEdit} className="w-full max-w-lg rounded-3xl bg-white p-5 shadow-2xl dark:bg-slate-900">
            <h2 className="text-lg font-black">تعديل القالب المخصص</h2>
            <div className="mt-4 space-y-3">
              <input value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} className="min-h-11 w-full rounded-xl border px-4 text-sm font-bold" />
              <textarea value={editing.description || ""} onChange={(event) => setEditing({ ...editing, description: event.target.value })} rows="3" className="w-full rounded-xl border px-4 py-3 text-sm font-bold" />
              <select value={editing.category} onChange={(event) => setEditing({ ...editing, category: event.target.value })} className="min-h-11 w-full rounded-xl border px-3 text-sm font-bold">{CAMPAIGN_TEMPLATE_CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
              <select value={editing.editTheme || editing.snapshot?.design?.theme || "adaptive"} onChange={(event) => setEditing({ ...editing, editTheme: event.target.value })} className="min-h-11 w-full rounded-xl border px-3 text-sm font-bold"><option value="adaptive">مظهر متكيف</option><option value="light">فاتح</option><option value="dark">داكن</option></select>
            </div>
            <div className="mt-5 flex gap-2"><button type="button" disabled={savingTemplate} onClick={() => setEditing(null)} className="min-h-11 flex-1 rounded-xl border text-sm font-black disabled:opacity-50">إلغاء</button><button type="submit" disabled={savingTemplate} className="min-h-11 flex-1 rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50">{savingTemplate ? "جارٍ الحفظ..." : "حفظ"}</button></div>
          </form>
        </div>
      )}
      {creatingFrom && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-3" role="dialog" aria-modal="true" aria-labelledby="create-campaign-from-template-title">
          <form onSubmit={createCampaign} className="w-full max-w-xl rounded-3xl bg-white p-5 shadow-2xl dark:bg-slate-900 sm:p-7">
            <h2 id="create-campaign-from-template-title" className="text-xl font-black">إنشاء مسودة من قالب</h2>
            <p className="mt-2 text-sm text-slate-500">ستُنسخ إعدادات القالب إلى مسودة مستقلة؛ تعديلها لن يغير القالب أو الحملات السابقة.</p>
            {createErrors.request && <div role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700 dark:bg-red-950/40 dark:text-red-200">{createErrors.request}</div>}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="sm:col-span-2 text-xs font-black text-slate-500">اسم الحملة<input value={createForm.name} onChange={(event) => setCreateForm({ ...createForm, name: event.target.value, ...(!createForm.keyEdited ? { key: createCampaignKey(event.target.value) } : {}) })} className="mt-1 min-h-11 w-full rounded-xl border px-4 text-sm font-bold dark:border-slate-700 dark:bg-slate-800" />{createErrors.name && <span role="alert" className="mt-1 block text-red-600">{createErrors.name}</span>}</label>
              <label className="sm:col-span-2 text-xs font-black text-slate-500">المفتاح الفريد<input value={createForm.key} onChange={(event) => setCreateForm({ ...createForm, key: event.target.value.toLowerCase(), keyEdited: true })} className="mt-1 min-h-11 w-full rounded-xl border px-4 text-sm font-bold dark:border-slate-700 dark:bg-slate-800" />{createErrors.key && <span role="alert" className="mt-1 block text-red-600">{createErrors.key}</span>}</label>
              <label className="text-xs font-black text-slate-500">بداية الحملة<input type="datetime-local" value={createForm.startAt} onChange={(event) => setCreateForm({ ...createForm, startAt: event.target.value })} className="mt-1 min-h-11 w-full rounded-xl border px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800" /></label>
              <label className="text-xs font-black text-slate-500">نهاية الحملة<input type="datetime-local" value={createForm.endAt} onChange={(event) => setCreateForm({ ...createForm, endAt: event.target.value })} className="mt-1 min-h-11 w-full rounded-xl border px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800" />{createErrors.endAt && <span role="alert" className="mt-1 block text-red-600">{createErrors.endAt}</span>}</label>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" disabled={creatingCampaign} onClick={() => setCreatingFrom(null)} className="min-h-11 flex-1 rounded-xl border text-sm font-black disabled:opacity-50">إلغاء</button>
              <button type="submit" disabled={creatingCampaign} className="min-h-11 flex-1 rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50">{creatingCampaign ? "جارٍ إنشاء المسودة..." : "إنشاء المسودة"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

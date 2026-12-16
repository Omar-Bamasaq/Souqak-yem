import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { useAuth } from "../store/AuthContext.jsx";
import AdminCampaignStatus from "../components/AdminCampaignStatus.jsx";
import CampaignPreview from "../components/CampaignPreview.jsx";
import {
  campaignActionPermissions,
  campaignTypeLabel,
  formatCampaignDate,
  PLATFORM_LABELS,
  PLACEMENT_NAMES
} from "../lib/adminCampaigns.js";

export default function AdminCampaignDetails() {
  const api = useApi();
  const navigate = useNavigate();
  const { id } = useParams();
  const { user } = useAuth();
  const permissions = campaignActionPermissions(user);
  const [campaign, setCampaign] = useState(null);
  const [revisions, setRevisions] = useState([]);
  const [audit, setAudit] = useState({ items: [], pagination: { page: 1, pages: 1 } });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [campaignResponse, revisionsResponse, auditResponse] = await Promise.all([
        api.get(`/admin/campaigns/${id}`),
        api.get(`/admin/campaigns/${id}/revisions`),
        api.get(`/admin/campaigns/${id}/audit`, { params: { page: 1, limit: 20 } })
      ]);
      setCampaign(campaignResponse.data);
      setRevisions(revisionsResponse.data || []);
      setAudit(auditResponse.data);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل تفاصيل الحملة.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const act = async (action, { confirmText, body } = {}) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(action);
    setError("");
    try {
      await api.post(`/admin/campaigns/${id}/${action}`, body);
      await load();
      window.dispatchEvent(new CustomEvent("admin:toast", { detail: { message: "تم تنفيذ العملية بنجاح.", type: "success" } }));
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تنفيذ العملية.");
    } finally {
      setBusy("");
    }
  };

  const publish = async (revisionId) => {
    if (!window.confirm("نشر هذه النسخة؟ ستصبح قابلة للتقديم وفق نافذتها ومساحاتها.")) return;
    await act("publish", { body: { revisionId } });
  };

  const restore = async (revisionId) => {
    if (!window.confirm("استعادة هذه النسخة كنسخة جديدة؟ لن يتم تعديل النسخة الأصلية.")) return;
    setBusy("restore");
    try {
      await api.post(`/admin/campaigns/${id}/revisions/${revisionId}/restore`, { changeSummary: "استعادة نسخة سابقة" });
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر استعادة النسخة.");
    } finally {
      setBusy("");
    }
  };

  const duplicate = async () => {
    const key = window.prompt("أدخل مفتاحًا جديدًا للحملة المنسوخة:");
    if (!key?.trim()) return;
    setBusy("duplicate");
    try {
      const response = await api.post(`/admin/campaigns/${id}/duplicate`, { key: key.trim() });
      navigate(`/admin/campaigns/${response.data._id}/edit`);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر نسخ الحملة.");
    } finally {
      setBusy("");
    }
  };

  if (loading) return <div className="p-12 text-center text-sm font-bold text-slate-400">جاري تحميل الحملة...</div>;
  if (!campaign) return <div className="rounded-2xl border border-red-100 bg-red-50 p-6 text-sm font-bold text-red-700">{error || "الحملة غير موجودة."}</div>;

  const currentRevision = revisions.find((revision) => revision._id === campaign.currentRevisionId);
  const draftRevision = revisions.find((revision) => !revision.publishedAt);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 rounded-3xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <Link to="/admin/campaigns" className="text-xs font-black text-blue-600">← العودة إلى الحملات</Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">{campaign.name}</h1>
            <AdminCampaignStatus status={campaign.status} />
          </div>
          <p className="mt-1 font-mono text-xs font-bold text-slate-400">{campaign.key}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {permissions.write && campaign.status === "draft" && <Link to={`/admin/campaigns/${id}/edit`} className="rounded-xl border px-4 py-2 text-sm font-black">تعديل المسودة</Link>}
          {permissions.write && campaign.status !== "draft" && <Link to={`/admin/campaigns/${id}/edit`} className="rounded-xl border px-4 py-2 text-sm font-black">إنشاء نسخة مسودة</Link>}
          {permissions.write && <button disabled={Boolean(busy)} onClick={duplicate} className="rounded-xl border px-4 py-2 text-sm font-black">نسخ الحملة</button>}
          {permissions.publish && campaign.status === "published" && <button disabled={Boolean(busy)} onClick={() => act("pause", { confirmText: "إيقاف الحملة مؤقتًا؟" })} className="rounded-xl bg-amber-50 px-4 py-2 text-sm font-black text-amber-700">إيقاف مؤقت</button>}
          {permissions.publish && campaign.status === "paused" && <button disabled={Boolean(busy)} onClick={() => act("resume")} className="rounded-xl bg-emerald-50 px-4 py-2 text-sm font-black text-emerald-700">استئناف</button>}
          {permissions.publish && campaign.status === "ended" && <button disabled={Boolean(busy)} onClick={() => act("archive", { confirmText: "أرشفة الحملة المنتهية؟" })} className="rounded-xl bg-violet-50 px-4 py-2 text-sm font-black text-violet-700">أرشفة</button>}
          {permissions.publish && ["scheduled", "published", "paused"].includes(campaign.status) && <button disabled={Boolean(busy)} onClick={() => act("emergency-stop", { confirmText: "إيقاف هذه الحملة طارئًا؟" })} className="rounded-xl bg-red-50 px-4 py-2 text-sm font-black text-red-700">إيقاف طارئ</button>}
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm font-bold text-red-700">{error}</div>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
        <section className="space-y-5">
          <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-black">المعلومات الأساسية</h2>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              {[["النوع", campaignTypeLabel(campaign.type)], ["الأولوية", campaign.priority], ["البداية", formatCampaignDate(campaign.startAt)], ["النهاية", formatCampaignDate(campaign.endAt)], ["المنطقة الزمنية", campaign.timezone], ["آخر تعديل", formatCampaignDate(campaign.updatedAt)]].map(([label, value]) => <div key={label} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><dt className="text-[10px] font-black text-slate-400">{label}</dt><dd className="mt-1 text-sm font-bold">{value}</dd></div>)}
            </dl>
          </div>

          {currentRevision && (
            <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-lg font-black">النسخة المنشورة الحالية</h2>
              <p className="mt-1 text-xs font-bold text-slate-500">الإصدار {currentRevision.version} · {formatCampaignDate(currentRevision.publishedAt)}</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><p className="text-[10px] font-black text-slate-400">العنوان</p><p className="mt-1 font-bold">{currentRevision.content?.title}</p></div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><p className="text-[10px] font-black text-slate-400">المساحات</p><p className="mt-1 font-bold">{currentRevision.placements?.map((key) => PLACEMENT_NAMES[key] || key).join("، ")}</p></div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><p className="text-[10px] font-black text-slate-400">المنصات</p><p className="mt-1 font-bold">{currentRevision.targeting?.platforms?.map((item) => PLATFORM_LABELS[item]).join("، ")}</p></div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><p className="text-[10px] font-black text-slate-400">الجمهور</p><p className="mt-1 font-bold">{currentRevision.targeting?.audience}</p></div>
              </div>
            </div>
          )}

          <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-black">سجل النسخ</h2>
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {revisions.map((revision) => (
                <div key={revision._id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div><p className="text-sm font-black">الإصدار {revision.version} {revision.publishedAt ? "· منشور" : "· مسودة"}</p><p className="mt-1 text-xs font-bold text-slate-500">{revision.changeSummary || "بدون ملخص"} · {formatCampaignDate(revision.updatedAt)}</p></div>
                  <div className="flex gap-2">
                    {permissions.publish && !revision.publishedAt && <button disabled={Boolean(busy)} onClick={() => publish(revision._id)} className="rounded-xl bg-blue-50 px-3 py-2 text-xs font-black text-blue-700">نشر</button>}
                    {permissions.write && <button disabled={Boolean(busy)} onClick={() => restore(revision._id)} className="rounded-xl border px-3 py-2 text-xs font-black">استعادة</button>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-black">سجل العمليات الإدارية</h2>
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {audit.items.map((entry) => (
                <div key={entry._id} className="py-3">
                  <div className="flex items-center justify-between gap-3"><p className="text-sm font-black">{entry.action}</p><span className={`text-[10px] font-black ${entry.result === "failure" ? "text-red-600" : "text-emerald-600"}`}>{entry.result === "failure" ? "فشل" : "نجاح"}</span></div>
                  <p className="mt-1 text-xs font-bold text-slate-500">{entry.adminId?.name || entry.adminId?.email || "نظام"} · {formatCampaignDate(entry.createdAt)}</p>
                </div>
              ))}
              {!audit.items.length && <p className="py-6 text-center text-xs font-bold text-slate-400">لا توجد عمليات مسجلة.</p>}
            </div>
          </div>
        </section>

        <aside>
          <CampaignPreview campaign={campaign} revision={draftRevision || currentRevision} mediaId={(draftRevision || currentRevision)?.content?.imageMediaId} mode="desktop" theme={draftRevision?.design?.theme || currentRevision?.design?.theme || "adaptive"} />
        </aside>
      </div>
    </div>
  );
}

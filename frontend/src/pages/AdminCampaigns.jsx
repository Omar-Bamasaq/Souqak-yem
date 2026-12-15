import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { useAuth } from "../store/AuthContext.jsx";
import AdminCampaignStatus from "../components/AdminCampaignStatus.jsx";
import {
  CAMPAIGN_TYPES,
  campaignActionPermissions,
  campaignTypeLabel,
  formatCampaignDate,
  PLATFORM_LABELS
} from "../lib/adminCampaigns.js";

const EMPTY_PAGINATION = { page: 1, pages: 1, total: 0 };

function StatCard({ label, value, tone }) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs font-black text-slate-400">{label}</p>
      <p className={`mt-2 text-2xl font-black ${tone}`}>{value}</p>
    </div>
  );
}

export default function AdminCampaigns() {
  const api = useApi();
  const navigate = useNavigate();
  const { user } = useAuth();
  const permissions = campaignActionPermissions(user);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [emergency, setEmergency] = useState({ enabled: false });
  const [filters, setFilters] = useState({ q: "", status: "", type: "", sort: "updatedAt", page: 1, limit: 20 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async (page = filters.page) => {
    if (!permissions.read) {
      setLoading(false);
      setItems([]);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const params = { ...filters, page };
      Object.keys(params).forEach((key) => {
        if (params[key] === "") delete params[key];
      });
      const [campaigns, emergencyState] = await Promise.all([
        api.get("/admin/campaigns", { params }),
        api.get("/admin/campaigns/emergency-stop")
      ]);
      setItems(campaigns.data.items || []);
      setPagination(campaigns.data.pagination || EMPTY_PAGINATION);
      setEmergency(emergencyState.data || { enabled: false });
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل حملات سوقك.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(1);
  }, []);

  const summary = useMemo(() => {
    const counts = { published: 0, scheduled: 0, draft: 0, paused: 0, ended: 0 };
    items.forEach((campaign) => {
      if (campaign.status in counts) counts[campaign.status] += 1;
    });
    return counts;
  }, [items]);

  const applyFilters = (event) => {
    event.preventDefault();
    load(1);
  };

  const toggleEmergency = async () => {
    if (!permissions.publish) return;
    const enabling = !emergency.enabled;
    let reason = "";
    if (enabling) {
      reason = window.prompt("أدخل سبب الإيقاف الطارئ للحملات الإدارية:");
      if (!reason?.trim()) return;
    } else if (!window.confirm("إلغاء الإيقاف الطارئ العام؟")) {
      return;
    }
    setBusy(true);
    try {
      const response = await api.put("/admin/campaigns/emergency-stop", {
        enabled: enabling,
        ...(enabling ? { reason: reason.trim() } : {})
      });
      setEmergency(response.data);
      window.dispatchEvent(new CustomEvent("admin:toast", {
        detail: { message: enabling ? "تم تفعيل الإيقاف الطارئ للحملات الإدارية." : "تم إلغاء الإيقاف الطارئ.", type: "success" }
      }));
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحديث الإيقاف الطارئ.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 rounded-3xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="text-xs font-black text-blue-600">مركز التسويق الإداري</p>
          <h1 className="mt-1 text-2xl font-black text-slate-900 dark:text-white sm:text-3xl">حملات سوقك</h1>
          <p className="mt-2 max-w-2xl text-sm font-medium leading-6 text-slate-500 dark:text-slate-400">
            إدارة المحتوى التسويقي الإداري مستقلًا عن الإعلانات المدفوعة للمستخدمين.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          {permissions.placements && (
            <Link to="/admin/campaigns/placements" className="min-h-11 rounded-xl border border-slate-200 px-4 py-3 text-center text-sm font-black text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200">
              إدارة المساحات
            </Link>
          )}
          {permissions.write && (
            <button type="button" onClick={() => navigate("/admin/campaigns/new")} className="min-h-11 rounded-xl bg-blue-600 px-5 py-3 text-sm font-black text-white shadow-lg shadow-blue-200 hover:bg-blue-700 dark:shadow-none">
              إنشاء حملة جديدة
            </button>
          )}
        </div>
      </header>

      <section className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${emergency.enabled ? "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30" : "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30"}`}>
        <div>
          <p className="text-sm font-black text-slate-900 dark:text-white">الإيقاف الطارئ العام للحملات الإدارية</p>
          <p className="mt-1 text-xs font-bold text-slate-500 dark:text-slate-400">
            {emergency.enabled ? "الحملات الإدارية الجديدة لن تُقدم." : "الحملات الإدارية تعمل وفق حالاتهن وجدولهن."} لا يؤثر في إعلانات المستخدمين المدفوعة.
          </p>
        </div>
        {permissions.publish && (
          <button type="button" disabled={busy} onClick={toggleEmergency} className={`min-h-11 rounded-xl px-4 py-2 text-sm font-black text-white disabled:opacity-60 ${emergency.enabled ? "bg-emerald-600" : "bg-red-600"}`}>
            {busy ? "جاري التحديث..." : emergency.enabled ? "إلغاء الإيقاف" : "تفعيل الإيقاف"}
          </button>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="نشطة" value={summary.published} tone="text-emerald-600" />
        <StatCard label="مجدولة" value={summary.scheduled} tone="text-blue-600" />
        <StatCard label="مسودات" value={summary.draft} tone="text-slate-600" />
        <StatCard label="متوقفة" value={summary.paused} tone="text-amber-600" />
        <StatCard label="منتهية" value={summary.ended} tone="text-slate-500" />
      </section>

      {error && <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm font-bold text-red-700">{error}</div>}

      <section className="rounded-3xl border border-slate-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <form onSubmit={applyFilters} className="grid gap-3 border-b border-slate-100 p-4 dark:border-slate-800 md:grid-cols-2 lg:grid-cols-[1fr_180px_180px_180px_auto]">
          <input value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} placeholder="ابحث باسم الحملة أو المفتاح..." className="min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-bold outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800" />
          <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })} className="min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800">
            <option value="">كل الحالات</option>
            {Object.entries({ draft: "مسودة", scheduled: "مجدولة", published: "نشطة", paused: "متوقفة", ended: "منتهية", archived: "مؤرشفة" }).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select value={filters.type} onChange={(event) => setFilters({ ...filters, type: event.target.value })} className="min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800">
            <option value="">كل الأنواع</option>
            {CAMPAIGN_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
          <select value={filters.sort} onChange={(event) => setFilters({ ...filters, sort: event.target.value })} className="min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800">
            <option value="updatedAt">آخر تعديل</option>
            <option value="createdAt">الأحدث إنشاءً</option>
            <option value="priority">الأولوية</option>
            <option value="startAt">تاريخ البدء</option>
          </select>
          <button type="submit" className="min-h-11 rounded-xl bg-slate-900 px-5 text-sm font-black text-white dark:bg-blue-600">تصفية</button>
        </form>

        {loading ? (
          <div className="p-12 text-center text-sm font-bold text-slate-400">جاري تحميل الحملات...</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-black text-slate-600 dark:text-slate-300">لا توجد حملات مطابقة.</p>
            {permissions.write && <Link to="/admin/campaigns/new" className="mt-3 inline-block text-sm font-black text-blue-600">إنشاء أول حملة</Link>}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((campaign) => (
              <article key={campaign._id} className="p-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 sm:p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/admin/campaigns/${campaign._id}`} className="truncate text-base font-black text-slate-900 hover:text-blue-600 dark:text-white">{campaign.name}</Link>
                      <AdminCampaignStatus status={campaign.status} />
                    </div>
                    <p className="mt-1 font-mono text-xs font-bold text-slate-400">{campaign.key}</p>
                    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs font-bold text-slate-500">
                      <span>{campaignTypeLabel(campaign.type)}</span>
                      <span>الأولوية: {campaign.priority}</span>
                      <span>{formatCampaignDate(campaign.startAt)} — {formatCampaignDate(campaign.endAt)}</span>
                      <span>آخر تعديل: {formatCampaignDate(campaign.updatedAt)}</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Link to={`/admin/campaigns/${campaign._id}`} className="min-h-10 rounded-xl border border-slate-200 px-4 py-2 text-center text-xs font-black text-slate-700 dark:border-slate-700 dark:text-slate-200">التفاصيل</Link>
                    {permissions.write && campaign.status === "draft" && (
                      <Link to={`/admin/campaigns/${campaign._id}/edit`} className="min-h-10 rounded-xl bg-blue-50 px-4 py-2 text-center text-xs font-black text-blue-700 dark:bg-blue-950 dark:text-blue-300">تعديل</Link>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {!loading && pagination.pages > 1 && (
          <div className="flex items-center justify-center gap-3 border-t border-slate-100 p-4 dark:border-slate-800">
            <button disabled={pagination.page <= 1} onClick={() => load(pagination.page - 1)} className="rounded-xl border px-4 py-2 text-xs font-black disabled:opacity-40">السابق</button>
            <span className="text-xs font-bold text-slate-500">صفحة {pagination.page} من {pagination.pages}</span>
            <button disabled={pagination.page >= pagination.pages} onClick={() => load(pagination.page + 1)} className="rounded-xl border px-4 py-2 text-xs font-black disabled:opacity-40">التالي</button>
          </div>
        )}
      </section>
    </div>
  );
}

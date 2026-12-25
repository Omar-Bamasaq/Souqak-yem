import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ResponsiveContainer, LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, Legend } from "recharts";
import { useApi } from "../api/axios.js";
import { CAMPAIGN_STATUS, CAMPAIGN_TYPES, PLACEMENT_NAMES } from "../lib/adminCampaigns.js";

const ZERO = { impressions: 0, uniqueViewers: 0, clicks: 0, uniqueClickers: 0, pushClicks: 0, uniquePushClickers: 0, ctr: 0, closes: 0, closeRate: 0, conversions: 0, conversionRate: 0 };

const arabicNumber = new Intl.NumberFormat("ar-YE");
const arabicPercentage = new Intl.NumberFormat("ar-YE", { style: "percent", maximumFractionDigits: 2 });
const ctrLabel = "معدل النقر إلى الظهور";

function percent(value) {
  const rate = Number(value || 0);
  return rate === 0 ? "صفر بالمئة" : arabicPercentage.format(rate);
}

function change(current, previous) {
  if (!previous) return current ? "لا أساس للمقارنة" : "";
  return percent((current - previous) / previous);
}

export default function AdminCampaignAnalytics() {
  const api = useApi();
  const [preset, setPreset] = useState("30");
  const [filters, setFilters] = useState({ status: "", type: "", platform: "", placementKey: "" });
  const [summary, setSummary] = useState(null);
  const [timeseries, setTimeseries] = useState([]);
  const [campaigns, setCampaigns] = useState({ items: [], pagination: { page: 1, pages: 0, total: 0 } });
  const [breakdown, setBreakdown] = useState([]);
  const [dimension, setDimension] = useState("placementKey");
  const [sort, setSort] = useState("impressions");
  const [order, setOrder] = useState("desc");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);

  const params = useMemo(() => ({
    preset,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.type ? { type: filters.type } : {}),
    ...(filters.platform ? { platform: filters.platform } : {}),
    ...(filters.placementKey ? { placementKey: filters.placementKey } : {}),
    sort,
    order,
    page,
    limit: 20
  }), [preset, filters, sort, order, page]);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [summaryResponse, timeResponse, campaignResponse, breakdownResponse] = await Promise.all([
        api.get("/admin/campaigns/analytics/summary", { params }),
        api.get("/admin/campaigns/analytics/timeseries", { params: { ...params, interval: preset === "90" ? "week" : "day" } }),
        api.get("/admin/campaigns/analytics/campaigns", { params }),
        api.get("/admin/campaigns/analytics/breakdown", { params: { ...params, dimension } })
      ]);
      setSummary(summaryResponse.data);
      setTimeseries(Array.isArray(timeResponse.data.items) ? timeResponse.data.items : []);
      setCampaigns(campaignResponse.data);
      setBreakdown(Array.isArray(breakdownResponse.data.items) ? breakdownResponse.data.items : []);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل تحليلات الحملات.");
      setSummary(null);
      setTimeseries([]);
      setCampaigns({ items: [], pagination: { page: 1, pages: 0, total: 0 } });
      setBreakdown([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [api, preset, filters.status, filters.type, filters.platform, filters.placementKey, dimension, sort, order, page]);

  const metrics = summary?.metrics || ZERO;
  const previous = summary?.previous || ZERO;
  const kpis = [
    ["المشاهدات", metrics.impressions, previous.impressions, false],
    ["المشاهدون الفريدون", metrics.uniqueViewers, previous.uniqueViewers, false],
    ["النقرات", metrics.clicks, previous.clicks, false],
    ["الناقرون الفريدون", metrics.uniqueClickers, previous.uniqueClickers, false],
    ["نقرات إشعارات المتصفح", metrics.pushClicks, previous.pushClicks, false],
    ["الناقرون الفريدون للإشعار", metrics.uniquePushClickers, previous.uniquePushClickers, false],
    [ctrLabel, percent(metrics.ctr), percent(previous.ctr), true],
    ["الإغلاقات", metrics.closes, previous.closes, false],
    ["معدل الإغلاق", percent(metrics.closeRate), percent(previous.closeRate), true],
    ["التحويلات المثبتة", metrics.conversions, previous.conversions, false],
    ["معدل التحويل", percent(metrics.conversionRate), percent(previous.conversionRate), true]
  ];

  const exportCsv = async (kind = "campaigns") => {
    setExporting(true);
    try {
      const response = await api.get("/admin/campaigns/analytics/export", {
        params: { ...params, kind },
        responseType: "blob"
      });
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `souqak-campaign-analytics-${kind}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("تعذر تصدير تقرير التحليلات.");
    } finally {
      setExporting(false);
    }
  };

  const hasData = campaigns.items.length > 0 || [metrics.impressions, metrics.clicks, metrics.pushClicks, metrics.closes, metrics.conversions].some(Boolean);

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 rounded-3xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black text-blue-600">مركز التسويق الإداري</p>
          <h1 className="mt-1 text-2xl font-black text-slate-900 dark:text-white">إحصاءات وتقارير الحملات</h1>
          <p className="mt-1 text-xs font-medium text-slate-500">التوقيت المرجعي Asia/Aden · المقارنة بفترة سابقة مساوية</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/campaigns" className="min-h-10 rounded-xl border border-slate-200 px-3 py-2 text-xs font-black dark:border-slate-700">الحملات</Link>
          <button type="button" disabled={exporting} onClick={() => exportCsv("summary")} className="min-h-10 rounded-xl border border-slate-200 px-3 text-xs font-black dark:border-slate-700">تصدير الملخص</button>
          <button type="button" disabled={exporting} onClick={() => exportCsv("campaigns")} className="min-h-10 rounded-xl bg-blue-600 px-4 text-xs font-black text-white disabled:opacity-60">تصدير CSV</button>
        </div>
      </header>

      <section className="grid gap-2 rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2 lg:grid-cols-5">
        <select aria-label="الفترة" value={preset} onChange={(event) => { setPage(1); setPreset(event.target.value); }} className="min-h-10 rounded-lg border border-slate-200 px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
          {[["today", "اليوم"], ["7", "آخر 7 أيام"], ["30", "آخر 30 يومًا"], ["90", "آخر 90 يومًا"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select aria-label="حالة الحملة" value={filters.status} onChange={(event) => { setPage(1); setFilters({ ...filters, status: event.target.value }); }} className="min-h-10 rounded-lg border border-slate-200 px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
          <option value="">كل الحالات</option>
          {Object.entries(CAMPAIGN_STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select aria-label="نوع الحملة" value={filters.type} onChange={(event) => { setPage(1); setFilters({ ...filters, type: event.target.value }); }} className="min-h-10 rounded-lg border border-slate-200 px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
          <option value="">كل الأنواع</option>
          {CAMPAIGN_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
        </select>
        <select aria-label="المنصة" value={filters.platform} onChange={(event) => { setPage(1); setFilters({ ...filters, platform: event.target.value }); }} className="min-h-10 rounded-lg border border-slate-200 px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
          <option value="">كل المنصات</option>
          <option value="web">الموقع</option>
          <option value="native">التطبيق</option>
        </select>
        <select aria-label="المساحة" value={filters.placementKey} onChange={(event) => { setPage(1); setFilters({ ...filters, placementKey: event.target.value }); }} className="min-h-10 rounded-lg border border-slate-200 px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
          <option value="">كل المساحات</option>
          {Object.entries(PLACEMENT_NAMES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </section>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">{error}<button type="button" onClick={load} className="mr-3 underline">إعادة المحاولة</button></div>}
      {loading ? <div className="rounded-2xl bg-white p-10 text-center text-sm font-bold text-slate-400 dark:bg-slate-900">جاري تحميل التحليلات...</div> : summary && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {kpis.map(([label, current, previousValue, formatted]) => (
              <article key={label} className="rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-black text-slate-500">{label}</p>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <strong className="text-2xl font-black text-slate-900 dark:text-white">{formatted ? current : Number(current) === 0 ? "صفر" : arabicNumber.format(current)}</strong>
                  {!formatted && <span className="text-xs font-bold text-slate-400">{change(Number(current), Number(previousValue))}</span>}
                </div>
              </article>
            ))}
          </section>

          {!hasData ? (
            <div className="rounded-2xl border border-slate-100 bg-white p-10 text-center text-sm font-bold text-slate-400 dark:border-slate-800 dark:bg-slate-900">لا توجد بيانات قياس في النطاق المحدد.</div>
          ) : (
            <>
              <section className="rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="mb-4 text-sm font-black text-slate-900 dark:text-white">الاتجاه الزمني</h2>
                <div className="h-72 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={timeseries}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="impressions" name="مشاهدات" stroke="#2563eb" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="clicks" name="نقرات" stroke="#059669" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="pushClicks" name="نقرات الإشعارات" stroke="#7c3aed" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="conversions" name="تحويلات" stroke="#d97706" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-black text-slate-900 dark:text-white">أداء الحملات</h2>
                  <div className="flex gap-2">
                    <select value={sort} onChange={(event) => setSort(event.target.value)} className="min-h-9 rounded-lg border border-slate-200 px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
                      <option value="impressions">ترتيب المشاهدات</option>
                      <option value="clicks">ترتيب النقرات</option>
                      <option value="conversions">ترتيب التحويلات</option>
                      <option value="ctr">ترتيب {ctrLabel}</option>
                    </select>
                    <button type="button" onClick={() => setOrder(order === "desc" ? "asc" : "desc")} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-black dark:border-slate-700">{order === "desc" ? "تنازلي" : "تصاعدي"}</button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-right text-xs">
                    <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700">
                      <tr>{["الحملة", "المشاهدات", "الفريد", "النقرات", "الناقرون", ctrLabel, "الإغلاقات", "التحويلات"].map((label) => <th key={label} className="px-2 py-3 font-black">{label}</th>)}</tr>
                    </thead>
                    <tbody>
                      {campaigns.items.map((campaign) => (
                        <tr key={campaign.id} className="border-b border-slate-100 dark:border-slate-800">
                          <td className="px-2 py-3"><Link to={`/admin/campaigns/${campaign.id}`} className="font-black text-blue-700">{campaign.name}</Link></td>
                          <td className="px-2 py-3">{campaign.impressions}</td>
                          <td className="px-2 py-3">{campaign.uniqueViewers}</td>
                          <td className="px-2 py-3">{campaign.clicks}</td>
                          <td className="px-2 py-3">{campaign.uniqueClickers}</td>
                          <td className="px-2 py-3">{percent(campaign.ctr)}</td>
                          <td className="px-2 py-3">{campaign.closes}</td>
                          <td className="px-2 py-3">{campaign.conversions}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {campaigns.pagination.pages > 1 && (
                  <footer className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs font-bold text-slate-500">
                    <span>صفحة {campaigns.pagination.page} من {campaigns.pagination.pages} · {campaigns.pagination.total} حملة</span>
                    <div className="flex gap-2">
                      <button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="min-h-9 rounded-lg border border-slate-200 px-3 disabled:opacity-50 dark:border-slate-700">السابق</button>
                      <button type="button" disabled={page >= campaigns.pagination.pages} onClick={() => setPage((current) => Math.min(campaigns.pagination.pages, current + 1))} className="min-h-9 rounded-lg border border-slate-200 px-3 disabled:opacity-50 dark:border-slate-700">التالي</button>
                    </div>
                  </footer>
                )}
              </section>

              <section className="rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-black text-slate-900 dark:text-white">توزيع الأداء</h2>
                  <select value={dimension} onChange={(event) => setDimension(event.target.value)} className="min-h-9 rounded-lg border border-slate-200 px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
                    <option value="placementKey">المساحة</option>
                    <option value="platform">المنصة</option>
                    <option value="categoryId">الفئة</option>
                    <option value="governorateId">المحافظة</option>
                    <option value="cityId">المدينة</option>
                  </select>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {breakdown.map((item) => (
                    <article key={item.key} className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                      <p className="truncate text-xs font-black text-slate-700 dark:text-slate-200">{item.label}</p>
                      <p className="mt-1 text-xs font-bold text-slate-500">{item.impressions} مشاهدة · {item.clicks} نقرة · {item.conversions} تحويلًا</p>
                    </article>
                  ))}
                  {breakdown.length === 0 && <p className="text-xs font-bold text-slate-400">لا توجد بيانات تقسيمية متاحة.</p>}
                </div>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

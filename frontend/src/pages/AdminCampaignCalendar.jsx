import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../api/axios.js";
import CampaignTypeIcon from "../components/CampaignTypeIcon.jsx";
import AdminCampaignStatus from "../components/AdminCampaignStatus.jsx";
import { CAMPAIGN_TYPES, PLACEMENT_NAMES } from "../lib/adminCampaigns.js";

const TIMEZONE = "Asia/Aden";
const WEEKDAY_NAMES = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

function dateKeyInTimezone(date, timezone = TIMEZONE) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function addDays(dateKey, amount) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + amount));
  return date.toISOString().slice(0, 10);
}

function dateInTimezone(dateKey, hour, timezone = TIMEZONE) {
  const [year, month, day] = dateKey.split("-").map(Number);
  let timestamp = Date.UTC(year, month - 1, day, hour);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date(timestamp));
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    const wallClock = Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour),
      Number(values.minute)
    );
    const wanted = Date.UTC(year, month - 1, day, hour);
    timestamp += wanted - wallClock;
  }
  return new Date(timestamp).toISOString();
}

function monthCells(date) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const first = new Date(Date.UTC(year, month, 1));
  const start = addDays(first.toISOString().slice(0, 10), -first.getUTCDay());
  return Array.from({ length: 42 }, (_, index) => addDays(start, index));
}

function monthLabel(date) {
  return new Intl.DateTimeFormat("ar-YE", { month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

function timeLabel(value, timezone) {
  return new Intl.DateTimeFormat("ar-YE", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone || TIMEZONE
  }).format(new Date(value));
}

function sameDay(item, dateKey) {
  return dateKeyInTimezone(new Date(item.startAt), TIMEZONE) === dateKey;
}

function CalendarCampaign({ item }) {
  const label = CAMPAIGN_TYPES.find(({ value }) => value === item.type)?.label || item.type;
  return (
    <Link
      to={`/admin/campaigns/${item.id}`}
      className="block min-w-0 rounded-xl border border-slate-200 bg-white p-2 text-right hover:border-blue-300 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
      title={`${item.name} — ${label}`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <CampaignTypeIcon type={item.type} className="h-4 w-4 shrink-0 text-blue-600" />
        <span className="min-w-0 flex-1 truncate text-[11px] font-black text-slate-800 dark:text-slate-100">{item.name}</span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        <AdminCampaignStatus status={item.status} />
        {item.possibleConflictIds.length > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-black text-amber-800 dark:bg-amber-950 dark:text-amber-200">تعارض محتمل</span>}
      </div>
      <p className="mt-1 text-[10px] font-bold text-slate-500">{timeLabel(item.startAt, item.timezone)} · {PLACEMENT_NAMES[item.placements[0]] || "مساحة حملة"}</p>
    </Link>
  );
}

export default function AdminCampaignCalendar() {
  const api = useApi();
  const [anchorDate, setAnchorDate] = useState(() => {
    const [year, month, day] = dateKeyInTimezone(new Date()).split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day));
  });
  const [selectedDate, setSelectedDate] = useState(() => dateKeyInTimezone(new Date()));
  const [view, setView] = useState("month");
  const [filters, setFilters] = useState({ status: "", type: "", platform: "", placementKey: "" });
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [truncated, setTruncated] = useState(false);

  const cells = useMemo(() => monthCells(anchorDate), [anchorDate]);
  const visibleDates = useMemo(() => {
    if (view === "month") return cells;
    if (view === "week") {
      const weekday = new Date(`${selectedDate}T00:00:00Z`).getUTCDay();
      const start = addDays(selectedDate, -weekday);
      return Array.from({ length: 7 }, (_, index) => addDays(start, index));
    }
    return cells;
  }, [cells, selectedDate, view]);
  const range = useMemo(() => {
    const first = visibleDates[0];
    const last = visibleDates[visibleDates.length - 1];
    return {
      from: dateInTimezone(first, 0),
      to: dateInTimezone(addDays(last, 1), 0)
    };
  }, [visibleDates]);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const params = { ...range, ...filters };
      Object.keys(params).forEach((key) => { if (!params[key]) delete params[key]; });
      const response = await api.get("/admin/campaigns/calendar", { params });
      setItems(response.data.items || []);
      setTruncated(Boolean(response.data.truncated));
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل تقويم الحملات.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [api, range.from, range.to, filters.status, filters.type, filters.platform, filters.placementKey]);

  const movePeriod = (direction) => {
    if (view === "week" || view === "list") {
      setSelectedDate((current) => addDays(current, direction * 7));
      setAnchorDate((current) => new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), current.getUTCDate() + direction * 7)));
      return;
    }
    const next = new Date(Date.UTC(anchorDate.getUTCFullYear(), anchorDate.getUTCMonth() + direction, 1));
    setAnchorDate(next);
    setSelectedDate(dateKeyInTimezone(next));
  };

  const daysToRender = view === "month" ? cells : visibleDates;
  const isSameMonth = (dateKey) => dateKey.slice(0, 7) === anchorDate.toISOString().slice(0, 7);
  const campaignsForDay = (dateKey) => items.filter((item) => sameDay(item, dateKey));

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 rounded-3xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black text-blue-600">مركز التسويق الإداري</p>
          <h1 className="mt-1 text-2xl font-black text-slate-900 dark:text-white">تقويم الحملات</h1>
          <p className="mt-1 text-xs font-medium text-slate-500">التوقيت المرجعي {TIMEZONE}، مع عرض توقيت كل حملة.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/campaigns/attention-settings" className="min-h-10 rounded-xl border border-slate-200 px-3 py-2 text-xs font-black dark:border-slate-700">حدود العرض</Link>
          <Link to={`/admin/campaigns/new?date=${selectedDate}`} className="min-h-10 rounded-xl bg-blue-600 px-4 py-2 text-xs font-black text-white">إنشاء حملة في هذا اليوم</Link>
        </div>
      </header>

      <section className="flex flex-col gap-3 rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button type="button" aria-label="الفترة السابقة" onClick={() => movePeriod(-1)} className="min-h-10 rounded-lg border px-3 text-sm font-black dark:border-slate-700">‹</button>
            <h2 className="min-w-36 text-center text-base font-black text-slate-900 dark:text-white">{monthLabel(anchorDate)}</h2>
            <button type="button" aria-label="الفترة التالية" onClick={() => movePeriod(1)} className="min-h-10 rounded-lg border px-3 text-sm font-black dark:border-slate-700">›</button>
          </div>
          <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {[["month", "شهر"], ["week", "أسبوع"], ["list", "قائمة"]].map(([value, label]) => (
              <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)} className={`min-h-9 rounded-lg px-3 text-xs font-black ${view === value ? "bg-white text-blue-700 shadow-sm dark:bg-slate-700 dark:text-blue-200" : "text-slate-500"}`}>{label}</button>
            ))}
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })} className="min-h-10 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
            <option value="">كل الحالات</option>
            {[["draft", "مسودة"], ["scheduled", "مجدولة"], ["published", "نشطة"], ["paused", "متوقفة"], ["ended", "منتهية"]].map(([status, label]) => <option key={status} value={status}>{label}</option>)}
          </select>
          <select value={filters.type} onChange={(event) => setFilters({ ...filters, type: event.target.value })} className="min-h-10 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
            <option value="">كل الأنواع</option>
            {CAMPAIGN_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
          </select>
          <select value={filters.platform} onChange={(event) => setFilters({ ...filters, platform: event.target.value })} className="min-h-10 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
            <option value="">كل المنصات</option>
            <option value="web">الموقع</option>
            <option value="native">التطبيق</option>
          </select>
          <select value={filters.placementKey} onChange={(event) => setFilters({ ...filters, placementKey: event.target.value })} className="min-h-10 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800">
            <option value="">كل المساحات</option>
            {Object.entries(PLACEMENT_NAMES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </div>
      </section>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">{error}<button type="button" onClick={load} className="mr-3 underline">إعادة المحاولة</button></div>}
      {truncated && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-800">تجاوزت النتائج حد العرض؛ ضيّق الفترة أو استخدم الفلاتر.</div>}

      {loading ? <div className="rounded-2xl bg-white p-10 text-center text-sm font-bold text-slate-400 dark:bg-slate-900">جاري تحميل التقويم...</div> : (
        <div className={`grid gap-2 ${view === "month" ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-7" : "grid-cols-1 md:grid-cols-2"}`}>
          {view === "month" && WEEKDAY_NAMES.map((day) => <div key={day} className="hidden px-2 py-1 text-center text-xs font-black text-slate-500 lg:block">{day}</div>)}
          {daysToRender.map((dateKey) => {
            const dayItems = campaignsForDay(dateKey);
            const [year, month, day] = dateKey.split("-").map(Number);
            return (
              <section key={dateKey} className={`min-h-32 min-w-0 rounded-xl border p-2 ${selectedDate === dateKey ? "border-blue-400 bg-blue-50/40 dark:border-blue-700 dark:bg-blue-950/20" : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"} ${view === "month" && !isSameMonth(dateKey) ? "opacity-55" : ""}`}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <button type="button" onClick={() => setSelectedDate(dateKey)} className="text-xs font-black text-slate-700 dark:text-slate-200">
                    {new Intl.DateTimeFormat("ar-YE", { day: "numeric", month: view === "month" ? undefined : "short", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day)))}
                  </button>
                  <Link to={`/admin/campaigns/new?date=${dateKey}`} aria-label={`إنشاء حملة في ${dateKey}`} className="rounded-lg px-2 py-1 text-xs font-black text-blue-600">+</Link>
                </div>
                <div className="space-y-1.5">
                  {dayItems.length ? dayItems.map((item) => <CalendarCampaign key={item.id} item={item} />) : <p className="py-2 text-center text-[10px] font-bold text-slate-400">لا حملات</p>}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {!loading && !error && items.some((item) => item.possibleConflictIds.length > 0) && (
        <p className="text-xs font-bold text-amber-700 dark:text-amber-300">التعارض المحتمل يعني تداخلًا زمنيًا في مساحة وجمهور متطابقين؛ راجع الحملات قبل النشر.</p>
      )}
    </div>
  );
}

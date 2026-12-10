import React, { Suspense, useCallback, useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation, useOutletContext, useSearchParams } from "react-router-dom";
import { useAuth } from "../store/AuthContext.jsx";
import { useApi } from "../api/axios.js";
import { uploadsUrl } from "../lib/uploads.js";
import { getStoreCurrencyLabel } from "../utils/storeArabicLabels.js";
import ownerStyles from "./owner.css?inline";

const iconPaths = {
  home: "m3 11 9-8 9 8v9H3zm6 9v-6h6v6",
  orders: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6m-6 5h6",
  products: "m3 7 9-4 9 4v10l-9 4-9-4zm0 0 9 4 9-4m-9 4v10",
  studio: "m4 16 11-11 4 4L8 20H4zm9-9 4 4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  arrow: "m14 6-6 6 6 6",
  plus: "M12 5v14M5 12h14",
  share: "M12 15V3m-4 4 4-4 4 4M7 11H4v10h16V11h-3",
  search: "m15 15 5 5m-3-10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  external: "M13 4h7v7m0-7-9 9m6 1v6H4V7h6",
  image: "M3 5h18v14H3zm1 12 6-6 4 4 2-2 4 4M8 9h.01"
};

export function OwnerIcon({ name, size = 21 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth={name === "more" ? 3 : 1.65} strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name]} /></svg>;
}

export const ownerMoney = (value, currency) => Number.isFinite(value)
  ? `${new Intl.NumberFormat("ar-YE", { maximumFractionDigits: 2 }).format(value)} ${currency ? getStoreCurrencyLabel(currency) : "غير محددة العملة"}`
  : "—";
export const ownerDate = value => value && Number.isFinite(Date.parse(value))
  ? new Intl.DateTimeFormat("ar-YE", { dateStyle: "medium" }).format(new Date(value)) : "—";
export const ownerRoot = type => type === "family-production" ? "/my-family-production" : "/my-store";
export const useOwner = () => useOutletContext();

export function OwnerLoading() {
  return <div className="owner-skeleton" role="status"><span className="sr-only">جارٍ التحميل</span><div /><div /><div /></div>;
}

export function OwnerState({ title, detail, children, error = false }) {
  return <section className="owner-state" role={error ? "alert" : undefined}><h2>{title}</h2>{detail && <p>{detail}</p>}{children}</section>;
}

export function OwnerHeading({ title, detail, children }) {
  return <header className="owner-heading"><div><h1>{title}</h1>{detail && <p>{detail}</p>}</div>{children}</header>;
}

export function useOwnerResource(path, params, enabled = true) {
  const api = useApi();
  const [request, setRequest] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify(params || {});
  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    api.get(path, { params: JSON.parse(key), signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setRequest({ path, key, attempt, data }); })
      .catch(error => { if (!controller.signal.aborted) setRequest({ path, key, attempt, error: error.response?.data?.error || "تعذّر الاتصال. حاول مرة أخرى." }); });
    return () => controller.abort();
  }, [api, path, key, attempt, enabled]);
  const current = enabled && request?.path === path && request.key === key && request.attempt === attempt;
  const reload = useCallback(() => setAttempt(value => value + 1), []);
  return { data: current ? request.data : undefined, error: current ? request.error : "", loading: enabled && !current, reload };
}

export function useOwnerList() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") || "all";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const q = params.get("q") || "";
  const [search, setSearch] = useState(q);
  useEffect(() => setSearch(q), [q]);
  useEffect(() => {
    if (search.trim() === q) return undefined;
    const timer = setTimeout(() => {
      setParams(current => {
        const next = new URLSearchParams(current);
        if (search.trim()) next.set("q", search.trim()); else next.delete("q");
        next.delete("page");
        return next;
      }, { replace: true });
    }, 300);
    return () => clearTimeout(timer);
  }, [search, q, setParams]);
  function changeStatus(value) {
    const next = new URLSearchParams(params);
    if (value === "all") next.delete("status"); else next.set("status", value);
    next.delete("page");
    setParams(next);
  }
  function changePage(value) {
    const next = new URLSearchParams(params);
    if (value === 1) next.delete("page"); else next.set("page", value);
    setParams(next);
  }
  return { status, page, q, search, setSearch, changeStatus, changePage };
}

export function OwnerFilters({ list, options, placeholder }) {
  return <div className="owner-filters">
    <label className="owner-search"><OwnerIcon name="search" size={18} />
      <input type="search" aria-label={placeholder} placeholder={placeholder} maxLength={100} value={list.search}
        onChange={event => list.setSearch(event.target.value)} />
    </label>
    <select aria-label="الحالة" value={list.status} onChange={event => list.changeStatus(event.target.value)}>
      {options.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select>
  </div>;
}

export function OwnerPagination({ page, pages, changePage }) {
  if (pages <= 1 && page <= 1) return null;
  return <nav className="owner-pagination" aria-label="صفحات النتائج">
    <button disabled={page <= 1} className="owner-button" onClick={() => changePage(Math.max(1, Math.min(page - 1, pages)))}>السابق</button>
    <span dir="ltr">{page} / {pages}</span>
    <button disabled={page >= pages} className="owner-button" onClick={() => changePage(page + 1)}>التالي</button>
  </nav>;
}

export async function shareOwnerUrl(url, title) {
  if (navigator.share) {
    await navigator.share({ title, url });
  } else {
    await navigator.clipboard.writeText(url);
    return "تم نسخ الرابط.";
  }
  return "";
}

export function ownerPublicUrl(store) {
  return new URL(`/store/${encodeURIComponent(store.slug)}`, import.meta.env.PUBLIC_SITE_URL || window.location.origin).href;
}

function DashboardNav({ root, family }) {
  const items = [
    ["home", "", "الرئيسية"], ["orders", "/orders", "الطلبات"], ["products", "/products", "المنتجات"],
    ["studio", "/studio", family ? "تصميم المشروع" : "تصميم المتجر"], ["more", "/more", "المزيد"]
  ];
  const { pathname } = useLocation();
  const secondary = ["/settings", "/subscription", "/analytics", "/app"].some(part => pathname === root + part);
  return <nav className="owner-nav" aria-label="أقسام الإدارة">
    {items.map(([icon, suffix, label]) => <NavLink key={icon} to={root + suffix} end={!suffix}
      className={({ isActive }) => isActive || icon === "more" && secondary ? "is-active" : ""}>
      <OwnerIcon name={icon} /><span>{label}</span>
    </NavLink>)}
  </nav>;
}

export default function OwnerDashboard({ storeType = "store" }) {
  const { user } = useAuth();
  const family = storeType === "family-production";
  const root = ownerRoot(storeType);
  const { pathname, hash } = useLocation();
  const { data: store, error, loading, reload } = useOwnerResource("/stores/me", { storeType, view: "summary" });
  const context = { store, storeType, family, root, can: store?.capabilities || {}, reload,
    archive: user?.role === "seller",
    manage: ["seller", "user"].includes(user?.role) && store?.status === "active" && store?.isSubscriptionActive === true };
  const oldAnchors = { "#products": "/products", "#customization": "/settings", "#subscription": "/subscription", "#store-analytics": "/analytics" };
  const destination = pathname === root ? oldAnchors[hash] : null;
  return <div className="owner-dashboard" dir="rtl">
    <style>{ownerStyles}</style>
    <div className="owner-frame">
      <aside className="owner-side">
        <div className="owner-brand">
          {store?.logo ? <img src={uploadsUrl(store.logo, "thumb")} alt="" width="40" height="40" /> : <span className="owner-brand-mark"><OwnerIcon name="products" /></span>}
          <div><span>{family ? "إدارة الأسرة المنتجة" : "إدارة المتجر"}</span><strong>{store?.storeName || (family ? "مشروعي" : "متجري")}</strong></div>
        </div>
        <DashboardNav root={root} family={family} />
        <div className="owner-workspace-links">
          <Link to={family ? "/my-store" : "/my-family-production"}>{family ? "الانتقال إلى متجري" : "الانتقال إلى مشروع الأسرة"}</Link>
          <Link to="/account">حسابي في سوقك</Link>
        </div>
      </aside>
      <main className="owner-main">
        {loading ? <OwnerLoading /> : error ? <OwnerState title="تعذّر فتح لوحة الإدارة" detail={error} error>
          <button className="owner-button" onClick={reload}>إعادة المحاولة</button>
        </OwnerState> : !store ? <OwnerState title={family ? "لا يوجد مشروع أسرة لهذا الحساب" : "لا يوجد متجر لهذا الحساب"}>
          <Link className="owner-button owner-primary" to={family ? "/family-production/register" : "/seller/store/create"}>تسجيل نشاط</Link>
        </OwnerState> : destination ? <Navigate to={root + destination} replace /> :
          <Suspense fallback={<OwnerLoading />}><Outlet context={context} /></Suspense>}
      </main>
    </div>
  </div>;
}

import React, { useState } from "react";
import { Link } from "react-router-dom";
import { getStoreStatusLabel } from "../utils/storeArabicLabels.js";
import { OwnerHeading, OwnerIcon, OwnerLoading, OwnerState, ownerMoney, ownerPublicUrl, shareOwnerUrl, useOwner, useOwnerResource } from "./OwnerDashboard.jsx";

export default function StoreOwnerHome() {
  const { store, storeType, root, can, family, manage } = useOwner();
  const { data, error, loading, reload } = useOwnerResource("/stores/owner/overview", { storeType });
  const [shareFeedback, setShareFeedback] = useState("");
  const publicUrl = store.effectiveStatus === "active" && store.slug ? ownerPublicUrl(store) : "";
  async function share() {
    try {
      setShareFeedback(await shareOwnerUrl(publicUrl, store.storeName));
    } catch (error) {
      if (error.name !== "AbortError") setShareFeedback("تعذّرت المشاركة. افتح الواجهة العامة لنسخ رابطها.");
    }
  }
  return <>
    <OwnerHeading title="الرئيسية" />
    <section className="owner-card owner-hero">
      <div className="owner-row"><h2>{store.storeName}</h2><span className="owner-badge">{getStoreStatusLabel(store.effectiveStatus || store.status)}</span></div>
      <div className="owner-action-row mt-3">
        {publicUrl && <><a className="owner-button" href={publicUrl} target="_blank" rel="noreferrer"><OwnerIcon name="external" size={17} />عرض {family ? "المشروع" : "المتجر"}</a>
          <button className="owner-button" onClick={share}><OwnerIcon name="share" size={17} />مشاركة</button></>}
        {manage && <Link className="owner-button" to={`/add-product?storeProduct=1&storeType=${storeType}`}><OwnerIcon name="plus" size={17} />إضافة منتج</Link>}
      </div>
      {shareFeedback && <p className="owner-muted mt-2" role="status">{shareFeedback}</p>}
    </section>
    {store.status === "rejected" && <div className="owner-alert">
      <p>{store.rejectedReason || "رُفض طلب النشاط."}</p>
      <Link to={family ? "/family-production/register" : "/seller/store/create"} className="owner-button mt-2">إعادة التقديم</Link>
    </div>}
    {store.status === "pending" && <p className="owner-alert" role="status">طلب تسجيل النشاط قيد المراجعة.</p>}
    {store.pendingRenewal && <Link className="owner-alert" to={root + "/subscription"}>طلب تجديد الاشتراك قيد المراجعة.</Link>}
    {!manage && store.status === "active" && !store.pendingRenewal && <Link className="owner-alert" to={root + "/subscription"}>الاشتراك غير نشط. راجع حالة الاشتراك.</Link>}
    {loading && <OwnerLoading />}
    {error && <OwnerState title="تعذّر تحميل الملخص" detail={error} error><button className="owner-button" onClick={reload}>إعادة المحاولة</button></OwnerState>}
    {data && <div className="grid gap-3" data-overview-ready>
      <div className={can.orders ? "owner-pair" : "grid gap-3"}>
        {can.orders && <Link to={root + "/orders?status=new"} className="owner-card">
          <h2>طلبات تحتاج إجراءً</h2><p className="owner-number">{data.needsAction}</p>
          <p className="owner-muted">الطلبات الجديدة</p>
        </Link>}
        <Link to={root + "/products"} className="owner-card">
          <h2>المنتجات المتاحة</h2><p className="owner-number">{data.available} <small className="owner-muted">من {data.products}</small></p>
        </Link>
      </div>
      {data.lowStock > 0 && <Link to={root + "/products?status=low"} className="owner-card owner-link-card">
        <div><h2>مخزون منخفض</h2><p className="owner-muted">{data.lowStock} منتج بكميات {data.lowStockThreshold} أو أقل</p></div>
        <OwnerIcon name="arrow" size={18} />
      </Link>}
      {data.sales && <section className="owner-card">
        <h2>المبيعات المكتملة</h2><p className="owner-muted">طلبات أُنشئت خلال آخر 30 يومًا وأُكملت</p>
        {data.sales.length ? <dl className="owner-stat-list">{data.sales.map(row => <div key={row.currency}>
          <dt>{row.currency || "—"}</dt><dd><bdi>{ownerMoney(row.total, row.currency)}</bdi></dd>
        </div>)}</dl> : <p className="owner-muted mt-2">لا توجد مبيعات مكتملة في هذه الفترة.</p>}
      </section>}
    </div>}
  </>;
}

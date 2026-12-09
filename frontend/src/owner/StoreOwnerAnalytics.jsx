import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { OwnerHeading, OwnerLoading, OwnerState, ownerMoney, useOwner, useOwnerResource } from "./OwnerDashboard.jsx";

export default function StoreOwnerAnalytics() {
  const { storeType, root, can } = useOwner();
  const [params, setParams] = useSearchParams();
  const range = ["1d", "7d", "30d"].includes(params.get("range")) ? params.get("range") : "7d";
  const { data, loading, error, reload } = useOwnerResource("/stores/owner/analytics", { storeType, range }, can.analytics);
  const [showChart, setShowChart] = useState(false);
  const peak = Math.max(1, ...((data?.dailyViews || []).map(day => day.views)));
  return <>
    <OwnerHeading title="الإحصائيات" />
    {!can.analytics ? <OwnerState title="الإحصائيات غير متاحة في الباقة الحالية"><Link className="owner-button" to={root + "/subscription"}>عرض الباقة</Link></OwnerState> : <>
      <div className="owner-action-row" aria-label="الفترة الزمنية">{[["1d", "اليوم"], ["7d", "آخر 7 أيام"], ["30d", "آخر 30 يومًا"]].map(([id, label]) =>
        <button key={id} className={`owner-button ${id === range ? "owner-primary" : ""}`} aria-pressed={id === range} onClick={() => setParams({ range: id })}>{label}</button>)}</div>
      {loading && <OwnerLoading />}
      {error && <OwnerState title="تعذّر تحميل الإحصائيات" detail={error} error><button className="owner-button" onClick={reload}>إعادة المحاولة</button></OwnerState>}
      {data && <>
        <section className="owner-card"><h2>الزيارات</h2><dl className="owner-stat-list">
          <div><dt>واجهة المتجر</dt><dd>{data.storeViews}</dd></div><div><dt>صفحات المنتجات</dt><dd>{data.productViews}</dd></div>
        </dl>
        <button className="owner-button mt-2" onClick={() => setShowChart(value => !value)} aria-expanded={showChart}>{showChart ? "إخفاء التوزيع اليومي" : "عرض التوزيع اليومي"}</button>
        {showChart && <ol className="owner-chart" aria-label="الزيارات حسب اليوم">{data.dailyViews.map(day => <li key={day.date}>
          <span><bdi>{day.date}</bdi></span><meter min="0" max={peak} value={day.views} aria-label={`زيارات ${day.date}`} /><strong>{day.views}</strong>
        </li>)}</ol>}
        </section>
        {can.orders && <section className="owner-card"><h2>الطلبات والمبيعات</h2>
          <p className="owner-muted">بحسب تاريخ إنشاء الطلب. المبيعات تحسب الطلبات المكتملة بالعملة المسجّلة.</p>
          <dl className="owner-stat-list"><div><dt>الطلبات</dt><dd>{data.orders.total}</dd></div><div><dt>الطلبات المكتملة</dt><dd>{data.orders.completed}</dd></div>
            {data.orders.completedValueByCurrency?.map(row => <div key={row.currency}><dt>{row.currency || "—"}</dt><dd><bdi>{ownerMoney(row.total, row.currency)}</bdi></dd></div>)}
          </dl>
        </section>}
        {!!data.topOrderedProducts?.length && <section className="owner-card"><h2>المنتجات الأكثر طلبًا</h2>
          <p className="owner-muted">الكميات في الطلبات غير الملغاة خلال الفترة.</p>
          <ol className="owner-stat-list">{data.topOrderedProducts.map(product => <li className="owner-row" key={product.productId}>
            <span>{product.title}</span><strong>{product.quantity}</strong>
          </li>)}</ol>
        </section>}
        <section className="owner-card"><h2>المنتجات الأكثر مشاهدة</h2>
          {data.topProducts.length ? <ol className="owner-stat-list">{data.topProducts.map(product => <li className="owner-row" key={product.productId}>
            <Link to={`${root}/products?q=${encodeURIComponent(product.title)}`}>{product.title}</Link><span>{product.views} مشاهدة</span>
          </li>)}</ol> : <p className="owner-muted">لا توجد مشاهدات مسجّلة في الفترة.</p>}
        </section>
      </>}
    </>}
  </>;
}

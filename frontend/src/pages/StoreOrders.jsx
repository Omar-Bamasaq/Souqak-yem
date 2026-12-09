import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { normalizeProtectedFilePath, useProtectedFiles } from "../lib/protectedFiles.js";
import { OwnerFilters, OwnerHeading, OwnerIcon, OwnerLoading, OwnerPagination, OwnerState, ownerDate, ownerMoney, useOwner, useOwnerList, useOwnerResource } from "../owner/OwnerDashboard.jsx";

const DocumentPreviewModal = lazy(() => import("../components/DocumentPreviewModal.jsx"));
const LABELS = { new: "جديد", processing: "قيد التجهيز", completed: "مكتمل", cancelled: "ملغي" };
const FILTERS = [["all", "كل الحالات"], ...Object.entries(LABELS)];
const TRANSITIONS = { new: ["processing", "cancelled"], processing: ["completed", "cancelled"] };
const ACTIONS = { processing: "بدء التجهيز", completed: "إكمال الطلب", cancelled: "إلغاء الطلب" };

function orderRef(id) { return String(id).slice(-8).toUpperCase(); }

function OrderBadge({ status }) {
  return <span className="owner-badge" data-tone={status === "new" ? "attention" : status === "cancelled" ? "muted" : undefined}>{LABELS[status] || status}</span>;
}

function OrdersLocked({ root }) {
  return <OwnerState title="استقبال الطلبات غير متاح في الباقة الحالية"><Link className="owner-button" to={root + "/subscription"}>عرض الباقة</Link></OwnerState>;
}

export default function StoreOrders() {
  const { root, storeType, can } = useOwner();
  const location = useLocation();
  const api = useApi();
  const list = useOwnerList();
  const readOnce = useRef(false);
  const { data, error, loading, reload } = useOwnerResource("/store-commerce/owner/orders",
    { storeType, status: list.status, q: list.q, page: list.page }, can.orders);
  useEffect(() => {
    if (!data?.notificationsEnabled || !data.newCount || readOnce.current) return;
    readOnce.current = true;
    api.patch("/store-commerce/owner/notifications/read", {}, { params: { storeType } })
      .then(() => window.dispatchEvent(new Event("notifications:refresh"))).catch(() => { readOnce.current = false; });
  }, [api, data?.notificationsEnabled, data?.newCount, storeType]);
  return <>
    <OwnerHeading title="الطلبات" detail={data ? `${data.total} نتيجة` : undefined} />
    {!can.orders ? <OrdersLocked root={root} /> : <>
      <OwnerFilters list={list} options={FILTERS} placeholder="ابحث باسم العميل أو رقم الطلب" />
      {loading && <OwnerLoading />}
      {error && <OwnerState title="تعذّر تحميل الطلبات" detail={error} error><button className="owner-button" onClick={reload}>إعادة المحاولة</button></OwnerState>}
      {data?.orders.length === 0 && <OwnerState title={list.q || list.status !== "all" ? "لا توجد طلبات مطابقة" : "لا توجد طلبات بعد"} />}
      {!!data?.orders.length && <ul className="owner-list">{data.orders.map(order => <li key={order._id}>
        <Link className="owner-list-item owner-link-card" to={`${root}/orders/${order._id}${location.search}`}>
          <div className="min-w-0"><div className="owner-action-row"><h2>{order.buyer?.name || "عميل"}</h2><OrderBadge status={order.status} /></div>
            <p className="owner-muted"><bdi>#{orderRef(order._id)}</bdi> · {ownerDate(order.createdAt)}</p></div>
          <div className="owner-action-row"><strong><bdi>{ownerMoney(order.total ?? order.totalAmount, order.currency)}</bdi></strong><OwnerIcon name="arrow" size={17} /></div>
        </Link>
      </li>)}</ul>}
      {data && <OwnerPagination page={list.page} pages={data.pages} changePage={list.changePage} />}
    </>}
  </>;
}

export function StoreOrderDetail() {
  const { root, storeType, can } = useOwner();
  const { orderId } = useParams();
  const location = useLocation();
  const [query] = useSearchParams();
  const archiveLink = `${root}/orders${location.search}`;
  const api = useApi();
  const { data, loading, error, reload } = useOwnerResource(`/store-commerce/owner/orders/${orderId}`, { storeType }, can.orders);
  const [previewDoc, setPreviewDoc] = useState("");
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const { urls, contentTypes, errors, loading: receiptLoading } = useProtectedFiles(api, [previewDoc]);
  const receiptKey = normalizeProtectedFilePath(previewDoc);
  async function update(status) {
    if (busy) return;
    if (status === "cancelled" && !window.confirm("إلغاء الطلب وإعادة كميات المنتجات المتتبعة إلى المخزون؟")) return;
    setBusy(true);
    setMessage(null);
    try {
      await api.patch(`/store-commerce/owner/orders/${orderId}/status`, { status }, { params: { storeType } });
      setMessage({ text: status === "cancelled" ? "تم إلغاء الطلب." : "تم تحديث حالة الطلب." });
      reload();
    } catch (requestError) {
      setMessage({ error: true, text: requestError.response?.data?.error || "تعذّر تغيير حالة الطلب." });
    } finally { setBusy(false); }
  }
  const payment = data?.storePaymentDetails;
  const shipping = data?.shippingDetails;
  return <>
    <OwnerHeading title="تفاصيل الطلب" detail={data ? `#${orderRef(data._id)} · ${ownerDate(data.createdAt)}` : undefined}>
      <Link className="owner-button" to={archiveLink}>العودة إلى {query.has("status") || query.has("q") ? "نتائج الطلبات" : "الطلبات"}</Link>
    </OwnerHeading>
    {!can.orders && <OrdersLocked root={root} />}
    {loading && <OwnerLoading />}
    {error && <OwnerState title="تعذّر تحميل الطلب" detail={error} error><button className="owner-button" onClick={reload}>إعادة المحاولة</button></OwnerState>}
    {message && <p className="owner-alert" role={message.error ? "alert" : "status"}>{message.text}</p>}
    {data && <>
      <section className="owner-card">
        <div className="owner-row"><OrderBadge status={data.status} /><strong><bdi>{ownerMoney(data.total ?? data.totalAmount, data.currency)}</bdi></strong></div>
        {!!TRANSITIONS[data.status]?.length && <div className="owner-action-row mt-3">
          {TRANSITIONS[data.status].map(status => <button key={status} disabled={busy} className={`owner-button ${status === "cancelled" ? "" : "owner-primary"}`}
            onClick={() => update(status)}>{ACTIONS[status]}</button>)}
        </div>}
      </section>
      <section className="owner-card"><h2>العميل</h2><p className="owner-muted">{data.buyer?.name || "الاسم غير متاح"}</p>
        {data.buyer?.phone && <a className="owner-button mt-2" href={`tel:${data.buyer.phone}`}>اتصال <bdi>{data.buyer.phone}</bdi></a>}
      </section>
      <section className="owner-card"><h2>المنتجات</h2><ul className="owner-stat-list">{data.items?.map((item, index) => <li className="owner-row" key={item._id || index}>
        <div><strong>{item.title}</strong><p className="owner-muted">الكمية {item.quantity}{item.isAvailableForDelivery ? " · توصيل متاح" : ""}</p></div>
        <bdi>{ownerMoney(item.subtotal, item.currency)}</bdi>
      </li>)}</ul></section>
      <section className="owner-card"><h2>الدفع</h2>
        {payment?.receiptImage ? <><dl className="owner-stat-list">
          <div><dt>البنك</dt><dd>{payment.bankName || "—"}</dd></div>
          <div><dt>صاحب الحساب</dt><dd>{payment.accountHolderName || "—"}</dd></div>
          <div><dt>رقم الحساب</dt><dd><bdi>{payment.accountNumber || "—"}</bdi></dd></div>
          <div><dt>تاريخ إرسال السند</dt><dd>{ownerDate(payment.submittedAt)}</dd></div>
        </dl><button className="owner-button mt-2" onClick={() => setPreviewDoc(payment.receiptImage)}>عرض سند التحويل</button></>
          : <p className="owner-muted">لا يوجد سند تحويل مرفق بهذا الطلب.</p>}
      </section>
      {(shipping?.company || shipping?.trackingNumber) && <section className="owner-card"><h2>التوصيل</h2>
        <dl className="owner-stat-list"><div><dt>شركة الشحن</dt><dd>{shipping.company || "—"}</dd></div>
          <div><dt>رقم التتبع</dt><dd><bdi>{shipping.trackingNumber || "—"}</bdi></dd></div></dl>
      </section>}
    </>}
    {previewDoc && !urls[receiptKey] && <p className="owner-muted" role="status">{errors[receiptKey] || "جارٍ تحميل سند التحويل…"}</p>}
    {previewDoc && urls[receiptKey] && <Suspense fallback={<OwnerLoading />}><DocumentPreviewModal
      isOpen onClose={() => setPreviewDoc("")} title="سند تحويل الطلب" src={urls[receiptKey] || ""}
      contentType={contentTypes[receiptKey]} loading={receiptLoading} error={errors[receiptKey]} /></Suspense>}
  </>;
}

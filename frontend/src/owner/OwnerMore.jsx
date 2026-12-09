import React, { useState } from "react";
import { Link } from "react-router-dom";
import { buildStorePwaAppUrl } from "../utils/storePwa.js";
import { OwnerHeading, OwnerIcon, OwnerState, shareOwnerUrl, useOwner } from "./OwnerDashboard.jsx";

export function OwnerMore() {
  const { root, family, can } = useOwner();
  const items = [
    ["/settings", "بيانات النشاط", "الهوية والتواصل والدفع والتوصيل"],
    ["/subscription", "الاشتراك", "الباقة والتجديد والمزايا"],
    ["/analytics", "الإحصائيات", can.analytics ? "المبيعات والزيارات" : "تتطلب باقة تدعم الإحصائيات"],
    ["/app", "تطبيق المتجر", can.pwa ? "عرض التطبيق ومشاركة رابط التثبيت" : "يتطلب باقة تدعم التطبيق"]
  ];
  if (can.discounts) items.push(["/products?status=discounts", "العروض", "المنتجات المخفّضة"]);
  return <>
    <OwnerHeading title="المزيد" />
    <div className="grid gap-2 md:grid-cols-2">{items.map(([path, title, detail]) => <Link key={path} to={root + path} className="owner-card owner-link-card">
      <div><h2>{title}</h2><p className="owner-muted">{detail}</p></div><OwnerIcon name="arrow" size={18} />
    </Link>)}</div>
    <div className="owner-action-row">
      <Link className="owner-button" to={family ? "/my-store" : "/my-family-production"}>{family ? "الانتقال إلى متجري" : "الانتقال إلى مشروع الأسرة"}</Link>
      <Link className="owner-button" to="/account">حسابي في سوقك</Link>
    </div>
  </>;
}

export function OwnerApp() {
  const { store, can, root } = useOwner();
  const [feedback, setFeedback] = useState("");
  const href = can.pwa ? buildStorePwaAppUrl(store._id, import.meta.env.VITE_STORE_PWA_ORIGIN || "https://apps.souqak-yem.com") : "";
  return <>
    <OwnerHeading title="تطبيق المتجر" />
    {href ? <section className="owner-card">
      <h2>{store.storeName}</h2><p className="owner-muted">يمكن للعملاء فتح التطبيق وتثبيته من رابط المشاركة.</p>
      <div className="owner-action-row mt-3">
        <a href={href} target="_blank" rel="noreferrer" className="owner-button owner-primary"><OwnerIcon name="external" size={18} />فتح التطبيق</a>
        <button className="owner-button" onClick={async () => {
          try { setFeedback(await shareOwnerUrl(href, store.storeName)); }
          catch (error) { if (error.name !== "AbortError") setFeedback("تعذّرت مشاركة الرابط."); }
        }}><OwnerIcon name="share" size={18} />مشاركة رابط التثبيت</button>
      </div>
      {feedback && <p role="status" className="owner-muted mt-2">{feedback}</p>}
    </section> : <OwnerState title="تطبيق المتجر غير متاح في الباقة الحالية"><Link className="owner-button" to={root + "/subscription"}>عرض الباقة</Link></OwnerState>}
  </>;
}

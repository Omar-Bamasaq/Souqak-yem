import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { uploadsUrl } from "../lib/uploads.js";
import { OwnerFilters, OwnerHeading, OwnerIcon, OwnerLoading, OwnerPagination, OwnerState, ownerMoney, useOwner, useOwnerList, useOwnerResource } from "./OwnerDashboard.jsx";

const FILTERS = [["all", "كل الحالات"], ["available", "متاحة"], ["unavailable", "غير متاحة"], ["pending", "قيد المراجعة"],
  ["rejected", "مرفوضة"], ["expired", "منتهية"], ["sold", "مباعة"], ["archived", "مؤرشفة"]];
const labels = Object.fromEntries(FILTERS);

function productStatus(product) {
  if (product.isArchived || product.status === "archived") return "archived";
  if (product.sold || product.status === "sold" || product.status === "SOLD") return "sold";
  if (product.status === "approved" && !(Date.parse(product.expiresAt) > Date.now())) return "expired";
  if (product.status === "approved") return product.isAvailable === false || product.isVisible === false || product.inventoryEnabled && product.stockQuantity === 0 ? "unavailable" : "available";
  return product.status;
}

function ProductQuickEdit({ product, storeType, can, onClose, onSaved }) {
  const api = useApi();
  const dialog = useRef(null);
  const [price, setPrice] = useState(product.price ?? "");
  const [available, setAvailable] = useState(product.isAvailable !== false);
  const [stock, setStock] = useState(product.stockQuantity ?? "");
  const [discount, setDiscount] = useState(product.discountEnabled === true);
  const [discountType, setDiscountType] = useState(product.discountType || "percentage");
  const [discountValue, setDiscountValue] = useState(product.discountValue || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const changes = {};
    if (!product.priceOnContact && String(price) !== String(product.price ?? "")) changes.price = Number(price);
    if (available !== (product.isAvailable !== false)) changes.isAvailable = available;
    if (can.inventory && product.inventoryEnabled && String(stock) !== String(product.stockQuantity ?? "")) {
      changes.inventoryEnabled = true;
      changes.stockQuantity = Number(stock);
    }
    if (can.discounts && (discount !== (product.discountEnabled === true) || (discount &&
      (discountType !== (product.discountType || "percentage") || Number(discountValue) !== Number(product.discountValue))))) {
      changes.discountEnabled = discount;
      if (discount) Object.assign(changes, { discountType, discountValue: Number(discountValue) });
    }
    if (!Object.keys(changes).length) return onClose();
    setBusy(true);
    setError("");
    try {
      await api.patch(`/ads/${product._id}`, { ...changes, ownerStoreType: storeType, expectedProductUpdate: product.updatedAt });
      onSaved();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذّر حفظ التعديلات.");
    } finally {
      setBusy(false);
    }
  }
  return <dialog className="owner-dialog" ref={dialog} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <form onSubmit={save}>
      <div className="owner-row"><strong>تعديل سريع</strong><button className="owner-button" type="button" onClick={onClose} disabled={busy}>إغلاق</button></div>
      <p>{product.title}</p>
      {!product.priceOnContact && <label>السعر<input type="number" min="0" step="0.01" inputMode="decimal" required value={price} onChange={event => setPrice(event.target.value)} /></label>}
      <label className="!flex items-center gap-2"><input type="checkbox" checked={available} onChange={event => setAvailable(event.target.checked)} />متاح للبيع</label>
      {can.inventory && product.inventoryEnabled && <label>الكمية في المخزون<input type="number" min="0" step="1" inputMode="numeric" required value={stock} onChange={event => setStock(event.target.value)} /></label>}
      {can.discounts && !product.priceOnContact && <>
        <label className="!flex items-center gap-2"><input type="checkbox" checked={discount} onChange={event => setDiscount(event.target.checked)} />خصم فعّال</label>
        {discount && <div className="owner-pair"><label>نوع الخصم<select value={discountType} onChange={event => setDiscountType(event.target.value)}><option value="percentage">نسبة</option><option value="fixed">مبلغ</option></select></label>
          <label>قيمة الخصم<input type="number" min={discountType === "percentage" ? "1" : "0.01"} max={discountType === "percentage" ? 99 : price} step="0.01" required value={discountValue} onChange={event => setDiscountValue(event.target.value)} /></label></div>}
      </>}
      {error && <p className="owner-alert" role="alert">{error}</p>}
      <button className="owner-button owner-primary" disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ التعديلات"}</button>
    </form>
  </dialog>;
}

export default function StoreOwnerProducts() {
  const { storeType, family, can, manage, archive: canArchive, store } = useOwner();
  const location = useLocation();
  const api = useApi();
  const list = useOwnerList();
  const { data, loading, error, reload } = useOwnerResource("/stores/owner/products", { storeType, status: list.status, page: list.page, q: list.q });
  const [editing, setEditing] = useState(null);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const marked = (data?.products || []).filter(product => selected.includes(product._id) && !product.isArchived);
  const options = [...FILTERS, ...(can.inventory ? [["low", "مخزون منخفض"]] : []), ...(can.discounts ? [["discounts", "مخفّضة"]] : [])];
  const editSuffix = `storeProduct=1&storeType=${storeType}`;
  const formState = { ownerListQuery: location.search };
  const limit = store.subscription?.plan?.limits?.maxProducts;
  async function archive() {
    if (!marked.length || busy || !window.confirm(`أرشفة ${marked.length} من المنتجات المحددة؟`)) return;
    setBusy(true);
    let failures = 0;
    for (const product of marked) {
      try { await api.patch(`/ads/${product._id}/close`, { reason: "archive", ownerStoreType: storeType }); }
      catch { failures += 1; }
    }
    setFeedback(failures ? `تمت أرشفة ${marked.length - failures}. تعذّرت أرشفة ${failures}.` : "تمت أرشفة المنتجات المحددة.");
    setSelected([]);
    setBusy(false);
    reload();
  }
  return <>
    <OwnerHeading title={family ? "منتجات المشروع" : "المنتجات"} detail={data ? `${data.total} نتيجة${limit > 0 ? ` · حد الباقة ${limit}` : ""}` : undefined}>
      {manage && <Link className="owner-button owner-primary" to={`/add-product?${editSuffix}`} state={formState}><OwnerIcon name="plus" size={17} />إضافة منتج</Link>}
    </OwnerHeading>
    <OwnerFilters list={list} options={options} placeholder="ابحث باسم المنتج أو التصنيف" />
    {feedback && <p className="owner-alert" role="status">{feedback}</p>}
    {marked.length > 0 && <div className="owner-card owner-row"><span>{marked.length} محددة في هذه الصفحة</span>
      <button className="owner-button" onClick={archive} disabled={busy}>{busy ? "جارٍ الأرشفة…" : "أرشفة المحدد"}</button></div>}
    {loading && <OwnerLoading />}
    {error && <OwnerState error title="تعذّر تحميل المنتجات" detail={error}><button className="owner-button" onClick={reload}>إعادة المحاولة</button></OwnerState>}
    {data && <>
      {data.products.length ? <ul className="owner-list">{data.products.map(product => {
        const status = productStatus(product);
        const photo = product.images?.[0];
        return <li className="owner-list-item" key={product._id}>
          <div className="owner-item-main">
            {manage && canArchive && status !== "archived" && <label className="owner-select-box"><input type="checkbox" checked={selected.includes(product._id)}
              onChange={() => setSelected(current => current.includes(product._id) ? current.filter(id => id !== product._id) : [...current, product._id])}
              aria-label={`تحديد ${product.title}`} /></label>}
            {photo ? <img className="owner-thumb" src={uploadsUrl(photo, "thumb")} alt="" loading="lazy" /> : <span className="owner-thumb"><OwnerIcon name="image" /></span>}
            <div className="min-w-0"><h2>{product.title}</h2>
              <p className="owner-muted"><bdi>{product.priceOnContact ? "السعر عند التواصل" : ownerMoney(product.price, product.currency)}</bdi>{product.categoryId?.name ? ` · ${product.categoryId.name}` : ""}</p>
              <div className="owner-action-row mt-1"><span className="owner-badge" data-tone={status === "available" ? undefined : "muted"}>{labels[status] || "قيد المراجعة"}</span>
                {can.inventory && product.inventoryEnabled && <span className="owner-badge" data-tone={product.stockQuantity <= 5 ? "attention" : undefined}>المخزون {product.stockQuantity ?? "—"}</span>}
                {can.discounts && product.discountEnabled && <span className="owner-badge">خصم</span>}
              </div>
            </div>
          </div>
          {manage && status !== "archived" && <div className="owner-action-row">
            {product.updatedAt && ["available", "unavailable", "pending"].includes(status) && <button className="owner-button" onClick={() => setEditing(product)}>تعديل سريع</button>}
            <Link className="owner-button" to={`/edit-ad/${product._id}?${editSuffix}`} state={formState}>تعديل المنتج</Link>
          </div>}
        </li>;
      })}</ul> : <OwnerState title={list.q || list.status !== "all" ? "لا توجد منتجات مطابقة" : "لا توجد منتجات بعد"} />}
      <OwnerPagination page={list.page} pages={data.pages} changePage={list.changePage} />
    </>}
    {editing && <ProductQuickEdit product={editing} storeType={storeType} can={can} onClose={() => setEditing(null)}
      onSaved={() => { setEditing(null); setFeedback("تم حفظ المنتج."); reload(); }} />}
  </>;
}

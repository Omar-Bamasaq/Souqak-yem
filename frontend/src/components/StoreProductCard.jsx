import React from "react";
import { Link } from "react-router-dom";
import { uploadsUrl } from "../lib/uploads.js";
import { getStoreCurrencyLabel } from "../utils/storeArabicLabels.js";
import { ShopIcon } from "./StoreSurface.jsx";

const number = new Intl.NumberFormat("ar-YE", { maximumFractionDigits: 2 });

export default function StoreProductCard({ product, onAddToCart, buying, cartPending = false }) {
  const value = product.unitPrice ?? product.price;
  const price = Number(value);
  const original = Number(product.originalPrice ?? product.price);
  const priced = value != null && !product.priceOnContact && Number.isFinite(price) && price >= 0;
  const discount = priced && product.discountEnabled && Number.isFinite(original) && original > price;
  const amount = discount ? Math.max(1, Math.round(100 * (original - price) / original)) : 0;
  const outOfStock = (product.inventoryEnabled === true && product.stockQuantity != null && Number(product.stockQuantity) === 0)
    || product.isAvailable === false;
  const photo = product.images?.[0];
  const path = `/ad/${product._id}`;
  const currency = getStoreCurrencyLabel(product.currency);
  return <article className="shop-product">
    <Link className="shop-product-media" to={path} aria-label={product.title}>
      {photo ? <picture>
        <source media="(min-width: 560px)" srcSet={uploadsUrl(photo, "med")} />
        <img src={uploadsUrl(photo, "thumb")} alt="" loading="lazy" decoding="async" />
      </picture> : <span className="shop-product-placeholder"><ShopIcon name="image" size={26} /></span>}
      {discount && <span className="shop-discount">خصم {number.format(amount)}٪</span>}
    </Link>
    <div className="shop-product-info">
      <Link to={path} className="shop-product-title">{product.title}</Link>
      {priced ? <div className="shop-product-pricing">
        <div className="shop-price"><bdi>{number.format(price)}</bdi> <small>{currency}</small></div>
        {discount && <s className="shop-original" aria-label={`السعر السابق ${number.format(original)} ${currency}`}><bdi>{number.format(original)}</bdi></s>}
      </div> : <p className="shop-price-on-contact">السعر عند التواصل</p>}
      <div className="shop-product-bottom">
        {outOfStock ? <span className="shop-stock is-unavailable">غير متوفر</span>
          : product.isAvailableForDelivery === true ? <span className="shop-stock">توصيل متاح</span>
            : product.inventoryEnabled === true ? <span className="shop-stock">متوفر</span> : null}
        {onAddToCart && priced && product.adType !== "order" && (
          <button type="button" className="shop-add" onClick={() => onAddToCart(product)}
            disabled={outOfStock || buying || cartPending} aria-label={`أضف للسلة: ${product.title}`}>
            <ShopIcon name="plus" size={17} /><span>{buying ? "جارٍ الإضافة" : "أضف للسلة"}</span>
          </button>
        )}
      </div>
    </div>
  </article>;
}

import React from "react";
import { uploadsUrl } from "../lib/uploads.js";
import { getStoreDesignColors, getStoreDesignPresentation, safeStoreWebLink } from "../utils/storeDesign.js";
import StoreIdentity from "./StoreIdentity.jsx";
import "./storefront.css";

const icons = {
  bag: "M4 8h16l1 13H3L4 8Zm4 0V6a4 4 0 0 1 8 0v2", plus: "M12 5v14M5 12h14",
  search: "M15 15l5 5m-3-10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  call: "M7 3l3 4-2 3a13 13 0 0 0 6 6l3-2 4 3-1 3C10 23 1 14 3 4l4-1Z",
  chat: "M20.5 11.5a8.5 8.5 0 0 1-12.9 7.3L3 20l1.2-4.1a8.5 8.5 0 1 1 16.3-4.4Z",
  image: "M3 5h18v14H3zm1 12 6-6 4 4 2-2 4 4M8 9h.01",
  chevron: "m14 6-6 6 6 6", download: "M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4"
};

export function ShopIcon({ name, size = 20 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>;
}

export function normalizeWhatsAppPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "").replace(/^00/, "");
  return digits.length >= 8 ? `https://wa.me/${digits}` : null;
}

const socialLabels = {
  facebook: "فيسبوك", instagram: "إنستغرام", tiktok: "تيك توك",
  youtube: "يوتيوب", whatsappChannel: "قناة واتساب"
};

export function storeContactLinks(store) {
  const contact = store.contact || {};
  const phones = contact.phones?.filter(item => item?.value).map(item => item.value) || [];
  const whatsapps = contact.whatsapp?.filter(item => item?.value).map(item => item.value) || [];
  if (!phones.length && contact.phone) phones.push(contact.phone);
  if (!whatsapps.length && contact.primaryWhatsApp) whatsapps.push(contact.primaryWhatsApp);
  return [
    ...phones.map(value => ({ href: `tel:${value}`, text: value, title: "اتصل", icon: "call", numeric: true })),
    ...whatsapps.map(value => ({ href: normalizeWhatsAppPhone(value), text: whatsapps.length > 1 ? value : "واتساب", title: "واتساب", icon: "chat", numeric: whatsapps.length > 1 })),
    { href: contact.email ? `mailto:${contact.email}` : null, text: "البريد الإلكتروني" },
    { href: safeStoreWebLink(contact.mapsUrl), text: "الموقع على الخريطة" },
    ...Object.entries(socialLabels).map(([key, text]) => ({ href: safeStoreWebLink(store.social?.[key]), text }))
  ].filter(item => item.href);
}

export default function StoreSurface({ store, design, children, onCart, cartPath, cartCount, footerActions, marketHref = "/", preview = false }) {
  const template = getStoreDesignPresentation(design.templateId);
  const theme = design.theme;
  const { storefrontColor, storefrontTextColor } = getStoreDesignColors(design, store);
  const contactLinks = storeContactLinks(store);
  const directContact = contactLinks.find(item => item.icon === "chat") || contactLinks.find(item => item.icon === "call");
  const hasBanner = design.sections.some(section => section.enabled && (section.type === "banner"
    ? section.props.image || section.props.title || section.props.text
    : section.type === "slideshow" && section.props.slides.length));
  const style = {
    "--shop-page": theme?.pageBackgroundColor || template.pageBackgroundColor,
    "--shop-ink": theme?.secondaryColor || template.secondaryColor,
    "--shop-accent": storefrontColor, "--shop-on-accent": storefrontTextColor,
    "--shop-identity": theme?.storeInfoBackgroundColor || "#fff",
    fontFamily: { cairo: "Cairo, sans-serif", tajawal: "Tajawal, sans-serif" }[theme?.font]
  };
  return <div dir="rtl" className={preview ? "shop-surface" : "shop-surface storefront-page"} data-shop-layout={template.layout} style={style}>
    <header className="shop-header">
      <div className="shop-width shop-topbar">
        <StoreIdentity store={store} />
        <nav aria-label="التنقل في المتجر" className="shop-top-actions">
          <a className="shop-icon-button" href="#products" aria-label="تصفح المنتجات"><ShopIcon name="search" /></a>
          {contactLinks.length > 0 && <a href={contactLinks.length > 1 || !directContact ? "#store-contact" : directContact.href} className="shop-icon-button"
            aria-label="تواصل مع المتجر" {...(contactLinks.length === 1 && directContact?.href.startsWith("https:") ? { target: "_blank", rel: "noreferrer" } : {})}>
            <ShopIcon name={directContact?.icon || "chat"} />
          </a>}
          {store.cartEnabled && (cartPath || preview) && <a className="shop-icon-button shop-bag" href={cartPath || "#products"}
            onClick={onCart} aria-label={`فتح سلة المتجر${cartCount > 0 ? `، ${cartCount} منتجات` : ""}`}>
            <ShopIcon name="bag" />{cartCount > 0 && <span>{cartCount > 99 ? "99+" : cartCount}</span>}
          </a>}
        </nav>
      </div>
    </header>
    <main className="shop-width shop-main">
      {!hasBanner && store.cover && (
        <picture className="shop-cover">
          <source media="(min-width: 720px)" srcSet={uploadsUrl(store.cover)} />
          <img src={uploadsUrl(store.cover, "med")} alt="" fetchPriority="high" decoding="async" />
        </picture>
      )}
      {children}
    </main>
    <footer id="store-contact" className="shop-footer">
      <div className="shop-width shop-footer-inner">
        <div className="shop-footer-about">
          <strong>{store.storeName}</strong>
          {store.description && <p>{store.description}</p>}
          {store.location && <p>{store.location}</p>}
        </div>
        {!!contactLinks.length && <div className="shop-footer-links">
          <h2>التواصل</h2>
          <ul>{contactLinks.map((item, index) => <li key={item.href + index}>
            <a href={item.href} aria-label={item.title ? `${item.title} ${item.numeric ? item.text : ""}`.trim() : undefined}
              target={item.href.startsWith("http") ? "_blank" : undefined} rel={item.href.startsWith("http") ? "noreferrer" : undefined}>
              {item.icon && <ShopIcon name={item.icon} size={16} />}<span dir={item.numeric ? "ltr" : undefined}>{item.text}</span>
            </a>
          </li>)}</ul>
        </div>}
        {footerActions}
      </div>
      <div className="shop-width shop-footer-end"><a href="#products">المنتجات</a><a href={marketHref}>سوقك</a></div>
    </footer>
  </div>;
}

import React from "react";
import StoreProductCard from "./StoreProductCard.jsx";
import StoreSlideshow from "./StoreSlideshow.jsx";
import { ShopIcon } from "./StoreSurface.jsx";
import { uploadsUrl } from "../lib/uploads.js";
import { getStoreDesignPresentation } from "../utils/storeDesign.js";
import { getStoreTemplateConfig } from "../utils/storeTemplates.js";

export default function StoreDesignRenderer({
  store, design, catalog: {
    ads = [], total = 0, pages = 1, page = 1, status = "ready", productView = "products",
    categoryOptions = [], selectedCategory = "all", storeSearch = "", onSelectCategory,
    onSearchChange, onPageChange, onProductViewChange, onRetry
  } = {},
  collectionProducts = [], collections = {}, resolveImage = uploadsUrl, wrapSection, onAddToCart, buyingProductId, cartPending
}) {
  const { presentation } = getStoreDesignPresentation(design.templateId);
  const config = getStoreTemplateConfig(presentation);
  const theme = design.theme;
  const enabled = design.sections.filter(section => section.enabled);
  const storyId = enabled.find(section => section.type === "story" && (section.props.text || section.props.images.length))?.id;
  const buttonTargets = { products: "#products", story: storyId ? `#${storyId}` : "#products", contact: "#store-contact" };
  const allowOffers = store.discountsEnabled === true || productView === "discounts";
  const collectionById = new Map(collectionProducts
    .filter(product => String(product.storeProfileId?._id || product.storeProfileId || "") === String(store._id))
    .map(product => [String(product._id), product]));
  const imageHero = enabled.find(section => ["banner", "slideshow", "image", "catalog", "productCollection"].includes(section.type))?.id;

  const chooseCategory = (id, event) => {
    if (!onSelectCategory) return;
    onSelectCategory(id);
    const document = event.currentTarget.ownerDocument;
    const window = document.defaultView;
    const next = document.getElementById("products");
    if (next && next.getBoundingClientRect().top > window.innerHeight * .6) {
      next.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  };
  const categories = (items, illustrated = false) => {
    const artwork = new Map((items || []).map(item => [item.categoryId, item]));
    const choices = illustrated ? categoryOptions : [{ id: "all", name: "الكل" }, ...categoryOptions];
    return <div className={illustrated ? "shop-category-artwork" : "shop-category-tabs"} aria-label={config.categoryLabel}>
      {choices.map(category => {
        const item = artwork.get(category.id);
        const image = item?.image && resolveImage(item.image, "thumb");
        return <button key={category.id} type="button" aria-pressed={selectedCategory === category.id}
          onClick={event => illustrated ? chooseCategory(category.id, event) : onSelectCategory?.(category.id)}>
          {illustrated && (image ? <img src={image} alt={item.alt || ""} loading="lazy" decoding="async" /> : <span aria-hidden="true">{Array.from(category.name)[0]}</span>)}
          <strong>{category.name}</strong>
        </button>;
      })}
    </div>;
  };
  const cards = (products, kind) => (
    <div className="shop-products" data-shop-grid={kind} data-card-style={theme?.cardStyle || "default"}>
      {products.map(product => <StoreProductCard key={product._id} product={product} onAddToCart={onAddToCart}
        buying={buyingProductId === String(product._id)} cartPending={cartPending} />)}
    </div>
  );
  const renderCatalog = () => (
    <section id="products" className="shop-catalog shop-block" aria-label="الكتالوج">
      <div className="shop-section-heading">
        <h2>{productView === "discounts" ? "العروض والتخفيضات" : config.catalogTitle}</h2>
        {status === "ready" && <span className="shop-result-count">{total} {productView === "discounts" ? "عرض" : "منتج"}</span>}
      </div>
      <div className="shop-catalog-tools">
        <label htmlFor="store-product-search" className="shop-search">
          <ShopIcon name="search" size={19} />
          <input id="store-product-search" type="search" value={storeSearch} onChange={event => onSearchChange?.(event.target.value)}
            readOnly={!onSearchChange} placeholder={config.searchPlaceholder} aria-label={config.searchLabel} />
        </label>
        {allowOffers && <button type="button" className="shop-offers" aria-pressed={productView === "discounts"}
          onClick={() => onProductViewChange?.(productView === "discounts" ? "products" : "discounts")}>العروض والتخفيضات</button>}
      </div>
      {!!categoryOptions.length && categories()}
      <div className="shop-results" aria-busy={status === "loading"}>
        {status === "loading" && <p className="shop-empty" role="status">جارٍ تحميل المنتجات…</p>}
        {status === "error" && <div className="shop-empty"><p role="alert">تعذّر تحميل المنتجات.</p>
          <button type="button" className="shop-outline" onClick={onRetry}>إعادة المحاولة</button></div>}
        {status === "ready" && (ads.length ? cards(ads, "catalog") : (
          <div className="shop-empty">
            <ShopIcon name="bag" size={30} />
            <h3>{productView === "discounts" ? "لا توجد عروض حاليًا" : config.emptyTitle}</h3>
            {(selectedCategory !== "all" || storeSearch || productView === "discounts") && (
              <button type="button" className="shop-outline" onClick={() => { onSelectCategory?.("all"); onSearchChange?.(""); if (productView === "discounts") onProductViewChange?.("products"); }}>عرض كل المنتجات</button>
            )}
          </div>
        ))}
      </div>
      {status === "ready" && pages > 1 && <nav className="shop-pages" aria-label="صفحات الكتالوج">
        <button type="button" className="shop-outline" disabled={page <= 1} onClick={() => onPageChange?.(page - 1)}>السابق</button>
        <span dir="ltr">{page} / {pages}</span>
        <button type="button" className="shop-outline" disabled={page >= pages} onClick={() => onPageChange?.(page + 1)}>التالي</button>
      </nav>}
    </section>
  );
  const banner = (props, id, priority = false) => {
    if (!props.title && !props.text && !props.image) return null;
    const withCopy = Boolean(props.title || props.text || props.buttonLabel);
    const image = props.image && resolveImage(props.image, "med");
    return <div id={id} className="shop-banner" data-with-image={Boolean(image)} data-with-copy={withCopy}>
      {image && <picture className="shop-banner-photo">
        <source media="(min-width: 720px)" srcSet={resolveImage(props.image)} />
        <img src={image} alt={props.alt || ""} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} decoding="async" />
      </picture>}
      {withCopy && <div className="shop-banner-copy">
        {props.title && <h2>{props.title}</h2>}
        {props.text && <p>{props.text}</p>}
        {props.buttonLabel && <a href={buttonTargets[props.buttonTarget]} className="shop-primary">{props.buttonLabel}<ShopIcon name="chevron" size={16} /></a>}
      </div>}
    </div>;
  };
  const renderers = {
    catalog: renderCatalog,
    intro: ({ id }) => <section id={id} className="shop-block shop-intro"><h2>{config.intro?.title || store.activity?.name || store.storeName}</h2>
      {!store.description && config.intro?.description && <p>{config.intro.description}</p>}
    </section>,
    banner: ({ id, props }) => banner(props, id, id === imageHero),
    slideshow: ({ id, props }) => <StoreSlideshow id={id} {...props} renderSlide={slide => banner(slide, undefined, id === imageHero)} />,
    story: ({ id, props }) => (props.text || props.images.length) ? <section id={id} className="shop-block shop-story">
      <div><h2>{props.title || "قصتنا"}</h2>{props.text && <p>{props.text}</p>}</div>
      {!!props.images.length && <div className="shop-story-images">{props.images.map((image, index) => {
        const url = resolveImage(image, "med");
        return url && <img key={index} src={url} alt="" loading="lazy" decoding="async" />;
      })}</div>}
    </section> : null,
    categories: ({ id, props }) => categoryOptions.length ? <section id={id} className="shop-block">
      <div className="shop-section-heading"><h2>{props.title || config.categoryLabel}</h2></div>
      {categories(props.items, true)}
    </section> : null,
    productCollection: ({ id, props }) => {
      const ids = Object.hasOwn(collections, id) ? collections[id] : props.productIds;
      const products = ids.map(productId => collectionById.get(productId)).filter(Boolean);
      return products.length && productView === "products" ? <section id={id} className="shop-block shop-collection">
        <div className="shop-section-heading"><h2>{props.title || "مختارات المتجر"}</h2></div>
        {cards(products, "collection")}
      </section> : null;
    },
    text: ({ id, props }) => props.title || props.text ? <section id={id} className="shop-block shop-copy">
      {props.title && <h2>{props.title}</h2>}{props.text && <p>{props.text}</p>}
    </section> : null,
    image: ({ id, props }) => {
      const src = resolveImage(props.image, "med");
      return src ? <picture id={id} className="shop-standalone-image">
        <source media="(min-width: 720px)" srcSet={resolveImage(props.image)} />
        <img src={src} alt={props.alt} loading={id === imageHero ? "eager" : "lazy"} decoding="async" />
      </picture> : null;
    }
  };
  return <div dir="rtl" data-store-template={design.templateId} className="shop-sections" data-shop-spacing={theme?.spacing || "default"}
    style={{ "--shop-block": theme?.sectionBackgroundColor, "--shop-card": theme?.productCardBackgroundColor,
      fontFamily: { cairo: "Cairo, sans-serif", tajawal: "Tajawal, sans-serif" }[theme?.font] }}>
    {enabled.map(section => {
      const content = renderers[section.type]?.(section);
      return <React.Fragment key={section.id}>{wrapSection ? wrapSection(section, content) : content}</React.Fragment>;
    })}
  </div>;
}

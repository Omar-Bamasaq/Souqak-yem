import React, { useEffect, useState } from "react";
import StudioIcon from "./StudioIcon.jsx";
import { LABELS } from "./studioDesign.js";

export function Field({ label, value, change, max, multiline = false }) {
  const props = { value: value || "", onChange: event => change(event.target.value), maxLength: max };
  return <label className="studio-field"><span>{label}</span>{multiline ? <textarea {...props} rows={3} /> : <input {...props} />}</label>;
}

export function SelectField({ label, value, change, options }) {
  return <label className="studio-field"><span>{label}</span>
    <select value={value} onChange={event => change(event.target.value)}>
      {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  </label>;
}

function ImageField({ value, pick, remove, label = "اختيار صورة", disabled = false }) {
  return <div className="studio-image-field">
    <button type="button" className="studio-button studio-light" onClick={pick} disabled={disabled}><StudioIcon name="image" size={17} />{value ? "استبدال الصورة" : label}</button>
    {value && <button type="button" className="studio-icon studio-muted" aria-label="إزالة الصورة من العنصر" title="إزالة الصورة من العنصر" onClick={remove}><StudioIcon name="close" size={16} /></button>}
  </div>;
}

function BannerFields({ props, update, choose }) {
  return <>
    <ImageField value={props.image} pick={() => choose("image")} remove={() => update("image", "")} />
    <Field label="العنوان" max={100} value={props.title} change={value => update("title", value)} />
    <Field label="وصف مختصر" max={300} multiline value={props.text} change={value => update("text", value)} />
    {props.image && <Field label="وصف الصورة" max={160} value={props.alt} change={value => update("alt", value)} />}
    <Field label="نص الزر" max={30} value={props.buttonLabel} change={value => update("buttonLabel", value)} />
    {props.buttonLabel && <SelectField label="وجهة الزر" value={props.buttonTarget || "products"}
      change={value => update("buttonTarget", value)} options={[["products","الكتالوج"],["story","قصة المتجر"],["contact","التواصل"]]} />}
  </>;
}

function ProductFields({ props, update, setProps, api, catalogPath, knownProducts, discounts }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [results, setResults] = useState({ ads: [], pages: 1 });
  const [status, setStatus] = useState("loading");
  const selection = props.productIds || [];
  const manual = !props.source || props.source === "manual";
  useEffect(() => {
    if (!manual) return undefined;
    const controller = new AbortController();
    setStatus("loading");
    const timer = window.setTimeout(() => {
      api.get(catalogPath, { params: { page, q: query.trim() || undefined, limit: 12 }, signal: controller.signal })
        .then(({ data }) => { if (!controller.signal.aborted) { setResults(data); setStatus("ready"); } })
        .catch(() => { if (!controller.signal.aborted) setStatus("error"); });
    }, 240);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [api, catalogPath, manual, page, query]);

  const selectedOutsidePage = selection.filter(id => !results.ads.some(product => String(product._id) === id));
  const known = new Map(knownProducts.map(item => [String(item._id), item.title]));
  const sourceOptions = [["recent", "أحدث المنتجات"], ["featured", "المنتجات المميزة"], ["manual", "اختيار يدوي"]];
  if (discounts || props.source === "discounts") sourceOptions.splice(2, 0, ["discounts", "العروض والتخفيضات"]);
  return <>
    <Field label="عنوان المجموعة" max={100} value={props.title} change={value => update("title", value)} />
    <SelectField label="مصدر المنتجات" value={props.source || "manual"}
      change={source => setProps(current => ({ ...current, source, productIds: source === "manual" ? current.productIds : [] }))} options={sourceOptions} />
    {props.source === "discounts" && !discounts && <p className="studio-hint">العروض غير متاحة ضمن باقتك الحالية.</p>}
    {manual && <>
      <Field label="بحث في المنتجات" value={query} change={value => { setQuery(value); setPage(1); }} />
      <div className="studio-options" aria-label="منتجات المتجر">
        {selectedOutsidePage.map((id, index) => <label key={id}>
          <input type="checkbox" checked onChange={() => update("productIds", selection.filter(value => value !== id))} />
          {known.get(id) || `منتج محدد ${index + 1}`}
        </label>)}
        {status === "loading" && <p className="studio-hint" role="status">جارٍ تحميل المنتجات…</p>}
        {status === "error" && <p className="studio-hint" role="alert">تعذّر تحميل المنتجات.</p>}
        {status === "ready" && !results.ads.length && <p className="studio-hint">لا توجد منتجات مطابقة.</p>}
        {status === "ready" && results.ads.map(item => {
          const id = String(item._id);
          const checked = selection.includes(id);
          return <label key={id}><input type="checkbox" checked={checked} disabled={!checked && selection.length >= 8}
            onChange={() => update("productIds", checked ? selection.filter(value => value !== id) : [...selection, id])} />{item.title}</label>;
        })}
      </div>
      {status === "ready" && results.pages > 1 && <div className="studio-image-field">
        <button type="button" className="studio-button studio-light" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>السابقة</button>
        <button type="button" className="studio-button studio-light" disabled={page >= results.pages} onClick={() => setPage(value => value + 1)}>التالية</button>
      </div>}
    </>}
  </>;
}

export default function StudioInspector({ section, api, catalogPath, knownProducts, categories, discounts, setProps, chooseMedia, duplicate, remove, toggle, canDuplicate }) {
  const [slideIndex, setSlideIndex] = useState(0);
  if (!section) return <p className="studio-hint">اختر عنصرًا في المعاينة أو من قائمة العناصر لتعديله.</p>;
  const { type, props } = section;
  const update = (key, value) => setProps(current => ({ ...current, [key]: value }));
  const pick = (makeUpdate) => chooseMedia(id => setProps(current => makeUpdate(current, id)));
  const pickProperty = (key) => pick((current, id) => ({ ...current, [key]: id }));
  const slides = props.slides || [];
  const activeSlide = Math.min(slideIndex, slides.length - 1);
  const updateSlide = (current, key, value) => ({
    ...current,
    slides: (current.slides || []).map((slide, index) => index === activeSlide ? { ...slide, [key]: value } : slide)
  });

  const categoryItems = props.items || [];
  const imageForCategory = (categoryId, image) => ({
    items: [...categoryItems.filter(item => item.categoryId !== categoryId), ...(image ? [{ categoryId, image }] : [])]
  });

  return <div className="studio-inspector" aria-label={LABELS[type]}>
    <div className="studio-section-actions">
      {type !== "catalog" && <>
        <button type="button" className="studio-icon studio-light" aria-label={section.enabled ? "إخفاء العنصر" : "إظهار العنصر"} onClick={toggle}><StudioIcon name={section.enabled ? "eye" : "hidden"} size={17} /></button>
        <button type="button" className="studio-icon studio-light" aria-label="تكرار العنصر" disabled={!canDuplicate} onClick={duplicate}><StudioIcon name="copy" size={17} /></button>
        <button type="button" className="studio-icon studio-danger" aria-label="حذف العنصر" onClick={remove}><StudioIcon name="trash" size={17} /></button>
      </>}
    </div>
    {type === "catalog" && <p className="studio-hint">يظل الكتالوج متاحًا للزوار. يمكنك تغيير موضعه من قائمة العناصر.</p>}
    {type === "intro" && <p className="studio-hint">تستخدم المقدمة اسم المتجر ونشاطه الحاليين.</p>}
    {type === "banner" && <BannerFields props={props} update={update} choose={pickProperty} />}
    {type === "text" && <>
      <Field label="العنوان" max={100} value={props.title} change={value => update("title", value)} />
      <Field label="النص" max={1200} multiline value={props.text} change={value => update("text", value)} />
    </>}
    {type === "image" && <>
      <ImageField value={props.image} pick={() => pickProperty("image")} remove={() => update("image", "")} />
      <Field label="وصف الصورة" max={160} value={props.alt} change={value => update("alt", value)} />
    </>}
    {type === "story" && <>
      <Field label="عنوان القصة" max={100} value={props.title} change={value => update("title", value)} />
      <Field label="القصة" max={1200} multiline value={props.text} change={value => update("text", value)} />
      {(props.images || []).map((image, index) => <ImageField key={`${image}-${index}`} value={image}
        pick={() => pick((current, id) => ({ ...current, images: current.images.map((item, position) => index === position ? id : item) }))}
        remove={() => update("images", props.images.filter((_, position) => position !== index))} />)}
      {(props.images || []).length < 3 && <ImageField label="إضافة صورة للقصة" pick={() => pick((current, id) => ({ ...current, images: [...(current.images || []), id] }))} />}
    </>}
    {type === "slideshow" && <>
      <label className="studio-switch"><span>التشغيل التلقائي</span><input type="checkbox" checked={props.autoplay === true} onChange={event => update("autoplay", event.target.checked)} /></label>
      {props.autoplay && <SelectField label="المدة بين الشرائح" value={props.intervalMs || 7000}
        change={value => update("intervalMs", Number(value))} options={[5000, 7000, 10000, 15000].map(value => [value, `${value / 1000} ثانية`])} />}
      <div className="studio-chips" aria-label="شرائح العرض">
        {slides.map((_, index) => <button type="button" key={index} aria-pressed={activeSlide === index} onClick={() => setSlideIndex(index)}>{index + 1}</button>)}
        <button type="button" aria-label="إضافة شريحة" disabled={slides.length >= 6} onClick={() => {
          update("slides", [...slides, { title: "شريحة جديدة" }]); setSlideIndex(slides.length);
        }}><StudioIcon name="plus" size={15} /></button>
      </div>
      {activeSlide >= 0 && <>
        <BannerFields props={slides[activeSlide]} update={(key, value) => setProps(current => updateSlide(current, key, value))}
          choose={key => pick((current, id) => updateSlide(current, key, id))} />
        <button type="button" className="studio-button studio-danger" onClick={() => update("slides", slides.filter((_, index) => index !== activeSlide))}>حذف الشريحة</button>
      </>}
    </>}
    {type === "categories" && <>
      <Field label="عنوان التصنيفات" max={100} value={props.title} change={value => update("title", value)} />
      {categories.length ? categories.map(category => {
        const chosen = categoryItems.find(item => item.categoryId === category.id);
        return <div className="studio-category-field" key={category.id}>
          <span>{category.name}</span>
          <ImageField value={chosen?.image} label="إضافة صورة" disabled={!chosen && categoryItems.length >= 12} pick={() => pick((current, id) => ({ ...current, ...imageForCategory(category.id, id) }))}
            remove={() => setProps(current => ({ ...current, ...imageForCategory(category.id, "") }))} />
        </div>;
      }) : <p className="studio-hint">اختر تصنيفات المتجر من بياناته أولًا.</p>}
    </>}
    {type === "productCollection" && <ProductFields props={props} update={update} setProps={setProps} api={api} catalogPath={catalogPath}
      knownProducts={knownProducts} discounts={discounts} />}
  </div>;
}

const COLORS = [
  ["primaryColor", "اللون الأساسي", "#176b61"], ["secondaryColor", "العناوين", "#142d35"],
  ["pageBackgroundColor", "خلفية الصفحة", "#f2f7f5"], ["storeInfoBackgroundColor", "بيانات المتجر", "#ffffff"],
  ["sectionBackgroundColor", "خلفية العناصر", "#ffffff"], ["productCardBackgroundColor", "بطاقات المنتجات", "#ffffff"]
];

export function ThemeInspector({ theme, change }) {
  return <div className="studio-inspector">
    <div className="studio-swatches">{COLORS.map(([key, label, fallback]) => <label key={key}>
      <input type="color" value={theme?.[key]?.length === 7 ? theme[key] : fallback} onChange={event => change(key, event.target.value)} />
      <span>{label}</span>
    </label>)}</div>
    <SelectField label="الخط" value={theme?.font || "default"} change={value => change("font", value)} options={[["default","خط سوقك"],["cairo","Cairo"],["tajawal","Tajawal"]]} />
    <SelectField label="شكل البطاقات" value={theme?.cardStyle || "default"} change={value => change("cardStyle", value)} options={[["default","قياسي"],["soft","مستدير"],["square","مربع"]]} />
    <SelectField label="المسافة بين العناصر" value={theme?.spacing || "default"} change={value => change("spacing", value)} options={[["default","متوسطة"],["compact","متقاربة"],["spacious","واسعة"]]} />
  </div>;
}

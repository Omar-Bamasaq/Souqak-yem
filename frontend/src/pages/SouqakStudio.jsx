import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { useAuth } from "../store/AuthContext.jsx";
import { hasStorePlanFeature } from "../utils/storePlanFeatures.js";
import StudioIcon from "../studio/StudioIcon.jsx";
import StudioInspector from "../studio/StudioInspector.jsx";
import StudioPreview from "../studio/StudioPreview.jsx";
import { ElementGallery, ElementsPanel, MediaPicker, StudioDialog, TemplatePanel, Tool } from "../studio/StudioPanels.jsx";
import { createElement, LABELS, MAX_SECTIONS, moveElement, recoveryKey, THEMES } from "../studio/studioDesign.js";
import { useStudioDraft } from "../studio/useStudioDraft.js";
import studioStyles from "../studio/studio.css?inline";

const MOBILE = "(max-width: 959px)";
const useMobileStudio = () => {
  const [mobile, setMobile] = useState(() => window.matchMedia(MOBILE).matches);
  useEffect(() => {
    const query = window.matchMedia(MOBILE);
    const resize = () => setMobile(query.matches);
    query.addEventListener("change", resize);
    return () => query.removeEventListener("change", resize);
  }, []);
  return mobile;
};

function LoadingStudio({ back, title, text, retry }) {
  return <main className="studio studio-gate" dir="rtl">
    <Link to={back} className="studio-button studio-light"><StudioIcon name="right" />الرجوع</Link>
    <div className="studio-gate-card"><span className="studio-brand-icon"><StudioIcon name="logo" size={24} /></span>
      <h1>{title}</h1><p role="status">{text}</p>
      {retry && <button type="button" className="studio-button studio-primary" onClick={retry}>إعادة المحاولة</button>}
    </div>
  </main>;
}

export default function SouqakStudio({ storeType }) {
  const api = useApi();
  const { user } = useAuth();
  const title = storeType === "family-production" ? "تصميم المشروع" : "تصميم المتجر";
  const [owner, setOwner] = useState(undefined);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const back = storeType === "family-production" ? "/my-family-production" : "/my-store";
  React.useLayoutEffect(() => {
    const stylesheet = document.createElement("style");
    stylesheet.textContent = studioStyles;
    document.head.appendChild(stylesheet);
    return () => stylesheet.remove();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setOwner(undefined);
    setFailed(false);
    api.get("/stores/me", { params: { storeType }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setOwner(data || null); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [api, attempt, storeType, user?._id, user?.id]);

  if (!owner?._id) return <LoadingStudio back={back} title={title}
    text={failed ? "تعذّر العثور على بيانات المتجر." : owner === null ? "لا يوجد متجر مرتبط بهذا الحساب في هذا المسار." : "جارٍ فتح الاستوديو…"}
    retry={failed ? () => setAttempt(current => current + 1) : undefined} />;
  const key = recoveryKey(user?._id || user?.id, owner._id);
  return <Editor key={key} api={api} owner={owner} back={back} recovery={key} title={title} />;
}

function Editor({ api, owner, back, recovery, title }) {
  const base = `/store-designs/${owner._id}`;
  const draft = useStudioDraft(api, base, recovery);
  const mobile = useMobileStudio();
  const [tab, setTab] = useState("preview");
  const [device, setDevice] = useState("phone");
  const [selectedId, setSelectedId] = useState("");
  const [overlay, setOverlay] = useState(null);
  const [mediaPick, setMediaPick] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const [previewProducts, setPreviewProducts] = useState([]);

  useEffect(() => {
    const controller = new AbortController();
    if (!draft.state) return undefined;
    api.get(`/stores/${encodeURIComponent(owner.slug)}`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setCatalog(data); }).catch(() => {});
    return () => controller.abort();
  }, [api, owner.slug, Boolean(draft.state)]);

  const store = catalog?.store || owner;
  const categories = useMemo(() => (store.selectedCategories || []).map(category => ({
    id: String(category._id || category.id || category), name: category.name || "تصنيف"
  })), [store.selectedCategories]);
  const discounts = store.discountsEnabled === true
    || hasStorePlanFeature(owner.subscription?.plan || owner.subscription?.planId, "discounts");
  if (!draft.state) return <LoadingStudio back={back} title={title} text={draft.notice || "جارٍ تحميل المسودة…"}
    retry={draft.status === "failed" ? () => draft.load() : undefined} />;

  const { design, past, future, pending, conflict, releases, publishedReleaseId } = draft.state;
  const locked = Boolean(pending);
  const selected = design.sections.find(section => section.id === selectedId);
  const select = (id) => {
    setSelectedId(id);
    if (mobile) setOverlay("inspect");
  };
  const setSection = (id, change) => draft.change(current => ({
    ...current, sections: current.sections.map(item => item.id === id ? change(item) : item)
  }));
  const append = (item, afterId) => draft.change(current => {
    if (current.sections.length >= MAX_SECTIONS) return current;
    const sections = [...current.sections];
    const index = sections.findIndex(section => section.id === (afterId || "products"));
    sections.splice(index < 0 ? sections.length : index + (afterId ? 1 : 0), 0, item);
    return { ...current, sections };
  });
  const reorder = (from, to) => draft.change(current => moveElement(current, from, to));
  const remove = () => {
    if (selected?.type === "catalog") return;
    draft.change(current => ({ ...current, sections: current.sections.filter(item => item.id !== selectedId) }));
    setSelectedId("");
    setOverlay(null);
  };
  const duplicate = () => {
    const copy = { ...structuredClone(selected), id: "section-" + crypto.randomUUID() };
    append(copy, selectedId);
    select(copy.id);
  };
  const add = type => {
    const item = createElement(type);
    append(item);
    setOverlay(null);
    select(item.id);
  };
  const applyTemplate = (key) => {
    const { primaryColor, secondaryColor, pageBackgroundColor } = THEMES[key];
    draft.change(current => ({
      ...current, templateId: key,
      theme: { ...current.theme, primaryColor, secondaryColor, pageBackgroundColor,
        spacing: { editorial: "spacious", pulse: "compact" }[key] || "default",
        cardStyle: { editorial: "square", hearth: "soft" }[key] || "default" }
    }));
  };
  const changeTheme = (key, value) => draft.change(current => ({ ...current, theme: { ...current.theme, [key]: value } }));
  const chooseMedia = callback => { setMediaPick(() => callback); setOverlay("media"); };
  const closeMedia = () => { setMediaPick(null); setOverlay(mobile ? "inspect" : null); };
  const publish = async (release = null) => {
    await draft.publish(release);
    setOverlay(null);
  };
  const inspector = <fieldset disabled={locked} className="studio-inspector-frame">
    <StudioInspector key={selected?.id} section={selected} api={api} catalogPath={`/stores/${encodeURIComponent(owner.slug)}/catalog`}
      knownProducts={previewProducts} categories={categories}
      discounts={discounts} setProps={fn => setSection(selectedId, item => ({ ...item, props: fn(item.props) }))}
      chooseMedia={chooseMedia} duplicate={duplicate} remove={remove}
      toggle={() => setSection(selectedId, item => item.type === "catalog" ? item : { ...item, enabled: !item.enabled })}
      canDuplicate={design.sections.length < MAX_SECTIONS} />
  </fieldset>;

  const statusLabel = conflict ? "تعارض المراجعات" : !draft.online ? "غير متصل" : draft.status === "publishing" ? "جارٍ النشر…"
    : pending ? "بانتظار تأكيد النشر" : draft.status === "saving" ? "جارٍ الحفظ…"
      : draft.dirty ? "تعديلات محلية" : "المسودة محفوظة";
  const dialogTitles = { add: "إضافة عنصر", inspect: LABELS[selected?.type] || "خصائص العنصر", media: "مكتبة الصور", history: "الإصدارات المنشورة", publish: "نشر التصميم" };

  return <main className="studio" dir="rtl" data-studio-tab={tab}>
    <header className="studio-header">
      <div className="studio-header-identity">
        <Link to={back} className="studio-icon studio-back" aria-label="الرجوع للمتجر"><StudioIcon name="right" /></Link>
        <span className="studio-brand-icon"><StudioIcon name="logo" /></span>
        <div className="studio-brand"><h1>استوديو التصميم</h1><p>{owner.storeName}</p></div>
      </div>
      <div className="studio-header-tools">
        <span className={`studio-status ${draft.online && !conflict ? "" : "is-warning"}`} role="status"><i />{statusLabel}</span>
        <Tool icon="undo" label="تراجع" onClick={() => draft.history(false)} disabled={!past.length || locked} />
        <Tool icon="redo" label="إعادة التعديل" onClick={() => draft.history(true)} disabled={!future.length || locked} />
        <Tool icon="clock" label="الإصدارات السابقة" onClick={() => setOverlay("history")} disabled={locked} />
        <button type="button" className="studio-button studio-primary" disabled={!draft.online || conflict || draft.status === "publishing"}
          onClick={() => pending ? void publish() : setOverlay("publish")}>{pending ? "أعد النشر" : "نشر"}</button>
      </div>
    </header>
    {(draft.notice || conflict || draft.storageFailed || draft.state.recovered) && <div className={`studio-feedback ${conflict ? "is-warning" : ""}`}>
      <span role={conflict || draft.storageFailed ? "alert" : "status"}>{conflict
        ? "حُفظت نسخة أحدث في جلسة أخرى. تعديلاتك المحلية ما زالت معك."
        : draft.storageFailed ? "التخزين المحلي غير متاح. أبقِ الاستوديو مفتوحًا حتى يكتمل الحفظ."
          : draft.notice || "استُعيدت تعديلاتك من هذا الجهاز."}</span>
      {conflict ? <>
        <button type="button" onClick={() => draft.reconcile(true)}>الاحتفاظ بتعديلاتي</button>
        <button type="button" onClick={() => draft.reconcile(false)}>تحميل النسخة الأحدث</button>
      </> : draft.status === "failed" && draft.dirty && draft.online && !pending
        ? <button type="button" onClick={() => draft.flush()}>إعادة الحفظ</button> : null}
    </div>}
    <div className="studio-workspace">
      <aside className="studio-sidebar">
        <nav className="studio-desktop-tabs" aria-label="لوحات الاستوديو">
          <button type="button" aria-pressed={tab !== "templates"} onClick={() => setTab("elements")}>العناصر</button>
          <button type="button" aria-pressed={tab === "templates"} onClick={() => setTab("templates")}>المظهر</button>
        </nav>
        {tab === "templates" ? <TemplatePanel design={design} change={changeTheme} apply={applyTemplate} locked={locked} />
          : <ElementsPanel sections={design.sections} selected={selectedId} select={select} reorder={reorder} openAdd={() => setOverlay("add")} locked={locked} />}
      </aside>
      <section className="studio-canvas" aria-label="المعاينة المرئية">
        <div className="studio-canvas-bar">
          <div><StudioIcon name="eye" size={18} /><span>المعاينة المباشرة</span></div>
          <div className="studio-devices">
            <Tool icon="phone" label="معاينة الهاتف" pressed={device === "phone"} onClick={() => setDevice("phone")} />
            <Tool icon="desktop" label="معاينة الكمبيوتر" pressed={device === "desktop"} onClick={() => setDevice("desktop")} />
          </div>
          {publishedReleaseId && <Link to={`/store/${store.slug}`} target="_blank" rel="noopener noreferrer" className="studio-icon" aria-label="فتح المتجر المنشور"><StudioIcon name="external" /></Link>}
        </div>
        <StudioPreview api={api} base={base} design={design} store={store} catalog={catalog} device={mobile ? "phone" : device}
          selected={selectedId} select={select} online={draft.online} active={!mobile || tab === "preview"} receiveProducts={setPreviewProducts} />
      </section>
      <aside className="studio-properties">
        <div className="studio-panel-title"><h2>{LABELS[selected?.type] || "خصائص العنصر"}</h2><StudioIcon name="settings" size={17} /></div>
        {inspector}
      </aside>
    </div>
    <nav className="studio-mobile-tabs" aria-label="التنقل في الاستوديو">
      {[["preview","eye","المعاينة"],["elements","layers","العناصر"],["templates","grid","المظهر"]].map(([id, icon, label]) => (
        <button type="button" key={id} onClick={() => setTab(id)} aria-pressed={tab === id}><StudioIcon name={icon} />{label}</button>
      ))}
    </nav>
    {overlay && <StudioDialog title={dialogTitles[overlay]} close={overlay === "media" ? closeMedia : () => setOverlay(null)}>
      {overlay === "add" && <ElementGallery add={add} />}
      {overlay === "inspect" && inspector}
      {overlay === "media" && <MediaPicker api={api} base={base} choose={id => { mediaPick?.(id); closeMedia(); }} />}
      {overlay === "history" && <div className="studio-releases">
        {!releases.length && <p className="studio-hint">ستظهر إصداراتك هنا بعد أول نشر.</p>}
        {releases.map((release, index) => <div className="studio-release" key={release.releaseId}>
          <div><strong>{index === 0 ? "الإصدار المنشور" : `إصدار سابق ${index}`}</strong><time dateTime={release.createdAt}>{new Date(release.createdAt).toLocaleString("ar-YE")}</time></div>
          {index > 0 && <button type="button" className="studio-button studio-light" disabled={!draft.online || conflict || draft.status === "publishing"} onClick={() => publish(release.releaseId)}>استعادة ونشر</button>}
        </div>)}
      </div>}
      {overlay === "publish" && <div className="studio-confirm">
        <p>ستظهر هذه النسخة لزوار متجرك. يمكنك استعادة إصدار سابق بعد النشر.</p>
        <button type="button" className="studio-button studio-primary" disabled={draft.status === "publishing"} onClick={() => publish()}>نشر التصميم الآن</button>
      </div>}
    </StudioDialog>}
  </main>;
}

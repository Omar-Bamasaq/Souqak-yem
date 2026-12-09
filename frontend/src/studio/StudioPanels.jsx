import React, { useEffect, useRef, useState } from "react";
import { DragDropContext, Draggable, Droppable } from "@hello-pangea/dnd";
import { useProtectedFiles } from "../lib/protectedFiles.js";
import { ELEMENTS, LABELS, MAX_SECTIONS, THEMES } from "./studioDesign.js";
import StudioIcon from "./StudioIcon.jsx";
import { ThemeInspector } from "./StudioInspector.jsx";

export function Tool({ icon, label, onClick, disabled, pressed }) {
  return <button type="button" className="studio-icon" aria-label={label} title={label} onClick={onClick} disabled={disabled} aria-pressed={pressed}>
    <StudioIcon name={icon} size={19} />
  </button>;
}

export function StudioDialog({ title, close, children }) {
  const ref = useRef(null);
  const dialogId = React.useId();
  useEffect(() => {
    const dialog = ref.current;
    const viewport = window.visualViewport;
    const syncViewport = () => {
      const mobile = window.matchMedia("(max-width: 959px)").matches;
      if (viewport && mobile) {
        const bottom = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
        dialog.style.setProperty("--studio-sheet-bottom", `${bottom}px`);
        dialog.style.setProperty("--studio-sheet-limit", `${Math.min(720, Math.floor(viewport.height * 0.82))}px`);
      } else {
        dialog.style.removeProperty("--studio-sheet-bottom");
        dialog.style.removeProperty("--studio-sheet-limit");
      }
    };
    dialog.showModal();
    syncViewport();
    viewport?.addEventListener("resize", syncViewport);
    viewport?.addEventListener("scroll", syncViewport);
    window.addEventListener("resize", syncViewport);
    return () => {
      viewport?.removeEventListener("resize", syncViewport);
      viewport?.removeEventListener("scroll", syncViewport);
      window.removeEventListener("resize", syncViewport);
      dialog.close();
    };
  }, []);
  return <dialog ref={ref} className="studio-sheet" aria-labelledby={dialogId}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="studio-sheet-body">
      <div className="studio-sheet-header"><h2 id={dialogId}>{title}</h2><Tool icon="close" label="إغلاق اللوحة" onClick={close} /></div>
      <div className="studio-sheet-scroll">{children}</div>
    </div>
  </dialog>;
}

export function ElementsPanel({ sections, selected, select, reorder, openAdd, locked }) {
  return <>
    <div className="studio-panel-title"><h2>عناصر الصفحة</h2><span className="studio-count">{sections.length}</span></div>
    <button className="studio-button studio-primary studio-add" type="button" onClick={openAdd} disabled={locked || sections.length >= MAX_SECTIONS}>
      <StudioIcon name="plus" size={18} /> إضافة عنصر
    </button>
    <DragDropContext onDragEnd={({ source, destination }) => { if (destination) reorder(source.index, destination.index); }}>
      <Droppable droppableId="studio-elements">
        {(drop) => <div className="studio-element-list" ref={drop.innerRef} {...drop.droppableProps}>
          {sections.map((section, index) => (
            <Draggable key={section.id} draggableId={section.id} index={index} isDragDisabled={locked}>
              {(drag, snapshot) => <div ref={drag.innerRef} {...drag.draggableProps}
                className={`studio-element ${selected === section.id ? "studio-selected" : ""} ${snapshot.isDragging ? "studio-dragging" : ""}`}
                data-studio-element={section.id}>
                <div className="studio-element-main">
                  <span className="studio-drag" {...drag.dragHandleProps} aria-label={`سحب ${LABELS[section.type]}`} title="اضغط مطولًا للسحب"><StudioIcon name="move" size={18} /></span>
                  <button type="button" className="studio-element-select" onClick={() => select(section.id)} aria-pressed={selected === section.id}>
                    <span className="studio-element-icon"><StudioIcon name={ELEMENTS[section.type]?.icon || "layers"} size={17} /></span>
                    <span><strong>{LABELS[section.type]}</strong><small>{section.enabled ? section.props.title || (section.type === "catalog" ? "متاح دائمًا" : "") : "مخفي"}</small></span>
                  </button>
                </div>
                <div className="studio-reorder">
                  <Tool icon="up" label={`تحريك ${LABELS[section.type]} للأعلى`} onClick={() => reorder(index, index - 1)} disabled={locked || index === 0} />
                  <Tool icon="down" label={`تحريك ${LABELS[section.type]} للأسفل`} onClick={() => reorder(index, index + 1)} disabled={locked || index === sections.length - 1} />
                </div>
              </div>}
            </Draggable>
          ))}
          {drop.placeholder}
        </div>}
      </Droppable>
    </DragDropContext>
  </>;
}

export function ElementGallery({ add }) {
  return <div className="studio-gallery">
    {Object.entries(ELEMENTS).map(([key, item]) => (
      <button type="button" className="studio-choice" key={key} onClick={() => add(key)}>
        <span className="studio-element-icon"><StudioIcon name={item.icon} /></span>
        <strong>{item.title}</strong><StudioIcon name="plus" size={16} />
      </button>
    ))}
  </div>;
}

export function TemplatePanel({ design, change, apply, locked }) {
  return <div className="studio-template-panel">
    <div className="studio-panel-title"><h2>القوالب والمظهر</h2></div>
    <fieldset disabled={locked} className="studio-template-list">
      {Object.entries(THEMES).map(([key, item]) => (
        <button type="button" className="studio-template-card" key={key} onClick={() => apply(key)} aria-label={item.label} aria-pressed={design.templateId === key}>
          <span className={`studio-template-art ${key}`} aria-hidden="true"><i /><i /><i /></span>
          <strong>{item.label}</strong><small>{item.description}</small>
          {design.templateId === key && <span className="studio-template-check"><StudioIcon name="check" size={15} /></span>}
        </button>
      ))}
    </fieldset>
    <fieldset disabled={locked} className="studio-appearance"><legend>الهوية البصرية</legend><ThemeInspector theme={design.theme} change={change} /></fieldset>
  </div>;
}

export function MediaPicker({ api, base, choose }) {
  const [media, setMedia] = useState({ items: [], next: null });
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const { urls } = useProtectedFiles(api, media.items.map(item => item.preview));

  useEffect(() => {
    const controller = new AbortController();
    api.get(`${base}/media`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setMedia(data); })
      .catch(() => { if (!controller.signal.aborted) setError("تعذّر تحميل مكتبة الصور."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [api, base]);

  async function more() {
    if (!media.next || loading) return;
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get(`${base}/media`, { params: { before: media.next } });
      setMedia(current => ({ items: [...current.items, ...data.items], next: data.next }));
    } catch {
      setError("تعذّر تحميل المزيد من الصور.");
    } finally { setLoading(false); }
  }

  async function upload(event) {
    const file = event.target.files?.[0];
    if (!file || uploading) return;
    event.target.value = "";
    setError("");
    if (file.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("اختر صورة ثابتة JPG أو PNG أو WebP بحجم لا يتجاوز 5 ميغابايت.");
      return;
    }
    setUploading(true);
    try {
      const payload = new FormData();
      payload.append("image", file);
      const { data } = await api.post(`${base}/media`, payload);
      choose(data.id);
    } catch {
      setError("تعذّر رفع الصورة. تحقّق من نوع الملف والاتصال وحاول مجددًا.");
    } finally { setUploading(false); }
  }

  return <div className="studio-media">
    <label className={`studio-upload ${uploading ? "is-disabled" : ""}`}>
      <StudioIcon name="upload" /> <span><strong>{uploading ? "جارٍ تجهيز الصورة…" : "رفع صورة جديدة"}</strong><small>JPG أو PNG أو WebP ثابتة · حتى 5 ميغابايت</small></span>
      <input aria-label="رفع صورة جديدة" type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={uploading} />
    </label>
    {error && <p className="studio-alert" role="alert">{error}</p>}
    <div className="studio-media-grid">
      {media.items.map(item => <button type="button" key={item.id} className="studio-media-card" onClick={() => choose(item.id)}>
        {urls[item.preview] ? <img src={urls[item.preview]} alt="" /> : <StudioIcon name="image" />}
        <span>{item.name || "صورة المتجر"}</span>
      </button>)}
    </div>
    {!loading && !media.items.length && <p className="studio-hint">المكتبة فارغة. ارفع أول صورة لإعادة استخدامها في أكثر من عنصر.</p>}
    {loading && <p className="studio-hint" role="status">جارٍ تحميل الصور…</p>}
    {media.next && !loading && <button type="button" className="studio-button studio-light" onClick={more}>تحميل المزيد</button>}
  </div>;
}

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import StoreDesignRenderer from "../components/StoreTemplateRenderer.jsx";
import StoreSurface from "../components/StoreSurface.jsx";
import { useProtectedFiles } from "../lib/protectedFiles.js";
import { uploadsUrl } from "../lib/uploads.js";
import { normalizeStoreDesign } from "../utils/storeDesign.js";
import { LABELS } from "./studioDesign.js";

const srcDoc = '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="studio-preview-root"></div></body></html>';
const protectedImage = /^store-design-preview\/[a-f\d]{24}\/[a-f\d]{24}\/(?:thumb|med|full)$/;

function previewPaths(value) {
  if (typeof value === "string") return protectedImage.test(value) ? [value] : [];
  if (value && typeof value === "object") return Object.values(value).flatMap(previewPaths);
  return [];
}

export default function StudioPreview({ api, base, design, store, catalog, device, selected, select, online, active, receiveProducts }) {
  const [target, setTarget] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(true);
  const [warning, setWarning] = useState("");
  const [retry, setRetry] = useState(0);
  const deviceRef = useRef(null);
  const [bounds, setBounds] = useState(null);
  const { urls } = useProtectedFiles(api, active ? previewPaths(preview?.design) : []);
  useEffect(() => {
    if (device !== "desktop" || !deviceRef.current) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setBounds({ width, height });
    });
    observer.observe(deviceRef.current);
    return () => observer.disconnect();
  }, [device]);

  useEffect(() => {
    if (!active || !online) return undefined;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setBusy(true);
      api.post(`${base}/preview`, { design }, { signal: controller.signal })
        .then(({ data }) => {
          if (controller.signal.aborted) return;
          setPreview(data);
          receiveProducts(data.products || []);
          setWarning("");
        })
        .catch(() => { if (!controller.signal.aborted) setWarning("تعذّر تحديث المعاينة. راجع الخصائص أو حاول مجددًا."); })
        .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    }, preview ? 300 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // An accepted preview must not schedule the same request again.
  }, [active, api, base, design, online, retry, receiveProducts]);

  function connect(event) {
    const doc = event.currentTarget.contentDocument;
    if (!doc?.getElementById("studio-preview-root")) return;
    for (const original of document.head.querySelectorAll('style, link[rel="stylesheet"]')) {
      const clone = original.cloneNode(true);
      if (original.href) clone.href = original.href;
      doc.head.appendChild(clone);
    }
    doc.body.className = "studio-preview-body";
    setTarget(doc.getElementById("studio-preview-root"));
  }

  const documentDesign = preview ? normalizeStoreDesign(preview.design, { allowLegacyUrls: true }) : null;
  const categories = (store.selectedCategories || []).map(category => ({ id: String(category._id || category.id || category), name: category.name || "تصنيف" }));
  const scale = device === "desktop" && bounds ? Math.min(1, bounds.width / 1024) : 1;
  const frameStyle = device === "desktop" && bounds ? {
    width: Math.max(1024, bounds.width), height: bounds.height / scale, transform: `scale(${scale})`
  } : undefined;
  return <div ref={deviceRef} className={`studio-preview-device studio-device-${device}`}>
    <iframe title="معاينة واجهة المتجر" srcDoc={srcDoc} sandbox="allow-same-origin" onLoad={connect} style={frameStyle} />
    {(!preview || warning || !online) && <div className="studio-preview-status" role="status">
      <span>{!online ? "المعاينة تعرض آخر نسخة متاحة." : warning || "جارٍ تجهيز المعاينة…"}</span>
      {warning && online && <button type="button" onClick={() => setRetry(value => value + 1)}>إعادة المحاولة</button>}
    </div>}
    {target && documentDesign && createPortal(
      <div dir="rtl" aria-busy={busy}
        onClickCapture={event => {
          const link = event.target.closest("a");
          if (link) event.preventDefault();
        }}>
        <StoreSurface store={store} design={documentDesign} preview>
          <StoreDesignRenderer store={store} design={documentDesign}
            catalog={{ ads: catalog?.ads || [], total: catalog?.total || 0, categoryOptions: categories }}
            onAddToCart={store.cartEnabled ? () => {} : null}
            collectionProducts={preview.products || []} collections={preview.collections || {}}
            resolveImage={(ref, size) => protectedImage.test(ref || "") ? urls[ref] || "" : uploadsUrl(ref, size)}
            wrapSection={(section, content) => content && <div data-preview-section={section.id} className={`studio-preview-section ${selected === section.id ? "is-selected" : ""}`}
              onClick={event => { if (!event.target.closest("button,input,select,textarea")) select(section.id); }}>
              {content}
              <button type="button" className="studio-preview-edit" onClick={() => select(section.id)}>تعديل {LABELS[section.type]}</button>
            </div>}
          />
        </StoreSurface>
      </div>, target)}
  </div>;
}

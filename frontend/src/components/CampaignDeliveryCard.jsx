import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import CampaignTypeIcon from "./CampaignTypeIcon.jsx";
import { getExternalLinkHost } from "../utils/untrustedExternalLink.js";

function campaignApiUrl(path) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  const apiBase = (import.meta.env.VITE_API_URL || "http://localhost:5000/api").replace(/\/+$/, "");
  const origin = apiBase.replace(/\/api$/, "");
  return path.startsWith("/") ? `${origin}${path}` : path;
}

function isInternalUrl(url) {
  return typeof url === "string" && url.startsWith("/") && !url.startsWith("//");
}

export default function CampaignDeliveryCard({
  campaign,
  placement,
  categoryId = null,
  recordEvent,
  compact = false,
  dismissible = false,
  preview = false,
  onDismiss,
  previewMediaElement = null
}) {
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const impressionRecorded = useRef(false);
  const content = campaign?.content || {};
  const design = campaign?.design || {};
  const cta = campaign?.cta || {};
  const image = previewMediaElement
    ? "preview"
    : campaign?.media?.urls?.medium || campaign?.media?.urls?.large || campaign?.media?.urls?.original;
  const type = campaign?.type;

  useEffect(() => {
    if (preview || dismissed || !campaign || impressionRecorded.current) return;
    if (image && !imageLoaded) return;
    impressionRecorded.current = true;
    recordEvent?.(campaign, "impression", categoryId);
  }, [campaign, categoryId, dismissed, image, imageLoaded, preview, recordEvent]);

  if (!campaign || dismissed) return null;
  if (image && imageFailed) return null;

  const destination = cta.url || null;
  const isSafeExternal = destination && /^https?:\/\//i.test(destination) && getExternalLinkHost(destination);
  const isSafeInternal = isInternalUrl(destination);
  const followDestination = (event) => {
    recordEvent?.(campaign, "click", categoryId);
    if (!destination) return;
    if (isSafeInternal) {
      navigate(destination);
      return;
    }
    if (isSafeExternal) {
      event?.preventDefault();
      if (!window.confirm(`هذا رابط خارجي (${getExternalLinkHost(destination)}). هل تريد المتابعة؟`)) return;
      window.open(destination, "_blank", "noopener,noreferrer");
    }
  };

  const close = () => {
    if (!preview) recordEvent?.(campaign, "close", categoryId);
    setDismissed(true);
    onDismiss?.();
  };

  const notice = type === "notice";
  const card = ["service_card", "inline", "feed"].includes(type);
  const banner = ["banner", "welcome", "seasonal", "feature_launch"].includes(type);
  const popup = type === "popup";

  const actionElement = cta.label && (isSafeInternal || isSafeExternal)
    ? isSafeInternal
      ? preview
        ? <span className="inline-flex min-h-10 max-w-full items-center justify-center rounded-xl px-4 py-2 text-sm font-black text-white" style={{ backgroundColor: design.accentColor || "#2563eb" }}>{cta.label}</span>
        : <Link to={destination} onClick={followDestination} className="inline-flex min-h-10 max-w-full items-center justify-center rounded-xl px-4 py-2 text-sm font-black text-white" style={{ backgroundColor: design.accentColor || "#2563eb" }}>{cta.label}</Link>
      : <button type="button" onClick={preview ? undefined : followDestination} disabled={preview} className="min-h-10 max-w-full rounded-xl px-4 py-2 text-sm font-black text-white disabled:opacity-90" style={{ backgroundColor: design.accentColor || "#2563eb" }}>{cta.label}</button>
    : null;

  if (notice) {
    return (
      <article
        dir="rtl"
        className="relative mx-auto flex min-h-12 max-w-full items-center gap-3 overflow-hidden rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-slate-900 shadow-sm dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-white sm:min-h-14 sm:px-4"
        style={{ backgroundColor: design.backgroundColor || undefined, color: design.textColor || undefined, borderColor: design.accentColor || undefined }}
        aria-label="تنبيه"
        data-placement={placement}
      >
        {content.icon && <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/70 text-lg dark:bg-slate-900/40" aria-hidden="true">{content.icon}</span>}
        {!content.icon && <CampaignTypeIcon type={type} className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />}
        <div className="min-w-0 flex-1">
          {content.title && <p className="break-words text-xs font-black leading-5 sm:text-sm">{content.title}</p>}
          {content.description && <p className="break-words text-[11px] font-medium leading-5 opacity-75 sm:text-xs">{content.description}</p>}
        </div>
        {actionElement && <div className="shrink-0 [&>*]:mt-0 [&>*]:min-h-9 [&>*]:px-3 [&>*]:py-1.5 [&>*]:text-xs">{actionElement}</div>}
        {dismissible && (
          <button type="button" onClick={close} className="shrink-0 rounded-lg p-1.5 text-slate-500 hover:bg-black/5 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-slate-300" aria-label="إغلاق التنبيه">
            <span aria-hidden="true">×</span>
          </button>
        )}
      </article>
    );
  }

  if (banner) {
    return (
      <article
        dir="rtl"
        className="relative min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:rounded-3xl"
        style={{ backgroundColor: design.backgroundColor || undefined, color: design.textColor || undefined, borderColor: design.accentColor || undefined }}
        aria-label="بانر"
        data-placement={placement}
      >
        {image ? (
          <div
            role={isSafeInternal || isSafeExternal ? "link" : undefined}
            tabIndex={preview || (!isSafeInternal && !isSafeExternal) ? -1 : 0}
            onClick={preview ? undefined : followDestination}
            onKeyDown={preview ? undefined : (event) => {
              if ((event.key === "Enter" || event.key === " ") && (isSafeInternal || isSafeExternal)) followDestination(event);
            }}
            className={`grid min-h-44 min-w-0 ${compact ? "sm:grid-cols-[minmax(180px,0.8fr)_minmax(0,1.2fr)]" : "sm:grid-cols-[minmax(220px,0.9fr)_minmax(0,1.1fr)]"} ${isSafeInternal || isSafeExternal ? "cursor-pointer" : ""}`}
          >
            {previewMediaElement || <img
              src={campaignApiUrl(image)}
              alt={content.altText || content.title || "صورة الحملة"}
              loading="lazy"
              decoding="async"
              className="h-44 w-full sm:h-full sm:min-h-52"
              onLoad={() => setImageLoaded(true)}
              style={{ objectFit: design.imageFit === "contain" ? "contain" : "cover", objectPosition: design.imagePosition || "center" }}
              onError={(event) => { event.currentTarget.hidden = true; setImageFailed(true); if (!preview) recordEvent?.(campaign, "error", categoryId); }}
            />}
            <div className="flex min-w-0 flex-col justify-center p-4 text-right sm:p-6">
              {content.title && <h2 className="break-words text-lg font-black leading-7 sm:text-2xl sm:leading-9">{content.title}</h2>}
              {content.description && <p className="mt-2 break-words text-sm font-medium leading-6 opacity-80">{content.description}</p>}
              {actionElement && <div className="mt-4">{actionElement}</div>}
            </div>
          </div>
        ) : (
          <div className="flex min-h-40 flex-col justify-center p-5 text-right sm:min-h-52 sm:p-7">
            {content.title && <h2 className="break-words text-lg font-black leading-7 sm:text-2xl sm:leading-9">{content.title}</h2>}
            {content.description && <p className="mt-2 break-words text-sm font-medium leading-6 opacity-80">{content.description}</p>}
            {actionElement && <div className="mt-4">{actionElement}</div>}
          </div>
        )}
      </article>
    );
  }

  return (
    <article
      dir="rtl"
      className={`relative min-w-0 overflow-hidden border shadow-sm transition dark:shadow-none ${
        popup
          ? "w-full max-w-lg rounded-3xl bg-white p-0 dark:bg-slate-900 sm:max-w-xl"
          : card
            ? "rounded-2xl border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 sm:p-4"
            : "rounded-2xl border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
      } ${popup ? "border-slate-200 dark:border-slate-700" : ""}`}
      style={{
        backgroundColor: design.backgroundColor || undefined,
        color: design.textColor || undefined,
        borderColor: design.accentColor || undefined,
        textAlign: design.textAlign || "right"
      }}
      aria-label={popup ? "إعلان" : card ? "حملة مميزة" : "حملة"}
      data-placement={placement}
    >
      {dismissible && (
        <button
          type="button"
          onClick={close}
          className="absolute left-3 top-3 z-10 rounded-full bg-slate-950/75 px-3 py-1.5 text-xs font-black text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          aria-label="إغلاق الحملة"
        >
          إغلاق ×
        </button>
      )}
      {popup && image && (
        previewMediaElement || <img
          src={campaignApiUrl(image)}
          alt={content.altText || content.title || "صورة الحملة"}
          loading="lazy"
          decoding="async"
          onLoad={() => setImageLoaded(true)}
          className="max-h-[45dvh] w-full object-cover sm:max-h-[52vh]"
          style={{
            objectFit: design.imageFit === "contain" ? "contain" : "cover",
            objectPosition: design.imagePosition || "center"
          }}
          onError={(event) => {
            event.currentTarget.hidden = true;
            setImageFailed(true);
            if (!preview) recordEvent?.(campaign, "error", categoryId);
          }}
        />
      )}
      {image && !popup && (
        previewMediaElement || <img
          src={campaignApiUrl(image)}
          alt={content.altText || content.title || "صورة الحملة"}
          loading="lazy"
          decoding="async"
          onLoad={() => setImageLoaded(true)}
          className={`${card ? "mb-3 h-28 sm:h-36" : "mb-4 h-40 sm:h-52"} w-full rounded-xl bg-slate-100 dark:bg-slate-800`}
          style={{ objectFit: design.imageFit === "contain" ? "contain" : "cover", objectPosition: design.imagePosition || "center" }}
          onError={(event) => {
            event.currentTarget.hidden = true;
            setImageFailed(true);
            if (!preview) recordEvent?.(campaign, "error", categoryId);
          }}
        />
      )}
      <div className={`min-w-0 ${popup ? "p-5 sm:p-6" : ""}`}>
        {content.title && <h2 className="break-words text-base font-black leading-7 sm:text-lg">{content.title}</h2>}
        {content.description && <p className="mt-1 break-words text-sm font-medium leading-6 opacity-80">{content.description}</p>}
        {actionElement && <div className="mt-4">{actionElement}</div>}
      </div>
    </article>
  );
}

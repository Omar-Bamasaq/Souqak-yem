import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import CampaignTypeIcon from "./CampaignTypeIcon.jsx";
import { campaignTypeLabel } from "../lib/adminCampaigns.js";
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
  dismissible = false
}) {
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState(false);
  const impressionRecorded = useRef(false);
  const content = campaign?.content || {};
  const design = campaign?.design || {};
  const cta = campaign?.cta || {};
  const image = campaign?.media?.urls?.medium || campaign?.media?.urls?.large || campaign?.media?.urls?.original;
  const type = campaign?.type;

  useEffect(() => {
    if (dismissed || !campaign || impressionRecorded.current) return;
    impressionRecorded.current = true;
    recordEvent?.(campaign, "impression", categoryId);
  }, [campaign, categoryId, dismissed, recordEvent]);

  if (!campaign || dismissed) return null;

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
    recordEvent?.(campaign, "close", categoryId);
    setDismissed(true);
  };

  const notice = type === "notice";
  const card = ["service_card", "inline", "feed"].includes(type);

  return (
    <article
      dir="rtl"
      className={`relative min-w-0 overflow-hidden rounded-2xl border shadow-sm transition dark:shadow-none ${
        notice
          ? "border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-900/50 dark:bg-amber-950/30"
          : card
            ? "border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            : "border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
      }`}
      style={{
        backgroundColor: design.backgroundColor || undefined,
        color: design.textColor || undefined,
        borderColor: design.accentColor || undefined,
        textAlign: design.textAlign || "right"
      }}
      aria-label={campaignTypeLabel(type)}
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
      {image && (
        <img
          src={campaignApiUrl(image)}
          alt={content.altText || content.title || "صورة الحملة"}
          loading="lazy"
          decoding="async"
          className={`${compact ? "mb-3 h-28" : "mb-4 h-40 sm:h-52"} w-full rounded-xl bg-slate-100 dark:bg-slate-800`}
          style={{
            objectFit: design.imageFit === "contain" ? "contain" : "cover",
            objectPosition: design.imagePosition || "center"
          }}
          onError={(event) => {
            event.currentTarget.hidden = true;
            recordEvent?.(campaign, "error", categoryId);
          }}
        />
      )}
      <div className="min-w-0">
        <span className="mb-2 inline-flex items-center gap-1.5 text-[10px] font-black opacity-70">
          <CampaignTypeIcon type={type} className="h-4 w-4" />
          حملة إدارية — {campaignTypeLabel(type)}
        </span>
        {content.title && <h2 className="break-words text-base font-black leading-7 sm:text-lg">{content.title}</h2>}
        {content.description && <p className="mt-1 break-words text-sm font-medium leading-6 opacity-80">{content.description}</p>}
        {cta.label && (isSafeInternal || isSafeExternal) && (
          isSafeInternal ? (
            <Link
              to={destination}
              onClick={followDestination}
              className="mt-4 inline-flex min-h-10 max-w-full items-center justify-center rounded-xl px-4 py-2 text-sm font-black text-white"
              style={{ backgroundColor: design.accentColor || "#2563eb" }}
            >
              {cta.label}
            </Link>
          ) : (
            <button
              type="button"
              onClick={followDestination}
              className="mt-4 min-h-10 max-w-full rounded-xl px-4 py-2 text-sm font-black text-white"
              style={{ backgroundColor: design.accentColor || "#2563eb" }}
            >
              {cta.label}
            </button>
          )
        )}
      </div>
    </article>
  );
}

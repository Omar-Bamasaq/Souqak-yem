import React from "react";
import { campaignTypeLabel } from "../lib/adminCampaigns.js";
import CampaignTypeIcon from "./CampaignTypeIcon.jsx";
import CampaignMediaImage from "./CampaignMediaImage.jsx";

function safeStyle(design = {}) {
  return {
    backgroundColor: design.backgroundColor || undefined,
    color: design.textColor || undefined,
    borderColor: design.accentColor || undefined
  };
}

export default function CampaignPreview({ revision, campaign, mode = "desktop", theme = "adaptive", mediaUrl = null, mediaId = null, context = "standalone" }) {
  const content = revision?.content || {};
  const design = revision?.design || {};
  const cta = revision?.cta || {};
  const type = campaign?.type || revision?.campaignType;
  const dark = theme === "dark" || (theme === "adaptive" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  const isNotice = type === "notice";
  const isPopup = type === "popup" || type === "fullscreen";
  const isCard = ["service_card", "inline", "feed"].includes(type);
  const isBanner = type === "banner" || type === "welcome" || type === "seasonal" || type === "feature_launch";

  return (
    <section
      aria-label="معاينة الحملة"
      className={`min-w-0 overflow-hidden rounded-3xl border border-slate-200 bg-slate-100 p-3 dark:border-slate-800 dark:bg-slate-950 sm:p-5 ${mode === "mobile" ? "mx-auto max-w-sm" : mode === "tablet" ? "mx-auto max-w-2xl" : "w-full"}`}
    >
      <div className={`rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-900 ${isPopup ? "min-h-72" : ""}`}>
        <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2 text-[10px] font-black text-slate-400">
          <span className="rounded-full bg-blue-50 px-2 py-1 text-blue-700 dark:bg-blue-950 dark:text-blue-300">معاينة غير منشورة</span>
          <span className="flex min-w-0 items-center gap-1.5"><CampaignTypeIcon type={type} className="h-4 w-4 shrink-0" />{campaignTypeLabel(type)}</span>
        </div>
        <div
          className={`${isNotice ? "rounded-xl border-r-4 px-4 py-3" : isCard ? "rounded-2xl border p-4" : isBanner ? "rounded-2xl border p-5 shadow-lg" : "rounded-2xl border p-5"} ${dark ? "bg-slate-800 text-white" : "bg-white text-slate-900"} ${isPopup ? "mx-auto max-w-md" : ""}`}
          style={{ ...safeStyle(design), textAlign: design.textAlign || "right" }}
        >
          {mediaId ? (
            <CampaignMediaImage
              mediaId={mediaId}
              variant="medium"
              alt={content.title || "صورة الحملة"}
              className="mb-3 h-40 w-full overflow-hidden rounded-2xl"
              imageClassName="h-full w-full"
              style={{ objectFit: design.imageFit || "cover", objectPosition: design.imagePosition || "center" }}
            />
          ) : mediaUrl ? (
            <img src={mediaUrl} alt={content.title || "صورة الحملة"} loading="lazy" className="mb-3 max-h-64 w-full rounded-2xl" style={{ objectFit: design.imageFit || "cover", objectPosition: design.imagePosition || "center" }} />
          ) : null}
          {content.icon && <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-2xl" aria-hidden="true">{content.icon}</span>}
          <h3 className="break-words text-base font-black leading-7 sm:text-lg">{content.title || "عنوان الحملة"}</h3>
          {content.description && <p className="mt-2 break-words text-sm font-medium leading-6 opacity-80">{content.description}</p>}
          {cta.label && (
            <button
              type="button"
              disabled
              className="mt-4 min-h-10 max-w-full rounded-xl px-4 py-2 text-sm font-black text-white opacity-95"
              style={{ backgroundColor: design.accentColor || "#2563eb" }}
            >
              {cta.label}
            </button>
          )}
        </div>
        <p className="mt-3 text-[10px] font-bold text-slate-400">{context === "page" ? "معاينة تمثيلية داخل سياق الصفحة؛ " : ""}لا تسجل المعاينة أحداثًا ولا تفتح الروابط.</p>
      </div>
    </section>
  );
}

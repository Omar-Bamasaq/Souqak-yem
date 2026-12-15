import React from "react";
import { campaignTypeLabel } from "../lib/adminCampaigns.js";

function safeStyle(design = {}) {
  return {
    backgroundColor: design.backgroundColor || undefined,
    color: design.textColor || undefined,
    borderColor: design.accentColor || undefined
  };
}

export default function CampaignPreview({ revision, campaign, mode = "desktop", theme = "adaptive" }) {
  const content = revision?.content || {};
  const design = revision?.design || {};
  const cta = revision?.cta || {};
  const type = campaign?.type || revision?.campaignType;
  const dark = theme === "dark" || (theme === "adaptive" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  const isNotice = type === "notice";
  const isPopup = type === "popup" || type === "fullscreen";
  const isCard = ["service_card", "inline", "feed"].includes(type);

  return (
    <section
      aria-label="معاينة الحملة"
      className={`overflow-hidden rounded-3xl border bg-slate-100 p-3 dark:bg-slate-950 sm:p-5 ${mode === "mobile" ? "mx-auto max-w-sm" : "w-full"}`}
    >
      <div className={`rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-900 ${isPopup ? "min-h-72" : ""}`}>
        <div className="mb-3 flex items-center justify-between text-[10px] font-black text-slate-400">
          <span>معاينة غير منشورة</span>
          <span>{campaignTypeLabel(type)}</span>
        </div>
        <div
          className={`${isNotice ? "rounded-xl border-r-4 px-4 py-3" : isCard ? "rounded-2xl border p-4" : "rounded-2xl border p-5"} ${dark ? "bg-slate-800 text-white" : "bg-white text-slate-900"}`}
          style={safeStyle(design)}
        >
          {content.icon && <span className="mb-2 block text-2xl" aria-hidden="true">{content.icon}</span>}
          <h3 className="text-base font-black sm:text-lg">{content.title || "عنوان الحملة"}</h3>
          {content.description && <p className="mt-2 text-sm font-medium leading-6 opacity-80">{content.description}</p>}
          {cta.label && (
            <button
              type="button"
              disabled
              className="mt-4 min-h-10 rounded-xl px-4 py-2 text-sm font-black text-white opacity-95"
              style={{ backgroundColor: design.accentColor || "#2563eb" }}
            >
              {cta.label}
            </button>
          )}
        </div>
        <p className="mt-3 text-[10px] font-bold text-slate-400">لا تسجل المعاينة أحداثًا ولا تفتح الروابط.</p>
      </div>
    </section>
  );
}

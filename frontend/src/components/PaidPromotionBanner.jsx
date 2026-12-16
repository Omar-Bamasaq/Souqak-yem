import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ServiceIllustration from "./ServiceIllustration.jsx";

const DETAILS = [
  "قارن بين باقات التثبيت والتمييز، والإعلان المؤقت، والمساحات الإعلانية.",
  "تعرض الباقات النشطة وأسعارها ومددها وإعداداتها كما تحددها الإدارة.",
  "اختر إعلانًا معتمدًا، ثم أرسل الطلب وسند الدفع لمراجعة الإدارة."
];

export default function PaidPromotionBanner({ variant = "home", className = "" }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const serviceView = variant === "service";

  useEffect(() => {
    if (!serviceView || paused || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return undefined;
    const timer = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % DETAILS.length);
    }, 3_000);
    return () => window.clearInterval(timer);
  }, [paused, serviceView]);

  const colors = {
    backgroundImage: "linear-gradient(to left, #1d4ed8, #4338ca, #5b21b6)"
  };

  if (serviceView) {
    return (
      <section
        aria-labelledby="paid-promotion-service-title"
        className={`relative isolate overflow-hidden rounded-2xl p-3 text-white shadow-lg shadow-slate-900/10 sm:rounded-3xl sm:p-6 sm:shadow-xl lg:p-7 ${className}`}
        style={colors}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
        }}
      >
        <div className="relative flex items-center gap-3 sm:min-h-36 sm:gap-6 lg:min-h-40">
          <div className="min-w-0 flex-1">
            <p className="mb-1 inline-flex max-w-full items-center rounded-full border border-white/25 bg-white/10 px-2 py-0.5 text-[8px] font-black text-white/90 sm:mb-2 sm:px-3 sm:py-1 sm:text-xs">
              خدمة الترويج المدفوع
            </p>
            <h2 id="paid-promotion-service-title" className="break-words text-sm font-black leading-5 sm:text-3xl sm:leading-10">
              اختر طريقة الترويج المناسبة لإعلانك
            </h2>
            <div className="mt-2 min-h-10 sm:mt-3 sm:min-h-14" aria-live="polite" aria-atomic="true">
              <p className="text-xs font-semibold leading-5 text-white/95 sm:text-base sm:leading-7">
                <span className="me-1 text-white/70">{activeIndex + 1}.</span>
                {DETAILS[activeIndex]}
              </p>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2 sm:mt-4">
              <a href="#service-page-content" className="inline-flex min-h-8 items-center rounded-full bg-white px-3 py-1 text-[10px] font-black text-slate-900 shadow-lg sm:min-h-11 sm:px-5 sm:py-2.5 sm:text-sm">
                استكشف الترويج <span className="ms-1" aria-hidden="true">←</span>
              </a>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => setActiveIndex((activeIndex + DETAILS.length - 1) % DETAILS.length)} aria-label="الشريحة السابقة" className="flex h-7 w-7 items-center justify-center rounded-full border border-white/30 bg-white/10">›</button>
                {DETAILS.map((detail, index) => (
                  <button key={detail} type="button" onClick={() => setActiveIndex(index)} aria-label={`عرض الشريحة ${index + 1}`} aria-current={index === activeIndex ? "true" : undefined} className="flex h-6 w-6 items-center justify-center rounded-full">
                    <span className={`block rounded-full ${index === activeIndex ? "h-2 w-2 bg-white" : "h-1.5 w-1.5 bg-white/50"}`} />
                  </button>
                ))}
                <button type="button" onClick={() => setActiveIndex((activeIndex + 1) % DETAILS.length)} aria-label="الشريحة التالية" className="flex h-7 w-7 items-center justify-center rounded-full border border-white/30 bg-white/10">‹</button>
              </div>
            </div>
          </div>
          <ServiceIllustration id="promotion" className="hidden h-16 w-20 shrink-0 drop-shadow-xl sm:block sm:h-40 sm:w-52" />
        </div>
      </section>
    );
  }

  return (
    <article
      className={`relative flex min-h-32 min-w-0 items-center gap-2 overflow-hidden rounded-2xl p-2.5 text-white shadow-lg shadow-slate-900/10 sm:min-h-44 sm:gap-5 sm:rounded-3xl sm:p-5 lg:p-6 ${className}`}
      style={colors}
      aria-label="الترويج المدفوع للإعلانات"
    >
      <ServiceIllustration id="promotion" className="order-2 h-14 w-16 shrink-0 drop-shadow-xl sm:order-none sm:h-28 sm:w-36" />
      <div className="order-1 min-w-0 flex-1 sm:order-none">
        <p className="mb-0.5 hidden text-xs font-black tracking-wide text-white/75 sm:block sm:mb-1">خدمة الترويج المدفوع</p>
        <h2 className="break-words text-sm font-black leading-5 sm:text-2xl sm:leading-8">خلّ إعلانك يلفت الانتباه</h2>
        <p className="mt-0.5 break-words text-[11px] font-medium leading-4 text-white/90 sm:mt-1 sm:text-sm sm:leading-6">
          اختر التمييز أو الإعلان المؤقت أو مساحة إعلانية من الباقات المتاحة.
        </p>
        <Link to="/seller/featured-ad" className="mt-2 inline-flex min-h-8 items-center justify-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11px] font-black text-slate-900 shadow-md sm:mt-3 sm:min-h-10 sm:px-4 sm:py-2 sm:text-sm">
          استكشف الترويج <span aria-hidden="true">←</span>
        </Link>
      </div>
    </article>
  );
}

import React, { useEffect, useMemo, useState } from "react";
import CampaignDeliveryCard from "./CampaignDeliveryCard.jsx";
import PaidPromotionBanner from "./PaidPromotionBanner.jsx";

export default function ServiceFeatureCarousel({
  campaigns = [],
  recordEvent,
  className = ""
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const slides = useMemo(() => [...campaigns, { id: "paid-promotion-static" }], [campaigns]);
  const signature = slides.map(({ id }) => id).join("|");
  const activeSlide = slides[activeIndex % slides.length];

  useEffect(() => setActiveIndex(0), [signature]);

  useEffect(() => {
    if (paused || slides.length < 2 || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return undefined;
    const timer = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % slides.length);
    }, 4_500);
    return () => window.clearInterval(timer);
  }, [paused, slides.length]);

  const changeSlide = (offset) => {
    setActiveIndex((current) => (current + offset + slides.length) % slides.length);
  };

  return (
    <section
      aria-label="اكتشف خدمات سوقك"
      aria-roledescription="عارض بانرات"
      className={`relative min-w-0 ${className}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
    >
      {activeSlide.id === "paid-promotion-static" ? (
        <PaidPromotionBanner />
      ) : (
        <CampaignDeliveryCard
          campaign={activeSlide}
          placement="home.services"
          recordEvent={recordEvent}
        />
      )}
      {slides.length > 1 && (
        <div className="absolute bottom-1 left-2 z-10 flex items-center gap-1 sm:bottom-3 sm:left-4 sm:gap-2">
          <button type="button" onClick={() => changeSlide(-1)} aria-label="البانر السابق" className="flex h-7 w-7 items-center justify-center rounded-full border border-white/30 bg-slate-950/20 text-xs font-black text-white backdrop-blur-sm sm:h-8 sm:w-8">›</button>
          <div className="flex items-center gap-0.5" role="group" aria-label={`البانر ${activeIndex + 1} من ${slides.length}`}>
            {slides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                onClick={() => setActiveIndex(index)}
                aria-label={slide.id === "paid-promotion-static" ? "عرض خدمة الترويج المدفوع" : `عرض حملة ${index + 1}`}
                aria-current={index === activeIndex ? "true" : undefined}
                className="flex h-6 w-6 items-center justify-center rounded-full"
              >
                <span className={`block rounded-full ${index === activeIndex ? "h-2 w-2 bg-white ring-2 ring-white/30" : "h-1.5 w-1.5 bg-white/60"}`} />
              </button>
            ))}
          </div>
          <button type="button" onClick={() => changeSlide(1)} aria-label="البانر التالي" className="flex h-7 w-7 items-center justify-center rounded-full border border-white/30 bg-slate-950/20 text-xs font-black text-white backdrop-blur-sm sm:h-8 sm:w-8">‹</button>
        </div>
      )}
    </section>
  );
}

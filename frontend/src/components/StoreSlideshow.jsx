import React, { useEffect, useRef, useState } from "react";

export default function StoreSlideshow({ id, slides, autoplay, intervalMs, renderSlide }) {
  const root = useRef(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(autoplay);
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const count = slides.length;
  const hasSlides = count > 0;
  const activeIndex = count ? index % count : 0;

  useEffect(() => setPlaying(autoplay), [autoplay]);

  useEffect(() => {
    const view = root.current?.ownerDocument.defaultView;
    if (!view) return undefined;
    const preference = view.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    update();
    preference.addEventListener?.("change", update);
    return () => preference.removeEventListener?.("change", update);
  }, [hasSlides]);

  useEffect(() => {
    const node = root.current;
    const document = node?.ownerDocument;
    const Observer = document?.defaultView.IntersectionObserver;
    if (!autoplay || !Observer) return undefined;
    let intersecting = false;
    const update = () => setVisible(intersecting && document.visibilityState === "visible");
    const observer = new Observer(([entry]) => {
      intersecting = entry.intersectionRatio >= 0.35;
      update();
    }, { threshold: 0.35 });
    observer.observe(node);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [autoplay, hasSlides]);

  useEffect(() => {
    if (!autoplay || !playing || reducedMotion || !visible || count < 2) return undefined;
    const timer = window.setInterval(() => setIndex(current => (current + 1) % count), intervalMs);
    return () => window.clearInterval(timer);
  }, [autoplay, playing, reducedMotion, visible, count, intervalMs]);

  if (!count) return null;

  const move = (step) => {
    setPlaying(false);
    setIndex((activeIndex + step + count) % count);
  };

  return (
    <section id={id} ref={root} className="shop-slideshow" aria-label="عرض الشرائح">
      {renderSlide(slides[activeIndex])}
      {count > 1 && (
        <div className="shop-slide-controls">
          <button type="button" className="shop-outline" onClick={() => move(-1)}>السابق</button>
          <span dir="ltr" aria-live={autoplay && playing && !reducedMotion ? "off" : "polite"}>{activeIndex + 1} / {count}</span>
          <button type="button" className="shop-outline" onClick={() => move(1)}>التالي</button>
          {autoplay && !reducedMotion && (
            <button type="button" className="shop-outline" onClick={() => setPlaying(current => !current)}>
              {playing ? "إيقاف العرض التلقائي" : "تشغيل العرض التلقائي"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

import React, { useLayoutEffect, useRef, useState } from "react";

const DESCRIPTION_CLAMP_CLASS = "store-description-clamped";

export default function StoreDescription({ description, storeKey, color }) {
  const paragraphRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    setExpanded(false);
    const paragraph = paragraphRef.current;
    if (!paragraph || !description) {
      setOverflows(false);
      return undefined;
    }

    const measure = () => {
      const style = paragraph.style;
      const previous = {
        display: style.display,
        overflow: style.overflow,
        maxHeight: style.maxHeight,
        webkitLineClamp: style.webkitLineClamp
      };
      const computed = window.getComputedStyle(paragraph);
      const lineHeight = Number.parseFloat(computed.lineHeight);
      const lineLimit = window.matchMedia("(min-width: 640px)").matches ? 8 : 5;

      style.display = "block";
      style.overflow = "visible";
      style.maxHeight = "none";
      style.webkitLineClamp = "unset";
      const fullHeight = paragraph.scrollHeight;
      style.display = previous.display;
      style.overflow = previous.overflow;
      style.maxHeight = previous.maxHeight;
      style.webkitLineClamp = previous.webkitLineClamp;

      setOverflows(Number.isFinite(lineHeight) && fullHeight > lineHeight * lineLimit + 1);
    };

    measure();
    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(measure);
    observer?.observe(paragraph);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [description, storeKey]);

  if (!description) return null;

  return (
    <div className="min-w-0 w-full">
      <p
        ref={paragraphRef}
        className={`text-sm leading-6 text-slate-600 dark:text-slate-300 sm:text-base [overflow-wrap:anywhere] whitespace-pre-wrap ${expanded ? "" : DESCRIPTION_CLAMP_CLASS}`}
      >
        {description}
      </p>
      {overflows && (
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          aria-expanded={expanded}
          className="mt-2 inline-flex min-h-10 items-center rounded-lg border px-3 py-1.5 text-sm font-bold transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2"
          style={{ color, borderColor: `${color}66`, "--tw-ring-color": `${color}55` }}
        >
          {expanded ? "عرض أقل" : "عرض المزيد"}
        </button>
      )}
    </div>
  );
}

import React, { useEffect, useState } from "react";
import { useApi } from "../api/axios.js";

export default function CampaignMediaImage({
  mediaId,
  variant = "medium",
  alt = "",
  className = "",
  imageClassName = "h-full w-full object-cover",
  style
}) {
  const api = useApi();
  const [image, setImage] = useState({ status: "loading", url: "", error: "" });

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    setImage({ status: "loading", url: "", error: "" });

    if (!mediaId) {
      setImage({ status: "error", url: "", error: "لم يتم تحديد صورة." });
      return () => {};
    }

    api.get(`/admin/campaign-media/${mediaId}/file/${variant}`, { responseType: "blob" })
      .then(({ data }) => {
        if (!data.type?.startsWith("image/")) {
          throw new Error("استجابة ملف الوسائط ليست صورة.");
        }
        if (!active) return;
        objectUrl = URL.createObjectURL(data);
        setImage({ status: "ready", url: objectUrl, error: "" });
      })
      .catch(async (requestError) => {
        let responseMessage = "";
        const responseData = requestError.response?.data;
        if (responseData instanceof Blob) {
          try {
            const payload = JSON.parse(await responseData.text());
            responseMessage = payload.error || "";
          } catch {
            responseMessage = "";
          }
        } else {
          responseMessage = responseData?.error || "";
        }
        const message = responseMessage || requestError.message || "تعذر الوصول إلى ملف الصورة.";
        if (active) setImage({ status: "error", url: "", error: message });
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, mediaId, variant]);

  if (image.status === "loading") {
    return (
      <div role="status" aria-label="جاري تحميل الصورة" className={`flex items-center justify-center bg-slate-100 text-xs font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-300 ${className}`}>
        جاري تحميل الصورة...
      </div>
    );
  }

  if (image.status === "error") {
    return (
      <div role="img" aria-label={`تعذر تحميل الصورة${alt ? `: ${alt}` : ""}`} className={`flex items-center justify-center bg-red-50 px-3 text-center text-xs font-bold text-red-700 dark:bg-red-950/40 dark:text-red-300 ${className}`}>
        تعذر تحميل الصورة: {image.error}
      </div>
    );
  }

  return (
    <div className={className}>
      <img
        src={image.url}
        alt={alt}
        className={imageClassName}
        style={style}
        onError={() => setImage({ status: "error", url: "", error: "تعذر قراءة الصورة المعالجة." })}
      />
    </div>
  );
}

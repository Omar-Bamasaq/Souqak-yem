function isGeneratedPublicImage(filename) {
  const clean = String(filename || "").replace(/\\/g, "/");
  return /(?:^|\/)(?:category-)?public-[a-z0-9-]+\.webp$/i.test(clean);
}

export function uploadsBase() {
  let envUrl = import.meta.env.VITE_UPLOADS_URL;
  if (!envUrl) {
    const apiBase = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
    envUrl = apiBase.replace(/\/api$/, "").replace(/\/$/, "") + "/uploads";
  }
  if (envUrl.endsWith("/uploads")) return envUrl;
  return envUrl.endsWith("/") ? `${envUrl}uploads` : `${envUrl}/uploads`;
}

function apiBase() {
  let base = (import.meta.env.VITE_API_URL || "http://localhost:5000/api").replace(/\/+$/, "");
  if (!base.endsWith("/api")) base = `${base}/api`;
  return base;
}

export function conversationAttachmentUrl(conversationId, filename) {
  return `${apiBase()}/conversations/${encodeURIComponent(conversationId)}/attachments/${encodeURIComponent(filename)}`;
}

export function supportAttachmentUrl(filename) {
  return `${apiBase()}/support/attachments/${encodeURIComponent(filename)}`;
}

const SENSITIVE_KEYWORDS = ["receipts", "ids", "kyc", "documents"];

export function isSensitiveFilePath(filename) {
  if (!filename) {
    return false;
  }
  const clean = String(filename).replace(/\\/g, "/").toLowerCase();
  for (const kw of SENSITIVE_KEYWORDS) {
    const startsWith = clean.startsWith(kw + "/");
    const containsDir = clean.includes("/" + kw + "/");
    const equalsDir = clean === kw;
    if (startsWith || containsDir || equalsDir) {
      return true;
    }
  }
  return false;
}

export function uploadsUrl(filename, size = "full") {
  if (!filename) {
    return "";
  }
  if (/^https?:\/\//i.test(filename)) {
    try {
      if (isSensitiveFilePath(new URL(filename).pathname)) return "";
    } catch {
      return "";
    }
    return filename;
  }

  let cleanFilename = filename;
  if (filename.startsWith("/uploads/")) {
    cleanFilename = filename.replace("/uploads/", "");
  } else if (filename.startsWith("uploads/")) {
    cleanFilename = filename.replace("uploads/", "");
  }

  let finalFilename = cleanFilename;
  if (/^store-design-(?:media|preview)\/[a-f\d]{24}\/[a-f\d]{24}\/(?:med|full|thumb)$/i.test(cleanFilename)
    && ["full", "med", "thumb"].includes(size)) {
    finalFilename = cleanFilename.replace(/\/(?:med|full|thumb)$/, `/${size}`);
  }
  if (isGeneratedPublicImage(cleanFilename)) {
    if (size === "thumb" && !cleanFilename.includes(".thumb.")) {
      finalFilename = cleanFilename.replace(/\.(webp|jpg|jpeg|png)$/i, ".thumb.webp");
    } else if (size === "med" && !cleanFilename.includes(".med.")) {
      finalFilename = cleanFilename.replace(/\.(webp|jpg|jpeg|png)$/i, ".med.webp");
    }
  }

  const baseUrl = `${uploadsBase()}/${finalFilename}`;

  return isSensitiveFilePath(finalFilename) ? "" : baseUrl;
}

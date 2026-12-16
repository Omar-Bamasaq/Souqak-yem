import React, { useEffect, useMemo, useState } from "react";
import { useApi } from "../api/axios.js";

export default function CampaignMediaPicker({ open, onClose, onSelect }) {
  const api = useApi();
  const [items, setItems] = useState([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/admin/campaign-media", {
        params: { q, limit: 30, status: "ready" }
      });
      setItems(response.data.items || []);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل مكتبة الوسائط.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) load();
  }, [open]);

  const filtered = useMemo(
    () => items.filter((item) => !q || `${item.name} ${item.description || ""}`.toLowerCase().includes(q.toLowerCase())),
    [items, q]
  );

  const upload = async (event) => {
    const files = [...(event.target.files || [])];
    if (!files.length) return;
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      files.slice(0, 5).forEach((file) => form.append("files", file));
      form.append("name", files[0].name.replace(/\.[^.]+$/, ""));
      const response = await api.post("/admin/campaign-media", form, {
        headers: { "Content-Type": "multipart/form-data" }
      });
      setItems((current) => [...response.data, ...current]);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر رفع الصورة.");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="اختيار صورة للحملة">
      <section className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <header className="flex items-center justify-between border-b border-slate-100 p-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white">مكتبة صور الحملات</h2>
            <p className="mt-1 text-xs font-bold text-slate-500">اختر صورة موجودة أو ارفع صورة جديدة.</p>
          </div>
          <button type="button" onClick={onClose} className="min-h-10 rounded-xl border px-3 text-sm font-black">إغلاق</button>
        </header>
        <div className="grid gap-3 border-b border-slate-100 p-4 dark:border-slate-800 sm:grid-cols-[1fr_auto]">
          <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="ابحث بالاسم أو الوصف..." className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm font-bold dark:border-slate-700 dark:bg-slate-800" />
          <label className="min-h-11 cursor-pointer rounded-xl bg-blue-600 px-4 py-3 text-center text-sm font-black text-white">
            {uploading ? "جارٍ الرفع..." : "رفع صورة"}
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading} onChange={upload} className="hidden" />
          </label>
        </div>
        {error && <div role="alert" className="m-4 rounded-xl border border-red-100 bg-red-50 p-3 text-xs font-bold text-red-700">{error}</div>}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {loading ? (
            <p className="p-12 text-center text-sm font-bold text-slate-400">جاري تحميل الصور...</p>
          ) : filtered.length === 0 ? (
            <p className="p-12 text-center text-sm font-bold text-slate-400">لا توجد صور مطابقة.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((media) => (
                <button key={media._id} type="button" onClick={() => onSelect(media)} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md dark:border-slate-700 dark:bg-slate-900">
                  <div className="aspect-video overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800">
                    {media.urls?.medium ? <img src={media.urls.medium} alt={media.altText || media.name} loading="lazy" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center text-slate-400">لا توجد معاينة</span>}
                  </div>
                  <p className="mt-3 truncate text-sm font-black text-slate-900 dark:text-white">{media.name}</p>
                  <p className="mt-1 text-[10px] font-bold text-slate-400">{media.width}×{media.height} · {media.mimeType}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

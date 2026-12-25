import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../api/axios.js";
import CampaignMediaImage from "../components/CampaignMediaImage.jsx";

export default function AdminCampaignMedia() {
  const api = useApi();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [filters, setFilters] = useState({ q: "", status: "", tag: "", sort: "newest", page: 1 });
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [selected, setSelected] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [viewVariant, setViewVariant] = useState("medium");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [savingMetadata, setSavingMetadata] = useState(false);
  const [notice, setNotice] = useState("");

  const load = async (page = filters.page) => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const params = { ...filters, page, limit: 24 };
      Object.keys(params).forEach((key) => { if (params[key] === "") delete params[key]; });
      const response = await api.get("/admin/campaign-media", { params });
      setItems(response.data.items || []);
      setPagination(response.data.pagination || { page: 1, pages: 1, total: 0 });
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل مكتبة الوسائط.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(1); }, []);

  const uploadFiles = async (files) => {
    const list = [...(files || [])];
    if (!list.length) return;
    setUploading(true);
    setUploadProgress(0);
    setError("");
    setNotice("");
    try {
      const form = new FormData();
      list.slice(0, 5).forEach((file) => form.append("files", file));
      if (list.length === 1) form.append("name", list[0].name.replace(/\.[^.]+$/, ""));
      await api.post("/admin/campaign-media", form, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (event) => {
          if (event.total) setUploadProgress(Math.round((event.loaded / event.total) * 100));
        }
      });
      await load(1);
      setNotice(`اكتمل رفع ${Math.min(list.length, 5)} صورة ومعالجتها.`);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر رفع الوسائط.");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const archive = async (media) => {
    if (!window.confirm(`أرشفة ${media.name}؟`)) return;
    try {
      await api.post(`/admin/campaign-media/${media._id}/archive`);
      await load(filters.page);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر أرشفة الوسائط.");
    }
  };

  const remove = async (media) => {
    if (!window.confirm(`حذف ${media.name} نهائيًا؟ لا يمكن الحذف إذا كانت الصورة مستخدمة.`)) return;
    try {
      await api.delete(`/admin/campaign-media/${media._id}`);
      await load(filters.page);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر حذف الوسائط.");
    }
  };

  const updateMetadata = async (event) => {
    event.preventDefault();
    if (!selected || savingMetadata) return;
    setSavingMetadata(true);
    try {
      await api.patch(`/admin/campaign-media/${selected._id}`, {
        name: selected.name,
        description: selected.description,
        altText: selected.altText,
        tags: selected.tags
      });
      setSelected(null);
      await load(filters.page);
      setNotice("تم حفظ بيانات الصورة.");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحديث بيانات الصورة.");
    } finally {
      setSavingMetadata(false);
    }
  };

  const filtered = useMemo(
    () => items.filter((media) => !filters.q || `${media.name} ${media.description || ""}`.toLowerCase().includes(filters.q.toLowerCase())),
    [items, filters.q]
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link to="/admin/campaigns" className="text-xs font-black text-blue-600">← العودة إلى حملات سوقك</Link>
          <h1 className="mt-2 text-2xl font-black text-slate-900 dark:text-white">مكتبة وسائط الحملات</h1>
          <p className="mt-2 text-sm font-medium text-slate-500">رفع الصور وإعادة استخدامها في الحملات، مع حماية الصور المرتبطة بنسخ تاريخية.</p>
        </div>
        <label className="min-h-11 cursor-pointer rounded-xl bg-blue-600 px-5 py-3 text-center text-sm font-black text-white">
          {uploading ? "جارٍ رفع الصور..." : "رفع صور"}
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading} onChange={(event) => uploadFiles(event.target.files)} className="hidden" />
        </label>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm font-bold text-red-700">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm font-bold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">{notice}</div>}

      <section
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); uploadFiles(event.dataTransfer.files); }}
        className={`rounded-3xl border-2 border-dashed p-6 text-center transition ${dragging ? "border-blue-500 bg-blue-50 dark:bg-blue-950" : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"}`}
      >
        <p className="text-sm font-black text-slate-700 dark:text-slate-200">اسحب الصور إلى هذه المساحة أو استخدم زر الرفع</p>
        <p className="mt-2 text-xs font-bold text-slate-400">JPG أو PNG أو WebP، حتى 10MB لكل صورة، بحد 5 صور لكل عملية.</p>
        {uploading && <p className="mt-3 text-xs font-black text-blue-700">{uploadProgress}% مكتمل</p>}
      </section>

      <form onSubmit={(event) => { event.preventDefault(); load(1); }} className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(200px,1fr)_minmax(130px,180px)_minmax(130px,180px)_minmax(130px,180px)_auto]">
          <label className="min-w-0"><span className="mb-1 block text-xs font-black text-slate-500">البحث</span><input value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} placeholder="بالاسم أو الوصف..." className="min-h-11 w-full min-w-0 rounded-xl border border-slate-200 px-4 text-sm font-bold dark:border-slate-700 dark:bg-slate-800" /></label>
          <label className="min-w-0"><span className="mb-1 block text-xs font-black text-slate-500">الحالة</span><select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })} className="min-h-11 w-full min-w-0 rounded-xl border border-slate-200 px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800">
            <option value="">كل الحالات</option><option value="ready">جاهزة</option><option value="draft">مسودة</option><option value="archived">مؤرشفة</option>
          </select></label>
          <label className="min-w-0"><span className="mb-1 block text-xs font-black text-slate-500">الوسم</span><input value={filters.tag} onChange={(event) => setFilters({ ...filters, tag: event.target.value })} placeholder="تصفية حسب وسم..." className="min-h-11 w-full min-w-0 rounded-xl border border-slate-200 px-4 text-sm font-bold dark:border-slate-700 dark:bg-slate-800" /></label>
          <label className="min-w-0"><span className="mb-1 block text-xs font-black text-slate-500">الترتيب</span><select value={filters.sort} onChange={(event) => setFilters({ ...filters, sort: event.target.value })} className="min-h-11 w-full min-w-0 rounded-xl border border-slate-200 px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800">
            <option value="newest">الأحدث</option><option value="oldest">الأقدم</option><option value="name">الاسم</option>
          </select></label>
          <button type="submit" disabled={loading} className="min-h-11 self-end rounded-xl bg-slate-900 px-5 text-sm font-black text-white disabled:opacity-50 dark:bg-blue-600">تصفية</button>
        </div>
      </form>

      {loading ? (
        <p className="p-12 text-center text-sm font-bold text-slate-400">جاري تحميل الوسائط...</p>
      ) : filtered.length === 0 ? (
        <p className="p-12 text-center text-sm font-bold text-slate-400">لا توجد صور مطابقة.</p>
      ) : (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {filtered.map((media) => (
            <article key={media._id} className="min-w-0 rounded-2xl border border-slate-100 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="aspect-video overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800">
                <CampaignMediaImage mediaId={media._id} alt={media.altText || media.name} className="h-full w-full" />
              </div>
              <h2 className="mt-3 truncate text-sm font-black text-slate-900 dark:text-white">{media.name}</h2>
              <p className="mt-1 text-[10px] font-bold text-slate-400">{media.width}×{media.height} · {media.mimeType} · {media.bytes < 1024 ? `${media.bytes} بايت` : `${(media.bytes / 1024).toFixed(1)} ك.ب`}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => { setViewing(media); setViewVariant("medium"); }} className="rounded-xl border px-3 py-2 text-xs font-black">عرض النسخ</button>
                <button type="button" onClick={async () => {
                  try {
                    const response = await api.get(`/admin/campaign-media/${media._id}`);
                    setSelected(response.data);
                    setError("");
                  } catch (requestError) {
                    setError(requestError.response?.data?.error || "تعذر تحميل بيانات الصورة.");
                  }
                }} className="rounded-xl border px-3 py-2 text-xs font-black">تعديل</button>
                <button type="button" onClick={() => archive(media)} className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-black text-amber-700">أرشفة</button>
                <button type="button" onClick={() => remove(media)} className="rounded-xl bg-red-50 px-3 py-2 text-xs font-black text-red-700">حذف</button>
              </div>
            </article>
          ))}
        </section>
      )}

      {pagination.pages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <button disabled={pagination.page <= 1} onClick={() => load(pagination.page - 1)} className="rounded-xl border px-4 py-2 text-xs font-black disabled:opacity-40">السابق</button>
          <span className="text-xs font-bold text-slate-500">صفحة {pagination.page} من {pagination.pages}</span>
          <button disabled={pagination.page >= pagination.pages} onClick={() => load(pagination.page + 1)} className="rounded-xl border px-4 py-2 text-xs font-black disabled:opacity-40">التالي</button>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-3" role="dialog" aria-modal="true">
          <form onSubmit={updateMetadata} className="w-full max-w-lg rounded-3xl bg-white p-5 shadow-2xl dark:bg-slate-900">
            <h2 className="text-lg font-black">تعديل بيانات الصورة</h2>
            <div className="mt-4 space-y-3">
              <CampaignMediaImage mediaId={selected._id} alt={selected.altText || selected.name} className="h-48 w-full overflow-hidden rounded-xl" />
              <input value={selected.name} onChange={(event) => setSelected({ ...selected, name: event.target.value })} className="min-h-11 w-full rounded-xl border px-4 text-sm font-bold" />
              <textarea value={selected.description || ""} onChange={(event) => setSelected({ ...selected, description: event.target.value })} rows="3" className="w-full rounded-xl border px-4 py-3 text-sm font-bold" />
              <input value={selected.altText || ""} onChange={(event) => setSelected({ ...selected, altText: event.target.value })} placeholder="النص البديل" className="min-h-11 w-full rounded-xl border px-4 text-sm font-bold" />
              <input value={(selected.tags || []).join(",")} onChange={(event) => setSelected({ ...selected, tags: event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean) })} placeholder="وسوم مفصولة بفواصل" className="min-h-11 w-full rounded-xl border px-4 text-sm font-bold" />
              {selected.usage?.length > 0 && (
                <div className="rounded-xl bg-slate-50 p-3 text-xs font-bold dark:bg-slate-800">
                  <p className="font-black text-slate-700 dark:text-slate-200">الحملات المستخدمة فيها:</p>
                  <p className="mt-1 text-slate-500">{selected.usage.map((item) => item.campaignId?.name || item.campaignId?.key || "حملة").join("، ")}</p>
                </div>
              )}
            </div>
            <div className="mt-5 flex gap-2">
              <button type="button" disabled={savingMetadata} onClick={() => setSelected(null)} className="min-h-11 flex-1 rounded-xl border text-sm font-black disabled:opacity-50">إلغاء</button>
              <button type="submit" disabled={savingMetadata} className="min-h-11 flex-1 rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50">{savingMetadata ? "جارٍ الحفظ..." : "حفظ"}</button>
            </div>
          </form>
        </div>
      )}

      {viewing && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-3" role="dialog" aria-modal="true" aria-label="عرض نسخ الصورة">
          <section className="w-full max-w-3xl rounded-3xl bg-white p-5 shadow-2xl dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-black">{viewing.name}</h2>
              <button type="button" onClick={() => setViewing(null)} className="min-h-10 rounded-xl border px-4 text-sm font-black">إغلاق</button>
            </div>
            <label className="mt-4 block max-w-xs text-xs font-black text-slate-500">نسخة الصورة
              <select value={viewVariant} onChange={(event) => setViewVariant(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800">
                <option value="original">الأصلية</option><option value="large">كبيرة</option><option value="medium">متوسطة</option><option value="small">مصغرة</option>
              </select>
            </label>
            <CampaignMediaImage mediaId={viewing._id} variant={viewVariant} alt={viewing.altText || viewing.name} className="mt-4 max-h-[65vh] min-h-48 w-full overflow-hidden rounded-2xl" imageClassName="mx-auto max-h-[65vh] max-w-full object-contain" />
          </section>
        </div>
      )}
    </div>
  );
}

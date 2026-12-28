import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { useAuth } from "../store/AuthContext.jsx";
import { CAMPAIGN_STATUS, campaignActionPermissions, fromLocalDateTime, toLocalDateTime } from "../lib/adminCampaigns.js";

const STATUS_LABELS = {
  scheduled: "مجدول",
  processing: "قيد الإرسال",
  completed: "اكتمل",
  cancelled: "ملغى",
  stopped: "متوقف",
  failed: "فشل"
};

function formatAdenDate(value) {
  return new Intl.DateTimeFormat("ar-YE", {
    timeZone: "Asia/Aden",
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

function requestKey() {
  const randomPart = window.crypto?.randomUUID?.()
    || `${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  return `push-${Date.now()}-${randomPart}`.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 128);
}

export default function AdminCampaignPush() {
  const api = useApi();
  const { user } = useAuth();
  const permissions = campaignActionPermissions(user);
  const [campaigns, setCampaigns] = useState([]);
  const [campaignId, setCampaignId] = useState("");
  const [selectedCampaign, setSelectedCampaign] = useState(null);
  const [revisionId, setRevisionId] = useState("");
  const [scheduledAt, setScheduledAt] = useState(() => toLocalDateTime(new Date(Date.now() + 5 * 60_000)));
  const [audienceEstimate, setAudienceEstimate] = useState(null);
  const [audienceEstimateError, setAudienceEstimateError] = useState("");
  const [jobs, setJobs] = useState([]);
  const [transportStatus, setTransportStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const currentPublishedRevision = useMemo(() => (
    selectedCampaign?.revisions?.find((revision) =>
      revision._id === selectedCampaign.currentRevisionId && Boolean(revision.publishedAt)
    ) || null
  ), [selectedCampaign]);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [campaignResponse, jobResponse, transportResponse] = await Promise.all([
        api.get("/admin/campaigns", { params: { type: "push", limit: 100 } }),
        api.get("/admin/campaign-push/jobs", { params: { limit: 20 } }),
        api.get("/admin/campaign-push/status")
      ]);
      const items = campaignResponse.data?.items || [];
      setCampaigns(items);
      setJobs(jobResponse.data?.items || []);
      setTransportStatus(transportResponse.data);
      if (campaignId && !items.some((item) => item._id === campaignId)) {
        setCampaignId("");
        setSelectedCampaign(null);
      }
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل حملات الإشعارات وسجل الإرسال.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [api]);

  useEffect(() => {
    if (!campaignId) {
      setSelectedCampaign(null);
      setRevisionId("");
      return;
    }
    let active = true;
    setSelectedCampaign(null);
    setRevisionId("");
    Promise.all([
      api.get(`/admin/campaigns/${campaignId}`),
      api.get(`/admin/campaigns/${campaignId}/revisions`)
    ]).then(([campaignResponse, revisionsResponse]) => {
      if (!active) return;
      const campaign = campaignResponse.data;
      const revisions = revisionsResponse.data || [];
      setSelectedCampaign({ ...campaign, revisions });
      const current = revisions.find((item) => item._id === campaign.currentRevisionId && item.publishedAt);
      setRevisionId(current?._id || "");
    }).catch((requestError) => {
      if (active) setError(requestError.response?.data?.error || "تعذر تحميل النسخة المنشورة للحملة.");
    });
    return () => { active = false; };
  }, [api, campaignId]);

  useEffect(() => {
    const isoDate = fromLocalDateTime(scheduledAt);
    if (!campaignId || !revisionId || !isoDate || new Date(isoDate) <= new Date()) {
      setAudienceEstimate(null);
      setAudienceEstimateError("");
      return;
    }
    let active = true;
    api.get("/admin/campaign-push/estimate", {
      params: { campaignId, revisionId, scheduledAt: isoDate }
    }).then(({ data }) => {
      if (active) {
        setAudienceEstimate(data);
        setAudienceEstimateError("");
      }
    }).catch((requestError) => {
      if (active) {
        setAudienceEstimate(null);
        setAudienceEstimateError(requestError.response?.data?.error || "تعذر تقدير جمهور الحملة.");
      }
    });
    return () => { active = false; };
  }, [api, campaignId, revisionId, scheduledAt]);

  const sendTest = async () => {
    if (!campaignId || !revisionId) return;
    setBusy("test");
    setError("");
    setMessage("");
    try {
      const { data } = await api.post("/admin/campaign-push/test", { campaignId, revisionId });
      setMessage(data.status === "provider_accepted"
        ? `قبل ${data.provider === "local-mock" ? "مزود المحاكاة المحلي" : "مزود إشعارات المتصفح"} رسالة الاختبار لحسابك. هذا لا يثبت وصولها إلى الجهاز.`
        : data.status === "unknown"
          ? "نتيجة مزود الإشعارات غير مؤكدة؛ لم تتم إعادة المحاولة تلقائيًا."
          : "لم يقبل مزود الإشعارات رسالة الاختبار.");
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر إرسال الاختبار إلى حسابك.");
    } finally {
      setBusy("");
    }
  };

  const schedule = async (event) => {
    event.preventDefault();
    const isoDate = fromLocalDateTime(scheduledAt);
    if (!isoDate || new Date(isoDate) <= new Date()) {
      setError("اختر موعدًا مستقبليًا صالحًا بتوقيت صنعاء / عدن.");
      return;
    }
    if (!campaignId || !revisionId) {
      setError("اختر حملة ذات نسخة منشورة قبل الجدولة.");
      return;
    }
    setBusy("schedule");
    setError("");
    setMessage("");
    try {
      const { data } = await api.post("/admin/campaign-push/jobs", {
        campaignId,
        revisionId,
        scheduledAt: isoDate,
        idempotencyKey: requestKey()
      });
      setMessage(`تمت جدولة الإرسال ${formatAdenDate(data.scheduledAt)} بتوقيت صنعاء / عدن. تقدير الجمهور غير متاح بدقة قبل التنفيذ.`);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر جدولة الإرسال.");
    } finally {
      setBusy("");
    }
  };

  const cancel = async (jobId) => {
    setBusy(jobId);
    setError("");
    setMessage("");
    try {
      await api.post(`/admin/campaign-push/jobs/${jobId}/cancel`);
      setMessage("تم إيقاف الإرسال؛ قد تكتمل محاولة مزود كانت قيد التنفيذ بالفعل.");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر إيقاف الإرسال.");
    } finally {
      setBusy("");
    }
  };

  const canSend = permissions.publish && Boolean(currentPublishedRevision) && revisionId === currentPublishedRevision?._id;

  return (
    <div className="space-y-5" dir="rtl">
      <header className="flex flex-col gap-3 rounded-3xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black text-blue-600">مركز التسويق الإداري</p>
          <h1 className="mt-1 text-2xl font-black text-slate-900 dark:text-white">إشعارات الحملات</h1>
          <p className="mt-1 text-sm leading-6 text-slate-500 dark:text-slate-400">
            إشعارات المتصفح للمستخدمين الذين وافقوا صراحةً. لا يُرسل هذا المركز إلى مشتركي الإشعارات التشغيلية تلقائيًا.
          </p>
          <p className={`mt-2 text-xs font-black ${transportStatus?.configured ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}`}>
            {transportStatus?.mode === "local-mock"
              ? "النقل المحلي محاكاة فقط — لا تُرسل أي طلبات إلى مزودي الإشعارات."
              : transportStatus?.configured
                ? "النقل الفعلي لإشعارات المتصفح مهيأ."
                : "مزود إشعارات المتصفح غير مهيأ؛ الإرسال الفعلي متوقف."}
          </p>
          {transportStatus?.native && <p className="mt-2 text-xs font-bold text-slate-500 dark:text-slate-400">
            {transportStatus.native.mode === "local-mock" ? "إرسال التطبيق في وضع المحاكاة المحلية." :
              transportStatus.native.configured ? "إرسال التطبيق مهيأ للحملات التي تستخدم مساحة إشعارات Native." :
                "إرسال التطبيق الخارجي غير مهيأ."}
          </p>}
        </div>
        <Link to="/admin/campaigns" className="min-h-10 rounded-xl border border-slate-200 px-4 py-2 text-center text-sm font-black dark:border-slate-700">
          إدارة الحملات
        </Link>
      </header>

      {error && <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</div>}
      {message && <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{message}</div>}

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <form onSubmit={schedule} className="space-y-4 rounded-3xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white">جدولة إرسال</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">يُعاد فحص النسخة المنشورة والاستهداف وموافقة المستخدم والاشتراك قبل كل إرسال.</p>
          </div>
          <label className="block space-y-2 text-sm font-bold text-slate-700 dark:text-slate-200">
            الحملة المنشورة
            <select aria-label="الحملة المنشورة" value={campaignId} onChange={(event) => setCampaignId(event.target.value)} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-800">
              <option value="">اختر حملة إشعار</option>
              {campaigns.map((campaign) => <option key={campaign._id} value={campaign._id}>{campaign.name} — {CAMPAIGN_STATUS[campaign.status] || "حالة غير معروفة"}</option>)}
            </select>
          </label>
          <label className="block space-y-2 text-sm font-bold text-slate-700 dark:text-slate-200">
            النسخة المنشورة الحالية
            <select value={revisionId} onChange={(event) => setRevisionId(event.target.value)} disabled={!selectedCampaign} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800">
              {!selectedCampaign && <option value="">اختر حملة أولًا</option>}
              {selectedCampaign?.revisions?.filter((revision) => revision.publishedAt).map((revision) => (
                <option key={revision._id} value={revision._id}>
                  النسخة {revision.version}{revision._id === selectedCampaign.currentRevisionId ? " — الحالية" : " — قديمة"}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-2 text-sm font-bold text-slate-700 dark:text-slate-200">
            موعد الإرسال — توقيت صنعاء / عدن
            <input type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-800" />
          </label>
          <p className="rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            {audienceEstimate
              ? `الحد الأعلى التقريبي للمشتركين الموافقين: ${Number(audienceEstimate.upperBound).toLocaleString("ar-YE")}؛ قد يقل العدد بعد تطبيق شروط الحملة وإعادة التحقق عند الإرسال.`
              : audienceEstimateError || "تقدير الجمهور غير متاح حاليًا؛ سيُحسب المؤهلون الفعليون أثناء المعالجة."} قبول مزود إشعارات المتصفح لا يثبت وصول الإشعار أو قراءته، ولا تُسجّل مشاهدة عند الإرسال.
          </p>
          {permissions.publish && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" disabled={!canSend || Boolean(busy)} onClick={sendTest} className="min-h-11 flex-1 rounded-xl border border-blue-200 px-4 py-3 text-sm font-black text-blue-700 disabled:opacity-50 dark:border-blue-900 dark:text-blue-300">
                {busy === "test" ? "جارٍ الإرسال..." : "إرسال اختبار إلى حسابي"}
              </button>
              <button type="submit" disabled={!canSend || Boolean(busy)} className="min-h-11 flex-1 rounded-xl bg-blue-600 px-4 py-3 text-sm font-black text-white disabled:opacity-50">
                {busy === "schedule" ? "جارٍ الجدولة..." : "جدولة الإرسال"}
              </button>
            </div>
          )}
          {!permissions.publish && <p className="text-xs font-bold text-amber-700">تحتاج صلاحية نشر وإيقاف الحملات لإرسال اختبار أو جدولة إرسال.</p>}
        </form>

        <section className="space-y-3 rounded-3xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white">سجل الإرسال</h2>
              <p className="mt-1 text-xs text-slate-500">حالات التسليم لا تعني وصول الإشعار إلى الجهاز.</p>
            </div>
            <button type="button" onClick={load} disabled={loading} className="min-h-10 rounded-xl border border-slate-200 px-3 text-xs font-black disabled:opacity-50 dark:border-slate-700">تحديث</button>
          </div>
          {loading ? <p className="py-8 text-center text-sm font-bold text-slate-400">جارٍ تحميل السجل...</p> : jobs.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-5 text-center text-sm font-bold text-slate-500 dark:bg-slate-800">لا توجد عمليات إرسال حتى الآن.</p>
          ) : jobs.map((job) => (
            <article key={job.id} className="space-y-3 rounded-2xl border border-slate-100 p-4 dark:border-slate-800">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-black text-slate-900 dark:text-white">{job.campaign?.name || "حملة غير متاحة"}</h3>
                  <p className="mt-1 text-xs text-slate-500">{formatAdenDate(job.scheduledAt)} — توقيت صنعاء / عدن</p>
                  {job.placementKey === "push.native" && <p className="mt-1 text-xs font-bold text-slate-500">قناة التطبيق</p>}
                </div>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-black text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">{STATUS_LABELS[job.status] || job.status}</span>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                {[
                  ["مؤهلون", job.counts.eligible],
                  ["قبلها المزود", job.counts.accepted],
                  ["فشل", job.counts.failed],
                  ["نتيجة مجهولة", job.counts.unknown],
                  ["تجاوز", job.counts.skipped]
                ].map(([label, count]) => (
                  <div key={label} className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800">
                    <dt className="text-slate-500">{label}</dt>
                    <dd className="mt-1 font-black text-slate-900 dark:text-white">{Number(count || 0).toLocaleString("ar-YE")}</dd>
                  </div>
                ))}
              </dl>
              {job.stopReason && <p className="text-xs font-bold text-amber-700">{job.stopReason}</p>}
              {permissions.publish && ["scheduled", "processing"].includes(job.status) && (
                <button type="button" disabled={Boolean(busy)} onClick={() => cancel(job.id)} className="min-h-10 rounded-lg border border-red-200 px-3 text-xs font-black text-red-700 disabled:opacity-50 dark:border-red-900 dark:text-red-300">
                  {busy === job.id ? "جارٍ الإيقاف..." : "إيقاف الإرسال"}
                </button>
              )}
            </article>
          ))}
        </section>
      </section>
    </div>
  );
}

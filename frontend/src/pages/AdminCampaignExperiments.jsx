import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import CampaignPreview from "../components/CampaignPreview.jsx";
import { useApi } from "../api/axios.js";
import { useAuth } from "../store/AuthContext.jsx";
import { campaignActionPermissions, campaignTypeLabel } from "../lib/adminCampaigns.js";

const inputClass = "min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white";
const statusLabels = {
  draft: "مسودة",
  active: "نشطة",
  paused: "متوقفة",
  completed: "مكتملة",
  archived: "مؤرشفة"
};
const decisionLabels = {
  duration_pending: "لم تكتمل مدة القياس المحددة",
  insufficient_sample: "العينة غير كافية",
  not_significant: "لا توجد دلالة إحصائية كافية",
  significant: "الفرق دال إحصائيًا وفق قاعدة التجربة"
};

function percentage(value) {
  return value === null || value === undefined ? "—" : `${(value * 100).toFixed(2)}٪`;
}

export default function AdminCampaignExperiments() {
  const api = useApi();
  const { user } = useAuth();
  const permissions = campaignActionPermissions(user);
  const [campaigns, setCampaigns] = useState([]);
  const [experiments, setExperiments] = useState([]);
  const [campaignRevisions, setCampaignRevisions] = useState([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState("");
  const [selectedExperimentId, setSelectedExperimentId] = useState("");
  const [selectedExperimentRevision, setSelectedExperimentRevision] = useState("");
  const [report, setReport] = useState(null);
  const [revisions, setRevisions] = useState([]);
  const [name, setName] = useState("");
  const [rootExperiment, setRootExperiment] = useState(null);
  const [variants, setVariants] = useState([
    { key: "a", label: "النسخة أ", revisionId: "", allocation: 50 },
    { key: "b", label: "النسخة ب", revisionId: "", allocation: 50 }
  ]);
  const [primaryMetric, setPrimaryMetric] = useState("unique_ctr");
  const [minimumUniqueViewers, setMinimumUniqueViewers] = useState(100);
  const [durationDays, setDurationDays] = useState(14);
  const [decisionWinner, setDecisionWinner] = useState("");
  const [decisionReason, setDecisionReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");

  const publishedCampaigns = useMemo(
    () => campaigns.filter((campaign) => ["published", "scheduled"].includes(campaign.status)),
    [campaigns]
  );
  const selectedCampaign = publishedCampaigns.find(({ _id }) => _id === selectedCampaignId);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [published, scheduled, experimentResponse] = await Promise.all([
        api.get("/admin/campaigns", { params: { status: "published", limit: 100 } }),
        api.get("/admin/campaigns", { params: { status: "scheduled", limit: 100 } }),
        api.get("/admin/campaigns/experiments", { params: { limit: 100 } })
      ]);
      setCampaigns([...(published.data.items || []), ...(scheduled.data.items || [])]);
      setExperiments(experimentResponse.data.items || []);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل التجارب والحملات.");
    } finally {
      setLoading(false);
    }
  }, [api]);

  const loadCampaignRevisions = useCallback(async (campaignId) => {
    if (!campaignId) {
      setCampaignRevisions([]);
      return;
    }
    try {
      const response = await api.get(`/admin/campaigns/${campaignId}/revisions`);
      const published = (response.data || []).filter((revision) => Boolean(revision.publishedAt));
      setCampaignRevisions(published);
      setVariants((current) => {
        const used = new Set();
        return current.map((variant) => {
          const retained = published.find(({ _id }) => _id === variant.revisionId && !used.has(_id));
          const selected = retained || published.find(({ _id }) => !used.has(_id));
          if (selected) used.add(selected._id);
          return { ...variant, revisionId: selected?._id || "" };
        });
      });
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل مراجعات الحملة المنشورة.");
    }
  }, [api]);

  const loadExperimentDetail = useCallback(async (experimentId, revisionId) => {
    if (!experimentId) return;
    setSelectedExperimentId(experimentId);
    setDetailError("");
    try {
      const revisionResponse = await api.get(`/admin/campaigns/experiments/${experimentId}/revisions`);
      const history = revisionResponse.data || [];
      setRevisions(history);
      const selectedRevisionId = revisionId || history[0]?._id || "";
      setSelectedExperimentRevision(selectedRevisionId);
      if (selectedRevisionId) {
        const reportResponse = await api.get(`/admin/campaigns/experiments/${experimentId}/report`, {
          params: { revisionId: selectedRevisionId }
        });
        setReport(reportResponse.data);
      } else {
        setReport(null);
      }
    } catch (requestError) {
      setReport(null);
      setDetailError(requestError.response?.data?.error || "تعذر تحميل تقرير التجربة.");
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadCampaignRevisions(selectedCampaignId); }, [loadCampaignRevisions, selectedCampaignId]);

  const createDraft = async (event) => {
    event.preventDefault();
    if (!permissions.write || !selectedCampaignId || !name.trim()) return;
    setBusy(true);
    setError("");
    try {
      const response = await api.post("/admin/campaigns/experiments", {
        campaignId: selectedCampaignId,
        name: name.trim()
      });
      setRootExperiment(response.data);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر إنشاء مسودة التجربة.");
    } finally {
      setBusy(false);
    }
  };

  const saveExperimentRevision = async (event) => {
    event.preventDefault();
    if (!permissions.write || !rootExperiment) return;
    setBusy(true);
    setError("");
    try {
      await api.post(`/admin/campaigns/experiments/${rootExperiment._id}/revisions`, {
        variants,
        primaryMetric,
        minimumUniqueViewers: Number(minimumUniqueViewers),
        durationDays: Number(durationDays),
        changeSummary: "إعداد نسخة تجريبية محددة مسبقًا"
      });
      setRootExperiment(null);
      setName("");
      await load();
      await loadExperimentDetail(rootExperiment._id);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر حفظ إعدادات التجربة.");
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (experiment, action, body) => {
    setBusy(true);
    setError("");
    try {
      await api.post(`/admin/campaigns/experiments/${experiment._id}/${action}`, body);
      await load();
      await loadExperimentDetail(experiment._id);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تنفيذ إجراء التجربة.");
    } finally {
      setBusy(false);
    }
  };

  const configureExperiment = async (experiment) => {
    setSelectedCampaignId(String(experiment.campaignId?._id || experiment.campaignId));
    setRootExperiment(experiment);
    setError("");
    if (!experiment.currentRevisionId) return;
    try {
      const response = await api.get(`/admin/campaigns/experiments/${experiment._id}/revisions`);
      const revision = (response.data || []).find(({ _id }) => String(_id) === String(experiment.currentRevisionId));
      if (!revision) return;
      setVariants(revision.variants.map((variant) => ({ ...variant, revisionId: String(variant.revisionId) })));
      setPrimaryMetric(revision.primaryMetric);
      setMinimumUniqueViewers(revision.minimumUniqueViewers);
      setDurationDays(revision.durationDays);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل إعدادات مراجعة التجربة.");
    }
  };

  const submitDecision = async (event) => {
    event.preventDefault();
    if (!report || !decisionReason.trim()) return;
    await runAction(
      { _id: selectedExperimentId },
      "decision",
      { winnerVariantKey: decisionWinner || null, reason: decisionReason.trim() }
    );
    setDecisionReason("");
  };

  const updateVariant = (index, field, value) => {
    setVariants((current) => current.map((variant, position) => (
      position === index ? { ...variant, [field]: value } : variant
    )));
  };

  return (
    <div className="space-y-5" dir="rtl">
      <header className="flex flex-col gap-3 rounded-3xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black text-blue-600">مركز التسويق الإداري</p>
          <h1 className="mt-1 text-2xl font-black text-slate-900 dark:text-white">اختبارات النسخ الإعلانية</h1>
          <p className="mt-2 max-w-3xl text-sm font-medium leading-6 text-slate-500 dark:text-slate-400">
            توزيع ثابت لكل هوية، وقياس على المشاهدة الفريدة. لا يعتمد فائز تلقائيًا؛ تتطلب قرارات الفوز مدة وعينة ودلالة محددة مسبقًا.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/campaigns" className="min-h-10 rounded-xl border border-slate-200 px-3 py-2 text-xs font-black dark:border-slate-700">الحملات</Link>
          <Link to="/admin/campaigns/sequences" className="min-h-10 rounded-xl border border-slate-200 px-3 py-2 text-xs font-black dark:border-slate-700">تسلسل الحملات</Link>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">{error}</div>}
      {detailError && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-800">{detailError}</div>}

      {permissions.write && (
        <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-black text-slate-900 dark:text-white">إنشاء تجربة</h2>
          <form onSubmit={createDraft} className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <select required value={selectedCampaignId} onChange={(event) => setSelectedCampaignId(event.target.value)} className={inputClass}>
              <option value="">اختر حملة منشورة أو مجدولة</option>
              {publishedCampaigns.map((campaign) => (
                <option key={campaign._id} value={campaign._id}>{campaign.name} — {campaignTypeLabel(campaign.type)}</option>
              ))}
            </select>
            <input required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} placeholder="اسم التجربة" className={inputClass} />
            <button type="submit" disabled={busy || !selectedCampaignId} className="min-h-11 rounded-xl bg-blue-600 px-5 text-sm font-black text-white disabled:opacity-50">
              {busy ? "جارٍ الإنشاء..." : "إنشاء مسودة"}
            </button>
          </form>

          {rootExperiment && (
            <form onSubmit={saveExperimentRevision} className="mt-5 space-y-4 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 dark:border-blue-900 dark:bg-blue-950/20">
              <div>
                <h3 className="font-black text-slate-900 dark:text-white">إعداد نسختي: {rootExperiment.name}</h3>
                <p className="mt-1 text-xs font-bold leading-5 text-slate-500">اختر مراجعتين منشورتين من الحملة نفسها. يجب أن تتطابق المساحة والجمهور والجدولة والتكرار.</p>
              </div>
              <div className="grid gap-4 xl:grid-cols-2">
                {variants.map((variant, index) => {
                  const previewRevision = campaignRevisions.find(({ _id }) => _id === variant.revisionId);
                  return (
                    <article key={variant.key} className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_100px]">
                        <label className="text-xs font-black text-slate-600 dark:text-slate-300">
                          اسم النسخة
                          <input value={variant.label} maxLength={80} onChange={(event) => updateVariant(index, "label", event.target.value)} className={`${inputClass} mt-1`} />
                        </label>
                        <label className="text-xs font-black text-slate-600 dark:text-slate-300">
                          التوزيع ٪
                          <input type="number" min="1" max="99" value={variant.allocation} onChange={(event) => updateVariant(index, "allocation", Number(event.target.value))} className={`${inputClass} mt-1`} />
                        </label>
                      </div>
                      <label className="block text-xs font-black text-slate-600 dark:text-slate-300">
                        المراجعة المنشورة
                        <select value={variant.revisionId} onChange={(event) => updateVariant(index, "revisionId", event.target.value)} className={`${inputClass} mt-1`}>
                          <option value="">اختر مراجعة</option>
                          {campaignRevisions.map((revision) => (
                            <option key={revision._id} value={revision._id}>المراجعة {revision.version} — {revision.content?.title || "دون عنوان"}</option>
                          ))}
                        </select>
                      </label>
                      {previewRevision && selectedCampaign && <CampaignPreview campaign={selectedCampaign} revision={previewRevision} mediaId={previewRevision.content?.imageMediaId} mode="mobile" theme={previewRevision.design?.theme || "adaptive"} />}
                    </article>
                  );
                })}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-xs font-black text-slate-600 dark:text-slate-300">
                  المقياس الأساسي
                  <select value={primaryMetric} onChange={(event) => setPrimaryMetric(event.target.value)} className={`${inputClass} mt-1`}>
                    <option value="unique_ctr">معدل النقر الفريد</option>
                    <option value="unique_conversion_rate">معدل التحويل المؤكد</option>
                  </select>
                </label>
                <label className="text-xs font-black text-slate-600 dark:text-slate-300">
                  الحد الأدنى للمشاهدين الفريدين لكل نسخة
                  <input type="number" min="20" max="10000" value={minimumUniqueViewers} onChange={(event) => setMinimumUniqueViewers(Number(event.target.value))} className={`${inputClass} mt-1`} />
                </label>
                <label className="text-xs font-black text-slate-600 dark:text-slate-300">
                  مدة القياس بالأيام
                  <input type="number" min="7" max="90" value={durationDays} onChange={(event) => setDurationDays(Number(event.target.value))} className={`${inputClass} mt-1`} />
                </label>
              </div>
              <p className="text-xs font-bold text-slate-500">قاعدة القرار: اختبار Fisher الدقيق ثنائي الطرف، α = 0.05، ومقارنة واحدة بين نسختين. لا تُعاد قرعة الهوية عند تحديث الصفحة.</p>
              <button type="submit" disabled={busy || variants.reduce((sum, item) => sum + Number(item.allocation || 0), 0) !== 100 || variants.some((item) => !item.revisionId)} className="min-h-11 rounded-xl bg-blue-600 px-5 text-sm font-black text-white disabled:opacity-50">
                {busy ? "جارٍ الحفظ..." : "حفظ مراجعة التجربة"}
              </button>
            </form>
          )}
        </section>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-100 bg-white p-10 text-center text-sm font-bold text-slate-400 dark:border-slate-800 dark:bg-slate-900">جارٍ تحميل التجارب...</div>
      ) : experiments.length === 0 ? (
        <div className="rounded-2xl border border-slate-100 bg-white p-10 text-center text-sm font-bold text-slate-500 dark:border-slate-800 dark:bg-slate-900">لا توجد تجارب بعد.</div>
      ) : (
        <section className="grid gap-3 xl:grid-cols-2">
          {experiments.map((experiment) => (
            <article key={experiment._id} className={`min-w-0 rounded-2xl border bg-white p-4 dark:bg-slate-900 ${selectedExperimentId === experiment._id ? "border-blue-400 ring-2 ring-blue-100 dark:ring-blue-950" : "border-slate-100 dark:border-slate-800"}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-black text-slate-900 dark:text-white">{experiment.name}</h2>
                  <p className="mt-1 text-xs font-bold text-slate-500">{experiment.campaignId?.name || "حملة إدارية"} · {statusLabels[experiment.status] || experiment.status}</p>
                </div>
                <button type="button" onClick={() => loadExperimentDetail(experiment._id)} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-black dark:border-slate-700">النتائج والمراجعات</button>
              </div>
              {permissions.write && ["draft", "paused"].includes(experiment.status) && (
                <button
                  type="button"
                  onClick={() => configureExperiment(experiment)}
                  className="mt-3 min-h-9 rounded-lg border border-blue-200 px-3 text-xs font-black text-blue-700 dark:border-blue-900 dark:text-blue-300"
                >
                  {experiment.currentRevisionId ? "إنشاء مراجعة جديدة" : "إعداد النسخ"}
                </button>
              )}
              {permissions.publish && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {["draft", "paused"].includes(experiment.status) && <button type="button" disabled={busy} onClick={() => runAction(experiment, "activate")} className="min-h-9 rounded-lg bg-emerald-600 px-3 text-xs font-black text-white disabled:opacity-50">{experiment.status === "paused" ? "استئناف" : "تفعيل"}</button>}
                  {experiment.status === "active" && <button type="button" disabled={busy} onClick={() => runAction(experiment, "pause")} className="min-h-9 rounded-lg bg-amber-500 px-3 text-xs font-black text-white disabled:opacity-50">إيقاف مؤقت</button>}
                  {["active", "paused"].includes(experiment.status) && <button type="button" disabled={busy} onClick={() => runAction(experiment, "complete")} className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-black dark:border-slate-700 disabled:opacity-50">إنهاء بعد اكتمال المدة</button>}
                  {["draft", "paused", "completed"].includes(experiment.status) && <button type="button" disabled={busy} onClick={() => runAction(experiment, "archive")} className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-black dark:border-slate-700 disabled:opacity-50">أرشفة</button>}
                </div>
              )}
            </article>
          ))}
        </section>
      )}

      {report && (
        <section className="space-y-4 rounded-3xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white">نتائج {report.experiment.name}</h2>
              <p className="mt-1 text-xs font-bold text-slate-500">النسخة {report.revision.version} · {report.revision.primaryMetric === "unique_ctr" ? "معدل النقر الفريد" : "معدل التحويل المؤكد"}</p>
            </div>
            <select value={selectedExperimentRevision} onChange={(event) => loadExperimentDetail(selectedExperimentId, event.target.value)} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-black dark:border-slate-700 dark:bg-slate-800">
              {revisions.map((revision) => <option key={revision._id} value={revision._id}>المراجعة {revision.version}</option>)}
            </select>
          </div>
          <p className="rounded-xl bg-slate-50 p-3 text-sm font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            {decisionLabels[report.comparison.decisionStatus]} · قاعدة القرار Fisher ثنائي الطرف، α = {(report.revision.significanceAlpha * 100).toFixed(0)}٪ · قيمة p = {Number(report.comparison.pValue).toFixed(4)}
          </p>
          <div className="grid gap-3 lg:grid-cols-2">
            {report.variants.map((variant) => (
              <article key={variant.key} className="min-w-0 rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
                <h3 className="font-black text-slate-900 dark:text-white">{variant.label}</h3>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                  <div><dt className="font-bold text-slate-500">المشاهدات الإجمالية</dt><dd className="mt-1 font-black">{variant.totalImpressions.toLocaleString("ar-YE")}</dd></div>
                  <div><dt className="font-bold text-slate-500">المشاهدون الفريدون</dt><dd className="mt-1 font-black">{variant.uniqueViewers.toLocaleString("ar-YE")}</dd></div>
                  <div><dt className="font-bold text-slate-500">النقرات الإجمالية</dt><dd className="mt-1 font-black">{variant.totalClicks.toLocaleString("ar-YE")}</dd></div>
                  <div><dt className="font-bold text-slate-500">الناقرون الفريدون / معدل النقر</dt><dd className="mt-1 font-black">{variant.uniqueClickers.toLocaleString("ar-YE")} · {percentage(variant.uniqueCtr)}</dd></div>
                  <div><dt className="font-bold text-slate-500">التحويلات المؤكدة</dt><dd className="mt-1 font-black">{variant.uniqueConversions.toLocaleString("ar-YE")}</dd></div>
                  <div><dt className="font-bold text-slate-500">معدل التحويل الفريد</dt><dd className="mt-1 font-black">{percentage(variant.uniqueConversionRate)}</dd></div>
                </dl>
                <p className="mt-3 break-all text-[10px] font-bold text-slate-400">المراجعة المعروضة: {variant.revisionId}</p>
              </article>
            ))}
          </div>
          <p className="text-xs font-bold leading-5 text-slate-500">
            المقام هو عدد الهويات الفريدة التي وصلها حدث مشاهدة موثق؛ الناقرون والتحويلات الفريدة بعد إزالة تكرار الهوية. يتبع التحويل المثبت آخر نقرة مؤهلة بحسب نافذة الإسناد الحالية (7 أيام). لا يسجل العرض أو المعاينة كتفاعل.
          </p>
          {permissions.publish && report.comparison.readyForReview && !report.comparison.decidedAt && (
            <form onSubmit={submitDecision} className="grid gap-3 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/20 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]">
              <label className="text-xs font-black text-slate-600 dark:text-slate-300">
                القرار
                <select value={decisionWinner} onChange={(event) => setDecisionWinner(event.target.value)} className={`${inputClass} mt-1`}>
                  <option value="">لا تعتمد فائزًا</option>
                  {report.comparison.readyForDecision && report.variants.map((variant) => <option key={variant.key} value={variant.key}>اعتماد {variant.label}</option>)}
                </select>
              </label>
              <label className="text-xs font-black text-slate-600 dark:text-slate-300">
                سبب موثق
                <input required minLength={10} maxLength={1_000} value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} placeholder="اشرح سبب القرار والسياق التشغيلي" className={`${inputClass} mt-1`} />
              </label>
              <button type="submit" disabled={busy || !decisionReason.trim()} className="min-h-11 self-end rounded-xl bg-emerald-700 px-4 text-xs font-black text-white disabled:opacity-50">حفظ القرار</button>
            </form>
          )}
          {report.comparison.decidedAt && <p className="rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">القرار المسجل: {report.comparison.winnerVariantKey ? `الفائز ${report.comparison.winnerVariantKey}` : "لا فائز"} · {report.comparison.decisionReason}</p>}
        </section>
      )}
    </div>
  );
}

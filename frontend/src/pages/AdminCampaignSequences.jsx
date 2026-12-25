import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import CampaignPreview from "../components/CampaignPreview.jsx";
import { useApi } from "../api/axios.js";
import { useAuth } from "../store/AuthContext.jsx";
import { campaignActionPermissions, PLACEMENT_NAMES } from "../lib/adminCampaigns.js";

const DAY_MS = 24 * 60 * 60_000;
const inputClass = "min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white";
const statusLabels = { draft: "مسودة", active: "نشط", paused: "متوقف", archived: "مؤرشف" };
const conditions = {
  always: "دون شرط إضافي",
  account_unverified: "الحساب غير موثق كبائع",
  no_active_store: "لا يملك متجرًا نشطًا"
};
const falsePolicies = {
  wait: "انتظار ثم إعادة التحقق",
  skip: "تخطي الخطوة",
  exit: "إنهاء المسار"
};

function createStep(index, option) {
  return {
    key: `step-${index + 1}`,
    title: option?.content?.title || `الخطوة ${index + 1}`,
    campaignId: option?.campaignId || "",
    campaignRevisionId: option?.campaignRevisionId || "",
    placementKey: option?.placements?.[0] || "",
    waitMs: index === 0 ? 0 : 3 * DAY_MS,
    condition: "always",
    onConditionFalse: "skip"
  };
}

export default function AdminCampaignSequences() {
  const api = useApi();
  const { user } = useAuth();
  const permissions = campaignActionPermissions(user);
  const [sequences, setSequences] = useState([]);
  const [selectedSequence, setSelectedSequence] = useState(null);
  const [campaignOptions, setCampaignOptions] = useState([]);
  const [sequenceRevisions, setSequenceRevisions] = useState([]);
  const [stats, setStats] = useState(null);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [priority, setPriority] = useState(100);
  const [steps, setSteps] = useState([]);
  const [exitGoal, setExitGoal] = useState("none");
  const [expiresAfterDays, setExpiresAfterDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const loadSequences = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/admin/campaigns/sequences", { params: { limit: 100 } });
      setSequences(response.data.items || []);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل مسارات الحملات.");
    } finally {
      setLoading(false);
    }
  }, [api]);

  const loadSequence = useCallback(async (sequence) => {
    setSelectedSequence(sequence);
    setStats(null);
    setError("");
    setBusy(true);
    try {
      const [optionsResponse, revisionsResponse, statsResponse] = await Promise.all([
        api.get(`/admin/campaigns/sequences/${sequence._id}/campaign-options`),
        api.get(`/admin/campaigns/sequences/${sequence._id}/revisions`),
        api.get(`/admin/campaigns/sequences/${sequence._id}/stats`)
      ]);
      const options = optionsResponse.data || [];
      const history = revisionsResponse.data || [];
      const currentRevision = history.find(({ _id }) => String(_id) === String(sequence.currentRevisionId));
      setCampaignOptions(options);
      setSequenceRevisions(history);
      setStats(statsResponse.data);
      setExitGoal(currentRevision?.exitGoal || "none");
      setExpiresAfterDays(currentRevision?.expiresAfterDays || 30);
      setSteps(currentRevision?.steps?.map((step) => ({
        ...step,
        campaignId: String(step.campaignId),
        campaignRevisionId: String(step.campaignRevisionId)
      })) || []);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تحميل تفاصيل المسار.");
    } finally {
      setBusy(false);
    }
  }, [api]);

  useEffect(() => { loadSequences(); }, [loadSequences]);

  const createSequence = async (event) => {
    event.preventDefault();
    if (!permissions.write || !name.trim() || !key.trim()) return;
    setBusy(true);
    setError("");
    try {
      const response = await api.post("/admin/campaigns/sequences", {
        key: key.trim().toLowerCase(),
        name: name.trim(),
        priority: Number(priority)
      });
      setName("");
      setKey("");
      await loadSequences();
      await loadSequence(response.data);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر إنشاء مسودة المسار.");
    } finally {
      setBusy(false);
    }
  };

  const addStep = () => {
    const available = campaignOptions.find((option) => !steps.some((step) => step.campaignId === option.campaignId));
    setSteps((current) => [...current, createStep(current.length, available)]);
  };

  const updateStep = (index, field, value) => {
    setSteps((current) => current.map((step, position) => {
      if (position !== index) return step;
      if (field === "campaignId") {
        const option = campaignOptions.find((item) => item.campaignId === value);
        return {
          ...step,
          campaignId: value,
          campaignRevisionId: option?.campaignRevisionId || "",
          placementKey: option?.placements?.[0] || "",
          title: option?.content?.title || step.title
        };
      }
      return { ...step, [field]: value };
    }));
  };

  const moveStep = (index, delta) => {
    setSteps((current) => {
      const next = [...current];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next.map((step, position) => ({ ...step, key: `step-${position + 1}` }));
    });
  };

  const saveSequenceRevision = async () => {
    if (!permissions.write || !selectedSequence || !["draft", "paused"].includes(selectedSequence.status)) return;
    setBusy(true);
    setError("");
    try {
      const response = await api.post(`/admin/campaigns/sequences/${selectedSequence._id}/revisions`, {
        entryEvent: "user_registered",
        exitGoal,
        expiresAfterDays: Number(expiresAfterDays),
        steps,
        changeSummary: "مراجعة مسار الحملات"
      });
      await loadSequences();
      await loadSequence({
        ...selectedSequence,
        currentRevisionId: response.data._id,
        status: selectedSequence.status
      });
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر حفظ مراجعة المسار.");
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (action) => {
    if (!selectedSequence) return;
    setBusy(true);
    setError("");
    try {
      const response = await api.post(`/admin/campaigns/sequences/${selectedSequence._id}/${action}`);
      await loadSequences();
      await loadSequence(response.data);
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر تنفيذ إجراء المسار.");
    } finally {
      setBusy(false);
    }
  };

  const statusCounts = stats?.enrollmentCounts || { active: 0, completed: 0, exited: 0, expired: 0, total: 0 };
  const canEditRevision = permissions.write && selectedSequence && ["draft", "paused"].includes(selectedSequence.status);
  const currentSequenceRevision = sequenceRevisions.find(({ _id }) => String(_id) === String(selectedSequence.currentRevisionId));
  const stepTitleByKey = new Map((currentSequenceRevision?.steps || []).map((step) => [step.key, step.title]));

  return (
    <div className="space-y-5" dir="rtl">
      <header className="flex flex-col gap-3 rounded-3xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-black text-blue-600">مركز التسويق الإداري</p>
          <h1 className="mt-1 text-2xl font-black text-slate-900 dark:text-white">تسلسل الحملات</h1>
          <p className="mt-2 max-w-3xl text-sm font-medium leading-6 text-slate-500 dark:text-slate-400">
            يبدأ المسار عند إنشاء حساب جديد فقط. تُثبت الخطوة بحدث مشاهدة موثوق، ويبدأ تأخير الخطوة التالية من تلك اللحظة؛ لا توجد إشعارات دفع أو إرسال خطوات متأخرة دفعة واحدة.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/campaigns" className="min-h-10 rounded-xl border border-slate-200 px-3 py-2 text-xs font-black dark:border-slate-700">الحملات</Link>
          <Link to="/admin/campaigns/experiments" className="min-h-10 rounded-xl border border-slate-200 px-3 py-2 text-xs font-black dark:border-slate-700">اختبارات النسخ</Link>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">{error}</div>}

      {permissions.write && (
        <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-black text-slate-900 dark:text-white">إنشاء مسودة مسار</h2>
          <form onSubmit={createSequence} className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_120px_100px_auto]">
            <label className="text-[10px] font-black text-slate-500">مفتاح داخلي فريد (أحرف لاتينية صغيرة وأرقام ونقطة أو شرطة)
              <input required maxLength={120} value={key} onChange={(event) => setKey(event.target.value)} placeholder="مثال: onboarding" className={`${inputClass} mt-1`} />
            </label>
            <input required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} placeholder="اسم المسار بالعربية" className={inputClass} />
            <label className="text-[10px] font-black text-slate-500">أولوية التنازع
              <input type="number" min="0" max="1000" value={priority} onChange={(event) => setPriority(Number(event.target.value))} className={`${inputClass} mt-1`} />
            </label>
            <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-blue-600 px-4 text-sm font-black text-white disabled:opacity-50">إنشاء</button>
          </form>
          <p className="mt-2 text-xs font-bold leading-5 text-slate-500">عند تزامن عدة مسارات تسجيل نشطة لنفس المستخدم، يلتحق بأعلى أولوية فقط (ثم الأقدم إنشاءً). الإنشاء لا يلتحق بالمستخدمين السابقين تلقائيًا.</p>
        </section>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-100 bg-white p-10 text-center text-sm font-bold text-slate-400 dark:border-slate-800 dark:bg-slate-900">جارٍ تحميل المسارات...</div>
      ) : sequences.length === 0 ? (
        <div className="rounded-2xl border border-slate-100 bg-white p-10 text-center text-sm font-bold text-slate-500 dark:border-slate-800 dark:bg-slate-900">لا توجد مسارات مسجلة.</div>
      ) : (
        <section className="grid gap-3 xl:grid-cols-2">
          {sequences.map((sequence) => (
            <article key={sequence._id} className={`min-w-0 rounded-2xl border bg-white p-4 dark:bg-slate-900 ${selectedSequence?._id === sequence._id ? "border-blue-400 ring-2 ring-blue-100 dark:ring-blue-950" : "border-slate-100 dark:border-slate-800"}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-black text-slate-900 dark:text-white">{sequence.name}</h2>
                  <p className="mt-1 text-xs font-bold text-slate-500">{statusLabels[sequence.status] || sequence.status} · الأولوية {sequence.priority}</p>
                </div>
                <button type="button" onClick={() => loadSequence(sequence)} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-black dark:border-slate-700">إدارة المسار</button>
              </div>
              <p className="mt-3 text-xs font-bold text-slate-500">
                ملتحقون {sequence.enrollmentCounts?.total || 0} · نشطون {sequence.enrollmentCounts?.active || 0} · مكتملون {sequence.enrollmentCounts?.completed || 0}
              </p>
            </article>
          ))}
        </section>
      )}

      {selectedSequence && (
        <section className="space-y-4 rounded-3xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white">{selectedSequence.name}</h2>
              <p className="mt-1 text-xs font-bold text-slate-500">{statusLabels[selectedSequence.status]} · المصدر: إنشاء حساب جديد · لا تعديل على مسار الالتحاق بعد التفعيل</p>
            </div>
            {permissions.publish && (
              <div className="flex flex-wrap gap-2">
                {["draft", "paused"].includes(selectedSequence.status) && <button type="button" disabled={busy} onClick={() => runAction("activate")} className="min-h-9 rounded-lg bg-emerald-600 px-3 text-xs font-black text-white disabled:opacity-50">{selectedSequence.status === "paused" ? "استئناف" : "تفعيل"}</button>}
                {selectedSequence.status === "active" && <button type="button" disabled={busy} onClick={() => runAction("pause")} className="min-h-9 rounded-lg bg-amber-500 px-3 text-xs font-black text-white disabled:opacity-50">إيقاف مؤقت</button>}
                {["draft", "paused"].includes(selectedSequence.status) && <button type="button" disabled={busy} onClick={() => runAction("archive")} className="min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-black dark:border-slate-700 disabled:opacity-50">أرشفة</button>}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[["الإجمالي", statusCounts.total], ["نشط", statusCounts.active], ["مكتمل", statusCounts.completed], ["خرج", statusCounts.exited], ["منتهي", statusCounts.expired]].map(([label, count]) => (
              <div key={label} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><p className="text-[10px] font-black text-slate-500">{label}</p><p className="mt-1 text-lg font-black text-slate-900 dark:text-white">{Number(count || 0).toLocaleString("ar-YE")}</p></div>
            ))}
          </div>

          {selectedSequence.status === "draft" && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold leading-6 text-amber-900 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-100">
              اربط كل حملة بمسارها من محرر الحملة، ثم انشر مراجعة الحملة واختر المساحة والمنصة. بعد ذلك ستظهر هنا كمصدر صالح للخطوات. لا يبدأ التفعيل ولا يُنشأ التحاق حتى تتطابق المراجعات المنشورة.
              <div className="mt-3 flex flex-wrap gap-2">
                <Link to={`/admin/campaigns/new?sequenceId=${selectedSequence._id}`} className="inline-flex min-h-9 items-center rounded-lg bg-amber-700 px-3 text-xs font-black text-white">إنشاء حملة مرتبطة</Link>
                {campaignOptions.map((option) => <Link key={option.campaignId} to={`/admin/campaigns/${option.campaignId}/edit`} className="inline-flex min-h-9 items-center rounded-lg border border-amber-300 px-3 text-xs font-black text-amber-900 dark:border-amber-800 dark:text-amber-100">تعديل {option.campaignName}</Link>)}
              </div>
            </div>
          )}

          {canEditRevision && (
            <div className="space-y-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-black text-slate-900 dark:text-white">{selectedSequence.currentRevisionId ? "إنشاء مراجعة مسار جديدة" : "إعداد أول مراجعة"}</h3>
                  <p className="mt-1 text-xs font-bold text-slate-500">المراجعات المحفوظة لا تغيّر التحاق المستخدمين السابقين.</p>
                </div>
                <button type="button" disabled={busy || campaignOptions.length === 0 || steps.length === 0} onClick={saveSequenceRevision} className="min-h-10 rounded-xl bg-blue-600 px-4 text-xs font-black text-white disabled:opacity-50">حفظ مراجعة المسار</button>
              </div>

              {campaignOptions.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-4 text-sm font-bold text-slate-500 dark:bg-slate-800">لا توجد حملات منشورة ومربوطة بهذه المسودة بعد. أنشئ حملة أو عدّلها من محرر الحملات، واختر المسار الحالي ثم انشر مراجعة جديدة.</p>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-black text-slate-600 dark:text-slate-300">هدف الخروج
                      <select value={exitGoal} onChange={(event) => setExitGoal(event.target.value)} className={`${inputClass} mt-1`}>
                        <option value="none">لا يوجد</option>
                        <option value="verified_account">توثيق الحساب كبائع</option>
                        <option value="active_store">إنشاء متجر نشط</option>
                      </select>
                    </label>
                    <label className="text-xs font-black text-slate-600 dark:text-slate-300">تنتهي الرحلة بعد (أيام)
                      <input type="number" min="1" max="365" value={expiresAfterDays} onChange={(event) => setExpiresAfterDays(Number(event.target.value))} className={`${inputClass} mt-1`} />
                    </label>
                  </div>
                  <ol className="space-y-4">
                    {steps.map((step, index) => {
                      const option = campaignOptions.find((item) => item.campaignId === step.campaignId);
                      return (
                        <li key={`${step.key}-${index}`} className="min-w-0 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <h4 className="font-black text-slate-900 dark:text-white">الخطوة {index + 1}</h4>
                            <div className="flex gap-1">
                              <button type="button" disabled={index === 0} onClick={() => moveStep(index, -1)} aria-label="نقل الخطوة للأعلى" className="min-h-8 rounded-lg border border-slate-200 px-3 text-xs font-black disabled:opacity-40 dark:border-slate-700">↑</button>
                              <button type="button" disabled={index === steps.length - 1} onClick={() => moveStep(index, 1)} aria-label="نقل الخطوة للأسفل" className="min-h-8 rounded-lg border border-slate-200 px-3 text-xs font-black disabled:opacity-40 dark:border-slate-700">↓</button>
                              <button type="button" onClick={() => setSteps((current) => current.filter((_, position) => position !== index).map((item, position) => ({ ...item, key: `step-${position + 1}` })))} className="min-h-8 rounded-lg border border-red-200 px-3 text-xs font-black text-red-700 dark:border-red-900 dark:text-red-300">حذف</button>
                            </div>
                          </div>
                          <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                            <label className="text-xs font-black text-slate-600 dark:text-slate-300">الحملة المنشورة
                              <select required value={step.campaignId} onChange={(event) => updateStep(index, "campaignId", event.target.value)} className={`${inputClass} mt-1`}>
                                <option value="">اختر الحملة</option>
                                {campaignOptions.filter((item) => item.campaignId === step.campaignId || !steps.some((other, otherIndex) => otherIndex !== index && other.campaignId === item.campaignId)).map((item) => (
                                  <option key={item.campaignId} value={item.campaignId}>{item.campaignName} — {item.content?.title}</option>
                                ))}
                              </select>
                            </label>
                            <label className="text-xs font-black text-slate-600 dark:text-slate-300">مساحة العرض
                              <select required value={step.placementKey} onChange={(event) => updateStep(index, "placementKey", event.target.value)} className={`${inputClass} mt-1`}>
                                {option?.placements?.map((placement) => <option key={placement} value={placement}>{PLACEMENT_NAMES[placement] || "مساحة حملة"}</option>)}
                              </select>
                            </label>
                            <label className="text-xs font-black text-slate-600 dark:text-slate-300">التأخير بعد الحدث السابق
                              <select value={Math.round(step.waitMs / DAY_MS)} onChange={(event) => updateStep(index, "waitMs", Number(event.target.value) * DAY_MS)} className={`${inputClass} mt-1`}>
                                {[0, 1, 3, 7, 14, 30, 60, 90].map((days) => <option key={days} value={days}>{days === 0 ? "فورًا" : `${days} يوم`}</option>)}
                              </select>
                            </label>
                            <label className="text-xs font-black text-slate-600 dark:text-slate-300">شرط الأهلية الإضافي
                              <select value={step.condition} onChange={(event) => updateStep(index, "condition", event.target.value)} className={`${inputClass} mt-1`}>
                                {Object.entries(conditions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                              </select>
                            </label>
                            {step.condition !== "always" && (
                              <label className="text-xs font-black text-slate-600 dark:text-slate-300 sm:col-span-2">إذا لم يتحقق الشرط
                                <select value={step.onConditionFalse} onChange={(event) => updateStep(index, "onConditionFalse", event.target.value)} className={`${inputClass} mt-1`}>
                                  {Object.entries(falsePolicies).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                </select>
                              </label>
                            )}
                          </div>
                          {option && <div className="mt-3"><CampaignPreview campaign={{ type: option.campaignType }} revision={option} mediaId={option.content?.imageMediaId} mode="mobile" theme={option.design?.theme || "adaptive"} /></div>}
                        </li>
                      );
                    })}
                  </ol>
                  <button type="button" disabled={steps.length >= 20 || steps.length >= campaignOptions.length} onClick={addStep} className="min-h-10 rounded-xl border border-blue-200 px-4 text-xs font-black text-blue-700 disabled:opacity-40 dark:border-blue-900 dark:text-blue-300">إضافة خطوة</button>
                </>
              )}
            </div>
          )}

          {sequenceRevisions.length > 0 && (
            <p className="text-xs font-bold text-slate-500">المراجعات التاريخية: {sequenceRevisions.map(({ version }) => `v${version}`).join(" · ")}</p>
          )}
          {stats?.stepCounts?.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-right text-xs">
                <thead><tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800"><th className="p-2">معرّف الخطوة</th><th className="p-2">مشاهدات موثقة</th><th className="p-2">تخطي الأهلية</th></tr></thead>
                <tbody>{stats.stepCounts.map((item) => <tr key={item._id} className="border-b border-slate-50 dark:border-slate-800"><td className="p-2 font-bold">{stepTitleByKey.get(item._id) || "خطوة محفوظة بمراجعة سابقة"}</td><td className="p-2">{item.impressed}</td><td className="p-2">{item.skipped}</td></tr>)}</tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

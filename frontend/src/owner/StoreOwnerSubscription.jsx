import React, { useState } from "react";
import { useApi } from "../api/axios.js";
import { getStoreCurrencyLabel } from "../utils/storeArabicLabels.js";
import { OwnerHeading, OwnerState, useOwner } from "./OwnerDashboard.jsx";

const labels = { orders: "الطلبات", inventory: "المخزون", discounts: "الخصومات", analytics: "الإحصائيات",
  pwa: "تطبيق المتجر", customization: "تعديل البيانات", delivery: "التوصيل", notifications: "الإشعارات" };

export default function StoreOwnerSubscription() {
  const { store, storeType, can, reload } = useOwner();
  const api = useApi();
  const subscription = store.subscription;
  const subscriptionStatus = store.subscriptionStatus;
  const renewalRequest = store.pendingRenewal;
  const planName = subscription?.plan?.name || "?";
  const startDate = subscription?.startDate ? new Date(subscription.startDate) : null;
  const endDate = subscription?.endDate ? new Date(subscription.endDate) : null;
  const [renewalPlans, setRenewalPlans] = useState([]);
  const [renewalPlanId, setRenewalPlanId] = useState("");
  const [renewalReceipt, setRenewalReceipt] = useState(null);
  const [renewalFormOpen, setRenewalFormOpen] = useState(false);
  const [renewalPlansLoading, setRenewalPlansLoading] = useState(false);
  const [renewalSubmitting, setRenewalSubmitting] = useState(false);
  const [renewalError, setRenewalError] = useState("");
  const selectedRenewalPlan = renewalPlans.find((plan) => String(plan._id) === String(renewalPlanId)) || null;
  const renewalPaymentRequired = selectedRenewalPlan
    ? Number(selectedRenewalPlan.finalPrice ?? selectedRenewalPlan.price) > 0
    : true;
  const openRenewalForm = async () => {
    if (renewalPlansLoading || renewalSubmitting) return;
    setRenewalError("");
    setRenewalPlansLoading(true);
    try {
      const response = await api.get("/plans", { params: { type: storeType } });
      const availablePlans = (response.data || []).filter((plan) => Number(plan.price || 0) > 0);
      setRenewalPlans(availablePlans);
      setRenewalPlanId((current) => availablePlans.some((plan) => String(plan._id) === current)
        ? current
        : availablePlans[0]?._id || "");
      setRenewalFormOpen(true);
    } catch (error) {
      console.error("Store renewal plans load error:", error);
      setRenewalError(error?.response?.data?.error || "تعذر تحميل باقات التجديد.");
    } finally {
      setRenewalPlansLoading(false);
    }
  };

  const submitRenewalRequest = async (event) => {
    event.preventDefault();
    const selectedPlan = renewalPlans.find((plan) => String(plan._id) === String(renewalPlanId));
    if (!selectedPlan) {
      setRenewalError("اختر باقة للتجديد.");
      return;
    }
    if (Number(selectedPlan.finalPrice ?? selectedPlan.price) > 0 && !renewalReceipt) {
      setRenewalError("أرفق سند الدفع للباقة المختارة.");
      return;
    }

    setRenewalSubmitting(true);
    setRenewalError("");
    try {
      const formData = new FormData();
      formData.append("storeType", storeType);
      formData.append("planId", selectedPlan._id);
      if (renewalReceipt) formData.append("paymentReceipt", renewalReceipt);
      await api.post("/stores/renew", formData, {
        params: { storeType },
        headers: { "Content-Type": "multipart/form-data" }
      });
      window.dispatchEvent(new Event("store:subscription-updated"));
      setRenewalFormOpen(false);
      reload();
    } catch (error) {
      setRenewalError(error?.response?.data?.error || "تعذر إرسال طلب التجديد.");
    } finally {
      setRenewalSubmitting(false);
    }
  };


  return <>
    <OwnerHeading title="الاشتراك" />
    {subscription ? (
        <section id="subscription" className="owner-card">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="text-xl font-black text-slate-900">حالة الاشتراك</h3>
            <span className={`rounded-full border px-3 py-1 text-xs font-black ${subscriptionStatus === "active" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-700"}`}>
              {subscriptionStatus === "active" ? "نشط" : "منتهي"}
            </span>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-2xl bg-slate-50 p-3">
              <p className="text-xs font-black text-slate-500">تاريخ البداية</p>
              <p className="mt-2 text-sm font-bold text-slate-800">{startDate ? startDate.toLocaleDateString("ar-EG") : "—"}</p>
            </div>
            <div className="rounded-2xl bg-slate-50 p-3">
              <p className="text-xs font-black text-slate-500">تاريخ الانتهاء</p>
              <p className="mt-2 text-sm font-bold text-slate-800">{endDate ? endDate.toLocaleDateString("ar-EG") : "—"}</p>
            </div>
            <div className="rounded-2xl bg-slate-50 p-3">
              <p className="text-xs font-black text-slate-500">الخطة</p>
              <p className="mt-2 text-sm font-bold text-slate-800">{planName}</p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            {renewalRequest ? (
              <span className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-black text-amber-700">
                طلب تجديد قيد المراجعة
              </span>
            ) : (
              <button
                type="button"
                onClick={openRenewalForm}
                disabled={renewalPlansLoading}
                className="owner-button owner-primary"
              >
                {renewalPlansLoading ? "جارٍ تحميل الباقات..." : "تجديد أو تغيير الباقة"}
              </button>
            )}
          </div>
          {renewalError && <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700">{renewalError}</p>}
          {renewalFormOpen && !renewalRequest && (
            <form onSubmit={submitRenewalRequest} className="mt-5 grid gap-4 rounded-2xl border border-blue-100 bg-blue-50/50 p-4 sm:p-5">
              <div>
                <label htmlFor="renewal-plan" className="block text-sm font-black text-slate-800">اختر باقة التجديد</label>
                <p className="mt-1 text-xs leading-5 text-slate-600">يمكنك تغيير باقتك الحالية. الباقة المجانية متاحة عند إنشاء المتجر لمرة واحدة فقط.</p>
                <select
                  id="renewal-plan"
                  value={renewalPlanId}
                  onChange={(event) => {
                    setRenewalPlanId(event.target.value);
                    setRenewalReceipt(null);
                    setRenewalError("");
                  }}
                  required={renewalPaymentRequired}
                  className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800"
                >
                  {renewalPlans.length === 0 && <option value="">لا توجد باقات مدفوعة متاحة حاليًا</option>}
                  {renewalPlans.map((plan) => (
                    <option key={plan._id} value={plan._id}>
                      {plan.name} — {Number(plan.finalPrice ?? plan.price).toLocaleString("ar-EG")} {getStoreCurrencyLabel(plan.currency)} — {plan.durationInDays} يومًا
                    </option>
                  ))}
                </select>
              </div>
              {renewalPlans.length > 0 && (
                <>
                  <label className="block text-sm font-black text-slate-800">
                    سند الدفع
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.pdf"
                      required
                      onChange={(event) => setRenewalReceipt(event.target.files?.[0] || null)}
                      className="mt-2 block min-h-11 w-full rounded-xl border border-slate-300 bg-white p-2 text-sm font-medium text-slate-700 file:ml-3 file:rounded-lg file:border-0 file:bg-blue-100 file:px-3 file:py-2 file:font-bold file:text-blue-800"
                    />
                    <span className="mt-1 block text-xs font-medium text-slate-500">ارفع صورة أو PDF لإثبات الدفع للباقة المحددة.</span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" disabled={renewalSubmitting || !renewalPlanId || (renewalPaymentRequired && !renewalReceipt)} className="min-h-11 rounded-xl bg-blue-700 px-5 py-2 text-sm font-black text-white disabled:opacity-50">
                      {renewalSubmitting ? "جارٍ إرسال الطلب..." : "إرسال طلب التجديد"}
                    </button>
                    <button type="button" onClick={() => { setRenewalFormOpen(false); setRenewalError(""); }} disabled={renewalSubmitting} className="min-h-11 rounded-xl border border-slate-300 bg-white px-5 py-2 text-sm font-bold text-slate-700 disabled:opacity-50">
                      إلغاء
                    </button>
                  </div>
                </>
              )}
            </form>
          )}
        </section>
    ) : <OwnerState title="لا يوجد اشتراك مسجل" />}
    <section className="owner-card"><h2>مزايا الباقة</h2><dl className="owner-stat-list">
      {Object.entries(labels).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{can[key] ? "متاحة" : "غير متاحة"}</dd></div>)}
    </dl></section>
  </>;
}

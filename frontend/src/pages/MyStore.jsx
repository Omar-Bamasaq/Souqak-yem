import React, { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { getStoreCurrencyLabel } from "../utils/storeArabicLabels.js";
import { getStoreActivityCategoryOptions } from "../utils/storeCategories.js";
import { parseMapCoordinates } from "../components/mapCoordinates.js";
import { STORE_FIELD_LIMITS, validateStoreDescription } from "../utils/storeValidation.js";
import { subscribeToPush } from "../utils/pushNotifications.js";
import { OwnerHeading, OwnerLoading, OwnerState, useOwner, useOwnerResource } from "../owner/OwnerDashboard.jsx";

const MapLocationPicker = lazy(() => import("../components/MapLocationPicker.jsx"));

export default function MyStore() {
  const { store, storeType, can, root, family } = useOwner();
  const profile = useOwnerResource("/stores/me", { storeType }, can.customization);
  return <>
    <OwnerHeading title="بيانات النشاط" detail="الهوية والتواصل والدفع والتوصيل" />
    {profile.loading && <OwnerLoading />}
    {profile.error && <OwnerState title="تعذّر تحميل بيانات النشاط" detail={profile.error} error><button className="owner-button" onClick={profile.reload}>إعادة المحاولة</button></OwnerState>}
    {can.customization ? profile.data && <StoreProfileSettings key={store._id} initialStore={profile.data} /> :
      <OwnerState title="تعديل بيانات النشاط غير متاح في الباقة الحالية"><Link className="owner-button" to={root + "/subscription"}>عرض الباقة</Link></OwnerState>}
    {can.notifications && <StoreNotificationSettings store={store} />}
    {store.advancedCustomizationEnabled && <Link to={root + "/studio"} className="owner-button">تصميم {family ? "المشروع" : "المتجر"} في Souqak Studio</Link>}
  </>;
}

function StoreProfileSettings({ initialStore }) {
  const { storeType, can } = useOwner();
  const api = useApi();
  const [store, setStore] = useState(initialStore);
  const [feedback, setFeedback] = useState("");
  const [delivery, setDelivery] = useState(store.deliveryAvailable === true);
  const [isSaving, setIsSaving] = useState(false);
  const [bankAccounts, setBankAccounts] = useState(store.bankAccounts || []);
  const [bankDraft, setBankDraft] = useState(null);
  const [editingBankIndex, setEditingBankIndex] = useState(null);
  const supportsAdvancedCustomization = store.advancedCustomizationEnabled === true;
  const supportsMultipleContacts = storeType === "family-production" || can.multipleContacts;
  const maxCategories = Number(store.subscription?.plan?.limits?.maxCategories || 0);
  const [form, setForm] = useState(() => ({
            storeName: store.storeName || "",
            activityKey: store.activityKey || "",
            description: store.description || "",
            location: store.location || "",
            phone: store.phone || "",
            email: store.email || "",
            notificationEmail: store.notificationEmail || "",
            governorateId: store.governorateId?._id || store.governorateId || "",
            cityId: store.cityId?._id || store.cityId || "",
            customCityName: store.customCityName || "",
            lat: store.lat ?? "",
            lng: store.lng ?? "",
            phones: Array.isArray(store.phones) && store.phones.length
              ? store.phones
              : [{ type: "mobile", value: store.phone || "" }],
            whatsapp: Array.isArray(store.whatsapp) && store.whatsapp.length
              ? store.whatsapp
              : [{ type: "whatsapp", value: "" }],
            social: {
              facebook: store.social?.facebook || "",
              instagram: store.social?.instagram || "",
              tiktok: store.social?.tiktok || "",
              youtube: store.social?.youtube || "",
              whatsappChannel: store.social?.whatsappChannel || ""
            },
            selectedCategories: (store.selectedCategories || []).map((category) => String(category?._id || category)),
            primaryColor: store.primaryColor || "#0b89ed",
            logo: null,
            cover: null
          }));
  const [governorates, setGovernorates] = useState([]);
  const [cities, setCities] = useState([]);
  const [cityIsOther, setCityIsOther] = useState(!!store.customCityName);
  const [mapOpen, setMapOpen] = useState(false);
  const [categoryOptions, setCategoryOptions] = useState([]);
  const [activities, setActivities] = useState([]);

  useEffect(() => {
    let cancelled = false;
    api.get("/categories")
      .then((res) => { if (!cancelled) setCategoryOptions(res.data || []); })
      .catch(() => { if (!cancelled) setCategoryOptions([]); });
    return () => { cancelled = true; };
  }, [api]);

  useEffect(() => {
    let cancelled = false;
    api.get("/stores/activities", { params: { type: storeType } })
      .then((res) => { if (!cancelled) setActivities(res.data || []); })
      .catch(() => { if (!cancelled) setActivities([]); });
    return () => { cancelled = true; };
  }, [api, storeType]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get("/governorates");
        if (!cancelled) setGovernorates(res.data || []);
      } catch {
        if (!cancelled) setGovernorates([]);
      }
    })();
    return () => { cancelled = true; };
  }, [api]);

  useEffect(() => {
    if (!form.governorateId) {
      setCities([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get(`/cities?governorateId=${form.governorateId}&active=true`);
        if (!cancelled) {
          const list = res.data || [];
          setCities(list);
          if (form.cityId && !list.some((city) => String(city._id) === String(form.cityId))) {
            setForm((current) => ({ ...current, cityId: "" }));
          }
        }
      } catch {
        if (!cancelled) setCities([]);
      }
    })();
    return () => { cancelled = true; };
  }, [api, form.governorateId, form.cityId]);

  const selectedActivity = activities.find((activity) => activity.activityKey === form.activityKey) || null;
  const activityCategoryOptions = useMemo(
    () => getStoreActivityCategoryOptions(categoryOptions, selectedActivity, form.selectedCategories),
    [categoryOptions, selectedActivity, form.selectedCategories]
  );
  const handleCustomizationChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleCustomizationSubmit = async (event) => {
    event.preventDefault();
    if (!store) return;
    const coordinates = parseMapCoordinates(form.lat, form.lng);
    if (!coordinates.valid) {
      setFeedback(coordinates.error);
      return;
    }
    if (store.storeType === "family-production") {
      const phoneNumbers = [...(form.phones || []), ...(form.whatsapp || [])];
      if (!(form.phones || []).length || !(form.whatsapp || []).length
        || phoneNumbers.some(({ value }) => !/^\d{9}$/.test(String(value || "")))) {
        setFeedback("أدخل رقم هاتف ورقم واتساب، ويتكون كل رقم من 9 أرقام.");
        return;
      }
    }

    setIsSaving(true);
    const payload = new FormData();

    Object.entries(form).forEach(([key, value]) => {
      if (key === "storeName" || key === "activityKey" || (key === "primaryColor" && supportsAdvancedCustomization)) return;
      if (key === "notificationEmail" && !String(value || "").trim() && !store.notificationEmail) {
        return;
      }
      if (key === "logo" || key === "cover") {
        if (value instanceof File) payload.append(key, value);
        return;
      }
      if (key === "phones" || key === "whatsapp") {
        if (Array.isArray(value)) payload.append(key, JSON.stringify(value));
        return;
      }
      if (key === "social") {
        payload.append(key, JSON.stringify(value || {}));
        return;
      }
      if (key === "selectedCategories") {
        payload.append(key, JSON.stringify(value || []));
        return;
      }
      if (value !== null && value !== undefined) {
        payload.append(key, String(value));
      }
    });
    payload.append("bankAccounts", JSON.stringify(bankAccounts));
    if (can.delivery) payload.append("deliveryAvailable", String(delivery));

    if (!form.governorateId && !form.customCityName.trim()) {
      setFeedback("يرجى اختيار المحافظة أو كتابة اسم المدينة الأخرى.");
      setIsSaving(false);
      return;
    }
    if (form.governorateId && !form.cityId && !form.customCityName.trim()) {
      setFeedback("يرجى اختيار المدينة أو كتابة اسم المدينة الأخرى.");
      setIsSaving(false);
      return;
    }

    try {
      const res = await api.patch("/stores/me", payload, {
        params: { storeType },
        headers: { "Content-Type": "multipart/form-data" }
      });
      setStore((current) => ({ ...current, ...res.data }));
      setBankAccounts(Array.isArray(res.data?.bankAccounts) ? res.data.bankAccounts : bankAccounts);
      setFeedback("تم حفظ بيانات النشاط.");
    } catch (err) {
      setFeedback(err?.response?.data?.error || "تعذر حفظ تخصيص المتجر.");
    } finally {
      setIsSaving(false);
    }
  };

  const updateContacts = (field, updater) => {
    setForm((current) => ({
      ...current,
      [field]: updater(Array.isArray(current[field]) ? current[field] : [])
    }));
  };

  const startBankAccountDraft = (index = null) => {
    setEditingBankIndex(index);
    setBankDraft(index === null
      ? { bankName: "", accountHolderName: "", accountNumber: "", currency: "YER" }
      : { ...bankAccounts[index] });
  };

  const saveBankAccountDraft = () => {
    if (!bankDraft?.bankName?.trim() || !bankDraft?.accountHolderName?.trim() || !bankDraft?.accountNumber?.trim()) {
      setFeedback("أكمل اسم البنك واسم صاحب الحساب ورقم الحساب.");
      return;
    }
    if (!["YER", "SAR", "USD"].includes(bankDraft.currency)) {
      setFeedback("اختر عملة حساب صحيحة.");
      return;
    }
    setBankAccounts((current) => editingBankIndex === null
      ? [...current, bankDraft]
      : current.map((account, index) => index === editingBankIndex ? bankDraft : account));
    setBankDraft(null);
    setEditingBankIndex(null);
  };

  const removeBankAccount = (index) => {
    setBankAccounts((current) => current.filter((_, itemIndex) => itemIndex !== index));
    if (editingBankIndex === index) {
      setBankDraft(null);
      setEditingBankIndex(null);
    }
  };

  const updateSelectedCategories = (categoryId) => {
    setForm((current) => {
      const selected = current.selectedCategories || [];
      if (selected.includes(categoryId)) {
        return { ...current, selectedCategories: selected.filter((id) => id !== categoryId) };
      }
      if (maxCategories > 0 && selected.length >= maxCategories) {
        setFeedback(`الحد الأقصى لهذه الخطة هو ${maxCategories} تصنيفات.`);
        return current;
      }
      return { ...current, selectedCategories: [...selected, categoryId] };
    });
  };


  return <>
        <form onSubmit={handleCustomizationSubmit} onInvalidCapture={event => {
          const group = event.target.closest("details");
          if (group) group.open = true;
        }} className="owner-card grid min-w-0 gap-4">
          <details className="owner-setting-group">
            <summary>هوية النشاط</summary>
            <div className="grid min-w-0 gap-4 p-3">
          <div className="grid gap-4 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 text-sm md:grid-cols-2">
            <div>
              <p className="font-bold text-slate-500">{store.storeType === "family-production" ? "اسم المشروع" : "اسم المتجر"} · ثابت</p>
              <p className="mt-1 font-black text-slate-900">{store.storeName || "—"}</p>
            </div>
            <div>
              <p className="font-bold text-slate-500">{store.storeType === "family-production" ? "نوع الحرفة أو الصناعة" : "نوع النشاط"} · ثابت</p>
              <p className="mt-1 font-black text-slate-900">{store.businessActivity || "—"}</p>
            </div>
            <div>
              <p className="font-bold text-slate-500">نوع الحساب · ثابت</p>
              <p className="mt-1 font-black text-slate-900">{store.storeType === "family-production" ? "أسرة منتجة" : "متجر"}</p>
            </div>

          </div>

          <label className="block text-sm font-black text-slate-700">
            الوصف
            <textarea name="description" value={form.description} onChange={handleCustomizationChange} rows={4} className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-800 outline-none focus:border-blue-500" placeholder="اكتب وصفًا مختصرًا عن المتجر" />
          </label>          {!supportsAdvancedCustomization && <label className="block text-sm font-black text-slate-700">
            اللون الأساسي
            <input type="color" value={form.primaryColor || "#0b89ed"} onChange={(e) => setForm((current) => ({ ...current, primaryColor: e.target.value }))} className="mt-2 h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-2 py-2 text-sm" />
          </label>}

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm font-black text-slate-700">
              شعار المتجر
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setForm((current) => ({ ...current, logo: event.target.files?.[0] || null }))} className="mt-2 block w-full rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-sm text-slate-600" />
            </label>
            <label className="block text-sm font-black text-slate-700">
              صورة الغلاف
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setForm((current) => ({ ...current, cover: event.target.files?.[0] || null }))} className="mt-2 block w-full rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-sm text-slate-600" />
            </label>
          </div>
            </div>
          </details>
          <details className="owner-setting-group">
            <summary>الموقع ووسائل التواصل</summary>
            <div className="grid min-w-0 gap-4 p-3">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm font-black text-slate-700">
              العنوان / الموقع
              <input name="location" value={form.location} onChange={handleCustomizationChange} className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-800 outline-none focus:border-blue-500" placeholder="المدينة أو العنوان" />
            </label>
            <div className="space-y-3">
              <p className="text-sm font-black text-slate-700">أرقام الهاتف</p>
              {(supportsMultipleContacts ? form.phones || [] : (form.phones || []).slice(0, 1)).map((contact, index) => (
                <div key={`phone-${index}`} className="flex min-w-0 gap-2">
                  <input inputMode={store.storeType === "family-production" ? "numeric" : undefined} maxLength={store.storeType === "family-production" ? 9 : undefined} value={contact.value || ""} onChange={(event) => updateContacts("phones", (items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, type: "mobile", value: store.storeType === "family-production" ? event.target.value.replace(/\D/g, "").slice(0, 9) : event.target.value } : item))} className="w-full min-w-0 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-800" placeholder={store.storeType === "family-production" ? "9 أرقام" : "رقم الهاتف"} />
                  <button type="button" onClick={() => updateContacts("phones", (items) => items.filter((_, itemIndex) => itemIndex !== index))} className="rounded-xl border border-red-200 px-3 text-sm font-black text-red-700" aria-label="حذف رقم الهاتف">حذف</button>
                </div>
              ))}
              {(supportsMultipleContacts || !(form.phones || []).length) && (form.phones || []).length < 5 && <button type="button" onClick={() => updateContacts("phones", (items) => [...items, { type: "mobile", value: "" }])} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-black text-slate-700">إضافة رقم هاتف</button>}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm font-black text-slate-700">
              المحافظة
              <select value={form.governorateId} onChange={(e) => {
                setCityIsOther(false);
                setForm((current) => ({ ...current, governorateId: e.target.value, cityId: "", customCityName: "" }));
              }} className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-800 outline-none focus:border-blue-500">
                <option value="">اختر المحافظة</option>
                {(governorates || []).map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
              </select>
            </label>
            <label className="block text-sm font-black text-slate-700">
              المدينة
              <select value={cityIsOther ? "other" : form.cityId} onChange={(e) => {
                const isOther = e.target.value === "other";
                setCityIsOther(isOther);
                setForm((current) => ({ ...current, cityId: isOther ? "" : e.target.value, customCityName: isOther ? current.customCityName : "" }));
              }} className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-800 outline-none focus:border-blue-500" disabled={!form.governorateId && !form.customCityName.trim()}>
                <option value="">{form.governorateId ? "اختر المدينة" : "اختر المحافظة أولاً"}</option>
                {(cities || []).map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
                {form.governorateId && <option value="other">أخرى</option>}
              </select>
            </label>
          </div>

          {(cityIsOther || !form.governorateId) && <label className="block text-sm font-black text-slate-700">
            مدينة أخرى
            <input name="customCityName" value={form.customCityName} onChange={handleCustomizationChange} className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-800 outline-none focus:border-blue-500" placeholder="اكتب المدينة إذا كانت غير موجودة" />
          </label>}          <section className="space-y-3 rounded-2xl border border-sky-100 bg-sky-50 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-black text-slate-800">الموقع الدقيق على الخريطة (اختياري)</p>
                <p className="mt-1 text-xs text-slate-600">حدد الموقع يدويًا عند الحاجة، دون الاعتماد على موقع جهازك.</p>
              </div>
              <button type="button" onClick={() => setMapOpen(true)} className="rounded-xl bg-sky-700 px-4 py-3 text-sm font-black text-white">
                {form.lat && form.lng ? "تعديل الموقع على الخريطة" : "تحديد الموقع على الخريطة"}
              </button>
            </div>
            {form.lat && form.lng && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/80 px-3 py-2">
              <p className="text-xs font-bold text-slate-600" dir="ltr">{Number(form.lat).toFixed(6)}, {Number(form.lng).toFixed(6)}</p>
              <button type="button" onClick={() => setForm((current) => ({ ...current, lat: "", lng: "" }))} className="text-sm font-bold text-red-700 underline underline-offset-2">إزالة الموقع</button>
            </div>}
          </section>

          <div className="space-y-3">
            <p className="text-sm font-black text-slate-700">أرقام واتساب</p>
            {(supportsMultipleContacts ? form.whatsapp || [] : (form.whatsapp || []).slice(0, 1)).map((contact, index) => (
              <div key={`whatsapp-${index}`} className="flex min-w-0 gap-2">
                <input inputMode={store.storeType === "family-production" ? "numeric" : undefined} maxLength={store.storeType === "family-production" ? 9 : undefined} value={contact.value || ""} onChange={(event) => updateContacts("whatsapp", (items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, type: "whatsapp", value: store.storeType === "family-production" ? event.target.value.replace(/\D/g, "").slice(0, 9) : event.target.value } : item))} className="w-full min-w-0 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-800" placeholder={store.storeType === "family-production" ? "9 أرقام" : "رقم واتساب"} />
                <button type="button" onClick={() => updateContacts("whatsapp", (items) => items.filter((_, itemIndex) => itemIndex !== index))} className="rounded-xl border border-red-200 px-3 text-sm font-black text-red-700" aria-label="حذف رقم واتساب">حذف</button>
              </div>
            ))}
            {(supportsMultipleContacts || !(form.whatsapp || []).length) && (form.whatsapp || []).length < 5 && <button type="button" onClick={() => updateContacts("whatsapp", (items) => [...items, { type: "whatsapp", value: "" }])} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-black text-slate-700">إضافة رقم واتساب</button>}
          </div>

          <fieldset className="grid gap-4 rounded-2xl border border-slate-200 p-4 sm:grid-cols-2">
            <legend className="px-2 text-sm font-black text-slate-700">روابط التواصل الاجتماعي</legend>
            {[
              ["facebook", "فيسبوك"],
              ["instagram", "إنستغرام"],
              ["tiktok", "تيك توك"],
              ["youtube", "يوتيوب"],
              ["whatsappChannel", "قناة أو مجموعة واتساب"]
            ].map(([platform, label]) => (
              <label key={platform} className="block text-sm font-black text-slate-700">
                {label}
                <input
                  type="url"
                  value={form.social?.[platform] || ""}
                  onChange={(event) => setForm((current) => ({
                    ...current,
                    social: { ...current.social, [platform]: event.target.value }
                  }))}
                  className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-800 outline-none focus:border-blue-500"
                  placeholder={platform === "whatsappChannel" ? "أدخل رابط القناة أو المجموعة" : "أدخل رابط التواصل"}
                />
              </label>
            ))}
          </fieldset>          <label className="block text-sm font-black text-slate-700">
            بريد التواصل العام (اختياري، يظهر للزوار)
            <input name="email" type="email" value={form.email} onChange={handleCustomizationChange} className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-800 outline-none focus:border-blue-500" placeholder="أدخل البريد الإلكتروني" />
          </label>
          <label className="block text-sm font-black text-slate-700">
            بريد إشعارات الطلبات (خاص)
            <input name="notificationEmail" type="email" value={form.notificationEmail} onChange={handleCustomizationChange} className="mt-2 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-800 outline-none focus:border-blue-500" placeholder="أدخل البريد الخاص بإشعارات الطلبات" />
            {!store.notificationEmail && <span className="mt-2 block text-xs font-medium text-amber-700">ملفك قديم ولا يحتوي على بريد إشعارات. أضفه لتلقي إشعارات الطلبات الجديدة.</span>}
          </label>


            </div>
          </details>
          <details className="owner-setting-group">
            <summary>تصنيفات المنتجات</summary>
            <div className="grid min-w-0 gap-4 p-3">
          <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4">
            <legend className="px-2 text-sm font-black text-slate-700">تصنيفات المتجر</legend>
            <p className="text-xs text-slate-500">حد التصنيفات: {maxCategories > 0 ? maxCategories : "غير محدود"}</p>
            <p className="text-xs text-slate-500">تعرض هذه القائمة تصنيفات النشاط المختار؛ وتبقى التصنيفات المحفوظة سابقًا ظاهرة للحفاظ على بيانات المتجر.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {activityCategoryOptions.map((category) => {
                const categoryId = String(category._id || category.id);
                const isLegacyCategory = Boolean(selectedActivity
                  && !selectedActivity.allowedCategorySlugs.includes(category.slug)
                  && (form.selectedCategories || []).includes(categoryId));
                return (
                  <label key={categoryId} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700">
                    <input type="checkbox" checked={(form.selectedCategories || []).includes(categoryId)} onChange={() => updateSelectedCategories(categoryId)} />
                    <span>{category.name}{isLegacyCategory ? " (محفوظ سابقًا)" : ""}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>


            </div>
          </details>
          <details className="owner-setting-group">
            <summary>الدفع والحسابات البنكية</summary>
            <div className="grid min-w-0 gap-4 p-3">
          <fieldset className="space-y-4 rounded-2xl border border-slate-200 p-4">
            <legend className="px-2 text-sm font-black text-slate-700">الحسابات البنكية</legend>
            <p className="text-xs text-slate-500">تُحفظ الحسابات ضمن بيانات المتجر الخاصة، ولا تظهر في صفحة المتجر العامة.</p>
            {bankAccounts.length === 0 && !bankDraft && (
              <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">لا توجد حسابات بنكية مضافة.</p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {bankAccounts.map((account, index) => (
                <div key={account._id || `bank-account-${index}`} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black text-slate-800">{account.bankName}</p>
                    <p className="mt-1 truncate text-xs text-slate-600">{account.accountHolderName} · {account.accountNumber}</p>
                    <p className="mt-1 text-xs font-bold text-blue-700">{getStoreCurrencyLabel(account.currency)}</p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button type="button" onClick={() => startBankAccountDraft(index)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700">تعديل</button>
                    <button type="button" onClick={() => removeBankAccount(index)} className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-bold text-red-700">حذف</button>
                  </div>
                </div>
              ))}
            </div>
            {bankDraft ? (
              <div className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
                <label className="text-sm font-bold text-slate-700">
                  اسم البنك
                  <input required maxLength={120} value={bankDraft.bankName} onChange={(event) => setBankDraft((current) => ({ ...current, bankName: event.target.value }))} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm" />
                </label>
                <label className="text-sm font-bold text-slate-700">
                  اسم صاحب الحساب
                  <input required maxLength={120} value={bankDraft.accountHolderName} onChange={(event) => setBankDraft((current) => ({ ...current, accountHolderName: event.target.value }))} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm" />
                </label>
                <label className="text-sm font-bold text-slate-700">
                  رقم الحساب
                  <input required maxLength={80} value={bankDraft.accountNumber} onChange={(event) => setBankDraft((current) => ({ ...current, accountNumber: event.target.value }))} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm" />
                </label>
                <label className="text-sm font-bold text-slate-700">
                  عملة الحساب
                  <select value={bankDraft.currency} onChange={(event) => setBankDraft((current) => ({ ...current, currency: event.target.value }))} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm">
                    <option value="YER">ريال يمني</option>
                    <option value="SAR">ريال سعودي</option>
                    <option value="USD">دولار أمريكي</option>
                  </select>
                </label>
                <div className="flex gap-2 sm:col-span-2">
                  <button type="button" onClick={saveBankAccountDraft} className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-black text-white">{editingBankIndex === null ? "إضافة للقائمة" : "حفظ تعديل الحساب"}</button>
                  <button type="button" onClick={() => { setBankDraft(null); setEditingBankIndex(null); }} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700">إلغاء</button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => startBankAccountDraft()} className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-black text-blue-700">إضافة حساب بنكي</button>
            )}
            <p className="text-xs font-medium text-slate-500">استخدم زر «حفظ التعديلات» أسفل النموذج لحفظ تغييرات الحسابات.</p>
          </fieldset>


            </div>
          </details>
          {can.delivery && <label className="owner-card flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={delivery} onChange={event => setDelivery(event.target.checked)} />إتاحة التوصيل للنشاط
          </label>}
          {feedback && <p className="owner-alert" role="status">{feedback}</p>}
          <div className="flex flex-wrap gap-3 pt-2">
            <button type="submit" disabled={isSaving} className="owner-button owner-primary">
              {isSaving ? "جاري الحفظ..." : "حفظ التعديلات"}
            </button>
          </div>
        </form>
      {mapOpen && <Suspense fallback={<div className="fixed inset-0 z-[120] grid place-items-center bg-slate-950/70 p-4 text-sm font-bold text-white">جارٍ تحميل الخريطة...</div>}>
        <MapLocationPicker
          initialLocation={{ lat: form.lat, lng: form.lng }}
          onClose={() => setMapOpen(false)}
          onConfirm={({ lat, lng }) => {
            setForm((current) => ({ ...current, lat: String(lat), lng: String(lng) }));
            setMapOpen(false);
          }}
          title={`حدد موقع ${store?.storeType === "family-production" ? "المشروع" : "المتجر"} على الخريطة`}
        />
      </Suspense>}
  </>;
}

function StoreNotificationSettings({ store }) {
  const api = useApi();
  const supportsNotifications = true;
  const subscriptionStatus = store.subscriptionStatus;
  const [ownerPushStatus, setOwnerPushStatus] = useState("checking");
  const [ownerPushSaving, setOwnerPushSaving] = useState(false);
  const [ownerPushError, setOwnerPushError] = useState("");
  useEffect(() => {
    let cancelled = false;
    setOwnerPushError("");
    if (!supportsNotifications) {
      setOwnerPushStatus("unavailable");
      return () => { cancelled = true; };
    }
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined") {
      setOwnerPushStatus("unsupported");
      return () => { cancelled = true; };
    }
    if (Notification.permission === "denied") {
      setOwnerPushStatus("denied");
      return () => { cancelled = true; };
    }
    if (Notification.permission !== "granted") {
      setOwnerPushStatus("not-enabled");
      return () => { cancelled = true; };
    }
    navigator.serviceWorker.getRegistration()
      .then((registration) => registration?.active
        ? registration.pushManager.getSubscription()
        : null)
      .then((subscriptionValue) => {
        if (!cancelled) setOwnerPushStatus(subscriptionValue ? "enabled" : "not-enabled");
      })
      .catch((error) => {
        console.error("Store owner Push status lookup failed:", error);
        if (!cancelled) setOwnerPushStatus("error");
      });
    return () => { cancelled = true; };
  }, [store?._id, supportsNotifications]);

  const enableOwnerPush = async () => {
    if (ownerPushSaving || !supportsNotifications) return;
    setOwnerPushSaving(true);
    setOwnerPushError("");
    try {
      const subscriptionValue = await subscribeToPush(api);
      if (!subscriptionValue) {
        setOwnerPushStatus(typeof Notification !== "undefined" && Notification.permission === "denied"
          ? "denied"
          : "not-enabled");
        setOwnerPushError("لم يتم تفعيل إشعارات المتصفح. يمكنك إبقاء إشعارات المتجر داخل التطبيق.");
        return;
      }
      setOwnerPushStatus("enabled");
    } catch (pushError) {
      console.error("Store owner Push activation failed:", pushError);
      setOwnerPushStatus("error");
      setOwnerPushError(pushError?.response?.data?.error || "تعذر تفعيل إشعارات المتصفح.");
    } finally {
      setOwnerPushSaving(false);
    }
  };


  return (
      <section className={`rounded-2xl border p-4 ${supportsNotifications ? "border-emerald-100 bg-emerald-50" : "border-amber-100 bg-amber-50"}`}>
        <h3 className="text-sm font-black text-slate-900">إشعارات المتجر</h3>
        <p className="mt-1 text-xs leading-5 text-slate-600">
          {supportsNotifications
            ? "الميزة متاحة في باقتك واشتراك المتجر نشط. ستظهر إشعارات نشاط المتجر داخل التطبيق."
            : "هذه الميزة غير متاحة في خطتك الحالية أو أن الاشتراك غير نشط."}
        </p>
        <p className="mt-2 text-xs font-bold text-slate-700">
          حالة اشتراك المتجر: {subscriptionStatus === "active" ? "نشط" : subscriptionStatus === "expired" ? "منتهي" : "غير نشط"}
        </p>
        {supportsNotifications && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className="text-xs font-bold text-slate-700">
              إشعارات المتصفح: {{
                enabled: "مفعّلة على هذا الجهاز",
                "not-enabled": "غير مفعّلة",
                denied: "مرفوضة من المتصفح",
                unsupported: "غير مدعومة على هذا المتصفح",
                error: "تعذر التحقق",
                checking: "جارٍ التحقق...",
                unavailable: "غير متاحة"
              }[ownerPushStatus] || "غير معروفة"}
            </span>
            <button
              type="button"
              onClick={enableOwnerPush}
              disabled={ownerPushSaving || ownerPushStatus === "enabled" || ownerPushStatus === "denied" || ownerPushStatus === "unsupported"}
              className="min-h-10 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {ownerPushSaving ? "جارٍ التفعيل..." : ownerPushStatus === "enabled" ? "مفعّلة على هذا الجهاز" : "تفعيل إشعارات المتصفح"}
            </button>
          </div>
        )}
        {ownerPushError && <p role="alert" className="mt-2 text-xs font-bold text-rose-700">{ownerPushError}</p>}
      </section>
  );
}

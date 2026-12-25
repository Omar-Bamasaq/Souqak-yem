import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { useAuth } from "../store/AuthContext.jsx";
import CampaignPreview from "../components/CampaignPreview.jsx";
import CampaignMediaPicker from "../components/CampaignMediaPicker.jsx";
import CampaignMediaImage from "../components/CampaignMediaImage.jsx";
import CampaignVisualMap from "../components/CampaignVisualMap.jsx";
import CampaignScheduleFrequencyEditor from "../components/CampaignScheduleFrequencyEditor.jsx";
import CampaignTargetingRules from "../components/CampaignTargetingRules.jsx";
import SavedCampaignAudiencePicker from "../components/SavedCampaignAudiencePicker.jsx";
import {
  CAMPAIGN_TEMPLATE_CATEGORIES,
  CAMPAIGN_TYPES,
  campaignActionPermissions,
  createCampaignKey,
  flattenCategories,
  fromLocalDateTime,
  PLACEMENT_NAMES,
  SURFACE_LABELS,
  toLocalDateTime
} from "../lib/adminCampaigns.js";
import { validateCampaignRuleSet } from "../lib/adminCampaignTargeting.js";

const createDraft = {
  key: "",
  name: "",
  type: "banner",
  priority: 100,
  startAt: "",
  endAt: "",
  timezone: "Asia/Aden",
  status: "draft"
};

const createRevision = {
  content: { title: "", description: "", icon: null, eyebrow: "", detailHeading: "", detailPoints: [], illustration: null, imageMediaId: null },
  design: { theme: "adaptive", layout: "standard", backgroundColor: "#ffffff", textColor: "#0f172a", accentColor: "#2563eb", gradient: null, textAlign: "right", imageFit: "cover", imagePosition: "center" },
  cta: { label: "", url: "", kind: "internal" },
  links: [],
  mediaIds: [],
  placements: [],
  targeting: { audience: "all", categoryIds: [], platforms: ["web", "native"], rules: null, savedAudience: null },
  frequency: { mode: "always", maxCount: 1, windowMinutes: 60, cooldownMinutes: 60, hideAfterDismissal: false },
  schedule: { mode: "campaign_window", timezone: "Asia/Aden", daysOfWeek: [], timeWindows: [] },
  sequenceId: null,
  changeSummary: ""
};

const STEPS = ["المعلومات", "المحتوى", "التصميم", "المكان", "الجمهور", "المراجعة"];
const ILLUSTRATIONS = [
  ["secure-deal", "الشراء الآمن — أمانة"],
  ["store", "إنشاء متجر"],
  ["family-production", "صناعات سوقك"],
  ["wallet-services", "الخدمات الرقمية — تمام باي"],
  ["verification", "توثيق الحسابات"],
  ["seller-services", "خدمات البائع"],
  ["wallet", "المحفظة"],
  ["referrals", "الإحالات والسفراء"],
  ["auctions", "المزادات"],
  ["quote-requests", "تسعيرة سوقك"]
];

function fieldError(errors, key) {
  return errors[key] ? <p className="mt-1 text-xs font-bold text-red-600">{errors[key]}</p> : null;
}

function placementPageForKey(key) {
  if (key?.startsWith("category.") || key === "popup.category") return "category";
  if (key?.startsWith("search.") || key === "popup.search") return "search";
  if (key === "service.detail" || key?.startsWith("service.")) return "service";
  if (key === "global.notice") return "global";
  if (key === "app.launch") return "app";
  if (key === "web.session") return "web";
  return "home";
}

export default function AdminCampaignEditor() {
  const api = useApi();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const presetDate = searchParams.get("date");
  const [placementPage, setPlacementPage] = useState(() => placementPageForKey(searchParams.get("placement")));
  const [placementPlatform, setPlacementPlatform] = useState("web");
  const isEdit = Boolean(id);
  const [campaign, setCampaign] = useState(() => ({
    ...createDraft,
    key: createCampaignKey("campaign"),
    ...(presetDate && /^\d{4}-\d{2}-\d{2}$/.test(presetDate)
      ? { startAt: `${presetDate}T09:00`, endAt: `${presetDate}T23:59` }
      : {})
  }));
  const [revision, setRevision] = useState(createRevision);
  const initialWindow = useRef(null);
  const [campaignId, setCampaignId] = useState(id || null);
  const [revisionId, setRevisionId] = useState(null);
  const [placements, setPlacements] = useState([]);
  const [sequences, setSequences] = useState([]);
  const [categories, setCategories] = useState([]);
  const [step, setStep] = useState(0);
  const [previewMode, setPreviewMode] = useState("desktop");
  const [previewTheme, setPreviewTheme] = useState("adaptive");
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState({});
  const [dirty, setDirty] = useState(false);
  const [keyEdited, setKeyEdited] = useState(false);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [templateForm, setTemplateForm] = useState({ name: "", category: "banner", description: "" });
  const [templateErrors, setTemplateErrors] = useState({});
  const [savingTemplate, setSavingTemplate] = useState(false);
  const savingTemplateRef = useRef(false);
  const { read: canReadCampaigns, write: canWriteCampaigns, publish: canPublishCampaigns } = campaignActionPermissions(user);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [editorResponse, categoryResponse, sequenceResponse] = await Promise.all([
          api.get(id ? `/admin/campaigns/editor/${id}` : "/admin/campaigns/editor"),
          api.get("/categories/main"),
          canReadCampaigns
            ? api.get("/admin/campaigns/sequences", { params: { limit: 100 } })
            : Promise.resolve({ data: { items: [] } })
        ]);
        if (!mounted) return;
        const { campaign: source, revision: sourceRevision, placements: editorPlacements } = editorResponse.data;
        setPlacements(editorPlacements);
        setSequences(sequenceResponse.data.items || []);
        setCategories(flattenCategories(categoryResponse.data || []));
        const requestedSequence = searchParams.get("sequenceId");
        if (requestedSequence && !id) {
          setRevision((current) => ({ ...current, sequenceId: requestedSequence }));
        }
        const requestedPlacement = searchParams.get("placement");
        const selectedPlacement = editorPlacements.find((item) => item.key === requestedPlacement && item.enabled);
        if (selectedPlacement && !id) {
          setCampaign((current) => ({
            ...current,
            type: selectedPlacement.allowedTypes.includes(current.type) ? current.type : selectedPlacement.allowedTypes[0]
          }));
          setPlacementPage(placementPageForKey(requestedPlacement));
          setPlacementPlatform(selectedPlacement?.client === "native" ? "native" : "web");
          setRevision((current) => ({
            ...current,
            placements: [requestedPlacement],
            targeting: {
              ...current.targeting,
              platforms: selectedPlacement?.client === "native"
                ? ["native"]
                : selectedPlacement?.client === "web"
                  ? ["web"]
                  : ["web", "native"]
            }
          }));
        }
        const templateId = searchParams.get("templateId");
        if (templateId && !id) {
          const templateResponse = await api.get(`/admin/campaign-templates/${templateId}`);
          const template = templateResponse.data;
          setCampaign((current) => ({
            ...current,
            name: template.name,
            key: createCampaignKey(template.name),
            type: template.type
          }));
          setRevision({
            ...createRevision,
            ...template.snapshot,
            content: { ...createRevision.content, ...template.snapshot.content },
            design: { ...createRevision.design, ...template.snapshot.design },
            cta: { ...createRevision.cta, ...template.snapshot.cta },
            targeting: { ...createRevision.targeting, ...template.snapshot.targeting },
            frequency: { ...createRevision.frequency, ...template.snapshot.frequency },
            schedule: { ...createRevision.schedule, ...template.snapshot.schedule },
            changeSummary: `أنشئت من قالب ${template.name}`
          });
        }
        if (source) {
          initialWindow.current = source;
          setCampaign({
            key: source.key,
            name: source.name,
            type: source.type,
            priority: source.priority,
            startAt: toLocalDateTime(source.startAt, source.timezone),
            endAt: toLocalDateTime(source.endAt, source.timezone),
            timezone: source.timezone,
            status: source.status
          });
          if (sourceRevision) {
            setRevision({
              ...createRevision,
              ...sourceRevision,
              content: { ...createRevision.content, ...sourceRevision.content },
              design: { ...createRevision.design, ...sourceRevision.design },
              cta: { ...createRevision.cta, ...sourceRevision.cta },
              targeting: { ...createRevision.targeting, ...sourceRevision.targeting },
              frequency: { ...createRevision.frequency, ...sourceRevision.frequency },
              schedule: { ...createRevision.schedule, ...sourceRevision.schedule }
            });
            setRevisionId(sourceRevision.publishedAt ? null : sourceRevision._id);
            if (sourceRevision.content?.imageMediaId) {
              try {
                const mediaResponse = await api.get(`/admin/campaign-media/${sourceRevision.content.imageMediaId}`);
                setSelectedMedia(mediaResponse.data);
              } catch (requestError) {
                setSelectedMedia(null);
                setError(requestError.response?.data?.error || "تعذر تحميل بيانات الصورة المرتبطة بالحملة.");
              }
            }
          }
        }
      } catch (requestError) {
        if (mounted) setError(requestError.response?.data?.error || "تعذر تحميل بيانات محرر الحملات.");
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [api, id, searchParams, canReadCampaigns]);

  useEffect(() => {
    const handler = (event) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const frequencyLabel = {
    always: "في كل طلب مؤهل",
    once: "مرة واحدة",
    once_per_revision: "مرة لكل نسخة",
    once_per_app_version: "مرة لكل إصدار تطبيق",
    per_session: "حد لكل جلسة",
    daily: "حد يومي",
    weekly: "حد أسبوعي",
    custom_window: "حد ضمن فترة",
    cooldown: "فترة تهدئة"
  }[revision.frequency.mode] || "غير محدد";

  const updateCampaign = (key, value) => {
    setCampaign((current) => ({
      ...current,
      [key]: value,
      ...(key === "name" && !keyEdited && !isEdit ? { key: createCampaignKey(value) } : {})
    }));
    setDirty(true);
  };

  const updateRevision = (section, key, value) => {
    setRevision((current) => ({ ...current, [section]: { ...current[section], [key]: value } }));
    setDirty(true);
  };

  const campaignDate = (field) => fromLocalDateTime(
    campaign[field],
    campaign.timezone,
    initialWindow.current?.timezone === campaign.timezone ? initialWindow.current[field] : undefined
  );
  const hasValidWindow = () => {
    const start = campaignDate("startAt");
    const end = campaignDate("endAt");
    return start && end && end > start;
  };

  const validate = () => {
    const next = {};
    if (!campaign.name.trim()) next.name = "اسم الحملة مطلوب.";
    if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(campaign.key)) next.key = "المفتاح يجب أن يكون أحرفًا لاتينية صغيرة وأرقامًا و(- أو .).";
    if (!hasValidWindow()) next.endAt = "أدخل وقتًا صالحًا في المنطقة المحددة. يجب أن تكون النهاية بعد البداية.";
    if (!revision.content.title.trim()) next.title = "عنوان المحتوى مطلوب.";
    if (!revision.placements.length) next.placements = "اختر مساحة واحدة على الأقل.";
    if (revision.design.layout === "service_promo"
      && !["start", "middle", "end"].every((key) => /^#[0-9a-f]{6}$/i.test(revision.design.gradient?.[key] || ""))) {
      next.gradient = "أكمل ألوان التدرج الثلاثة قبل الحفظ.";
    }
    if (revision.cta.url && revision.cta.kind === "internal" && !revision.cta.url.startsWith("/")) next.ctaUrl = "الرابط الداخلي يجب أن يبدأ بـ /.";
    if (revision.cta.url && revision.cta.kind === "external" && !/^https?:\/\//i.test(revision.cta.url)) next.ctaUrl = "الرابط الخارجي يجب أن يبدأ بـ http أو https.";
    if (revision.targeting.rules) {
      const targetingError = validateCampaignRuleSet(revision.targeting.rules);
      if (targetingError) next.targeting = targetingError;
    }
    if (revision.schedule.mode === "weekly"
      && (revision.schedule.timeWindows || []).some((window) => window.start === window.end)) {
      next.schedule = "يجب أن يختلف وقت بداية الفترة عن نهايتها.";
    }
    if (revision.frequency.maxCount < 1 || revision.frequency.maxCount > 50) {
      next.frequency = "عدد مرات العرض يجب أن يكون بين 1 و50.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const validateStep = (index) => {
    const next = {};
    if (index === 0) {
      if (!campaign.name.trim()) next.name = "اسم الحملة مطلوب.";
      if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(campaign.key)) next.key = "المفتاح يجب أن يكون أحرفًا لاتينية صغيرة وأرقامًا و(- أو .).";
      if (!hasValidWindow()) next.endAt = "أدخل وقتًا صالحًا في المنطقة المحددة. يجب أن تكون النهاية بعد البداية.";
    }
    if (index === 1 && !revision.content.title.trim()) next.title = "عنوان المحتوى مطلوب.";
    if (index === 2 && revision.design.layout === "service_promo"
      && !["start", "middle", "end"].every((key) => /^#[0-9a-f]{6}$/i.test(revision.design.gradient?.[key] || ""))) {
      next.gradient = "أكمل ألوان التدرج الثلاثة قبل الانتقال.";
    }
    if (index === 3 && !revision.placements.length) next.placements = "اختر مساحة واحدة على الأقل.";
    if (index === 4 && revision.targeting.rules) {
      const targetingError = validateCampaignRuleSet(revision.targeting.rules);
      if (targetingError) next.targeting = targetingError;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const stepComplete = (index) => {
    if (index === 0) return Boolean(campaign.name.trim() && /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(campaign.key) && hasValidWindow());
    if (index === 1) return Boolean(revision.content.title.trim());
    if (index === 2) return Boolean(revision.design.theme && revision.design.layout
      && (revision.design.layout !== "service_promo"
        || ["start", "middle", "end"].every((key) => /^#[0-9a-f]{6}$/i.test(revision.design.gradient?.[key] || ""))));
    if (index === 3) return revision.placements.length > 0 && revision.targeting.platforms.length > 0;
    if (index === 4) return Boolean(revision.targeting.audience)
      && (!revision.targeting.rules || !validateCampaignRuleSet(revision.targeting.rules));
    return false;
  };

  const goNext = () => {
    if (!validateStep(step)) {
      setError("أكمل حقول هذه الخطوة قبل الانتقال.");
      return;
    }
    setError("");
    setStep((current) => Math.min(current + 1, STEPS.length - 1));
  };

  const save = async ({ publish = false } = {}) => {
    if (savingTemplateRef.current) return null;
    if (!validate()) {
      setStep(0);
      setError("راجع الحقول المطلوبة قبل الحفظ.");
      return null;
    }
    setSaving(true);
    setError("");
    try {
      let activeCampaignId = campaignId;
      const base = {
        key: campaign.key,
        name: campaign.name,
        type: campaign.type,
        priority: Number(campaign.priority),
        startAt: campaignDate("startAt"),
        endAt: campaignDate("endAt"),
        timezone: campaign.timezone
      };

      if (!activeCampaignId) {
        const response = await api.post("/admin/campaigns", base);
        activeCampaignId = response.data._id;
        setCampaignId(activeCampaignId);
      } else if (campaign.status === "draft") {
        await api.patch(`/admin/campaigns/${activeCampaignId}`, {
          name: base.name,
          priority: base.priority,
          startAt: base.startAt,
          endAt: base.endAt,
          timezone: base.timezone
        });
      }

      const payload = { ...revision, design: { ...revision.design } };
      if (!payload.design.gradient) delete payload.design.gradient;
      delete payload.campaignType;
      payload.schedule = { ...revision.schedule, timezone: campaign.timezone };
      let activeRevisionId = revisionId;
      if (activeRevisionId) {
        await api.patch(`/admin/campaigns/${activeCampaignId}/revisions/${activeRevisionId}`, payload);
      } else {
        const response = await api.post(`/admin/campaigns/${activeCampaignId}/revisions`, {
          ...payload,
          campaignType: campaign.type
        });
        activeRevisionId = response.data._id;
        setRevisionId(activeRevisionId);
      }

      if (publish) {
        await api.post(`/admin/campaigns/${activeCampaignId}/publish`, { revisionId: activeRevisionId });
      }
      setDirty(false);
      window.dispatchEvent(new CustomEvent("admin:toast", {
        detail: { message: publish ? "تم نشر الحملة بنجاح." : "تم حفظ المسودة بنجاح.", type: "success" }
      }));
      return { campaignId: activeCampaignId, revisionId: activeRevisionId };
    } catch (requestError) {
      setError(requestError.response?.data?.error || "تعذر حفظ الحملة. لم تُفقد البيانات المدخلة.");
      return null;
    } finally {
      setSaving(false);
    }
  };

  const openTemplateDialog = () => {
    const categoryByType = {
      popup: "popup",
      banner: "banner",
      inline: "feed",
      feed: "feed",
      notice: "notice",
      fullscreen: "fullscreen",
      service_card: "service",
      push: "update",
      welcome: "welcome",
      seasonal: "seasonal",
      feature_launch: "feature"
    };
    const defaultCategory = categoryByType[campaign.type] || "banner";
    setTemplateForm({
      name: campaign.name.trim() ? `${campaign.name.trim()} — قالب` : "",
      category: CAMPAIGN_TEMPLATE_CATEGORIES.some(([value]) => value === defaultCategory) ? defaultCategory : "banner",
      description: revision.content.description || ""
    });
    setTemplateErrors({});
    setTemplateDialogOpen(true);
  };

  const saveTemplate = async (event) => {
    event.preventDefault();
    if (savingTemplateRef.current || saving || !templateDialogOpen) return;
    const nextErrors = {};
    if (!canWriteCampaigns) nextErrors.permission = "لا تملك صلاحية إنشاء قوالب الحملات.";
    if (!templateForm.name.trim()) nextErrors.name = "اسم القالب مطلوب.";
    if (templateForm.name.trim().length > 160) nextErrors.name = "اسم القالب لا يتجاوز 160 حرفًا.";
    if (!CAMPAIGN_TEMPLATE_CATEGORIES.some(([value]) => value === templateForm.category)) {
      nextErrors.category = "اختر تصنيفًا عربيًا من القائمة.";
    }
    if (templateForm.description.length > 1_000) nextErrors.description = "الوصف لا يتجاوز 1000 حرف.";
    if (!revision.content.title.trim()) nextErrors.content = "أضف عنوان المحتوى قبل حفظه كقالب.";
    if (!revision.placements.length) nextErrors.placements = "اختر مساحة واحدة على الأقل قبل حفظ القالب.";
    setTemplateErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    savingTemplateRef.current = true;
    setSavingTemplate(true);
    setTemplateErrors({});
    try {
      const templateDesign = { ...revision.design };
      if (!templateDesign.gradient) delete templateDesign.gradient;
      await api.post("/admin/campaign-templates", {
        key: createCampaignKey(templateForm.name),
        name: templateForm.name.trim(),
        description: templateForm.description.trim(),
        type: campaign.type,
        category: templateForm.category,
        snapshot: {
          content: revision.content,
          design: templateDesign,
          cta: revision.cta,
          links: revision.links,
          placements: revision.placements,
          targeting: revision.targeting,
          frequency: revision.frequency,
          schedule: revision.schedule
        }
      });
      setTemplateDialogOpen(false);
      window.dispatchEvent(new CustomEvent("admin:toast", {
        detail: { message: "تم حفظ القالب المخصص.", type: "success" }
      }));
    } catch (requestError) {
      setTemplateErrors({
        request: requestError.response?.data?.error || "تعذر حفظ القالب. تحقق من الصلاحية والاتصال ثم أعد المحاولة."
      });
    } finally {
      savingTemplateRef.current = false;
      setSavingTemplate(false);
    }
  };

  const togglePlacement = (key) => {
    setRevision((current) => ({
      ...current,
      placements: current.placements.includes(key)
        ? current.placements.filter((value) => value !== key)
        : [...current.placements, key]
    }));
    setDirty(true);
  };

  const toggleCategory = (key) => {
    setRevision((current) => ({
      ...current,
      targeting: {
        ...current.targeting,
        categoryIds: current.targeting.categoryIds.includes(key)
          ? current.targeting.categoryIds.filter((value) => value !== key)
          : [...current.targeting.categoryIds, key]
      }
    }));
    setDirty(true);
  };

  if (loading) return <div className="p-12 text-center text-sm font-bold text-slate-400">جاري تحميل المحرر...</div>;

  const inputClass = "min-h-12 min-w-0 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900";

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link to="/admin/campaigns" className="text-xs font-black text-blue-600">← العودة إلى الحملات</Link>
          <h1 className="mt-2 text-2xl font-black text-slate-900 dark:text-white">{isEdit ? "تعديل الحملة" : "إنشاء حملة جديدة"}</h1>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="button" disabled={saving || savingTemplate} onClick={() => save()} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm font-black disabled:opacity-60 dark:border-slate-700">
            <span className="block">حفظ المسودة</span>
            <span className="block text-[10px] font-bold text-slate-400">لا تُنشر الحملة</span>
          </button>
          {canWriteCampaigns && <button type="button" disabled={saving || savingTemplate} onClick={openTemplateDialog} className="min-h-11 rounded-xl border border-violet-200 px-4 text-sm font-black text-violet-700 disabled:opacity-60 dark:border-violet-900 dark:text-violet-300">حفظ كقالب</button>}
          {canPublishCampaigns && <button type="button" disabled={saving || savingTemplate} onClick={async () => {
            const result = await save({ publish: true });
            if (result) navigate(`/admin/campaigns/${result.campaignId}`);
          }} className="min-h-11 rounded-xl bg-blue-600 px-5 text-sm font-black text-white disabled:opacity-60">
            <span className="block">حفظ ونشر</span>
            <span className="block text-[10px] font-bold text-blue-100">يصبح مؤهلًا للعرض</span>
          </button>}
        </div>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm font-bold text-red-700">{error}</div>}

      <nav aria-label="خطوات محرر الحملة" className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-100 bg-white p-2 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-3 lg:grid-cols-6">
        {STEPS.map((label, index) => (
          <button key={label} type="button" onClick={() => setStep(index)} aria-current={step === index ? "step" : undefined} className={`min-h-12 min-w-0 rounded-xl px-3 text-xs font-black ${step === index ? "bg-blue-600 text-white shadow-md" : stepComplete(index) ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-slate-50 text-slate-500 dark:bg-slate-800"}`}>
            <span className="flex items-center justify-center gap-1.5"><span className="flex h-5 w-5 items-center justify-center rounded-full border border-current text-[10px]">{stepComplete(index) ? "✓" : index + 1}</span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_420px]">
        <section className="min-w-0 rounded-3xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
          {step === 0 && (
            <div className="grid gap-5 md:grid-cols-2">
              <div><label htmlFor="campaign-name" className="text-xs font-black text-slate-500">اسم الحملة</label><input id="campaign-name" value={campaign.name} onChange={(event) => updateCampaign("name", event.target.value)} className={inputClass} />{fieldError(errors, "name")}</div>
              <div><label htmlFor="campaign-key" className="text-xs font-black text-slate-500">المفتاح الفريد</label><input id="campaign-key" value={campaign.key} disabled={isEdit} onChange={(event) => { setKeyEdited(true); updateCampaign("key", event.target.value.toLowerCase()); }} className={`${inputClass} disabled:bg-slate-100`} /><p className="mt-1 text-[10px] font-bold text-slate-400">يُولّد تلقائيًا من الاسم ويمكن تعديله بأحرف لاتينية صغيرة وأرقام و(- أو .).</p>{fieldError(errors, "key")}</div>
              <div><label htmlFor="campaign-type" className="text-xs font-black text-slate-500">نوع الحملة</label><select id="campaign-type" value={campaign.type} onChange={(event) => updateCampaign("type", event.target.value)} className={inputClass}>{CAMPAIGN_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
              <div><label htmlFor="campaign-priority" className="text-xs font-black text-slate-500">الأولوية</label><input id="campaign-priority" type="number" min="0" max="1000" value={campaign.priority} onChange={(event) => updateCampaign("priority", event.target.value)} className={inputClass} /><p className="mt-1 text-[10px] font-bold text-slate-400">رقم أعلى يعني أولوية عرض أعلى عند تساوي الشروط.</p></div>
              <div><label htmlFor="campaign-start" className="text-xs font-black text-slate-500">تاريخ البداية</label><input id="campaign-start" type="datetime-local" value={campaign.startAt} onChange={(event) => updateCampaign("startAt", event.target.value)} className={inputClass} /></div>
              <div><label htmlFor="campaign-end" className="text-xs font-black text-slate-500">تاريخ النهاية</label><input id="campaign-end" type="datetime-local" value={campaign.endAt} onChange={(event) => updateCampaign("endAt", event.target.value)} className={inputClass} />{fieldError(errors, "endAt")}</div>
              <div className="md:col-span-2"><label htmlFor="campaign-timezone" className="text-xs font-black text-slate-500">المنطقة الزمنية</label><input id="campaign-timezone" value={campaign.timezone} onChange={(event) => updateCampaign("timezone", event.target.value)} className={inputClass} /><p className="mt-1 text-[10px] font-bold text-slate-400">تحدد تفسير بداية ونهاية الحملة، مثل Asia/Aden.</p></div>
              <div className="md:col-span-2">
                <label className="text-xs font-black text-slate-500">ربط بمسار حملة إداري (اختياري)</label>
                <select
                  value={revision.sequenceId || ""}
                  onChange={(event) => {
                    setRevision((current) => ({ ...current, sequenceId: event.target.value || null }));
                    setDirty(true);
                  }}
                  className={inputClass}
                >
                  <option value="">حملة مستقلة</option>
                  {sequences.filter((sequence) => sequence.status !== "archived").map((sequence) => (
                    <option key={sequence._id} value={sequence._id}>
                      {sequence.name} — {sequence.status === "active" ? "نشط" : sequence.status === "paused" ? "متوقف" : "مسودة"}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[10px] font-bold text-slate-400">لن تُعرض كخطوة إلا بعد نشرها وربطها بمسار مطابق. لا ترسل المسارات إشعارات ولا تتجاوز شروط العرض.</p>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="grid gap-5 md:grid-cols-2">
              <div className="md:col-span-2"><label htmlFor="campaign-title" className="text-xs font-black text-slate-500">العنوان الظاهر للمستخدم</label><input id="campaign-title" value={revision.content.title} onChange={(event) => updateRevision("content", "title", event.target.value)} className={inputClass} />{fieldError(errors, "title")}</div>
              <div className="md:col-span-2"><label htmlFor="campaign-description" className="text-xs font-black text-slate-500">الوصف</label><textarea id="campaign-description" rows="4" value={revision.content.description} onChange={(event) => updateRevision("content", "description", event.target.value)} className={`${inputClass} py-3`} /></div>
              <div><label className="text-xs font-black text-slate-500">عبارة تمهيدية</label><input value={revision.content.eyebrow || ""} onChange={(event) => updateRevision("content", "eyebrow", event.target.value)} className={inputClass} /></div>
              <div><label className="text-xs font-black text-slate-500">عنوان النقاط التوضيحية</label><input value={revision.content.detailHeading || ""} onChange={(event) => updateRevision("content", "detailHeading", event.target.value)} className={inputClass} /></div>
              <div className="md:col-span-2"><label className="text-xs font-black text-slate-500">النقاط التوضيحية</label><textarea rows="3" value={(revision.content.detailPoints || []).join("\n")} onChange={(event) => updateRevision("content", "detailPoints", event.target.value.split(/\r?\n/).map((value) => value.trim()).filter(Boolean).slice(0, 3))} placeholder={"اكتب نقطة في كل سطر (حتى 3 نقاط)"} className={`${inputClass} py-3`} /></div>
              <div><label className="text-xs font-black text-slate-500">الأيقونة (رمز نصي)</label><input value={revision.content.icon || ""} onChange={(event) => updateRevision("content", "icon", event.target.value)} placeholder="مثال: 🎉" className={inputClass} /></div>
              <div><label className="text-xs font-black text-slate-500">رسم توضيحي جاهز</label><select value={revision.content.illustration || ""} onChange={(event) => updateRevision("content", "illustration", event.target.value || null)} className={inputClass}><option value="">بدون رسم توضيحي</option>{ILLUSTRATIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><p className="mt-1 text-[10px] font-bold text-slate-400">رسوم موثوقة ومحددة مسبقًا؛ لا يقبل النظام شيفرات رسومية يرفعها المستخدم.</p></div>
              <div>
                <label className="text-xs font-black text-slate-500">الصورة</label>
                <div className="mt-2 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 p-3 dark:border-slate-700">
                  {selectedMedia?._id ? <CampaignMediaImage mediaId={selectedMedia._id} alt={selectedMedia.altText || selectedMedia.name} className="h-16 w-24 overflow-hidden rounded-lg" /> : <div className="flex h-16 w-24 items-center justify-center rounded-lg bg-slate-100 text-[10px] font-bold text-slate-400 dark:bg-slate-800">لا توجد صورة</div>}
                  <div className="flex flex-1 flex-wrap gap-2">
                    <button type="button" onClick={() => setMediaPickerOpen(true)} className="min-h-10 rounded-xl bg-blue-600 px-4 text-xs font-black text-white">اختيار من المكتبة</button>
                    {revision.content.imageMediaId && <button type="button" onClick={() => { updateRevision("content", "imageMediaId", null); setSelectedMedia(null); }} className="min-h-10 rounded-xl border border-red-200 px-4 text-xs font-black text-red-700">إزالة الصورة</button>}
                  </div>
                </div>
              </div>
              <div><label htmlFor="campaign-cta-label" className="text-xs font-black text-slate-500">نص زر CTA</label><input id="campaign-cta-label" value={revision.cta.label} onChange={(event) => updateRevision("cta", "label", event.target.value)} className={inputClass} /></div>
              <div><label className="text-xs font-black text-slate-500">نوع الرابط</label><select value={revision.cta.kind} onChange={(event) => updateRevision("cta", "kind", event.target.value)} className={inputClass}><option value="internal">داخلي</option><option value="external">خارجي</option></select></div>
              <div className="md:col-span-2"><label htmlFor="campaign-cta-url" className="text-xs font-black text-slate-500">رابط CTA</label><input id="campaign-cta-url" value={revision.cta.url || ""} onChange={(event) => updateRevision("cta", "url", event.target.value)} placeholder="/wallet أو https://..." className={inputClass} />{fieldError(errors, "ctaUrl")}</div>
              <div className="md:col-span-2"><label className="text-xs font-black text-slate-500">ملخص التغيير</label><textarea rows="2" value={revision.changeSummary} onChange={(event) => setRevision({ ...revision, changeSummary: event.target.value })} className={`${inputClass} py-3`} /></div>
            </div>
          )}

          {step === 2 && (
            <div className="grid gap-5 md:grid-cols-2">
              <div><label className="text-xs font-black text-slate-500">نمط العرض</label><select value={revision.design.theme} onChange={(event) => updateRevision("design", "theme", event.target.value)} className={inputClass}><option value="adaptive">تكيّف تلقائي</option><option value="light">فاتح</option><option value="dark">داكن</option></select></div>
              <div><label className="text-xs font-black text-slate-500">التخطيط</label><select value={revision.design.layout} onChange={(event) => {
                const layout = event.target.value;
                updateRevision("design", "layout", layout);
                if (layout === "service_promo" && !revision.design.gradient) {
                  updateRevision("design", "gradient", { start: "#047857", middle: "#0f766e", end: "#155e75" });
                }
              }} className={inputClass}><option value="standard">قياسي</option><option value="compact">مضغوط</option><option value="hero">رئيسي</option><option value="modal">منبثق</option><option value="notice">تنبيه</option><option value="service_promo">ترويج خدمة بتدرج</option><option value="partner">تعريف بشريك</option></select></div>
              <div><label className="text-xs font-black text-slate-500">محاذاة النص</label><select value={revision.design.textAlign || "right"} onChange={(event) => updateRevision("design", "textAlign", event.target.value)} className={inputClass}><option value="right">يمين</option><option value="center">وسط</option><option value="left">يسار</option></select></div>
              <div><label className="text-xs font-black text-slate-500">طريقة احتواء الصورة</label><select value={revision.design.imageFit || "cover"} onChange={(event) => updateRevision("design", "imageFit", event.target.value)} className={inputClass}><option value="cover">ملء المساحة مع القص</option><option value="contain">إظهار الصورة كاملة</option></select></div>
              <div><label className="text-xs font-black text-slate-500">موضع القص</label><select value={revision.design.imagePosition || "center"} onChange={(event) => updateRevision("design", "imagePosition", event.target.value)} className={inputClass}><option value="center">وسط</option><option value="right">يمين</option><option value="left">يسار</option><option value="top">أعلى</option><option value="bottom">أسفل</option></select></div>
              {["backgroundColor", "textColor", "accentColor"].map((key) => (
                <div key={key}><label className="text-xs font-black text-slate-500">{key === "backgroundColor" ? "لون الخلفية" : key === "textColor" ? "لون النص" : "اللون المميز"}</label><div className="flex gap-2"><input type="color" value={revision.design[key]} onChange={(event) => updateRevision("design", key, event.target.value)} className="h-11 w-14 rounded-xl border p-1" /><input value={revision.design[key]} onChange={(event) => updateRevision("design", key, event.target.value)} className={inputClass} /></div></div>
              ))}
              {revision.design.layout === "service_promo" && (
                <div className="grid gap-3 md:col-span-2 md:grid-cols-3">
                  {["start", "middle", "end"].map((key, index) => {
                    const gradient = revision.design.gradient || { start: "#047857", middle: "#0f766e", end: "#155e75" };
                    return <label key={key} className="text-xs font-black text-slate-500">{["بداية التدرج", "منتصف التدرج", "نهاية التدرج"][index]}<div className="mt-1 flex gap-2"><input type="color" value={gradient[key]} onChange={(event) => updateRevision("design", "gradient", { ...gradient, [key]: event.target.value })} className="h-11 w-14 rounded-xl border p-1" /><input value={gradient[key]} onChange={(event) => updateRevision("design", "gradient", { ...gradient, [key]: event.target.value })} className={inputClass} /></div></label>;
                  })}
                  <p className="md:col-span-3 text-[10px] font-bold text-slate-400">يُستخدم هذا التدرج للخلفية، وتبقى نصوص المعاينة والعرض مقيدة بألوان آمنة.</p>
                  {fieldError(errors, "gradient")}
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div><p className="text-sm font-black text-slate-900 dark:text-white">المساحات الإدارية المتوافقة</p><p className="mt-1 text-xs font-bold text-slate-500">لا تشمل المساحات المدفوعة للمستخدمين.</p></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-black text-slate-500">صفحة المخطط
                  <select value={placementPage} onChange={(event) => setPlacementPage(event.target.value)} className={`${inputClass} mt-1`}>
                    {Object.entries(SURFACE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className="text-xs font-black text-slate-500">منصة عرض المخطط
                  <select value={placementPlatform} onChange={(event) => setPlacementPlatform(event.target.value)} className={`${inputClass} mt-1`}>
                    <option value="web">الموقع</option><option value="native">التطبيق</option>
                  </select>
                </label>
              </div>
              <CampaignVisualMap placements={placements} selected={revision.placements} onSelect={togglePlacement} page={placementPage} platform={placementPlatform} campaignType={campaign.type} />
              {fieldError(errors, "placements")}
              <div><label className="text-xs font-black text-slate-500">المنصة</label><div className="mt-2 flex flex-wrap gap-2">{["web", "native"].map((platform) => <button key={platform} type="button" onClick={() => updateRevision("targeting", "platforms", revision.targeting.platforms.includes(platform) ? revision.targeting.platforms.filter((item) => item !== platform) : [...revision.targeting.platforms, platform])} className={`rounded-xl border px-4 py-2 text-sm font-black ${revision.targeting.platforms.includes(platform) ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-500"}`}>{platform === "web" ? "الموقع" : "التطبيق"}</button>)}</div></div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div><label className="text-xs font-black text-slate-500">الجمهور الأساسي</label><select value={revision.targeting.audience} onChange={(event) => updateRevision("targeting", "audience", event.target.value)} className={inputClass}><option value="all">جميع المستخدمين والزوار</option><option value="guest">الزوار فقط</option><option value="authenticated">المستخدمون المسجلون فقط</option></select></div>
              <div><p className="text-sm font-black text-slate-900 dark:text-white">الفئات</p><div className="mt-3 max-h-56 overflow-y-auto rounded-xl border border-slate-200 p-3 dark:border-slate-700">{categories.length ? categories.map((category) => <label key={category._id} className="flex min-h-10 items-center gap-3 text-sm font-bold"><input type="checkbox" checked={revision.targeting.categoryIds.includes(category._id)} onChange={() => toggleCategory(category._id)} className="h-5 w-5 accent-blue-600" />{category.name}</label>) : <p className="text-xs font-bold text-slate-400">لا توجد فئات متاحة.</p>}</div></div>
              <div className="space-y-2"><h2 className="text-sm font-black text-slate-900 dark:text-white">شروط الاستهداف</h2><CampaignTargetingRules rules={revision.targeting.rules} onChange={(rules) => {
                setRevision((current) => ({ ...current, targeting: { ...current.targeting, rules, savedAudience: null } }));
                setDirty(true);
              }} />{fieldError(errors, "targeting")}</div>
              <SavedCampaignAudiencePicker
                targeting={revision.targeting}
                onChange={(targeting) => {
                  setRevision((current) => ({ ...current, targeting }));
                  setDirty(true);
                }}
              />
              <CampaignScheduleFrequencyEditor
                schedule={revision.schedule}
                frequency={revision.frequency}
                timezone={campaign.timezone}
                onScheduleChange={(schedule) => {
                  setRevision((current) => ({ ...current, schedule }));
                  setDirty(true);
                }}
                onFrequencyChange={(frequency) => {
                  setRevision((current) => ({ ...current, frequency }));
                  setDirty(true);
                }}
              />
              {fieldError(errors, "schedule")}
              {fieldError(errors, "frequency")}
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <h2 className="text-lg font-black">مراجعة الحملة</h2>
              <dl className="grid gap-3 sm:grid-cols-2">
                {[["الاسم", campaign.name], ["المفتاح", campaign.key], ["النوع", CAMPAIGN_TYPES.find((item) => item.value === campaign.type)?.label], ["النافذة", `${campaign.startAt || "—"} — ${campaign.endAt || "—"}`], ["المساحات", revision.placements.map((key) => PLACEMENT_NAMES[key] || key).join("، ") || "غير محدد"], ["الجمهور الأساسي", revision.targeting.audience === "all" ? "الجميع" : revision.targeting.audience === "guest" ? "الزوار" : "المستخدمون المسجلون"], ["المنصات", revision.targeting.platforms.map((platform) => platform === "web" ? "الموقع" : "التطبيق").join("، ")], ["التكرار", frequencyLabel], ["الجدول الأسبوعي", revision.schedule.mode === "weekly" ? "مفعل" : "نافذة الحملة فقط"]].map(([label, value]) => <div key={label} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800"><dt className="text-[10px] font-black text-slate-400">{label}</dt><dd className="mt-1 text-sm font-bold">{value}</dd></div>)}
              </dl>
              <p className="text-xs font-bold text-slate-500">لن تُنشر الحملة إلا بعد حفظ نسخة صالحة وموافقته في الزر أعلاه.</p>
            </div>
          )}
        </section>

        <aside className="min-w-0 space-y-3 xl:sticky xl:top-24 xl:self-start">
          <div className="flex flex-wrap gap-2">
            {["desktop", "tablet", "mobile"].map((mode) => (
              <button key={mode} type="button" onClick={() => setPreviewMode(mode)} className={`rounded-xl border px-3 py-2 text-xs font-black ${previewMode === mode ? "border-blue-600 bg-blue-50 text-blue-700" : ""}`}>
                {mode === "desktop" ? "كمبيوتر" : mode === "tablet" ? "لوحي" : "جوال"}
              </button>
            ))}
            <select value={previewTheme} onChange={(event) => setPreviewTheme(event.target.value)} className="rounded-xl border px-3 py-2 text-xs font-black"><option value="adaptive">تكيّف</option><option value="light">فاتح</option><option value="dark">داكن</option></select>
          </div>
          <CampaignPreview campaign={{ ...campaign, type: campaign.type }} revision={revision} mediaId={selectedMedia?._id || revision.content.imageMediaId} mode={previewMode} theme={previewTheme} />
        </aside>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" disabled={step === 0} onClick={() => setStep((current) => Math.max(0, current - 1))} className="min-h-11 rounded-xl border border-slate-200 px-5 text-sm font-black disabled:opacity-40 dark:border-slate-700">السابق</button>
        <p className="text-center text-xs font-bold text-slate-400">الخطوة {step + 1} من {STEPS.length}</p>
        <button type="button" disabled={step === STEPS.length - 1} onClick={goNext} className="min-h-11 rounded-xl bg-slate-900 px-5 text-sm font-black text-white disabled:opacity-40 dark:bg-blue-600">التالي</button>
      </div>
      <CampaignMediaPicker
        open={mediaPickerOpen}
        onClose={() => setMediaPickerOpen(false)}
        onSelect={(media) => {
          setSelectedMedia(media);
          updateRevision("content", "imageMediaId", media._id);
          setMediaPickerOpen(false);
        }}
      />
      {templateDialogOpen && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="campaign-template-dialog-title">
          <form onSubmit={saveTemplate} className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900 sm:p-7">
            <h2 id="campaign-template-dialog-title" className="text-xl font-black text-slate-900 dark:text-white">حفظ المحتوى كقالب</h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">يحفظ نسخة مستقلة من المحتوى والتصميم والمساحات. التعديلات اللاحقة على الحملة لن تغيّر القالب أو الحملات التي أُنشئت منه.</p>
            {(templateErrors.request || templateErrors.permission) && <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">{templateErrors.request || templateErrors.permission}</div>}
            {templateErrors.content && <p role="alert" className="mt-3 text-xs font-bold text-red-600">{templateErrors.content}</p>}
            {templateErrors.placements && <p role="alert" className="mt-2 text-xs font-bold text-red-600">{templateErrors.placements}</p>}
            <div className="mt-5 space-y-4">
              <div>
                <label htmlFor="campaign-template-name" className="mb-1.5 block text-xs font-black text-slate-500">اسم القالب</label>
                <input id="campaign-template-name" autoFocus maxLength={160} value={templateForm.name} onChange={(event) => setTemplateForm({ ...templateForm, name: event.target.value })} className={inputClass} aria-invalid={Boolean(templateErrors.name)} />
                {fieldError(templateErrors, "name")}
              </div>
              <div>
                <label htmlFor="campaign-template-category" className="mb-1.5 block text-xs font-black text-slate-500">تصنيف القالب</label>
                <select id="campaign-template-category" value={templateForm.category} onChange={(event) => setTemplateForm({ ...templateForm, category: event.target.value })} className={inputClass} aria-invalid={Boolean(templateErrors.category)}>
                  {CAMPAIGN_TEMPLATE_CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                {fieldError(templateErrors, "category")}
              </div>
              <div>
                <label htmlFor="campaign-template-description" className="mb-1.5 block text-xs font-black text-slate-500">وصف القالب</label>
                <textarea id="campaign-template-description" maxLength={1_000} rows={3} value={templateForm.description} onChange={(event) => setTemplateForm({ ...templateForm, description: event.target.value })} className={`${inputClass} py-3`} aria-invalid={Boolean(templateErrors.description)} />
                {fieldError(templateErrors, "description")}
              </div>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" disabled={savingTemplate} onClick={() => setTemplateDialogOpen(false)} className="min-h-11 flex-1 rounded-xl border border-slate-200 text-sm font-black disabled:opacity-50 dark:border-slate-700">إلغاء</button>
              <button type="submit" disabled={savingTemplate || saving} className="min-h-11 flex-1 rounded-xl bg-violet-600 text-sm font-black text-white disabled:opacity-50">{savingTemplate ? "جارٍ حفظ القالب..." : "حفظ القالب"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

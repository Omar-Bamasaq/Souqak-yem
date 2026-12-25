export const DEFAULT_CAMPAIGN_RULES = Object.freeze({
  version: 1,
  kind: "group",
  operator: "and",
  conditions: []
});

export const TARGETING_RULE_FIELDS = Object.freeze([
  { value: "authState", label: "حالة الدخول", type: "enum", options: [["guest", "زائر"], ["authenticated", "مستخدم مسجل"]] },
  { value: "role", label: "نوع الحساب", type: "enum", options: [["user", "مستخدم"], ["buyer", "مشتري"], ["seller", "بائع"]] },
  { value: "accountAgeDays", label: "عمر الحساب بالأيام", type: "number" },
  { value: "activityStatus", label: "النشاط الأخير", type: "enum", options: [["active", "نشط خلال آخر 30 يومًا"], ["inactive", "لم يتصل خلال آخر 30 يومًا"]] },
  { value: "verificationStatus", label: "توثيق الحساب", type: "enum", options: [["unverified", "غير موثق"], ["verified", "موثق"], ["expired", "منتهي"]] },
  { value: "isVerifiedSeller", label: "شارة البائع الموثق", type: "boolean" },
  { value: "hasStore", label: "امتلاك متجر نشط", type: "boolean" },
  { value: "storeType", label: "نوع المتجر", type: "enum", options: [["store", "متجر"], ["family-production", "إنتاج أسري"]] },
  { value: "governorateId", label: "المحافظة المختارة", type: "location" },
  { value: "cityId", label: "المدينة المختارة", type: "location" },
  { value: "categoryId", label: "فئة التصفح", type: "category" },
  { value: "platform", label: "منصة العرض", type: "enum", options: [["web", "الموقع"], ["native", "التطبيق"], ["android", "أندرويد"], ["ios", "آيفون"]] },
  { value: "appVersion", label: "إصدار التطبيق", type: "version" },
  { value: "surface", label: "نوع الصفحة", type: "enum", options: [["home", "الرئيسية"], ["category", "صفحة فئة"], ["search", "نتائج البحث"], ["service", "صفحة خدمة"], ["global", "موضع عام"], ["app", "واجهة التطبيق"], ["web", "صفحة الموقع"]] },
  { value: "placementKey", label: "موضع العرض", type: "placement" },
  { value: "campaignSeen", label: "مشاهدة حملة سابقة", type: "campaign" },
  { value: "campaignClicked", label: "التفاعل مع حملة سابقة", type: "campaign" }
]);

export const TARGETING_OPERATOR_LABELS = Object.freeze({
  eq: "يساوي",
  in: "ضمن الاختيارات",
  not_in: "باستثناء الاختيارات",
  gt: "أكبر من",
  gte: "على الأقل",
  lt: "أقل من",
  lte: "على الأكثر",
  between: "بين"
});

export function createDefaultCampaignRule() {
  return { kind: "condition", field: "authState", operator: "eq", value: "authenticated" };
}

export function createDefaultCampaignRuleGroup() {
  return { kind: "group", operator: "and", conditions: [createDefaultCampaignRule()] };
}

function displayRuleValue(rule, options) {
  const field = TARGETING_RULE_FIELDS.find((item) => item.value === rule.field);
  if (!field) return "قيمة محددة";
  if (rule.field === "campaignSeen" || rule.field === "campaignClicked") {
    const campaign = options.campaigns.find((item) => item._id === rule.value.campaignId);
    return `${campaign?.name || "حملة محددة"} (${rule.value.expected ? "نعم" : "لا"})`;
  }
  if (field.type === "enum") {
    const values = Array.isArray(rule.value) ? rule.value : [rule.value];
    return values.map((value) => field.options.find(([key]) => key === value)?.[1] || value).join("، ");
  }
  if (rule.field === "categoryId" || rule.field === "cityId" || rule.field === "governorateId") {
    const source = rule.field === "categoryId" ? options.categories
      : rule.field === "cityId" ? options.cities
        : options.governorates;
    const values = Array.isArray(rule.value) ? rule.value : [rule.value];
    return values.map((value) => source.find((item) => item._id === value)?.name || "اختيار محدد").join("، ");
  }
  if (rule.field === "placementKey") {
    const values = Array.isArray(rule.value) ? rule.value : [rule.value];
    return values.map((value) => options.placementNames[value] || "موضع محدد").join("، ");
  }
  if (rule.field === "accountAgeDays") {
    return Array.isArray(rule.value) ? `${rule.value[0]} إلى ${rule.value[1]} يوم` : `${rule.value} يوم`;
  }
  return Array.isArray(rule.value) ? rule.value.join(" إلى ") : String(rule.value);
}

export function summarizeCampaignRules(rules, options = {}) {
  if (!rules?.conditions?.length) return "لا توجد شروط إضافية.";
  const visit = (node) => {
    if (node.kind === "group") {
      return node.conditions.map(visit).join(node.operator === "and" ? " و " : " أو ");
    }
    const field = TARGETING_RULE_FIELDS.find((item) => item.value === node.field)?.label || "شرط";
    return `${field} ${TARGETING_OPERATOR_LABELS[node.operator] || ""} ${displayRuleValue(node, options)}`;
  };
  return visit(rules);
}

export function validateCampaignRuleSet(rules) {
  if (!rules || rules.kind !== "group" || !["and", "or"].includes(rules.operator)) {
    return "أضف مجموعة شروط صالحة.";
  }
  let count = 0;
  const visit = (node, depth) => {
    count += 1;
    if (count > 30) return "الحد الأقصى 30 شرطًا ومجموعة.";
    if (depth > 4) return "لا يمكن تجاوز أربع مستويات من المجموعات.";
    if (node.kind === "group") {
      if (!["and", "or"].includes(node.operator) || !Array.isArray(node.conditions) || node.conditions.length === 0) {
        return "كل مجموعة تحتاج إلى شرط واحد على الأقل.";
      }
      for (const child of node.conditions) {
        const error = visit(child, depth + 1);
        if (error) return error;
      }
      return null;
    }
    const field = TARGETING_RULE_FIELDS.find((item) => item.value === node.field);
    if (!field) return "اختر حقلًا صالحًا لكل شرط.";
    if (node.value === "" || node.value === null || node.value === undefined
      || (Array.isArray(node.value) && node.value.length === 0)) {
      return `أكمل قيمة شرط «${field.label}».`;
    }
    return null;
  };
  return visit(rules, 1);
}

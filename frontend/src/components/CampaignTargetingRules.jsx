import React, { useEffect, useMemo, useState } from "react";
import { useAuth } from "../store/AuthContext.jsx";
import { useApi } from "../api/axios.js";
import { flattenCategories, PLACEMENT_NAMES } from "../lib/adminCampaigns.js";
import {
  DEFAULT_CAMPAIGN_RULES,
  TARGETING_OPERATOR_LABELS,
  TARGETING_RULE_FIELDS,
  createDefaultCampaignRuleGroup,
  summarizeCampaignRules
} from "../lib/adminCampaignTargeting.js";

function updateNode(root, path, updater) {
  if (path.length === 0) return updater(root);
  const [index, ...remaining] = path;
  return {
    ...root,
    conditions: root.conditions.map((child, childIndex) =>
      childIndex === index ? updateNode(child, remaining, updater) : child
    )
  };
}

function createCondition(fieldName) {
  const field = TARGETING_RULE_FIELDS.find((item) => item.value === fieldName);
  if (field.type === "boolean") return { kind: "condition", field: fieldName, operator: "eq", value: true };
  if (field.type === "number") return { kind: "condition", field: fieldName, operator: "gte", value: 0 };
  if (field.type === "version") return { kind: "condition", field: fieldName, operator: "gte", value: "1.0.0" };
  if (field.type === "campaign") return { kind: "condition", field: fieldName, operator: "eq", value: { campaignId: "", expected: true } };
  if (["location", "category", "placement"].includes(field.type)) {
    return { kind: "condition", field: fieldName, operator: "in", value: [] };
  }
  return { kind: "condition", field: fieldName, operator: "eq", value: field.options?.[0]?.[0] || "" };
}

function operatorChoices(field) {
  if (field.type === "boolean" || field.type === "campaign") return ["eq"];
  if (field.type === "number") return ["eq", "gt", "gte", "lt", "lte", "between"];
  if (field.type === "version") return ["eq", "gt", "gte", "lt", "lte", "between"];
  if (["location", "category", "placement"].includes(field.type)) return ["in", "not_in"];
  return ["eq", "in", "not_in"];
}

function optionsForField(field, data) {
  if (field.type === "location" && field.value === "cityId") return data.cities;
  if (field.type === "location" && field.value === "governorateId") return data.governorates;
  if (field.type === "category") return data.categories;
  if (field.type === "placement") {
    return data.placements.map((placement) => ({
      _id: placement.key,
      name: PLACEMENT_NAMES[placement.key] || placement.key
    }));
  }
  return [];
}

function CampaignTargetingNode({
  node,
  path,
  depth,
  isRoot,
  data,
  onChange,
  onRemove
}) {
  if (node.kind === "group") {
    return (
      <section className={`space-y-3 rounded-xl border p-3 ${isRoot ? "border-blue-200 bg-blue-50/50 dark:border-blue-900 dark:bg-blue-950/20" : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs font-black text-slate-700 dark:text-slate-200">
            اجمع الشروط
            <select
              value={node.operator}
              onChange={(event) => onChange(path, (current) => ({ ...current, operator: event.target.value }))}
              className="min-h-9 rounded-lg border border-slate-200 bg-white px-2 dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="and">كلها معًا</option>
              <option value="or">أي شرط</option>
            </select>
          </label>
          {!isRoot && <button type="button" onClick={() => onRemove(path)} className="text-xs font-black text-red-600">حذف المجموعة</button>}
        </div>
        <div className="space-y-3">
          {node.conditions.map((child, index) => (
            <CampaignTargetingNode
              key={`${path.join(".")}-${index}`}
              node={child}
              path={[...path, index]}
              depth={depth + 1}
              data={data}
              onChange={onChange}
              onRemove={onRemove}
            />
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onChange(path, (current) => ({ ...current, conditions: [...current.conditions, createCondition("authState")] }))} className="min-h-9 rounded-lg border border-blue-200 px-3 text-xs font-black text-blue-700 dark:border-blue-900 dark:text-blue-300">
            إضافة شرط
          </button>
          {depth < 3 && (
            <button type="button" onClick={() => onChange(path, (current) => ({ ...current, conditions: [...current.conditions, createDefaultCampaignRuleGroup()] }))} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-black text-slate-700 dark:border-slate-700 dark:text-slate-200">
              إضافة مجموعة فرعية
            </button>
          )}
        </div>
      </section>
    );
  }

  const field = TARGETING_RULE_FIELDS.find((item) => item.value === node.field) || TARGETING_RULE_FIELDS[0];
  const choices = optionsForField(field, data);
  const changeField = (fieldName) => onChange(path, () => createCondition(fieldName));
  const changeOperator = (operator) => onChange(path, (current) => {
    const values = Array.isArray(current.value) ? current.value : [current.value];
    return {
      ...current,
      operator,
      value: operator === "eq"
        ? values[0] || (field.type === "campaign" ? { campaignId: "", expected: true } : "")
        : values.filter((value) => typeof value === "string")
    };
  });
  const setValue = (value) => onChange(path, (current) => ({ ...current, value }));

  return (
    <div className="grid min-w-0 gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 md:grid-cols-[minmax(130px,.8fr)_minmax(120px,.7fr)_minmax(180px,1.5fr)_auto]">
      <label className="text-[11px] font-black text-slate-600 dark:text-slate-300">
        الخاصية
        <select value={node.field} onChange={(event) => changeField(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800">
          {TARGETING_RULE_FIELDS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </label>
      <label className="text-[11px] font-black text-slate-600 dark:text-slate-300">
        المطابقة
        <select value={node.operator} onChange={(event) => changeOperator(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800">
          {operatorChoices(field).map((operator) => <option key={operator} value={operator}>{TARGETING_OPERATOR_LABELS[operator]}</option>)}
        </select>
      </label>
      <div className="min-w-0">
        <label className="text-[11px] font-black text-slate-600 dark:text-slate-300">القيمة</label>
        {field.type === "enum" && node.operator === "eq" && (
          <select value={node.value} onChange={(event) => setValue(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800">
            {field.options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        )}
        {field.type === "enum" && node.operator !== "eq" && (
          <select multiple value={node.value || []} onChange={(event) => setValue([...event.target.selectedOptions].map((option) => option.value))} className="mt-1 min-h-16 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800">
            {field.options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        )}
        {field.type === "boolean" && (
          <select value={String(node.value)} onChange={(event) => setValue(event.target.value === "true")} className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800">
            <option value="true">نعم</option>
            <option value="false">لا</option>
          </select>
        )}
        {["location", "category", "placement"].includes(field.type) && (
          <select multiple value={node.value || []} onChange={(event) => setValue([...event.target.selectedOptions].map((option) => option.value))} className="mt-1 min-h-16 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800">
            {choices.map((option) => <option key={option._id} value={option._id}>{option.name}</option>)}
          </select>
        )}
        {field.type === "number" && (node.operator === "between"
          ? <div className="mt-1 grid grid-cols-2 gap-2">
            <input type="number" min="0" max="36500" value={node.value?.[0] ?? 0} onChange={(event) => setValue([Number(event.target.value), node.value?.[1] ?? 0])} className="min-h-10 min-w-0 rounded-lg border border-slate-200 px-2 text-xs dark:border-slate-700 dark:bg-slate-800" aria-label="القيمة الدنيا" />
            <input type="number" min="0" max="36500" value={node.value?.[1] ?? 0} onChange={(event) => setValue([node.value?.[0] ?? 0, Number(event.target.value)])} className="min-h-10 min-w-0 rounded-lg border border-slate-200 px-2 text-xs dark:border-slate-700 dark:bg-slate-800" aria-label="القيمة العليا" />
          </div>
          : <input type="number" min="0" max="36500" value={node.value} onChange={(event) => setValue(Number(event.target.value))} className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 px-2 text-xs dark:border-slate-700 dark:bg-slate-800" />)}
        {field.type === "version" && (node.operator === "between"
          ? <div className="mt-1 grid grid-cols-2 gap-2">
            <input value={node.value?.[0] || ""} onChange={(event) => setValue([event.target.value, node.value?.[1] || ""])} placeholder="الأدنى" className="min-h-10 min-w-0 rounded-lg border border-slate-200 px-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
            <input value={node.value?.[1] || ""} onChange={(event) => setValue([node.value?.[0] || "", event.target.value])} placeholder="الأعلى" className="min-h-10 min-w-0 rounded-lg border border-slate-200 px-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
          </div>
          : <input value={node.value} onChange={(event) => setValue(event.target.value)} placeholder="مثال: 1.2.0" className="mt-1 min-h-10 w-full rounded-lg border border-slate-200 px-2 text-xs dark:border-slate-700 dark:bg-slate-800" />)}
        {field.type === "campaign" && (
          <div className="mt-1 grid gap-2 sm:grid-cols-[1fr_auto]">
            <select value={node.value?.campaignId || ""} onChange={(event) => setValue({ ...node.value, campaignId: event.target.value })} className="min-h-10 min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800">
              <option value="">اختر حملة سابقة</option>
              {data.campaigns.map((campaign) => <option key={campaign._id} value={campaign._id}>{campaign.name}</option>)}
            </select>
            <select value={String(node.value?.expected ?? true)} onChange={(event) => setValue({ ...node.value, expected: event.target.value === "true" })} className="min-h-10 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-800">
              <option value="true">حدثت المشاهدة / التفاعل</option>
              <option value="false">لم تحدث</option>
            </select>
          </div>
        )}
      </div>
      <button type="button" aria-label="حذف الشرط" onClick={() => onRemove(path)} className="mt-5 min-h-9 rounded-lg px-2 text-xs font-black text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30">
        حذف
      </button>
    </div>
  );
}

export default function CampaignTargetingRules({ rules, onChange }) {
  const api = useApi();
  const { user } = useAuth();
  const canReadCampaigns = user?.role === "admin" || user?.permissions?.includes("campaigns_read");
  const [data, setData] = useState({ categories: [], governorates: [], cities: [], campaigns: [], placements: [] });
  const [error, setError] = useState("");
  const root = rules || DEFAULT_CAMPAIGN_RULES;

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get("/categories/main"),
      api.get("/governorates", { params: { active: "true" } }),
      api.get("/cities", { params: { active: "true" } }),
      canReadCampaigns ? api.get("/admin/campaigns", { params: { limit: 100 } }) : null
    ]).then(([categories, governorates, cities, campaigns]) => {
      if (!active) return;
      setData({
        categories: flattenCategories(categories.data || []),
        governorates: governorates.data || [],
        cities: cities.data || [],
        campaigns: campaigns?.data?.items || [],
        placements: Object.entries(PLACEMENT_NAMES).map(([key, name]) => ({ key, name }))
      });
    }).catch((requestError) => {
      if (active) setError(requestError.response?.data?.error || "تعذر تحميل خيارات الاستهداف.");
    });
    return () => { active = false; };
  }, [api, canReadCampaigns]);

  const summary = useMemo(() => summarizeCampaignRules(root, {
    ...data,
    placementNames: PLACEMENT_NAMES
  }), [root, data]);

  const handleChange = (path, updater) => {
    onChange(updateNode(root, path, updater));
  };

  const handleRemove = (path) => {
    if (path.length === 0) return;
    const parentPath = path.slice(0, -1);
    const childIndex = path[path.length - 1];
    onChange(updateNode(root, parentPath, (group) => ({
      ...group,
      conditions: group.conditions.filter((_, index) => index !== childIndex)
    })));
  };

  return (
    <div className="space-y-4">
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-700">{error}</div>}
      <CampaignTargetingNode node={root} path={[]} depth={1} isRoot data={data} onChange={handleChange} onRemove={handleRemove} />
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-bold leading-6 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
        <span className="font-black">ملخص الجمهور:</span> {summary}
      </div>
      <p className="text-[11px] font-medium leading-5 text-slate-500 dark:text-slate-400">
        بيانات الحساب والنشاط تُقرأ من الخادم. الموقع هنا هو المدينة أو المحافظة التي اختارها المستخدم في التصفح، وليس موقعًا جغرافيًا مستنتجًا.
      </p>
    </div>
  );
}

import { ADMIN_CAMPAIGN_PLACEMENTS } from "../config/adminCampaigns.js";

const ID_FIELDS = new Set(["cityId", "governorateId", "categoryId"]);
const VALUE_ENUMS = Object.freeze({
  authState: ["guest", "authenticated"],
  role: ["buyer", "seller", "user"],
  activityStatus: ["active", "inactive"],
  verificationStatus: ["pending", "verified", "rejected", "unverified"],
  storeType: ["store", "family-production"],
  platform: ["web", "native", "android", "ios"],
  placementKey: ADMIN_CAMPAIGN_PLACEMENTS.map(({ key }) => key),
  surface: ["home", "category", "search", "service", "global", "app", "web", "push"]
});
const ALLOWED_FIELDS = new Set([
  ...Object.keys(VALUE_ENUMS),
  ...ID_FIELDS,
  "accountAgeDays",
  "isVerifiedSeller",
  "hasStore",
  "appVersion",
  "campaignSeen",
  "campaignClicked"
]);
const ID_PATTERN = /^[a-f\d]{24}$/i;
const MAX_NODES = 30;
const MAX_DEPTH = 4;

function hasExactKeys(value, expected) {
  return value && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).every((key) => expected.includes(key))
    && expected.every((key) => Object.hasOwn(value, key));
}

function validateEnumValues(field, operator, value) {
  const options = VALUE_ENUMS[field];
  if (operator === "eq") return options.includes(value);
  return Array.isArray(value) && value.length > 0 && value.length <= 50
    && value.every((item) => options.includes(item))
    && new Set(value).size === value.length;
}

function validateCondition(condition) {
  if (!condition || typeof condition !== "object" || Array.isArray(condition)
    || condition.kind !== "condition" || !ALLOWED_FIELDS.has(condition.field)
    || !Object.hasOwn(condition, "operator") || !Object.hasOwn(condition, "value")) {
    return "Invalid campaign targeting condition";
  }
  const { field, operator, value } = condition;
  if (Object.keys(condition).some((key) => !["kind", "field", "operator", "value"].includes(key))) {
    return "Campaign targeting conditions contain unsupported fields";
  }
  if (VALUE_ENUMS[field]) {
    const allowed = ["eq", "in", "not_in"];
    if (!allowed.includes(operator) || !validateEnumValues(field, operator, value)) {
      return `Invalid value or operator for targeting field ${field}`;
    }
    return null;
  }
  if (ID_FIELDS.has(field)) {
    if (!["in", "not_in"].includes(operator) || !Array.isArray(value)
      || value.length === 0 || value.length > 50
      || value.some((id) => typeof id !== "string" || !ID_PATTERN.test(id))
      || new Set(value.map((id) => id.toLowerCase())).size !== value.length) {
      return `Invalid identifier list for targeting field ${field}`;
    }
    return null;
  }
  if (field === "accountAgeDays") {
    if (!["eq", "gt", "gte", "lt", "lte", "between"].includes(operator)) {
      return "Invalid account age operator";
    }
    const numbers = operator === "between" ? value : [value];
    if (!Array.isArray(numbers) || numbers.length !== (operator === "between" ? 2 : 1)
      || numbers.some((number) => !Number.isInteger(number) || number < 0 || number > 36500)
      || (operator === "between" && numbers[0] > numbers[1])) {
      return "Account age values must be valid day counts";
    }
    return null;
  }
  if (field === "isVerifiedSeller" || field === "hasStore") {
    return operator === "eq" && typeof value === "boolean"
      ? null
      : `Targeting field ${field} requires a true or false value`;
  }
  if (field === "appVersion") {
    const validVersion = (version) => typeof version === "string"
      && version.length > 0 && version.length <= 32
      && /^[0-9]+(?:\.[0-9]+){0,3}(?:[-+][A-Za-z0-9.-]+)?$/.test(version);
    if (operator === "between") {
      return Array.isArray(value) && value.length === 2
        && value.every(validVersion)
        ? null
        : "App version ranges require two valid versions";
    }
    return ["eq", "gt", "gte", "lt", "lte"].includes(operator) && validVersion(value)
      ? null
      : "Invalid app version condition";
  }
  if (field === "campaignSeen" || field === "campaignClicked") {
    return operator === "eq"
      && hasExactKeys(value, ["campaignId", "expected"])
      && typeof value.campaignId === "string"
      && ID_PATTERN.test(value.campaignId)
      && typeof value.expected === "boolean"
      ? null
      : `Targeting field ${field} requires a campaign and expected state`;
  }
  return "Unsupported campaign targeting field";
}

export function validateAdministrativeCampaignRules(rules, { allowEmpty = true } = {}) {
  if (rules === null || rules === undefined) return allowEmpty ? null : "Targeting rules are required";
  if (!hasExactKeys(rules, ["version", "kind", "operator", "conditions"])
    || rules.version !== 1 || rules.kind !== "group"
    || !["and", "or"].includes(rules.operator)
    || !Array.isArray(rules.conditions) || rules.conditions.length === 0) {
    return "Targeting rules must be a version 1 rule group";
  }

  let nodeCount = 0;
  const visit = (node, depth) => {
    nodeCount += 1;
    if (nodeCount > MAX_NODES) return "Targeting rules are limited to 30 conditions and groups";
    if (depth > MAX_DEPTH) return "Targeting rules may be nested at most four levels";
    if (node?.kind === "condition") return validateCondition(node);
    if (!node || typeof node !== "object" || Array.isArray(node)
      || node.kind !== "group" || !["and", "or"].includes(node.operator)
      || !Array.isArray(node.conditions) || node.conditions.length === 0
      || node.conditions.length > 12
      || Object.keys(node).some((key) => !["kind", "operator", "conditions"].includes(key))) {
      return "Invalid campaign targeting group";
    }
    for (const child of node.conditions) {
      const error = visit(child, depth + 1);
      if (error) return error;
    }
    return null;
  };
  return visit({
    kind: rules.kind,
    operator: rules.operator,
    conditions: rules.conditions
  }, 1);
}

function compareVersion(left, right) {
  const parse = (version) => version.split(/[+-]/, 1)[0].split(".").map(Number);
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] || 0) - (b[index] || 0);
    if (difference) return difference;
  }
  return left.localeCompare(right);
}

function matchesOperator(actual, operator, expected) {
  if (operator === "eq") return actual === expected;
  if (operator === "in") return expected.includes(actual);
  if (operator === "not_in") return !expected.includes(actual);
  if (operator === "between") return actual >= expected[0] && actual <= expected[1];
  if (operator === "gt") return actual > expected;
  if (operator === "gte") return actual >= expected;
  if (operator === "lt") return actual < expected;
  if (operator === "lte") return actual <= expected;
  return false;
}

function resolveConditionValue(condition, context) {
  const { field, value } = condition;
  if (field === "authState") return context.authenticated ? "authenticated" : "guest";
  if (field === "role") return context.user?.role;
  if (field === "accountAgeDays") {
    if (!context.user?.createdAt) return undefined;
    return Math.max(0, Math.floor((context.now - new Date(context.user.createdAt)) / 86_400_000));
  }
  if (field === "activityStatus") {
    if (!context.user?.lastSeen) return undefined;
    return context.now - new Date(context.user.lastSeen) <= 30 * 86_400_000 ? "active" : "inactive";
  }
  if (field === "verificationStatus") return context.user?.verificationStatus || "unverified";
  if (field === "isVerifiedSeller") return context.user?.isVerifiedSeller === true;
  if (field === "hasStore") return context.store !== null;
  if (field === "storeType") return context.storeTypes || [];
  if (field === "governorateId") return context.governorateId;
  if (field === "cityId") return context.cityId;
  if (field === "categoryId") return context.categoryId;
  if (field === "platform") {
    return value === "android" || value === "ios"
      ? context.os
      : context.platform;
  }
  if (field === "appVersion") return context.appVersion;
  if (field === "placementKey") return context.placementKey;
  if (field === "surface") return context.surface;
  if (field === "campaignSeen") return context.seenCampaignIds?.has(value.campaignId.toLowerCase()) === value.expected;
  if (field === "campaignClicked") return context.clickedCampaignIds?.has(value.campaignId.toLowerCase()) === value.expected;
  return undefined;
}

function evaluateCondition(condition, context) {
  const actual = resolveConditionValue(condition, context);
  if (actual === undefined || actual === null) {
    if (condition.field === "hasStore") return condition.value === false;
    if ((condition.field === "campaignSeen" || condition.field === "campaignClicked")
      && condition.value.expected === false) {
      return !context[condition.field === "campaignSeen" ? "seenCampaignIds" : "clickedCampaignIds"]
        ?.has(condition.value.campaignId.toLowerCase());
    }
    if (condition.operator === "not_in") return true;
    return false;
  }
  if (condition.field === "appVersion") {
    if (condition.operator === "between") {
      return compareVersion(actual, condition.value[0]) >= 0
        && compareVersion(actual, condition.value[1]) <= 0;
    }
    const comparison = compareVersion(actual, condition.value);
    return matchesOperator(comparison, condition.operator, 0);
  }
  if (condition.field === "campaignSeen" || condition.field === "campaignClicked") {
    return actual;
  }
  if (Array.isArray(actual)) {
    if (condition.operator === "not_in") {
      return actual.every((value) => !condition.value.includes(value));
    }
    return condition.operator === "eq"
      ? actual.includes(condition.value)
      : actual.some((value) => condition.value.includes(value));
  }
  if (ID_FIELDS.has(condition.field)) {
    return matchesOperator(String(actual).toLowerCase(), condition.operator, condition.value.map((id) => id.toLowerCase()));
  }
  return matchesOperator(actual, condition.operator, condition.value);
}

function evaluateGroup(group, context) {
  const results = group.conditions.map((node) =>
    node.kind === "group" ? evaluateGroup(node, context) : evaluateCondition(node, context)
  );
  return group.operator === "and" ? results.every(Boolean) : results.some(Boolean);
}

export function evaluateAdministrativeCampaignRules(rules, context) {
  if (!rules) return true;
  if (validateAdministrativeCampaignRules(rules)) return false;
  return evaluateGroup(rules, context);
}

export function getAdministrativeCampaignRuleReferences(rules) {
  const references = { governorateIds: new Set(), cityIds: new Set(), categoryIds: new Set(), campaignIds: new Set() };
  const visit = (node) => {
    if (!node) return;
    if (node.kind === "group") return node.conditions.forEach(visit);
    if (node.field === "governorateId") node.value.forEach((id) => references.governorateIds.add(id));
    if (node.field === "cityId") node.value.forEach((id) => references.cityIds.add(id));
    if (node.field === "categoryId") node.value.forEach((id) => references.categoryIds.add(id));
    if (node.field === "campaignSeen" || node.field === "campaignClicked") {
      references.campaignIds.add(node.value.campaignId.toLowerCase());
    }
  };
  visit(rules);
  return references;
}

import mongoose from "mongoose";
import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";
import AdminCampaignEvent from "../models/AdminCampaignEvent.js";
import Category from "../models/Category.js";
import Governorate from "../models/Governorate.js";
import City from "../models/City.js";

export const ADMIN_CAMPAIGN_ANALYTICS_TIMEZONE = "Asia/Aden";
const MAX_RANGE_MS = 366 * 24 * 60 * 60_000;
const VIEW_EVENT_TYPES = ["impression", "unique_view"];

function dateKeyInTimezone(date, timezone = ADMIN_CAMPAIGN_ANALYTICS_TIMEZONE) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function startOfDateInTimezone(dateKey, timezone = ADMIN_CAMPAIGN_ANALYTICS_TIMEZONE) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const targetEpoch = Date.UTC(year, month - 1, day);
  let guess = targetEpoch;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date(guess));
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
    const observedEpoch = Date.UTC(
      values.year,
      values.month - 1,
      values.day,
      values.hour,
      values.minute,
      values.second
    );
    const adjustment = targetEpoch - observedEpoch;
    guess += adjustment;
    if (adjustment === 0) break;
  }
  return new Date(guess);
}

export function resolveAdministrativeCampaignAnalyticsRange(query = {}, now = new Date()) {
  const presets = { day: 1, 7: 7, 30: 30, 90: 90 };
  let from;
  let to = query.to ? new Date(query.to) : now;
  if (query.from) from = new Date(query.from);
  else if (query.preset && presets[query.preset]) {
    to = now;
    from = new Date(now.getTime() - presets[query.preset] * 24 * 60 * 60_000);
  } else if (query.preset === "today") {
    from = startOfDateInTimezone(dateKeyInTimezone(now));
  } else {
    from = new Date(now.getTime() - 30 * 24 * 60 * 60_000);
  }
  const emptyTodayRange = query.preset === "today" && to?.getTime() === from?.getTime();
  if (!Number.isFinite(from?.getTime()) || !Number.isFinite(to?.getTime()) || to < from || (to.getTime() === from.getTime() && !emptyTodayRange)) {
    throw new Error("Invalid analytics date range");
  }
  if (to.getTime() - from.getTime() > MAX_RANGE_MS) {
    throw new Error("Analytics range may not exceed 366 days");
  }
  const duration = to.getTime() - from.getTime();
  return {
    from,
    to,
    previousFrom: new Date(from.getTime() - duration),
    previousTo: new Date(from.getTime()),
    timezone: ADMIN_CAMPAIGN_ANALYTICS_TIMEZONE
  };
}

async function resolveCampaignIds(filters) {
  const campaignFilter = {};
  if (filters.status) campaignFilter.status = filters.status;
  if (filters.type) campaignFilter.type = filters.type;
  if (filters.campaignId) campaignFilter._id = filters.campaignId;
  if (!Object.keys(campaignFilter).length) return null;
  const campaigns = await AdminCampaign.find(campaignFilter).select("_id").lean();
  return campaigns.map(({ _id }) => _id);
}

async function eventFilter(range, filters) {
  const filter = { occurredAt: { $gte: range.from, $lt: range.to } };
  if (filters.platform) filter.platform = filters.platform;
  if (filters.placementKey) filter.placementKey = filters.placementKey;
  if (filters.categoryId) filter.categoryId = filters.categoryId;
  if (filters.governorateId) filter.governorateId = filters.governorateId;
  if (filters.cityId) filter.cityId = filters.cityId;
  const campaignIds = await resolveCampaignIds(filters);
  if (campaignIds) filter.campaignId = { $in: campaignIds };
  return filter;
}

function keyFor(value) {
  return value == null ? "null" : String(value);
}

function blankMetrics() {
  return {
    impressions: 0,
    uniqueViewers: 0,
    clicks: 0,
    uniqueClickers: 0,
    pushClicks: 0,
    uniquePushClickers: 0,
    ctr: 0,
    closes: 0,
    closeRate: 0,
    conversions: 0,
    conversionRate: 0
  };
}

function calculateRates(metrics) {
  metrics.ctr = metrics.impressions > 0 ? metrics.clicks / metrics.impressions : 0;
  metrics.closeRate = metrics.impressions > 0 ? metrics.closes / metrics.impressions : 0;
  metrics.conversionRate = metrics.clicks > 0 ? metrics.conversions / metrics.clicks : 0;
  return metrics;
}

function metricsWithoutGroupValue(metrics) {
  const result = { ...metrics };
  delete result.groupValue;
  return result;
}

async function aggregateMetricGroups(filter, groupExpression = null) {
  const groupValue = groupExpression || null;
  const [counts, distinctSubjects] = await Promise.all([
    AdminCampaignEvent.aggregate([
      { $match: filter },
      {
        $group: {
          _id: groupValue,
          impressions: { $sum: { $cond: [{ $eq: ["$eventType", "impression"] }, 1, 0] } },
          clicks: { $sum: { $cond: [{ $eq: ["$eventType", "click"] }, 1, 0] } },
          pushClicks: { $sum: { $cond: [{ $eq: ["$eventType", "push_click"] }, 1, 0] } },
          closes: { $sum: { $cond: [{ $in: ["$eventType", ["close", "dismiss"]] }, 1, 0] } },
          conversions: { $sum: { $cond: [{ $eq: ["$eventType", "conversion"] }, 1, 0] } }
        }
      }
    ]).allowDiskUse(true),
    AdminCampaignEvent.aggregate([
      { $match: { ...filter, eventType: { $in: [...VIEW_EVENT_TYPES, "click", "push_click"] } } },
      {
        $group: {
          _id: { group: groupValue, subjectHash: "$subjectHash" },
          isViewer: { $max: { $cond: [{ $in: ["$eventType", VIEW_EVENT_TYPES] }, 1, 0] } },
          isClicker: { $max: { $cond: [{ $eq: ["$eventType", "click"] }, 1, 0] } },
          isPushClicker: { $max: { $cond: [{ $eq: ["$eventType", "push_click"] }, 1, 0] } }
        }
      },
      {
        $group: {
          _id: "$_id.group",
          uniqueViewers: { $sum: "$isViewer" },
          uniqueClickers: { $sum: "$isClicker" },
          uniquePushClickers: { $sum: "$isPushClicker" }
        }
      }
    ]).allowDiskUse(true)
  ]);
  const result = new Map();
  for (const row of counts) {
    result.set(keyFor(row._id), {
      groupValue: row._id,
      ...blankMetrics(),
      impressions: row.impressions,
      clicks: row.clicks,
      pushClicks: row.pushClicks,
      closes: row.closes,
      conversions: row.conversions
    });
  }
  for (const row of distinctSubjects) {
    const key = keyFor(row._id);
    const metrics = result.get(key) || { groupValue: row._id, ...blankMetrics() };
    metrics.uniqueViewers = row.uniqueViewers;
    metrics.uniqueClickers = row.uniqueClickers;
    metrics.uniquePushClickers = row.uniquePushClickers;
    result.set(key, metrics);
  }
  for (const metrics of result.values()) calculateRates(metrics);
  return result;
}

export async function getAdministrativeCampaignAnalyticsSummary({ range, filters = {} }) {
  const [currentFilter, previousFilter] = await Promise.all([
    eventFilter(range, filters),
    eventFilter({ from: range.previousFrom, to: range.previousTo }, filters)
  ]);
  const [current, previous] = await Promise.all([
    aggregateMetricGroups(currentFilter),
    aggregateMetricGroups(previousFilter)
  ]);
  return {
    range: { from: range.from, to: range.to, timezone: range.timezone },
    comparison: { from: range.previousFrom, to: range.previousTo },
    metrics: current.get("null") || blankMetrics(),
    previous: previous.get("null") || blankMetrics(),
    dataAvailable: true
  };
}

export async function getAdministrativeCampaignAnalyticsTimeseries({ range, filters = {}, interval = "day" }) {
  if (!["day", "week"].includes(interval)) throw new Error("Unsupported analytics interval");
  const filter = await eventFilter(range, filters);
  const dateExpression = interval === "week"
    ? {
      $dateToString: {
        format: "%Y-%m-%d",
        date: { $dateTrunc: { date: "$occurredAt", unit: "week", startOfWeek: "monday", timezone: range.timezone } },
        timezone: range.timezone
      }
    }
    : { $dateToString: { format: "%Y-%m-%d", date: "$occurredAt", timezone: range.timezone } };
  const groups = await aggregateMetricGroups(filter, dateExpression);
  return [...groups.values()]
    .map(({ groupValue, ...metrics }) => ({ date: groupValue, ...metrics }))
    .sort((left, right) => left.date.localeCompare(right.date));
}

export async function getAdministrativeCampaignAnalyticsCampaigns({
  range,
  filters = {},
  page = 1,
  limit = 20,
  sort = "impressions",
  order = "desc"
}) {
  const filter = await eventFilter(range, filters);
  const metricsByCampaign = await aggregateMetricGroups(filter, "$campaignId");
  const campaignIds = [...metricsByCampaign.values()].map(({ groupValue }) => groupValue);
  const campaignFilter = { _id: { $in: campaignIds } };
  if (filters.status) campaignFilter.status = filters.status;
  if (filters.type) campaignFilter.type = filters.type;
  if (filters.campaignId) campaignFilter._id = filters.campaignId;
  const campaigns = campaignIds.length
    ? await AdminCampaign.find(campaignFilter).select("_id name key type status priority").lean()
    : [];
  const items = campaigns.map((campaign) => ({
    id: String(campaign._id),
    name: campaign.name,
    key: campaign.key,
    type: campaign.type,
    status: campaign.status,
    priority: campaign.priority,
    ...metricsWithoutGroupValue(metricsByCampaign.get(keyFor(campaign._id)))
  }));
  const allowedSort = new Set(["impressions", "uniqueViewers", "clicks", "uniqueClickers", "pushClicks", "uniquePushClickers", "ctr", "closes", "closeRate", "conversions", "conversionRate", "name", "priority"]);
  const sortKey = allowedSort.has(sort) ? sort : "impressions";
  items.sort((left, right) => {
    const comparison = typeof left[sortKey] === "string"
      ? String(left[sortKey]).localeCompare(String(right[sortKey]), "ar")
      : Number(right[sortKey] || 0) - Number(left[sortKey] || 0);
    return order === "asc" ? -comparison : comparison;
  });
  const total = items.length;
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(5000, Math.max(1, Number(limit) || 20));
  const start = (safePage - 1) * safeLimit;
  return {
    items: items.slice(start, start + safeLimit),
    pagination: { page: safePage, limit: safeLimit, total, pages: Math.ceil(total / safeLimit) }
  };
}

export async function getAdministrativeCampaignAnalyticsDetail({ campaignId, range, filters = {} }) {
  if (!mongoose.isObjectIdOrHexString(campaignId)) throw new Error("Invalid campaign ID");
  const campaign = await AdminCampaign.findById(campaignId).lean();
  if (!campaign) throw new Error("Campaign not found");
  const filter = await eventFilter(range, { ...filters, campaignId });
  const [overall, revisions, revisionMetrics] = await Promise.all([
    aggregateMetricGroups(filter),
    AdminCampaignRevision.find({ campaignId: campaign._id }).sort({ version: -1 }).lean(),
    aggregateMetricGroups(filter, "$revisionId")
  ]);
  const revisionRows = revisions.map((revision) => ({
    revisionId: String(revision._id),
    version: revision.version,
    publishedAt: revision.publishedAt,
    ...(revisionMetrics.get(keyFor(revision._id)) || blankMetrics())
  }));
  return {
    campaign: { id: String(campaign._id), name: campaign.name, key: campaign.key, type: campaign.type, status: campaign.status, priority: campaign.priority },
    metrics: overall.get("null") || blankMetrics(),
    revisions: revisionRows
  };
}

export async function getAdministrativeCampaignAnalyticsBreakdown({ range, filters = {}, dimension = "placementKey" }) {
  const allowed = new Set(["placementKey", "platform", "categoryId", "governorateId", "cityId"]);
  if (!allowed.has(dimension)) throw new Error("Unsupported analytics dimension");
  const filter = await eventFilter(range, filters);
  const groups = await aggregateMetricGroups(filter, `$${dimension}`);
  const values = [...groups.values()];
  const names = new Map();
  const lookup = {
    categoryId: Category,
    governorateId: Governorate,
    cityId: City
  }[dimension];
  if (lookup) {
    const ids = values.map(({ groupValue }) => groupValue).filter(Boolean);
    if (ids.length) {
      for (const item of await lookup.find({ _id: { $in: ids } }).select("_id name").lean()) {
        names.set(String(item._id), item.name);
      }
    }
  }
  return values.map(({ groupValue, ...metrics }) => {
    const key = groupValue == null ? "unknown" : String(groupValue);
    return {
      key,
      label: names.get(key) || (
        key === "unknown"
          ? "غير معروف"
          : dimension === "platform" && key === "web"
            ? "الموقع"
            : dimension === "platform" && key === "native"
              ? "التطبيق"
              : key
      ),
      ...metrics
    };
  }).sort((left, right) => right.impressions - left.impressions);
}

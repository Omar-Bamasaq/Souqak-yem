import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";

const MAX_RANGE_MS = 93 * 24 * 60 * 60_000;

function stableAudienceKey(targeting = {}) {
  const normalizeIds = (values = []) => values.map(String).sort();
  return JSON.stringify({
    audience: targeting.audience || "all",
    categoryIds: normalizeIds(targeting.categoryIds),
    platforms: [...(targeting.platforms || [])].sort(),
    rules: targeting.rules || null
  });
}

function resolveStatus(campaign, now) {
  if (campaign.status === "paused" || campaign.status === "archived" || campaign.status === "draft") {
    return campaign.status;
  }
  if (campaign.endAt <= now) return "ended";
  if (campaign.startAt > now) return "scheduled";
  return "published";
}

export async function getAdministrativeCampaignCalendar({
  from,
  to,
  status,
  type,
  platform,
  placementKey,
  now = new Date(),
  limit = 500
}) {
  const start = new Date(from);
  const end = new Date(to);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())
    || end <= start || end.getTime() - start.getTime() > MAX_RANGE_MS) {
    throw new Error("Calendar range must be a valid window of at most 93 days");
  }
  if (platform && !["web", "native"].includes(platform)) throw new Error("Invalid calendar platform");
  const filter = {
    startAt: { $lt: end },
    endAt: { $gt: start },
    status: { $ne: "archived" }
  };
  if (type) filter.type = type;

  const maxResults = Math.min(Math.max(Number(limit) || 500, 1), 500);
  const [total, campaigns] = await Promise.all([
    AdminCampaign.countDocuments(filter),
    AdminCampaign.find(filter)
      .sort({ startAt: 1, priority: -1, _id: 1 })
      .limit(maxResults)
      .lean()
  ]);
  const campaignIds = campaigns.map(({ _id }) => _id);
  const revisions = campaignIds.length
    ? await AdminCampaignRevision.find({ campaignId: { $in: campaignIds } })
      .select("campaignId placements targeting schedule version publishedAt")
      .sort({ version: -1 })
      .lean()
    : [];
  const currentRevisionIds = new Set(campaigns.map(({ currentRevisionId }) => String(currentRevisionId || "")));
  const revisionMap = new Map();
  for (const revision of revisions) {
    const key = String(revision.campaignId);
    if (!revisionMap.has(key) || currentRevisionIds.has(String(revision._id))) {
      revisionMap.set(key, revision);
    }
  }
  const items = [];
  for (const campaign of campaigns) {
    const revision = revisionMap.get(String(campaign._id));
    if (!revision) continue;
    if (platform && !revision.targeting?.platforms?.includes(platform)) continue;
    if (placementKey && !revision.placements?.includes(placementKey)) continue;
    const resolvedStatus = resolveStatus(campaign, now);
    if (status && resolvedStatus !== status) continue;
    items.push({
      id: String(campaign._id),
      name: campaign.name,
      key: campaign.key,
      type: campaign.type,
      priority: campaign.priority,
      status: resolvedStatus,
      storedStatus: campaign.status,
      startAt: campaign.startAt,
      endAt: campaign.endAt,
      timezone: revision.schedule?.timezone || campaign.timezone || "Asia/Aden",
      schedule: revision.schedule || { mode: "campaign_window", daysOfWeek: [], timeWindows: [] },
      revisionId: String(revision._id),
      revisionVersion: revision.version,
      placements: revision.placements || [],
      targeting: revision.targeting || {},
      audienceKey: stableAudienceKey(revision.targeting)
    });
  }

  const conflicts = new Map(items.map(({ id }) => [id, new Set()]));
  for (let left = 0; left < items.length; left += 1) {
    for (let right = left + 1; right < items.length; right += 1) {
      const a = items[left];
      const b = items[right];
      if (new Date(a.startAt) >= new Date(b.endAt) || new Date(b.startAt) >= new Date(a.endAt)) continue;
      if (a.audienceKey !== b.audienceKey
        || !a.placements.some((placement) => b.placements.includes(placement))) continue;
      conflicts.get(a.id).add(b.id);
      conflicts.get(b.id).add(a.id);
    }
  }
  return {
    items: items.map((item) => ({
      ...item,
      possibleConflictIds: [...conflicts.get(item.id)]
    })),
    total,
    truncated: total > maxResults
  };
}

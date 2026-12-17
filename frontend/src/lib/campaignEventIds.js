export function createCampaignEventId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

const eventIds = new WeakMap();

export function getEventId(campaign, eventType) {
  let campaignEventIds = eventIds.get(campaign);
  if (!campaignEventIds) {
    campaignEventIds = new Map();
    eventIds.set(campaign, campaignEventIds);
  }
  if (!campaignEventIds.has(eventType)) campaignEventIds.set(eventType, createCampaignEventId());
  return campaignEventIds.get(eventType);
}

const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const string = (value: unknown, max: number) => typeof value === 'string' && value.length <= max ? value : '';

export const campaignPlacements = [
  'home.services', 'home.partner', 'home.feed', 'category.top', 'category.subcategory', 'category.feed',
  'search.feed', 'global.notice', 'service.detail', 'popup.home', 'popup.category', 'popup.search', 'app.launch',
] as const;
export type CampaignPlacement = typeof campaignPlacements[number];
export type CampaignEvent = 'impression' | 'click' | 'close' | 'dismiss' | 'error' | 'suppressed';

export function decodeCampaignSession(input: unknown) {
  const id = object(input).id;
  if (typeof id !== 'string' || !/^[\w-]{16,128}$/.test(id)) throw new Error('Invalid administrative session');
  return id;
}

export function decodeAdministrativeCampaigns(input: unknown, placement: CampaignPlacement) {
  const envelope = object(input);
  if (!Array.isArray(envelope.campaigns) || typeof envelope.emergencyStopped !== 'boolean') throw new Error('Invalid administrative campaigns');
  if (envelope.emergencyStopped) return [];
  return envelope.campaigns.slice(0, placement === 'home.services' ? 10 : 2).flatMap((input) => {
    const value = object(input);
    const id = string(value.id, 24);
    const revision = string(value.revisionId, 24);
    const token = string(value.eligibilityToken, 4096);
    const expiresAt = Math.min(Date.parse(string(value.eligibilityExpiresAt, 40)), value.endsAt == null ? Infinity : Date.parse(string(value.endsAt, 40)));
    const content = object(value.content);
    const title = string(content.title, 180);
    if (!/^[a-f\d]{24}$/i.test(id) || !/^[a-f\d]{24}$/i.test(revision) || !token || !title || !Number.isFinite(expiresAt) || value.placementKey !== placement) return [];
    const cta = object(value.cta);
    const uri = string(object(object(value.media).urls).medium, 140);
    return [{ id, revision, token, expiresAt, title, description: string(content.description, 2000),
      action: string(cta.label, 100), url: string(cta.url, 240), heading: string(content.detailHeading, 180),
      details: Array.isArray(content.detailPoints) ? content.detailPoints.slice(0, 12).map((item) => string(item, 500)).filter(Boolean) : [],
      media: /^\/api\/campaigns\/media\/[a-f\d]{24}\/medium$/i.test(uri) ? uri : '',
    }];
  });
}

export type AdministrativeCampaign = ReturnType<typeof decodeAdministrativeCampaigns>[number];

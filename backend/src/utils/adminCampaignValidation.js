const SAFE_TEXT_PATTERN = /^[^<>{}\u0000-\u001f]*$/u;
const KEY_PATTERN = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const HASH_PATTERN = /^[a-f0-9]{64}$/i;

export function isSafeCampaignText(value) {
  return typeof value === "string" && value.length <= 5_000 && SAFE_TEXT_PATTERN.test(value);
}

export function isCampaignKey(value) {
  return typeof value === "string" && value.length <= 120 && KEY_PATTERN.test(value);
}

export function isCampaignSubjectHash(value) {
  return typeof value === "string" && HASH_PATTERN.test(value);
}

export function isSafeCampaignUrl(value) {
  if (typeof value !== "string" || value.length > 2_048 || /[\u0000-\u001f\\]/u.test(value)) return false;
  if (value.startsWith("/")) return !value.startsWith("//");
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol)
      && !url.username
      && !url.password;
  } catch {
    return false;
  }
}

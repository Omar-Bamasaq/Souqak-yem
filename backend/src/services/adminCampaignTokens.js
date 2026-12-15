import crypto from "crypto";
import { getAccessTokenSecret } from "../config/jwt.js";

const TOKEN_TTL_MS = 5 * 60 * 1000;

function secret() {
  const configured = process.env.ADMIN_CAMPAIGN_ELIGIBILITY_SECRET?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") {
    throw new Error("ADMIN_CAMPAIGN_ELIGIBILITY_SECRET is required in production");
  }
  return getAccessTokenSecret();
}

function encode(value) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function decode(value) {
  return JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
}

function signature(encoded) {
  return crypto.createHmac("sha256", secret()).update(encoded).digest("base64url");
}

export function createAdministrativeCampaignEligibilityToken({
  campaignId,
  revisionId,
  placementKey,
  platform,
  appVersion,
  subjectHash,
  categoryId,
  authenticated,
  now = new Date()
}) {
  const payload = {
    v: 1,
    campaignId: String(campaignId),
    revisionId: String(revisionId),
    placementKey,
    platform,
    appVersion: appVersion || null,
    subjectHash,
    categoryId: categoryId ? String(categoryId) : null,
    authenticated,
    iat: now.getTime(),
    exp: now.getTime() + TOKEN_TTL_MS,
    nonce: crypto.randomBytes(16).toString("base64url")
  };
  const encoded = encode(payload);
  return `${encoded}.${signature(encoded)}`;
}

export function verifyAdministrativeCampaignEligibilityToken(token, now = Date.now()) {
  if (typeof token !== "string" || token.length > 4_096) {
    throw new Error("Invalid administrative campaign eligibility token");
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error("Invalid administrative campaign eligibility token");
  }
  const expected = signature(parts[0]);
  const actual = Buffer.from(parts[1]);
  const expectedBuffer = Buffer.from(expected);
  if (actual.length !== expectedBuffer.length || !crypto.timingSafeEqual(actual, expectedBuffer)) {
    throw new Error("Invalid administrative campaign eligibility token");
  }
  let payload;
  try {
    payload = decode(parts[0]);
  } catch {
    throw new Error("Invalid administrative campaign eligibility token");
  }
  if (payload.v !== 1 || !Number.isSafeInteger(payload.exp) || payload.exp <= now
    || !Number.isSafeInteger(payload.iat) || payload.iat > now) {
    throw new Error("Administrative campaign eligibility token has expired");
  }
  return payload;
}

export function administrativeCampaignSubjectHash(req) {
  if (req.user?.id) {
    return crypto.createHash("sha256").update(`user:${req.user.id}`).digest("hex");
  }
  const source = `${req.ip || req.clientIp || "unknown"}|${req.get?.("user-agent") || "unknown"}`;
  return crypto.createHash("sha256").update(`guest:${source}`).digest("hex");
}

export const ADMIN_CAMPAIGN_ELIGIBILITY_TOKEN_TTL_MS = TOKEN_TTL_MS;

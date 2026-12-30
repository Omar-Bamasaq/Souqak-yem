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

function hashOpaqueValue(value) {
  return crypto.createHmac("sha256", secret()).update(value).digest("hex");
}

function getOrIssueCookie(req, res, name, maxAge) {
  const existing = req.cookies?.[name];
  if (typeof existing === "string" && /^[A-Za-z0-9_-]{32,64}$/.test(existing)) return existing;
  const value = crypto.randomBytes(32).toString("base64url");
  if (res?.cookie) {
    res.cookie(name, value, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/campaigns",
      ...(maxAge ? { maxAge } : {})
    });
  }
  return value;
}

export function createAdministrativeCampaignIdentity(req, res, { platform = "web", sessionId, installationId } = {}) {
  const subjectType = req.user?.id ? "user" : "visitor";
  const subjectKey = req.user?.id
    ? `user:${req.user.id}`
    : req.nativeCampaign ? `native-visitor:${installationId ?? sessionId}`
      : `visitor:${getOrIssueCookie(req, res, "souqak_campaign_visitor", 180 * 24 * 60 * 60 * 1000)}`;
  const sessionKey = platform === "native" && typeof sessionId === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(sessionId)
    ? `native-session:${sessionId}`
    : `session:${getOrIssueCookie(req, res, "souqak_campaign_session", null)}`;
  return {
    subjectType,
    subjectHash: hashOpaqueValue(subjectKey),
    sessionHash: hashOpaqueValue(sessionKey)
  };
}

export function administrativeCampaignPageViewHash(pageViewId) {
  if (typeof pageViewId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(pageViewId)) {
    throw new Error("Invalid campaign page view ID");
  }
  return hashOpaqueValue(`page:${pageViewId}`);
}

export function createAdministrativeCampaignEligibilityToken({
  campaignId,
  revisionId,
  reservationId,
  placementKey,
  platform,
  appVersion,
  os,
  subjectHash,
  sessionHash,
  categoryId,
  cityId,
  governorateId,
  pageViewKey,
  authenticated,
  experimentId = null,
  experimentRevisionId = null,
  experimentVariant = null,
  sequenceEnrollmentId = null,
  sequenceStepKey = null,
  now = new Date()
}) {
  const payload = {
    v: 1,
    campaignId: String(campaignId),
    revisionId: String(revisionId),
    reservationId,
    placementKey,
    platform,
    appVersion: appVersion || null,
    ...(os ? { os } : {}),
    subjectHash,
    sessionHash: sessionHash || null,
    categoryId: categoryId ? String(categoryId) : null,
    cityId: cityId ? String(cityId) : null,
    governorateId: governorateId ? String(governorateId) : null,
    pageViewKey,
    authenticated,
    experimentId: experimentId ? String(experimentId) : null,
    experimentRevisionId: experimentRevisionId ? String(experimentRevisionId) : null,
    experimentVariant,
    sequenceEnrollmentId: sequenceEnrollmentId ? String(sequenceEnrollmentId) : null,
    sequenceStepKey,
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
  return createAdministrativeCampaignIdentity(req).subjectHash;
}

export function administrativeCampaignUserSubjectHash(userId) {
  if (typeof userId !== "string" && !userId?.toString) return null;
  return hashOpaqueValue(`user:${String(userId)}`);
}

export const ADMIN_CAMPAIGN_ELIGIBILITY_TOKEN_TTL_MS = TOKEN_TTL_MS;

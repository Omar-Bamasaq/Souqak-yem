import { Router, json } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { verifyAccessToken } from "../config/jwt.js";
import User from "../models/User.js";
import { securityHeaders, botDetection } from "../middleware/security.js";
import { createAuthSession, isAuthSessionActive, revokeNativeRefreshSession, rotateRefreshSession } from "../services/authSessions.js";
import { canUseEmailAccountRecovery, findLoginAccount, recordFailedLogin, verifyLoginPassword } from "../services/loginCredentials.js";

const router = Router();
const context = { appType: "native", storeProfileId: null };
const credentials = z.strictObject({
  mode: z.enum(["email", "identifier"]),
  identifier: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(256),
});
const refresh = z.strictObject({ refreshToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
const fail = (res, status, code) => res.status(status).json({ code });
const profile = (user) => ({ id: String(user._id), name: user.name, email: user.email, phone: user.phone ?? null });
const tokens = (session) => ({ accessToken: session.accessToken, refreshToken: session.refreshToken });
const limit = (max, windowMs) => rateLimit({
  limit: max, windowMs, standardHeaders: true, legacyHeaders: false,
  message: { code: "RATE_LIMITED" },
});
const safe = (handler) => async (req, res, next) => {
  try { await handler(req, res); } catch (error) { next(error); }
};

router.use(securityHeaders, botDetection);
router.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (process.env.NODE_ENV === "production" && !req.secure) return fail(res, 403, "HTTPS_REQUIRED");
  if (req.headers.cookie !== undefined || req.headers.origin !== undefined ||
      req.headers["sec-fetch-site"] !== undefined || req.headers["x-souqak-store-pwa-id"] !== undefined) {
    return fail(res, 403, "NATIVE_REQUEST_REQUIRED");
  }
  if (req.method === "POST" && !req.is("application/json")) return fail(res, 415, "JSON_REQUIRED");
  next();
});
router.use(limit(90, 60_000), json({ limit: "4kb" }));

router.post("/login", limit(20, 15 * 60_000), safe(async (req, res) => {
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "INVALID_INPUT");
  const { mode, identifier, password } = parsed.data;
  if (mode === "email" && !z.email().safeParse(identifier).success) return fail(res, 400, "INVALID_INPUT");
  const user = await findLoginAccount(identifier, mode);
  if (!user) return fail(res, 401, "INVALID_CREDENTIALS");
  if (user.isDisabled || user.isDeleted) return fail(res, 403, "ACCOUNT_UNAVAILABLE");
  if (user.lockUntil > new Date()) return fail(res, 403, "ACCOUNT_LOCKED");
  if (mode === "email" && !canUseEmailAccountRecovery(user)) return fail(res, 403, "USE_PHONE_OR_USERNAME");

  const match = await verifyLoginPassword(user, password, mode === "identifier");
  if (!match) {
    await recordFailedLogin(user);
    return fail(res, 401, "INVALID_CREDENTIALS");
  }
  if (user.mustResetPassword || match === "temporary") return fail(res, 403, "PASSWORD_RESET_REQUIRED");
  const updated = await User.updateOne({
    _id: user._id, password: user.password,
    $expr: { $eq: [{ $ifNull: ["$authVersion", 0] }, user.authVersion ?? 0] },
    isDisabled: { $ne: true }, isDeleted: { $ne: true }, mustResetPassword: { $ne: true },
    $or: [{ lockUntil: null }, { lockUntil: { $lte: new Date() } }],
  }, { $set: { loginAttempts: 0, lastLoginAt: new Date(), lastLoginIp: req.ip }, $unset: { lockUntil: 1 } });
  if (!updated.matchedCount) return fail(res, 403, "ACCOUNT_UNAVAILABLE");
  return res.json(tokens(await createAuthSession({ user, context })));
}));

router.post("/refresh", limit(30, 60_000), safe(async (req, res) => {
  const parsed = refresh.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "INVALID_INPUT");
  const result = await rotateRefreshSession(parsed.data.refreshToken, context);
  if (result.status === "rotated") return fail(res, 409, "SESSION_TOKEN_ROTATED");
  if (result.status !== "ok") return fail(res, 401, "SESSION_REVOKED");
  return res.json(tokens(result));
}));

router.get("/me", safe(async (req, res) => {
  const token = /^Bearer ([A-Za-z0-9._-]+)$/.exec(req.get("authorization") ?? "")?.[1];
  if (!token) return fail(res, 401, "SESSION_REVOKED");
  let claims;
  try { claims = verifyAccessToken(token, { allowNative: true }); } catch (error) {
    return fail(res, 401, error.name === "TokenExpiredError" ? "TOKEN_EXPIRED" : "SESSION_REVOKED");
  }
  if (claims.appType !== "native" || !claims.sid || !(await isAuthSessionActive(claims.sid, claims.id))) {
    return fail(res, 401, "SESSION_REVOKED");
  }
  const user = await User.findById(claims.id).select("name email phone isDisabled isDeleted mustResetPassword").lean();
  if (!user || user.isDisabled || user.isDeleted) return fail(res, 403, "ACCOUNT_UNAVAILABLE");
  if (user.mustResetPassword) return fail(res, 403, "PASSWORD_RESET_REQUIRED");
  return res.json({ user: profile(user) });
}));

router.post("/logout", safe(async (req, res) => {
  const parsed = refresh.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "INVALID_INPUT");
  await revokeNativeRefreshSession(parsed.data.refreshToken);
  return res.status(204).end();
}));

router.use((_req, res) => fail(res, 404, "NOT_FOUND"));
router.use((error, _req, res, _next) => fail(res, error.status === 400 || error.status === 413 ? error.status : 500, "REQUEST_FAILED"));

export default router;

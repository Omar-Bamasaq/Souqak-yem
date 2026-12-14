import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import bcrypt from "bcryptjs";
import User from "../src/models/User.js";
import OtpCode from "../src/models/OtpCode.js";
import {
  hasReachedPasswordResetOtpAttemptLimit,
  isPasswordResetOtpLocked,
  PASSWORD_RESET_OTP_LOCK_MS,
  PASSWORD_RESET_OTP_MAX_ATTEMPTS,
  recordInvalidPasswordResetOtpAttempt
} from "../src/services/passwordResetOtp.js";

test("failed password write leaves the consumed reset code spent and asks for a fresh code", async (t) => {
  const { finishEmailRecovery } = await import("../src/routes/auth.js");
  const code = "614730";
  const otp = {
    _id: "synthetic-otp", code: await bcrypt.hash(code, 4),
    codeExpiresAt: new Date(Date.now() + 60_000), consumedAt: null,
  };
  t.mock.method(User, "findOne", async () => ({ role: "admin", _id: "synthetic-user", password: "old-hash" }));
  t.mock.method(OtpCode, "findOne", () => ({ sort: async () => otp }));
  t.mock.method(OtpCode, "aggregate", async () => []);
  t.mock.method(OtpCode, "updateOne", async (filter, update) => {
    assert.equal(filter.consumedAt, null);
    otp.consumedAt = update.$set.consumedAt;
    return { modifiedCount: 1 };
  });
  const write = t.mock.method(User, "updateOne", async () => { throw new Error("synthetic write failure"); });
  const submit = async () => {
    const response = {
      statusCode: 200, payload: null,
      status(value) { this.statusCode = value; return this; },
      json(payload) { this.payload = payload; return this; },
    };
    await finishEmailRecovery(true)({
      body: { email: "test@example.invalid", code, newPassword: "SyntheticPass9" },
    }, response);
    return response;
  };
  const failed = await submit();
  assert.equal(failed.statusCode, 409);
  assert.equal(failed.payload.code, "RESET_CODE_REISSUE");
  assert.equal((await submit()).statusCode, 400);
  assert.equal(write.mock.callCount(), 1);
});

test("password reset attempts increment atomically and lock after the fifth failure", async () => {
  const record = { _id: "otp-1", attempts: 0 };
  const updates = [];
  const OtpCode = {
    async findOneAndUpdate(filter, update) {
      assert.equal(filter._id, record._id);
      assert.ok(filter.$and.some((condition) => condition.$or.some((choice) =>
        choice.attempts?.$lt === PASSWORD_RESET_OTP_MAX_ATTEMPTS
      )));
      record.attempts += update.$inc.attempts;
      return { ...record };
    },
    async updateOne(filter, update) {
      updates.push({ filter, update });
      record.lockedUntil = update.$set.lockedUntil;
      return { modifiedCount: 1 };
    }
  };
  const now = new Date("2026-10-21T00:00:00.000Z");

  for (let attempt = 1; attempt < PASSWORD_RESET_OTP_MAX_ATTEMPTS; attempt += 1) {
    assert.deepEqual(
      await recordInvalidPasswordResetOtpAttempt(OtpCode, record._id, now),
      { locked: false }
    );
  }
  assert.deepEqual(
    await recordInvalidPasswordResetOtpAttempt(OtpCode, record._id, now),
    { locked: true }
  );

  assert.equal(record.attempts, PASSWORD_RESET_OTP_MAX_ATTEMPTS);
  assert.equal(updates.length, 1);
  assert.equal(record.lockedUntil.getTime(), now.getTime() + PASSWORD_RESET_OTP_LOCK_MS);
  assert.equal(isPasswordResetOtpLocked(record, now), true);
});

test("password reset attempt limit includes attempts across recently issued codes", async () => {
  let aggregatePipeline;
  const OtpCode = {
    async aggregate(pipeline) {
      aggregatePipeline = pipeline;
      return [{ attempts: 5 }];
    }
  };

  assert.equal(
    await hasReachedPasswordResetOtpAttemptLimit(
      OtpCode,
      "owner@example.invalid",
      new Date("2026-10-21T00:00:00.000Z")
    ),
    true
  );
  assert.deepEqual(aggregatePipeline[0].$match.email, "owner@example.invalid");
  assert.equal(aggregatePipeline[1].$group.attempts.$sum.$ifNull[0], "$attempts");
});

test("password reset request history is retained and codes are not logged", () => {
  const authSource = fs.readFileSync(new URL("../src/routes/auth.js", import.meta.url), "utf8");
  const forgotRoute = authSource.split("export const requestEmailRecovery")[1].split('router.post("/verify-reset-otp"')[0];

  assert.match(forgotRoute, /emailResetIssuedAt/);
  assert.match(forgotRoute, /crypto\.randomInt/);
  assert.doesNotMatch(forgotRoute, /OtpCode\.deleteMany/);
  assert.doesNotMatch(forgotRoute, /console\.(?:log|info|warn|error).*code/i);

  const verifyRoute = authSource.split('router.post("/verify-reset-otp"')[1].split("export const finishEmailRecovery")[0];
  const resetRoute = authSource.split("export const finishEmailRecovery")[1].split('router.post("/test-email"')[0];
  assert.match(verifyRoute, /hasReachedPasswordResetOtpAttemptLimit/);
  assert.match(verifyRoute, /recordInvalidPasswordResetOtpAttempt/);
  assert.match(resetRoute, /hasReachedPasswordResetOtpAttemptLimit/);
  assert.match(resetRoute, /recordInvalidPasswordResetOtpAttempt/);
  assert.match(resetRoute, /OtpCode\.updateOne/);
  assert.match(resetRoute, /consumedAt: null/);
});

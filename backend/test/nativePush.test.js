import assert from "node:assert/strict";
import test from "node:test";
import NativePushDevice from "../src/models/NativePushDevice.js";
import { expoPushToken, registerNativePushDevice } from "../src/services/nativePush.js";

test("Native Push registration requires configuration and never reassigns a live token to a different account", async (t) => {
  const oldEnabled = process.env.NATIVE_PUSH_ENABLED;
  const oldCredential = process.env.EXPO_PUSH_ACCESS_TOKEN;
  t.after(() => {
    if (oldEnabled === undefined) delete process.env.NATIVE_PUSH_ENABLED;
    else process.env.NATIVE_PUSH_ENABLED = oldEnabled;
    if (oldCredential === undefined) delete process.env.EXPO_PUSH_ACCESS_TOKEN;
    else process.env.EXPO_PUSH_ACCESS_TOKEN = oldCredential;
  });
  const token = "ExpoPushToken[isolated_test_token_123]";
  assert.match(token, expoPushToken);
  assert.doesNotMatch("https://example.invalid", expoPushToken);
  const req = { user: { id: "account" }, nativeSessionId: "session", body: { token, platform: "android" } };
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { return value; } };

  process.env.NATIVE_PUSH_ENABLED = "false";
  assert.equal((await registerNativePushDevice(req, res)).code, "NATIVE_PUSH_UNAVAILABLE");
  assert.equal(res.statusCode, 503);

  process.env.NATIVE_PUSH_ENABLED = "true";
  process.env.EXPO_PUSH_ACCESS_TOKEN = "synthetic-placeholder";
  const update = t.mock.method(NativePushDevice, "findOneAndUpdate", async (filter, operation) => {
    assert.equal(filter.token, token);
    assert.deepEqual(filter.$or[0], { userId: req.user.id });
    assert.ok(filter.$or[1].expiresAt.$lte instanceof Date);
    assert.equal(operation.$set.sessionId, req.nativeSessionId);
    throw Object.assign(new Error("duplicate"), { code: 11000 });
  });
  assert.equal((await registerNativePushDevice(req, res)).code, "NATIVE_PUSH_DEVICE_IN_USE");
  assert.equal(res.statusCode, 409);
  assert.equal(update.mock.callCount(), 1);
});

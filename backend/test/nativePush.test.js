import assert from "node:assert/strict";
import test from "node:test";
import NativePushDevice from "../src/models/NativePushDevice.js";
import NativePushReceipt from "../src/models/NativePushReceipt.js";
import { checkNativePushReceipts, recordNativePushTicket } from "../src/services/nativePushReceipts.js";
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

test("Expo receipt polling retries missing results and revokes only the registration that was rejected", async (t) => {
  const now = new Date("2026-01-01T00:00:00Z");
  const device = { _id: "device", sessionId: "original-session", updatedAt: now };
  const updates = t.mock.method(NativePushReceipt, "updateOne", async () => {});
  await recordNativePushTicket({ status: "ok", id: "ticket-a" }, device, now);
  assert.deepEqual(updates.mock.calls[0].arguments[0], { ticketId: "ticket-a" });
  assert.equal(updates.mock.calls[0].arguments[2].upsert, true);
  const due = [
    { _id: "entry-a", ticketId: "ticket-a", deviceId: device._id, deviceSessionId: device.sessionId, deviceUpdatedAt: now, attempts: 1 },
    { _id: "entry-b", ticketId: "ticket-b", attempts: 2 },
    { _id: "entry-c", ticketId: "ticket-c", attempts: 6 },
    { _id: "entry-d", ticketId: "ticket-d", attempts: 1 },
  ];
  const claim = t.mock.method(NativePushReceipt, "findOneAndUpdate", () => ({ lean: async () => due.shift() }));
  const revoke = t.mock.method(NativePushDevice, "deleteOne", async () => {});
  await checkNativePushReceipts({ now, credential: "isolated", transport: async (url, request) => {
    assert.match(url, /getReceipts$/);
    assert.deepEqual(JSON.parse(request.body).ids, ["ticket-a", "ticket-b", "ticket-c", "ticket-d"]);
    return new Response(JSON.stringify({ data: {
      "ticket-a": { status: "error", details: { error: "DeviceNotRegistered" } },
      "ticket-d": { status: "ok" },
    } }));
  } });
  assert.equal(claim.mock.calls[0].arguments[0].status, "pending");
  assert.deepEqual(revoke.mock.calls[0].arguments[0], device);
  const states = new Map(updates.mock.calls.slice(1).map(({ arguments: [filter, change] }) => [filter._id, change.$set.status]));
  assert.deepEqual(states, new Map([["entry-b", "pending"], ["entry-c", "unknown"], ["entry-d", "delivered"], ["entry-a", "failed"]]));
});

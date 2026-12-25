import test from "node:test";
import assert from "node:assert/strict";
import AdminCampaignEvent from "../src/models/AdminCampaignEvent.js";
import {
  resolveAdministrativeCampaignAnalyticsRange
} from "../src/services/adminCampaignAnalytics.js";

test("today analytics range starts at Asia/Aden midnight", () => {
  const beforeLocalMidnight = resolveAdministrativeCampaignAnalyticsRange(
    { preset: "today" },
    new Date("2026-06-02T20:59:59.000Z")
  );
  assert.equal(beforeLocalMidnight.from.toISOString(), "2026-06-01T21:00:00.000Z");
  assert.equal(beforeLocalMidnight.timezone, "Asia/Aden");

  const afterLocalMidnight = resolveAdministrativeCampaignAnalyticsRange(
    { preset: "today" },
    new Date("2026-06-02T21:00:00.000Z")
  );
  assert.equal(afterLocalMidnight.from.toISOString(), "2026-06-02T21:00:00.000Z");
  assert.equal(afterLocalMidnight.to.getTime(), afterLocalMidnight.from.getTime());

  const afterMidnight = resolveAdministrativeCampaignAnalyticsRange(
    { preset: "today" },
    new Date("2026-06-02T21:00:00.001Z")
  );
  assert.equal(afterMidnight.from.toISOString(), "2026-06-02T21:00:00.000Z");
});

test("invalid analytics ranges are rejected", () => {
  assert.throws(
    () => resolveAdministrativeCampaignAnalyticsRange({
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-01-01T00:00:00.000Z"
    }),
    /Invalid analytics date range/
  );
  assert.throws(
    () => resolveAdministrativeCampaignAnalyticsRange({
      from: "2025-01-01T00:00:00.000Z",
      to: "2026-01-03T00:00:00.000Z"
    }),
    /366 days/
  );
});

test("conversion analytics failures are logged and do not escape into business flows", async () => {
  process.env.JWT_ACCESS_SECRET = "cam-008-analytics-unit-access-secret";
  process.env.JWT_REFRESH_SECRET = "cam-008-analytics-unit-refresh-secret";
  const { recordAdministrativeCampaignConversionSafely } = await import("../src/services/adminCampaignConversions.js");
  const originalFindOne = AdminCampaignEvent.findOne;
  const originalConsoleError = console.error;
  let logged = false;
  AdminCampaignEvent.findOne = () => {
    throw new Error("local analytics storage unavailable");
  };
  console.error = () => {
    logged = true;
  };
  try {
    const result = await recordAdministrativeCampaignConversionSafely({
      userId: "507f1f77bcf86cd799439011",
      source: "phone_registration",
      sourceId: "507f1f77bcf86cd799439012"
    });
    assert.deepEqual(result, { recorded: false, reason: "analytics_recording_failed" });
    assert.equal(logged, true);
  } finally {
    AdminCampaignEvent.findOne = originalFindOne;
    console.error = originalConsoleError;
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  LEGACY_CAMPAIGN_CATALOG,
  LEGACY_CAMPAIGN_MIGRATION_VERSION
} from "../src/config/adminCampaignLegacyCatalog.js";
import { validateLocalCampaignMigrationUri } from "../src/services/adminCampaignLegacyMigration.js";

test("legacy migration inventory has stable unique campaign identities and registered placements", () => {
  assert.equal(LEGACY_CAMPAIGN_CATALOG.length, 13);
  assert.equal(new Set(LEGACY_CAMPAIGN_CATALOG.map(({ migrationKey }) => migrationKey)).size, 13);
  assert.equal(new Set(LEGACY_CAMPAIGN_CATALOG.map(({ key }) => key)).size, 13);
  assert.equal(LEGACY_CAMPAIGN_MIGRATION_VERSION, 1);
  assert.equal(LEGACY_CAMPAIGN_CATALOG.filter(({ placements }) => placements.includes("home.services")).length, 10);
  assert.equal(LEGACY_CAMPAIGN_CATALOG.filter(({ placements }) => placements.includes("home.feed")).length, 2);
  assert.equal(LEGACY_CAMPAIGN_CATALOG.filter(({ mediaAsset }) => mediaAsset).length, 1);
  assert.ok(LEGACY_CAMPAIGN_CATALOG.every(({ sourcePaths, placements, content, cta }) =>
    sourcePaths.length > 0
      && placements.length > 0
      && content.title
      && cta.label
      && cta.url.startsWith("/")
      && !placements.some((placement) => /sponsored|paid|advert/i.test(placement))
  ));
});

test("migration URI accepts only explicit-port loopback databases with dedicated review or test names", () => {
  assert.deepEqual(validateLocalCampaignMigrationUri("mongodb://localhost:27019/souqak_cam006_review"), {
    database: "souqak_cam006_review",
    hostname: "localhost",
    port: 27019
  });
  assert.throws(() => validateLocalCampaignMigrationUri(""), /is required/);
  assert.throws(() => validateLocalCampaignMigrationUri("mongodb+srv://cluster.example.test/souqak_cam006_test"), /loopback MongoDB URI/);
  assert.throws(() => validateLocalCampaignMigrationUri("mongodb://db.example.test:27019/souqak_cam006_test"), /loopback MongoDB URI/);
  assert.throws(() => validateLocalCampaignMigrationUri("mongodb://localhost/souqak_cam006_test"), /explicit port/);
  assert.throws(() => validateLocalCampaignMigrationUri("mongodb://user:pass@localhost:27019/souqak_cam006_test"), /credential-free/);
  assert.throws(() => validateLocalCampaignMigrationUri("mongodb://localhost:27019/admin"), /dedicated/);
  assert.throws(() => validateLocalCampaignMigrationUri("mongodb://localhost:27019/souqak_cam006_test?tls=true"), /TLS/);
});

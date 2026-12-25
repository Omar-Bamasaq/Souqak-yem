import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import AdminCampaignMedia from "../src/models/AdminCampaignMedia.js";
import AdminCampaignTemplate from "../src/models/AdminCampaignTemplate.js";
import { SYSTEM_CAMPAIGN_TEMPLATES } from "../src/config/adminCampaignTemplates.js";
import { deleteCampaignMedia, mediaPublicUrl } from "../src/services/adminCampaignMedia.js";

test("CAM-004 media and template models declare independent indexes", () => {
  assert.ok(AdminCampaignMedia.schema.indexes().some(([keys, options]) =>
    JSON.stringify(keys) === JSON.stringify({ storageKey: 1 }) && options.unique
  ));
  assert.ok(AdminCampaignTemplate.schema.indexes().some(([keys, options]) =>
    JSON.stringify(keys) === JSON.stringify({ key: 1 }) && options.unique
  ));
  assert.equal(SYSTEM_CAMPAIGN_TEMPLATES.length, 12);
  assert.equal(new Set(SYSTEM_CAMPAIGN_TEMPLATES.map(({ key }) => key)).size, 12);
});

test("campaign media public URLs use authenticated CAM-004 routes", () => {
  const media = {
    _id: new mongoose.Types.ObjectId(),
    variants: {
      original: "campaign.webp",
      small: "campaign.thumb.webp",
      medium: "campaign.med.webp",
      large: "campaign.webp"
    }
  };
  assert.equal(mediaPublicUrl(media, "medium"), `/api/admin/campaign-media/${media._id}/file/medium`);
  assert.equal(mediaPublicUrl(media, "original"), `/api/admin/campaign-media/${media._id}/file/original`);
});

test("CAM-004 route sources use campaign-only permissions and protected storage", () => {
  const testDirectory = path.dirname(fileURLToPath(import.meta.url));
  const backendDirectory = path.resolve(testDirectory, "..");
  const mediaRoute = fs.readFileSync(path.join(backendDirectory, "src/routes/adminCampaignMedia.js"), "utf8");
  const templateRoute = fs.readFileSync(path.join(backendDirectory, "src/routes/adminCampaignTemplates.js"), "utf8");
  const mediaSource = fs.readFileSync(path.join(backendDirectory, "src/services/adminCampaignMedia.js"), "utf8");
  assert.match(mediaRoute, /campaignMediaDirectory/);
  assert.match(mediaRoute, /campaigns_write/);
  assert.match(mediaRoute, /campaigns_read/);
  assert.match(templateRoute, /AdminCampaignTemplate/);
  assert.match(templateRoute, /campaigns_write/);
  assert.match(templateRoute, /create-campaign/);
  assert.match(mediaSource, /لا يمكن حذف صورة مستخدمة/);
  assert.doesNotMatch(mediaRoute + templateRoute + mediaSource, /PurchaseRequest|AdCampaignImpression|purchase-requests/);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, "src", file), "utf8");

test("admin campaign routes and navigation use the campaign permissions", () => {
  const app = read("App.jsx");
  const layout = read("pages/AdminLayout.jsx");
  assert.match(app, /path="campaigns"/);
  assert.match(app, /path="campaigns\/new"/);
  assert.match(app, /path="campaigns\/:id\/edit"/);
  assert.match(app, /path="campaigns\/:id"/);
  assert.match(app, /path="campaigns\/placements"/);
  assert.match(app, /campaigns_read.*campaigns_write.*campaigns_publish.*campaigns_placements/);
  assert.match(layout, /to: "\/admin\/campaigns"/);
  assert.match(layout, /"\/admin\/campaigns": "campaigns_read"/);
});

test("campaign dashboard uses server pagination and real campaign data", () => {
  const source = read("pages/AdminCampaigns.jsx");
  assert.match(source, /api\.get\("\/admin\/campaigns"/);
  assert.match(source, /pagination\.pages/);
  assert.match(source, /campaigns\/\$\{campaign\._id\}/);
  assert.doesNotMatch(source, /CTR|مشاهدات|نقرات|تحويلات/);
});

test("campaign editor uses CAM-002 contracts and blocks unsafe links", () => {
  const source = read("pages/AdminCampaignEditor.jsx");
  assert.match(source, /api\.post\("\/admin\/campaigns"/);
  assert.match(source, /\/revisions/);
  assert.match(source, /\/publish/);
  assert.match(source, /startsWith\("\/"\)/);
  assert.match(source, /https\?:/);
  assert.match(source, /رفع الصور ومكتبة الوسائط ضمن CAM-004/);
  assert.match(source, /التكرار المتقدم والاستهداف حسب النشاط/);
  assert.doesNotMatch(source, /dangerouslySetInnerHTML/);
});

test("campaign preview is non-publishing and reusable", () => {
  const source = read("components/CampaignPreview.jsx");
  assert.match(source, /معاينة غير منشورة/);
  assert.match(source, /لا تسجل المعاينة أحداثًا ولا تفتح الروابط/);
  assert.match(source, /disabled/);
  assert.doesNotMatch(source, /api\.post|api\.get/);
});

test("campaign details expose only actual lifecycle actions and audit data", () => {
  const source = read("pages/AdminCampaignDetails.jsx");
  assert.match(source, /\/audit/);
  assert.match(source, /campaign\.status === "published"/);
  assert.match(source, /campaign\.status === "paused"/);
  assert.match(source, /campaign\.status === "ended"/);
  assert.match(source, /revisions\/\$\{revisionId\}\/restore/);
  assert.doesNotMatch(source, /fake|mock|وهمي/);
});

test("admin visitor tracking sends the existing CSRF token", () => {
  const source = read("layouts/MainLayout.jsx");
  assert.match(source, /ensureCsrfToken/);
  assert.match(source, /X-CSRF-Token/);
});

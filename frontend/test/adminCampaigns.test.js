import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { isAdminCampaignPath, isCampaignDashboardPath } from "../src/lib/adminNavigation.js";

import { fromLocalDateTime, toLocalDateTime } from "../src/lib/adminCampaigns.js";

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
  assert.match(app, /path="campaigns\/placements\/map"/);
  assert.match(app, /path="campaign-media"/);
  assert.match(app, /path="campaign-templates"/);
  assert.match(app, /campaigns_read.*campaigns_write.*campaigns_publish.*campaigns_placements/);
  assert.match(layout, /to: "\/admin\/campaigns"/);
  assert.match(layout, /"\/admin\/campaigns": "campaigns_read"/);
  assert.match(layout, /"\/admin\/campaigns\/placements": "campaigns_placements"/);
});

test("campaign navigation is isolated from market tools and retains permission filtering", () => {
  const layout = read("pages/AdminLayout.jsx");
  const marketStart = layout.indexOf('id: "market"');
  const campaignsStart = layout.indexOf('id: "campaigns"');
  const financeStart = layout.indexOf('id: "finance"');
  assert.ok(marketStart >= 0 && campaignsStart > marketStart && financeStart > campaignsStart);
  const marketSection = layout.slice(marketStart, campaignsStart);
  const campaignsSection = layout.slice(campaignsStart, financeStart);

  for (const route of [
    "/admin/campaigns",
    "/admin/campaigns/calendar",
    "/admin/campaigns/audiences",
    "/admin/campaigns/attention-settings",
    "/admin/campaigns/analytics",
    "/admin/campaigns/experiments",
    "/admin/campaigns/sequences",
    "/admin/campaigns/push",
    "/admin/campaign-media",
    "/admin/campaign-templates",
    "/admin/campaigns/placements",
    "/admin/campaigns/placements/map"
  ]) {
    assert.ok(campaignsSection.includes(`to: "${route}"`), `${route} is in إدارة الحملات`);
  }
  assert.doesNotMatch(marketSection, /\/admin\/campaign(?:s|-)/);
  for (const route of ["/admin/ads", "/admin/auctions", "/admin/sold-ads", "/admin/archived-ads", "/admin/deleted-ads"]) {
    assert.ok(marketSection.includes(`to: "${route}"`), `${route} remains in إدارة السوق`);
  }
  assert.match(layout, /permissionForLink\(link\.to\)/);
});

test("campaign section and dashboard link activate for direct campaign routes", () => {
  assert.equal(isAdminCampaignPath("/admin/campaigns"), true);
  assert.equal(isAdminCampaignPath("/admin/campaigns/507f1f77bcf86cd799439011/edit"), true);
  assert.equal(isAdminCampaignPath("/admin/campaign-media"), true);
  assert.equal(isAdminCampaignPath("/admin/campaign-templates"), true);
  assert.equal(isAdminCampaignPath("/admin/ads"), false);

  assert.equal(isCampaignDashboardPath("/admin/campaigns"), true);
  assert.equal(isCampaignDashboardPath("/admin/campaigns/new"), true);
  assert.equal(isCampaignDashboardPath("/admin/campaigns/507f1f77bcf86cd799439011"), true);
  assert.equal(isCampaignDashboardPath("/admin/campaigns/507f1f77bcf86cd799439011/edit"), true);
  for (const subpage of [
    "calendar",
    "audiences",
    "attention-settings",
    "analytics",
    "experiments",
    "sequences",
    "push",
    "placements",
    "placements/map"
  ]) {
    assert.equal(isCampaignDashboardPath(`/admin/campaigns/${subpage}`), false);
  }
  assert.equal(isCampaignDashboardPath("/admin/campaign-media"), false);
  assert.equal(isCampaignDashboardPath("/admin/campaign-templates"), false);

  const layout = read("pages/AdminLayout.jsx");
  assert.match(layout, /isAdminCampaignPath\(location\.pathname\)/);
  assert.match(layout, /aria-expanded=\{Boolean\(openSections\[section\.id\]\)\}/);
  assert.match(layout, /onClick=\{\(\) => setSidebarOpen\(false\)\}/);
});

test("campaign dashboard uses server pagination and real campaign data", () => {
  const source = read("pages/AdminCampaigns.jsx");
  assert.match(source, /api\.get\("\/admin\/campaigns"/);
  assert.match(source, /pagination\.pages/);
  assert.match(source, /admin\/campaigns\/summary/);
  assert.match(source, /مؤرشفة/);
  assert.match(source, /CampaignTypeIcon/);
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
  assert.match(source, /اختيار من المكتبة/);
  assert.match(source, /CampaignTargetingRules/);
  assert.match(source, /CampaignScheduleFrequencyEditor/);
  assert.match(source, /SavedCampaignAudiencePicker/);
  assert.match(source, /createCampaignKey/);
  assert.match(source, /السابق/);
  assert.match(source, /التالي/);
  assert.match(source, /حفظ المسودة[\s\S]*لا تُنشر الحملة/);
  assert.match(source, /delete payload\.campaignType/);
  assert.match(source, /if \(activeRevisionId\) \{\s*await api\.patch[\s\S]*?else \{\s*const response = await api\.post[\s\S]*\.\.\.payload,\s*campaignType: campaign\.type/);
  assert.doesNotMatch(source, /dangerouslySetInnerHTML/);
});

test("campaign preview is non-publishing and reusable", () => {
  const source = read("components/CampaignPreview.jsx");
  assert.match(source, /معاينة غير منشورة/);
  assert.match(source, /لا تسجل المعاينة أحداثًا ولا تفتح الروابط/);
  assert.match(source, /CampaignDeliveryCard/);
  assert.match(source, /preview/);
  assert.doesNotMatch(source, /api\.post|api\.get/);
  assert.match(source, /flex-wrap items-center justify-between/);
  assert.doesNotMatch(source, /gap-1\.5 truncate/);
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

test("campaign placement cards show Arabic surfaces and keep technical keys secondary", () => {
  const source = read("pages/AdminCampaignPlacements.jsx");
  assert.match(source, /SURFACE_LABELS/);
  assert.match(source, /break-all font-mono/);
  assert.match(source, /2xl:grid-cols-3/);
});

test("campaign maps distinguish unregistered, disabled, platform, and campaign-type availability", () => {
  const source = read("components/CampaignVisualMap.jsx");
  const editorSource = read("pages/AdminCampaignEditor.jsx");
  assert.match(source, /المساحة متوقفة إداريًا/);
  assert.match(source, /غير متاحة لهذه المنصة/);
  assert.match(source, /غير متاحة لنوع الحملة الحالي/);
  assert.match(source, /matchesCampaignType/);
  assert.match(source, /const canToggle = inspectOnly \|\| available \|\| active/);
  assert.match(source, /disabled=\{!canToggle\}/);
  assert.match(source, /popup\.home/);
  assert.match(source, /popup\.category/);
  assert.match(read("pages/AdminCampaignPlacementMap.jsx"), /مربوطة بموقع سوقك/);
  assert.match(editorSource, /placements=\{placements\} selected=\{revision\.placements\} onSelect=\{togglePlacement\}[^>]*campaignType=\{campaign\.type\}/);
  assert.doesNotMatch(editorSource, /compatiblePlacements/);
});

test("login and registration feature lists keep React keys unique when IDs repeat", () => {
  for (const page of ["Login", "Register"]) {
    const source = read(`pages/${page}.jsx`);
    assert.match(source, /features\.map\(\(f,\s*index\)\s*=>/);
    assert.match(source, /key=\{`\$\{f\.key\}-\$\{index\}`\}/);
  }
});

test("admin campaign pages use the full admin shell and responsive internal grids", () => {
  const layout = read("layouts/MainLayout.jsx");
  const campaignList = read("pages/AdminCampaigns.jsx");
  const editor = read("pages/AdminCampaignEditor.jsx");
  assert.match(layout, /isAdminRoute/);
  assert.match(layout, /w-full max-w-none px-0 py-0/);
  assert.match(campaignList, /2xl:grid-cols-\[minmax\(240px/);
  assert.match(editor, /xl:grid-cols-\[minmax\(0,1fr\)_360px\]/);
  assert.match(editor, /grid-cols-2 gap-2[\s\S]*lg:grid-cols-6/);
});

test("CAM-004 pages and editor integrations are routed and reusable", () => {
  const app = read("App.jsx");
  const editor = read("pages/AdminCampaignEditor.jsx");
  const media = read("pages/AdminCampaignMedia.jsx");
  const templates = read("pages/AdminCampaignTemplates.jsx");
  const map = read("pages/AdminCampaignPlacementMap.jsx");
  const preview = read("components/CampaignPreview.jsx");
  assert.match(app, /AdminCampaignMedia/);
  assert.match(app, /AdminCampaignTemplates/);
  assert.match(app, /AdminCampaignPlacementMap/);
  assert.match(editor, /CampaignMediaPicker/);
  assert.match(editor, /CampaignVisualMap/);
  assert.match(editor, /حفظ كقالب/);
  assert.match(media, /أسحب الصور|اسحب الصور/);
  assert.match(media, /onUploadProgress/);
  assert.match(templates, /إنشاء مسودة/);
  assert.match(map, /خريطة مساحات الحملات/);
  assert.match(preview, /mode === "tablet"/);
});

test("campaign template saving stays in editor scope and uses validated Arabic categories", () => {
  const editor = read("pages/AdminCampaignEditor.jsx");
  const templates = read("pages/AdminCampaignTemplates.jsx");
  const shared = read("lib/adminCampaigns.js");
  assert.match(editor, /const saveTemplate = async/);
  assert.match(editor, /onSubmit={saveTemplate}/);
  assert.match(editor, /CAMPAIGN_TEMPLATE_CATEGORIES\.some/);
  assert.doesNotMatch(editor, /window\.prompt/);
  assert.match(templates, /CAMPAIGN_TEMPLATE_CATEGORIES\.map/);
  assert.doesNotMatch(templates, /\bCATEGORIES\.map/);
  assert.match(shared, /export const CAMPAIGN_TEMPLATE_CATEGORIES = \[/);
});

test("campaign placement navigation does not also mark the campaign list active", () => {
  const layout = read("pages/AdminLayout.jsx");
  assert.match(layout, /end=\{link\.to === "\/admin\/campaigns"\s*\?\s*!isCampaignDashboardPath\(location\.pathname\)/);
  assert.match(layout, /link\.to === "\/admin\/campaigns\/placements\/map"/);
});

test("native placement map follows screen order and does not invent paid search slots", () => {
  const source = read("components/CampaignVisualMap.jsx");
  const nativeSearch = source.split("search: {")[1]?.split("service: {")[0]?.split("native: [")[1]?.split("]")[0];
  assert.ok(nativeSearch);
  assert.doesNotMatch(nativeSearch, /kind: "paid"/);
  assert.match(nativeSearch, /لا يوجد موضع إعلان مدفوع في نتائج البحث بالتطبيق حاليًا/);
  assert.match(source, /موضع الإعلان الممول بين النتائج بعد النتيجة 12/);
  assert.match(source, /بعد النتيجة 20: بطاقة الشراء الآمن/);
  assert.match(source, /وفق مصادر الصفحات المتاحة/);
});

test("CAM-005 web delivery uses eligible API and separate shared rendering", () => {
  const hook = read("hooks/useCampaignPlacement.js");
  const card = read("components/CampaignDeliveryCard.jsx");
  const popup = read("components/AdministrativeCampaignPopup.jsx");
  const home = read("pages/Home.jsx");
  const category = read("pages/CategoryPage.jsx");
  const search = read("pages/SearchResults.jsx");
  assert.match(hook, /campaigns\/eligible/);
  assert.match(hook, /platform:\s*"web"/);
  assert.match(hook, /recordEvent/);
  assert.match(card, /if \(banner\)/);
  assert.doesNotMatch(card, /dangerouslySetInnerHTML/);
  assert.match(popup, /sessionStorage/);
  assert.match(popup, /paidInterstitialActive/);
  assert.match(home, /home\.hero/);
  assert.match(home, /home\.feed/);
  assert.match(category, /category\.top|category\.subcategory/);
  assert.match(category, /category\.feed/);
  assert.match(search, /search\.feed/);
  assert.match(search, /popup\.search/);
});

test("CAM-005 delivery card protects destinations and campaign events", () => {
  const card = read("components/CampaignDeliveryCard.jsx");
  const hook = read("hooks/useCampaignPlacement.js");
  assert.match(card, /getExternalLinkHost/);
  assert.match(card, /isSafeInternal/);
  assert.match(card, /isSafeExternal/);
  assert.match(card, /recordEvent\?\.\(campaign,\s*"click"/);
  assert.match(card, /event\?\.stopPropagation\(\)/);
  assert.match(card, /onError/);
  assert.match(card, /IntersectionObserver/);
  assert.match(card, /intersectionRatio >= 0\.5/);
  assert.match(card, /1000/);
  assert.match(hook, /attempt < 3/);
  assert.match(hook, /getEventId/);
});

test("CAM-005-FIX uses distinct campaign presentation variants", () => {
  const card = read("components/CampaignDeliveryCard.jsx");
  assert.match(card, /if \(notice\)/);
  assert.match(card, /if \(banner\)/);
  assert.match(card, /popup \?/);
  assert.match(card, /حملة مميزة/);
  assert.doesNotMatch(card, /حملة إدارية —/);
  assert.match(card, /onLoad=\{\(\) => setImageLoaded\(true\)\}/);
  assert.match(card, /setImageFailed\(true\)/);
});

test("CAM-005-FIX coordinates promotional overlays centrally", () => {
  const overlay = read("lib/promotionOverlay.js");
  const popup = read("components/AdministrativeCampaignPopup.jsx");
  const pwa = read("components/PWAInstallPrompt.jsx");
  const paid = read("components/InterstitialCampaign.jsx");
  assert.match(overlay, /paid:\s*300/);
  assert.match(overlay, /pwa:\s*250/);
  assert.match(overlay, /admin:\s*200/);
  assert.match(popup, /acquirePromotionOverlay/);
  assert.match(popup, /aria-modal="true"/);
  assert.match(popup, /document\.body\.style\.overflow/);
  assert.match(pwa, /acquirePromotionOverlay/);
  assert.match(paid, /acquirePromotionOverlay/);
});

test("CAM-008 analytics page uses real server data and export", () => {
  const app = read("App.jsx");
  const layout = read("pages/AdminLayout.jsx");
  const analytics = read("pages/AdminCampaignAnalytics.jsx");
  assert.match(app, /AdminCampaignAnalytics/);
  assert.match(app, /campaigns\/analytics/);
  assert.match(layout, /الإحصاءات والتقارير/);
  assert.match(analytics, /\/admin\/campaigns\/analytics\/summary/);
  assert.match(analytics, /\/admin\/campaigns\/analytics\/timeseries/);
  assert.match(analytics, /\/admin\/campaigns\/analytics\/campaigns/);
  assert.match(analytics, /\/admin\/campaigns\/analytics\/breakdown/);
  assert.match(analytics, /تصدير CSV/);
  assert.match(analytics, /setPage\(\(current\) => Math\.min\(campaigns\.pagination\.pages/);
  assert.match(analytics, /صفحة \{campaigns\.pagination\.page\} من/);
  assert.match(analytics, /dimension, sort, order, page/);
  assert.doesNotMatch(analytics, /mock|fake|وهمي/);
});

test("CAM-005 paid interstitial coordination remains separate", () => {
  const paid = read("components/InterstitialCampaign.jsx");
  const popup = read("components/AdministrativeCampaignPopup.jsx");
  assert.match(paid, /souqak-paid-interstitial-state/);
  assert.match(popup, /souqak-paid-interstitial-state/);
  assert.doesNotMatch(paid, /AdminCampaign|eligible/);
});

test("campaign media images use authenticated blob requests and report failures", () => {
  const image = read("components/CampaignMediaImage.jsx");
  const preview = read("components/CampaignPreview.jsx");
  const details = read("pages/AdminCampaignDetails.jsx");
  assert.match(image, /responseType: "blob"/);
  assert.match(image, /URL\.createObjectURL/);
  assert.match(image, /تعذر تحميل الصورة/);
  assert.match(preview, /<CampaignMediaImage/);
  assert.match(preview, /mediaId=\{mediaId\}/);
  assert.match(details, /mediaId=\{\(draftRevision \|\| currentRevision\)\?\.content\?\.imageMediaId\}/);
});

test("campaign media cards show sub-kilobyte sizes without rounding down to zero", () => {
  const media = read("pages/AdminCampaignMedia.jsx");
  assert.match(media, /media\.bytes < 1024 \? `\$\{media\.bytes\} بايت` : `\$\{\(media\.bytes \/ 1024\)\.toFixed\(1\)\} ك\.ب`/);
});

test("campaign times are stored using the campaign timezone and preserve an unchanged instant", () => {
  assert.equal(fromLocalDateTime("2027-01-04T09:00", "Asia/Aden"), "2027-01-04T06:00:00.000Z");
  assert.equal(toLocalDateTime("2027-01-04T06:00:00.000Z", "Asia/Aden"), "2027-01-04T09:00");
  assert.equal(fromLocalDateTime("2027-03-14T02:30", "America/New_York"), null);
  assert.equal(fromLocalDateTime("2027-01-04T09:00", "Invalid/Zone"), null);
  assert.equal(fromLocalDateTime("2027-11-07T01:30", "America/New_York", "2027-11-07T06:30:16Z"), "2027-11-07T06:30:16.000Z");
});

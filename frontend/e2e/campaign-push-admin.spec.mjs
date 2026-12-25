import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backendRequire = createRequire(path.join(frontendRoot, "..", "backend", "package.json"));
const { Server: SocketIOServer } = backendRequire("socket.io");
const siteOriginBase = "http://127.0.0.1";
const adminId = "64d3d93a1a2b3c4d5e6f7701";
const campaignId = "64d3d93a1a2b3c4d5e6f7702";
const revisionId = "64d3d93a1a2b3c4d5e6f7703";
const localToken = "cam010-local-browser-admin";
const apiRequests = [];
const unexpectedApiRequests = [];
const unexpectedRequests = [];
const consoleErrors = [];
let siteOrigin;
let apiOrigin;
let apiServer;
let socketServer;
let viteProcess;
let browser;

const campaign = {
  _id: campaignId,
  name: "حملة اختبار المتصفح",
  key: "browser-campaign-push",
  type: "push",
  status: "published",
  currentRevisionId: revisionId,
  startAt: new Date(Date.now() - 60_000).toISOString(),
  endAt: new Date(Date.now() + 30 * 60_000).toISOString()
};
const revision = {
  _id: revisionId,
  version: 1,
  publishedAt: new Date().toISOString(),
  content: { title: "إشعار تجريبي", description: "محتوى لا يغادر البيئة المحلية" },
  cta: { label: "فتح", url: "/account" }
};

function sendJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

async function allocatePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function readJsonBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  if (!chunks.length) return null;
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function handleApiRequest(request, response) {
  const origin = request.headers.origin;
  if (origin === siteOrigin) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Credentials", "true");
    response.setHeader("Vary", "Origin");
  }
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, X-CSRF-Token");
  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }

  const url = new URL(request.url, apiOrigin);
  const body = await readJsonBody(request);
  apiRequests.push({ method: request.method, path: url.pathname, body });

  if (url.pathname === "/api/csrf-token") return sendJson(response, 200, { csrfToken: "local-csrf" });
  if (url.pathname === "/api/ads/welcome-promotion/summary") return sendJson(response, 200, null);
  if (url.pathname === "/api/categories/main" || url.pathname === "/api/governorates") {
    return sendJson(response, 200, []);
  }
  if (url.pathname === "/api/auth/me") {
    if (request.headers.authorization === `Bearer ${localToken}`) {
      return sendJson(response, 200, { _id: adminId, id: adminId, role: "admin", permissions: [] });
    }
    return sendJson(response, 401, { error: "Local admin test session required" });
  }
  if (url.pathname === "/api/auth/campaign-push-consent" && request.method === "GET") {
    return sendJson(response, 200, { enabled: false, updatedAt: null });
  }
  if (url.pathname === "/api/auth/campaign-push-consent" && request.method === "PUT") {
    return sendJson(response, 200, { enabled: body.enabled, updatedAt: new Date().toISOString() });
  }
  if (url.pathname === "/api/admin/settings/public") return sendJson(response, 200, {});
  if (url.pathname === "/api/conversations/unread-count"
    || url.pathname === "/api/notifications/unread-count"
    || url.pathname === "/api/admin/notifications/unread-count"
    || url.pathname === "/api/favorites/count"
    || url.pathname === "/api/support/admin/unread-count") {
    return sendJson(response, 200, { count: 0 });
  }
  if (url.pathname === "/api/notifications" || url.pathname === "/api/admin/notifications"
    || url.pathname === "/api/reviews/pending") {
    return sendJson(response, 200, { items: [] });
  }
  if (url.pathname === "/api/stores/me") return sendJson(response, 200, {});
  if (url.pathname === "/api/ads/pending-followups") return sendJson(response, 200, { items: [] });
  if (url.pathname === "/api/admin/analytics/visitors/track" && request.method === "POST") {
    return sendJson(response, 200, { ok: true });
  }
  if (url.pathname === "/api/campaigns/eligible" && request.method === "POST") {
    return sendJson(response, 200, { campaigns: [], emergencyStopped: false });
  }
  if (url.pathname === "/api/admin/campaigns" && request.method === "GET") {
    return sendJson(response, 200, { items: [campaign], pagination: { page: 1, pages: 1, total: 1 } });
  }
  if (url.pathname === `/api/admin/campaigns/${campaignId}`) return sendJson(response, 200, campaign);
  if (url.pathname === `/api/admin/campaigns/${campaignId}/revisions`) return sendJson(response, 200, [revision]);
  if (url.pathname === "/api/admin/campaign-push/status") {
    return sendJson(response, 200, { mode: "local-mock", configured: true });
  }
  if (url.pathname === "/api/admin/campaign-push/jobs" && request.method === "GET") {
    return sendJson(response, 200, { items: [], pagination: { page: 1, pages: 0, total: 0 } });
  }
  if (url.pathname === "/api/admin/campaign-push/estimate") {
    return sendJson(response, 200, { upperBound: 3, isApproximate: true });
  }
  if (url.pathname === "/api/admin/campaign-push/test" && request.method === "POST") {
    return sendJson(response, 200, { status: "provider_accepted", provider: "local-mock", campaignId });
  }
  if (url.pathname === "/api/admin/campaign-push/jobs" && request.method === "POST") {
    return sendJson(response, 201, {
      id: "64d3d93a1a2b3c4d5e6f7710",
      status: "scheduled",
      scheduledAt: body.scheduledAt,
      timezone: "Asia/Aden"
    });
  }
  unexpectedApiRequests.push(`${request.method} ${url.pathname}`);
  return sendJson(response, 404, { error: "Unexpected local API route in campaign push test" });
}

async function waitForSite() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (viteProcess.exitCode !== null) throw new Error("Vite exited before becoming ready.");
    try {
      const response = await fetch(siteOrigin);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("Local Vite server did not become ready.");
}

before(async () => {
  const sitePort = await allocatePort();
  const apiPort = await allocatePort();
  siteOrigin = `${siteOriginBase}:${sitePort}`;
  apiOrigin = `${siteOriginBase}:${apiPort}`;
  apiServer = http.createServer((request, response) => {
    void handleApiRequest(request, response).catch(() => sendJson(response, 500, { error: "Local API test failure" }));
  });
  socketServer = new SocketIOServer(apiServer, {
    cors: { origin: siteOrigin, credentials: true }
  });
  socketServer.on("connection", (socket) => socket.emit("socket:authenticated"));
  await new Promise((resolve) => apiServer.listen(apiPort, "127.0.0.1", resolve));
  viteProcess = spawn(process.execPath, [
    path.join(frontendRoot, "node_modules", "vite", "bin", "vite.js"),
    "--host", "127.0.0.1",
    "--port", String(sitePort),
    "--strictPort"
  ], {
    cwd: frontendRoot,
    env: { ...process.env, VITE_API_URL: `${apiOrigin}/api` },
    stdio: "ignore",
    windowsHide: true
  });
  await waitForSite();
  browser = await chromium.launch({ headless: true });
});

after(async () => {
  if (browser) await browser.close();
  if (viteProcess && viteProcess.exitCode === null) {
    viteProcess.kill();
    await once(viteProcess, "exit").catch(() => {});
  }
  if (socketServer) await new Promise((resolve) => socketServer.close(resolve));
  else if (apiServer) await new Promise((resolve) => apiServer.close(resolve));
});

test("campaign push admin UI schedules a local mock and reports no runtime errors", async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      const location = message.location();
      consoleErrors.push(`${message.text()} (${location.url}:${location.lineNumber})`);
    }
  });
  page.on("requestfailed", (request) => {
    consoleErrors.push(`Request failed: ${request.url()} (${request.failure()?.errorText || "unknown"})`);
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (![siteOrigin, apiOrigin].includes(url.origin) && url.origin !== "https://fonts.googleapis.com") {
      unexpectedRequests.push(url.href);
    }
  });
  await page.route(/^https?:\/\//, (route) => {
    const origin = new URL(route.request().url()).origin;
    return [siteOrigin, apiOrigin].includes(origin) ? route.continue() : route.abort();
  });
  await page.route("https://fonts.googleapis.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/css", body: "" })
  );
  await page.addInitScript(({ token, user }) => {
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(user));
    localStorage.setItem("onboarding_seen", "true");
    sessionStorage.setItem("souqak_app_opening_seen", "1");
    if ("Notification" in window) {
      Object.defineProperty(Notification, "permission", {
        configurable: true,
        get: () => "denied"
      });
    }
  }, {
    token: localToken,
    user: { _id: adminId, id: adminId, role: "admin", permissions: [] }
  });

  await page.goto(`${siteOrigin}/admin/campaigns/push`);
  try {
    await page.getByRole("heading", { name: "إشعارات الحملات" }).waitFor({ timeout: 8_000 });
  } catch {
    throw new Error(JSON.stringify({
      url: page.url(),
      pageText: await page.locator("body").innerText(),
      requests: apiRequests,
      browserErrors: consoleErrors
    }));
  }
  const campaignSelect = page.locator("select").nth(0);
  if (await page.locator("select").count() < 2) {
    throw new Error(JSON.stringify({
      pageText: await page.locator("body").innerText(),
      requests: apiRequests,
      browserErrors: consoleErrors
    }));
  }
  await campaignSelect.selectOption(campaignId);
  const revisionSelect = page.locator("select").nth(1);
  await revisionSelect.locator(`option[value="${revisionId}"]`).waitFor({ state: "attached" });
  const testButton = page.getByRole("button", { name: "إرسال اختبار إلى حسابي" });
  await testButton.waitFor({ state: "visible" });
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll("button")]
      .find((item) => item.textContent?.includes("إرسال اختبار إلى حسابي"));
    return button && !button.disabled;
  });
  assert.equal(await testButton.isEnabled(), true);
  await testButton.click();
  await page.getByRole("status").filter({ hasText: "مزود المحاكاة المحلي" }).waitFor();
  await page.getByRole("button", { name: "جدولة الإرسال" }).click();
  await page.getByRole("status").filter({ hasText: "تمت جدولة الإرسال" }).waitFor();

  const scheduleRequest = apiRequests.find(({ method, path: requestPath }) =>
    method === "POST" && requestPath === "/api/admin/campaign-push/jobs"
  );
  assert.ok(scheduleRequest);
  assert.equal(scheduleRequest.body.campaignId, campaignId);
  assert.equal(scheduleRequest.body.revisionId, revisionId);
  assert.equal(scheduleRequest.body.idempotencyKey.startsWith("push-"), true);
  assert.equal(Number.isNaN(new Date(scheduleRequest.body.scheduledAt).getTime()), false);

  await page.goto(`${siteOrigin}/account-settings`);
  await page.getByRole("button").filter({ hasText: "تفضيلات الإشعارات" }).click();
  const consentButton = page.getByRole("button", { name: "الموافقة على إشعارات الحملات" });
  await consentButton.waitFor({ state: "visible", timeout: 8_000 }).catch(async () => {
    throw new Error(JSON.stringify({
      accountPath: page.url(),
      pageText: await page.locator("body").innerText(),
      requests: apiRequests,
      browserErrors: consoleErrors
    }));
  });
  await consentButton.click();
  const consentAlert = page.getByRole("alert");
  await consentAlert.waitFor({ timeout: 8_000 }).catch(async () => {
    throw new Error(JSON.stringify({
      pageText: await page.locator("body").innerText(),
      requests: apiRequests,
      browserErrors: consoleErrors
    }));
  });
  assert.match(await consentAlert.innerText(), /إذن إشعارات المتصفح مرفوض/);
  assert.ok(apiRequests.some(({ method, path: requestPath }) =>
    method === "GET" && requestPath === "/api/auth/campaign-push-consent"
  ));
  assert.equal(apiRequests.some(({ method, path: requestPath }) =>
    method === "PUT" && requestPath === "/api/auth/campaign-push-consent"
  ), false);
  assert.equal(consoleErrors.length, 0, `Browser console errors: ${JSON.stringify({ consoleErrors, unexpectedRequests })}`);
  assert.deepEqual(unexpectedApiRequests, []);
  assert.deepEqual(unexpectedRequests, []);
  await context.close();
});

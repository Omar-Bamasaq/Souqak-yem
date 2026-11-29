import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDirectory = path.resolve(process.env.SOUQAK_E2E_DIST || "");
const sitePort = Number(process.env.SOUQAK_E2E_SITE_PORT || 43182);
const apiPort = Number(process.env.SOUQAK_E2E_API_PORT || 43181);
const siteOrigin = `http://127.0.0.1:${sitePort}`;
const apiOrigin = `http://127.0.0.1:${apiPort}`;
const storeId = "64d3d93a1a2b3c4d5e6f7701";
const familyStoreId = "64d3d93a1a2b3c4d5e6f7702";
const userId = "64d3d93a1a2b3c4d5e6f7703";
const localToken = "storefront-local-test-token";
const apiRequests = [];
const externalRequests = [];
let apiServer;
let siteServer;
let browser;
let cartCount = 0;

function sendJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

function getStore(slug) {
  const isFamily = slug.startsWith("family");
  const selectedStoreId = isFamily ? familyStoreId : storeId;
  const storeName = isFamily ? "Family Kitchen" : "Test Store";
  const templateKey = slug === "furniture-template"
    ? "furniture-store"
    : isFamily ? "family-food" : "general-retail";
  const store = {
    _id: selectedStoreId,
    ownerId: userId,
    slug,
    storeName,
    businessActivity: isFamily ? "Home food production" : "Retail",
    storeType: isFamily ? "family-production" : "store",
    status: "active",
    pwaEnabled: false,
    cartEnabled: true,
    analyticsEnabled: false,
    notificationsEnabled: false,
    selectedCategories: [],
    activity: { templateKey },
    contact: {}
  };
  const products = slug === "empty-store" || slug === "family-empty" ? [] : [{
    _id: "64d3d93a1a2b3c4d5e6f7710",
    title: "Regression Product",
    price: 2500,
    unitPrice: 2500,
    currency: "YER_ADEN",
    adType: "sell",
    isAvailable: true,
    images: [],
    storeProfileId: {
      _id: selectedStoreId,
      slug,
      storeName,
      storeType: store.storeType
    }
  }];
  return { store, ads: products, products, total: products.length, pages: 1 };
}

async function handleApiRequest(request, response) {
  const origin = request.headers.origin;
  if (origin === siteOrigin) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Credentials", "true");
    response.setHeader("Vary", "Origin");
  }
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  response.setHeader(
    "Access-Control-Allow-Headers",
    request.headers["access-control-request-headers"] || "Authorization, Content-Type, X-CSRF-Token, X-Souqak-Store-PWA-Id"
  );
  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }

  const url = new URL(request.url, apiOrigin);
  const requestRecord = { method: request.method, path: url.pathname, host: request.headers.host };
  response.on("finish", () => {
    requestRecord.status = response.statusCode;
  });
  apiRequests.push(requestRecord);

  if (url.pathname === "/api/csrf-token") {
    sendJson(response, 200, { csrfToken: "local-csrf-token" });
    return;
  }
  if (url.pathname === "/api/auth/me") {
    if (request.headers.authorization === `Bearer ${localToken}`) {
      sendJson(response, 200, { _id: userId, id: userId, role: "seller" });
    } else {
      sendJson(response, 401, { error: "Local test session required" });
    }
    return;
  }
  if (url.pathname.includes("/auth/") && request.method !== "GET") {
    sendJson(response, 401, { error: "No local test session" });
    return;
  }
  if (url.pathname === "/api/conversations/unread-count") {
    sendJson(response, 200, { count: 0 });
    return;
  }
  if (
    url.pathname === "/api/ads/pending-followups"
    || url.pathname === "/api/purchase-requests/campaigns"
    || url.pathname === "/api/reviews/pending"
  ) {
    sendJson(response, 200, []);
    return;
  }
  if (url.pathname === "/api/ads/welcome-promotion/summary") {
    sendJson(response, 200, null);
    return;
  }
  if (url.pathname === "/api/categories/main" || url.pathname === "/api/governorates") {
    sendJson(response, 200, []);
    return;
  }
  if (url.pathname === "/api/stores/me") {
    const type = url.searchParams.get("storeType");
    const slug = type === "family-production" ? "family-example" : "fkhr-alaasma";
    sendJson(response, 200, getStore(slug).store);
    return;
  }
  if (url.pathname.endsWith("/count") && url.pathname.includes("/follows/store/")) {
    sendJson(response, 200, { count: 12 });
    return;
  }
  if (url.pathname.endsWith("/status") && url.pathname.includes("/follows/store/")) {
    sendJson(response, 200, { following: false });
    return;
  }
  if (url.pathname === "/api/store-commerce/cart" && request.method === "GET") {
    const product = getStore("fkhr-alaasma").ads[0];
    sendJson(response, 200, {
      items: cartCount ? [{
        productId: product._id,
        title: product.title,
        quantity: cartCount,
        price: product.price,
        subtotal: cartCount * product.price,
        unitPrice: product.unitPrice,
        currency: product.currency,
        images: [],
        store: getStore("fkhr-alaasma").store
      }] : [],
      store: getStore("fkhr-alaasma").store,
      storeProfileId: storeId,
      subtotal: cartCount * product.unitPrice,
      total: cartCount * product.unitPrice,
      currency: product.currency,
      bankAccounts: [],
      ordersEnabled: false
    });
    return;
  }
  if (url.pathname === "/api/store-commerce/cart/items" && request.method === "POST") {
    cartCount += 1;
    sendJson(response, 200, { itemCount: cartCount });
    return;
  }
  if (url.pathname.startsWith("/api/stores/")) {
    const slug = decodeURIComponent(url.pathname.slice("/api/stores/".length));
    if (slug === "missing-store") {
      sendJson(response, 404, { error: "Store is unavailable" });
      return;
    }
    if (slug === "loading-store") {
      await new Promise((resolve) => setTimeout(resolve, 8000));
    }
    sendJson(response, 200, getStore(slug));
    return;
  }
  sendJson(response, 200, {});
}

function getContentType(filePath) {
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".json")) return "application/json; charset=utf-8";
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  return "application/octet-stream";
}

async function handleSiteRequest(request, response) {
  const url = new URL(request.url, siteOrigin);
  if (url.pathname === "/__pwa/store/" || url.pathname === "/__pwa/family/") {
    const family = url.pathname.includes("/family/");
    const basePath = url.pathname.replace(/\/$/, "");
    const context = {
      storeId: family ? familyStoreId : storeId,
      slug: family ? "family-pwa" : "pwa-store",
      basePath
    };
    response.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Type": "text/html; charset=utf-8"
    });
    response.end(`<!doctype html>
      <html lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <link rel="stylesheet" href="/assets/store-pwa.css"></head>
      <body><div id="root"></div><script>window.__SOUQAK_STORE_PWA_APP__=${JSON.stringify(context)};</script>
      <script type="module" src="/assets/store-pwa-entry.js"></script></body></html>`);
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400);
    response.end();
    return;
  }
  const requestedFile = path.resolve(distDirectory, `.${pathname}`);
  const resolvedRoot = path.resolve(distDirectory);
  let filePath = requestedFile.startsWith(`${resolvedRoot}${path.sep}`)
    ? requestedFile
    : path.join(resolvedRoot, "index.html");
  try {
    if (!fs.statSync(filePath).isFile()) filePath = path.join(resolvedRoot, "index.html");
  } catch {
    filePath = path.join(resolvedRoot, "index.html");
  }
  response.writeHead(200, {
    "Cache-Control": "no-store",
    "Content-Type": getContentType(filePath)
  });
  fs.createReadStream(filePath).pipe(response);
}

async function openPage(pathname, { authenticated = false } = {}) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  await context.route("**/*", async (route) => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.hostname === "127.0.0.1") {
      await route.continue();
    } else {
      externalRequests.push(requestUrl.hostname);
      await route.abort();
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const runtimeErrors = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") runtimeErrors.push(message.text());
  });
  await page.addInitScript(() => {
    sessionStorage.setItem("souqak_app_opening_seen", "1");
    localStorage.setItem("cookieConsent", "accepted");
    localStorage.setItem("onboarding_seen", "true");
  });
  if (authenticated) {
    await page.addInitScript(({ token, user }) => {
      localStorage.setItem("token", token);
      localStorage.setItem("user", JSON.stringify(user));
    }, {
      token: localToken,
      user: { _id: userId, id: userId, role: "seller" }
    });
  }
  await page.goto(`${siteOrigin}${pathname}`, { waitUntil: "domcontentloaded" });
  return { context, page, runtimeErrors };
}

function assertNoStorefrontRuntimeFailure(runtimeErrors) {
  const failures = runtimeErrors.filter((message) =>
    /ReferenceError|TypeError|Error:|Route.*Rendering failed|Uncaught|React has detected|rendering failed/i.test(message)
  );
  assert.deepEqual(failures, []);
}

before(async () => {
  if (!process.env.SOUQAK_E2E_DIST) {
    throw new Error("Set SOUQAK_E2E_DIST to the isolated production build output.");
  }
  if (!fs.existsSync(path.join(distDirectory, "index.html"))
      || !fs.existsSync(path.join(distDirectory, "assets", "store-pwa-entry.js"))) {
    throw new Error("The production build output must include index.html and store-pwa-entry.js.");
  }
  apiServer = http.createServer((request, response) => {
    handleApiRequest(request, response).catch((error) => {
      sendJson(response, 500, { error: error.message });
    });
  });
  siteServer = http.createServer((request, response) => {
    handleSiteRequest(request, response).catch((error) => {
      response.writeHead(500);
      response.end(error.message);
    });
  });
  await Promise.all([
    new Promise((resolve) => apiServer.listen(apiPort, "127.0.0.1", resolve)),
    new Promise((resolve) => siteServer.listen(sitePort, "127.0.0.1", resolve))
  ]);
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
      : {})
  });
});

after(async () => {
  if (browser) await browser.close();
  await Promise.all([apiServer, siteServer].filter(Boolean).map((server) =>
    new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  ));
});

test("production Storefront works in main and standalone store/family PWA routes", async (t) => {
  const pages = [];
  async function visit(pathname, options) {
    const opened = await openPage(pathname, options);
    pages.push(opened);
    return opened;
  }
  t.after(async () => {
    await Promise.all(pages.map(({ context }) => context.close()));
  });

  await t.test("main store renders products, canonical, robots, and JSON-LD", async () => {
    const { page, runtimeErrors } = await visit("/store/fkhr-alaasma");
    await page.getByRole("heading", { name: "Test Store" }).waitFor();
    await page.getByRole("heading", { name: "Regression Product" }).first().waitFor();
    await page.waitForFunction(() => Array.from(
      document.querySelectorAll('link[rel="canonical"]')
    ).some((node) => node.getAttribute("href") === "https://souqak-yem.com/store/fkhr-alaasma"));
    const canonical = await page.locator('link[rel="canonical"]').evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("href"))
    );
    const robots = await page.locator('meta[name="robots"]').evaluateAll((nodes) =>
      nodes.map((node) => node.content)
    );
    const jsonLdText = await page.locator('script[type="application/ld+json"]').last().textContent();
    assert.ok(canonical.includes("https://souqak-yem.com/store/fkhr-alaasma"));
    assert.ok(robots.some((value) => value.startsWith("index,follow")));
    assert.match(jsonLdText, /Test Store/);
    assertNoStorefrontRuntimeFailure(runtimeErrors);
  });

  await t.test("standalone Store PWA entry renders and stays noindex", async () => {
    const { page, runtimeErrors } = await visit("/__pwa/store/");
    await page.getByRole("heading", { name: "Test Store" }).waitFor();
    const canonical = await page.locator('link[rel="canonical"]').evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("href"))
    );
    const robots = await page.locator('meta[name="robots"]').evaluateAll((nodes) =>
      nodes.map((node) => node.content)
    );
    assert.ok(canonical.includes("https://souqak-yem.com/store/pwa-store"));
    assert.ok(robots.includes("noindex,nofollow"));
    assertNoStorefrontRuntimeFailure(runtimeErrors);
  });

  await t.test("family-production public page renders its family presentation", async () => {
    const { page, runtimeErrors } = await visit("/store/family-example");
    await page.locator("h1").getByText("Family Kitchen").waitFor();
    await page.getByText("مشروع نشط").waitFor();
    await page.waitForFunction(() => Array.from(
      document.querySelectorAll('link[rel="canonical"]')
    ).some((node) => node.getAttribute("href") === "https://souqak-yem.com/store/family-example"));
    const robots = await page.locator('meta[name="robots"]').evaluateAll((nodes) =>
      nodes.map((node) => node.content)
    );
    const jsonLdText = await page.locator('script[type="application/ld+json"]').last().textContent();
    assert.ok(robots.some((value) => value.startsWith("index,follow")));
    assert.match(jsonLdText, /Family Kitchen/);
    assertNoStorefrontRuntimeFailure(runtimeErrors);
  });

  await t.test("standalone family PWA entry renders", async () => {
    const { page, runtimeErrors } = await visit("/__pwa/family/");
    await page.locator("h1").getByText("Family Kitchen").waitFor();
    const canonical = await page.locator('link[rel="canonical"]').evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("href"))
    );
    const robots = await page.locator('meta[name="robots"]').evaluateAll((nodes) =>
      nodes.map((node) => node.content)
    );
    assert.ok(canonical.includes("https://souqak-yem.com/store/family-pwa"));
    assert.ok(robots.includes("noindex,nofollow"));
    assertNoStorefrontRuntimeFailure(runtimeErrors);
  });

  await t.test("loading data shows the loading state and then renders", async () => {
    const { page, runtimeErrors } = await visit("/store/loading-store");
    await page.locator('main[aria-busy="true"]').waitFor();
    await page.getByRole("heading", { name: "Test Store" }).waitFor();
    assertNoStorefrontRuntimeFailure(runtimeErrors);
  });

  await t.test("empty store renders the empty catalog state", async () => {
    const { page, runtimeErrors } = await visit("/store/empty-store");
    await page.getByRole("heading", { name: "Test Store" }).waitFor();
    await page.getByText(/لا توجد.*منتجات/).waitFor();
    assertNoStorefrontRuntimeFailure(runtimeErrors);
  });

  await t.test("unavailable store renders its not-found state without a route crash", async () => {
    const { page, runtimeErrors } = await visit("/store/missing-store");
    await page.getByRole("heading", { name: "تعذر فتح المتجر" }).waitFor();
    assertNoStorefrontRuntimeFailure(runtimeErrors);
  });

  await t.test("guest session renders the public store", async () => {
    const { page, runtimeErrors } = await visit("/store/fkhr-alaasma");
    await page.getByRole("heading", { name: "Test Store" }).waitFor();
    assert.equal(
      apiRequests.some(({ path: requestPath }) => requestPath === "/api/auth/me"),
      false
    );
    assertNoStorefrontRuntimeFailure(runtimeErrors);
  });

  await t.test("local authenticated session resolves owner controls and cart flow", async () => {
    const { page, runtimeErrors } = await visit("/store/fkhr-alaasma", { authenticated: true });
    await page.getByRole("heading", { name: "Test Store" }).waitFor();
    await page.getByRole("link", { name: "إدارة متجري" }).waitFor();
    await page.getByRole("button", { name: "أضف للسلة" }).first().click();
    await page.getByText("تمت إضافة المنتج إلى السلة.").waitFor();
    const cartResponse = page.waitForResponse((response) =>
      response.url().includes("/api/store-commerce/cart")
      && response.request().method() === "GET"
    );
    await page.getByRole("button", { name: /فتح سلة المتجر/ }).click();
    await page.waitForURL("**/cart", { timeout: 5000 });
    await cartResponse;
    await page.getByRole("heading", { name: "سلة المتجر" }).waitFor();
    assert.ok(apiRequests.some(({ method, path: requestPath }) =>
      method === "POST" && requestPath === "/api/store-commerce/cart/items"
    ));
    assert.ok(apiRequests.some(({ path: requestPath, status }) =>
      requestPath === "/api/auth/me" && status === 200
    ));
    assertNoStorefrontRuntimeFailure(runtimeErrors);
  });

  await t.test("store template renders without changing product navigation", async () => {
    const { page, runtimeErrors } = await visit("/store/furniture-template");
    await page.getByRole("heading", { name: "Test Store" }).waitFor();
    await page.getByText("اختَر ما يناسب منزلك").waitFor();
    await page.getByRole("link", { name: "عرض Regression Product" }).waitFor();
    assertNoStorefrontRuntimeFailure(runtimeErrors);
  });

  await t.test("all test API traffic stayed local and no production API was contacted", async () => {
    assert.ok(apiRequests.length > 0);
    assert.ok(apiRequests.every(({ host }) => host === `127.0.0.1:${apiPort}`));
    assert.deepEqual(externalRequests.filter((host) => /souqak-yem\.com$/i.test(host)), []);
  });
});

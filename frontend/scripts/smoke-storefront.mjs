import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { createServer as reservePort } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import viteConfig from "../vite.config.js";
import { startStudioServer } from "../../backend/testSupport/studioServer.js";
import { STORE_DESIGN_TEMPLATES } from "../src/utils/storeDesign.js";

const frontend = fileURLToPath(new URL("../", import.meta.url));
process.chdir(frontend);
const out = process.env.SOUQAK_RELEASE_EVIDENCE_DIR || path.join(frontend, "..", "backups", "souqak-storefront-evidence");
await fs.mkdir(out, { recursive: true });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const allocate = async () => {
  const server = reservePort();
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
};
const fixture = await startStudioServer(process.env.SOUQAK_DESIGN_LOCAL_MONGOD, { storefront: true });
const origin = fixture.origin;
const production = path.join(path.dirname(fixture.uploadFixture), "production");
const browserBinary = process.env.SOUQAK_STUDIO_BROWSER || "C:/Program Files/Google/Chrome/Application/chrome.exe";
let chrome, socket;
const watchdog = setTimeout(() => { chrome?.kill(); process.exitCode = 1; void fixture.close(); }, 250000);

async function ownerRequest(key, operation, method = "GET", body) {
  const response = await fetch(`${origin}/api/store-designs/${fixture.ids[key]}/${operation}`, {
    method, headers: { authorization: `Bearer ${fixture.users.seller.token}`, cookie: "csrfToken=local-browser-test",
      "x-csrf-token": "local-browser-test", "content-type": "application/json", "Idempotency-Key": randomUUID() },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();
  assert.ok(response.ok, JSON.stringify(data));
  return data;
}

try {
  const result = await build({ ...viteConfig, root: frontend, envFile: false, configFile: false, logLevel: "warn",
    define: { ...viteConfig.define, "import.meta.env.VITE_API_URL": JSON.stringify(origin + "/api"),
      "import.meta.env.VITE_UPLOADS_URL": JSON.stringify(origin + "/uploads"),
      "import.meta.env.VITE_STORE_PWA_ORIGIN": JSON.stringify(origin), "import.meta.env.PUBLIC_SITE_URL": JSON.stringify("https://souqak.invalid") },
    build: { ...viteConfig.build, outDir: production, emptyOutDir: false, reportCompressedSize: false }
  });
  process.env.NODE_ENV = "test";
  await fixture.mountSite(production);
  const chunks = new Map(result.output.filter(file => file.type === "chunk").map(file => [file.fileName, file]));
  const bundle = (...files) => {
    const loaded = new Set();
    function visit(file) {
      if (!chunks.has(file) || loaded.has(file)) return;
      loaded.add(file);
      chunks.get(file).imports.forEach(visit);
    }
    files.forEach(visit);
    const items = [...loaded].map(file => chunks.get(file));
    assert.ok(items.every(item => item.moduleIds.every(id => !/\/studio\/|SouqakStudio|hello-pangea/.test(id))));
    return { bytes: items.reduce((sum, item) => sum + Buffer.byteLength(item.code), 0),
      gzip: items.reduce((sum, item) => sum + gzipSync(item.code).length, 0), chunks: [...loaded] };
  };
  const files = [...chunks.values()];
  const pwa = bundle("assets/store-pwa-entry.js");
  assert.ok(pwa.chunks.every(name => !/MarketRoutes|MainLayout|AdminLayout/.test(name)));
  const marketEntry = files.find(file => file.isEntry && file.name === "index");
  const storefrontEntry = files.find(file => file.facadeModuleId?.endsWith("/pages/Storefront.jsx"));
  assert.ok(marketEntry && storefrontEntry);
  const web = bundle(marketEntry.fileName, storefrontEntry.fileName);
  const css = await fs.readFile(path.join(production, "assets", "store-pwa.css"));
  assert.ok(!css.toString().includes(".studio-workspace"));
  const oldPath = process.env.SOUQAK_PRIOR_BUNDLE;
  async function previousAssets() {
    const directory = path.dirname(oldPath);
    const names = await fs.readdir(directory);
    const storefront = names.find(name => /^Storefront-.+\.js$/.test(name));
    const market = names.find(name => /^index-.+\.js$/.test(name));
    const closure = async (...entries) => {
      const loaded = new Map();
      async function visit(name) {
        if (loaded.has(name)) return;
        const content = await fs.readFile(path.join(directory, name));
        loaded.set(name, content);
        for (const match of content.toString().matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)) {
          await visit(match[1]);
        }
      }
      for (const entry of entries) await visit(entry);
      return { bytes: [...loaded.values()].reduce((sum, content) => sum + content.length, 0),
        gzip: [...loaded.values()].reduce((sum, content) => sum + gzipSync(content).length, 0), chunks: [...loaded.keys()] };
    };
    const oldCss = await fs.readFile(path.join(directory, "store-pwa.css"));
    return { web: await closure(market, storefront), pwa: await closure(path.basename(oldPath), storefront),
      css: { bytes: oldCss.length, gzip: gzipSync(oldCss).length } };
  }
  const bundles = { web, pwa, css: { bytes: css.length, gzip: gzipSync(css).length },
    previous: oldPath ? await previousAssets() : null };
  const debuggingPort = await allocate();
  const debugOrigin = `http://127.0.0.1:${debuggingPort}`;
  chrome = spawn(browserBinary, ["--headless=new", "--disable-gpu", "--disable-background-networking",
    "--disable-component-update", "--no-first-run", "--no-default-browser-check",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    "--proxy-server=http://127.0.0.1:9", "--proxy-bypass-list=127.0.0.1",
    `--user-data-dir=${path.join(path.dirname(fixture.uploadFixture), "chrome")}`,
    "--remote-debugging-address=127.0.0.1", `--remote-debugging-port=${debuggingPort}`, "about:blank"
  ], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  const launchLog = [];
  chrome.on("error", error => launchLog.push(String(error)));
  chrome.stderr.on("data", data => launchLog.push(String(data).slice(0, 250)));
  let targets;
  for (let i = 0; i < 40 && !targets; i++) {
    try { targets = await (await fetch(debugOrigin + "/json/list", { signal: AbortSignal.timeout(400) })).json(); }
    catch { if (chrome.exitCode !== null) break; await pause(180); }
  }
  assert.ok(targets, launchLog.slice(-5).join("\n"));
  socket = new WebSocket(targets.find(item => item.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;

  const calls = new Map();
  const errors = [];
  const commands = (method, params = {}) => new Promise((resolve, reject) => {
    const key = ++id;
    const timer = setTimeout(() => { calls.delete(key); reject(new Error(`CDP timeout: ${method}`)); }, 25000);
    calls.set(key, { resolve, reject, timer });
    socket.send(JSON.stringify({ id: key, method, params }));
  });
  socket.onmessage = event => {
    const msg = JSON.parse(event.data);
    if (calls.has(msg.id)) {
      const call = calls.get(msg.id);
      calls.delete(msg.id);
      clearTimeout(call.timer);
      if (msg.error) call.reject(new Error(msg.error.message)); else call.resolve(msg.result);
    }
    if (msg.method === "Fetch.requestPaused") {
      const { request, requestId } = msg.params;
      const allow = request.url.startsWith(origin + "/") || request.url.startsWith("blob:" + origin);
      commands(allow ? "Fetch.continueRequest" : "Fetch.failRequest", allow ? { requestId } : { requestId, errorReason: "BlockedByClient" }).catch(() => {});
    }
    if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
  };
  const ev = async expression => {
    const result = await commands("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const until = async (expression, label) => {
    for (let i = 0; i < 100; i++) {
      try { if (await ev(`Promise.resolve(${expression}).then(Boolean)`)) return; }
      catch (error) { if (!/context|navigat|Runtime.evaluate/i.test(error.message)) throw error; }
      await pause(100);
    }
    const body = await ev("document.body.innerText.slice(0,500)");
    throw new Error(`${label}: ${body}\n${errors.slice(-3).join("\n")}`);
  };

  const click = (selector) => ev(`void document.querySelector(${JSON.stringify(selector)}).click()`);
  async function tap(selector) {
    const target = await ev(`(() => {
      const element=document.querySelector(${JSON.stringify(selector)});
      element.scrollIntoView({block:"center"});
      const box=element.getBoundingClientRect();
      const x=box.left+box.width/2,y=box.top+box.height/2;
      return {x,y,visible:element.contains(document.elementFromPoint(x,y))};
    })()`);
    assert.equal(target.visible, true, selector);
    await commands("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: target.x, y: target.y }] });
    await commands("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  const dimensions = [];
  const screenshots = [];
  async function width(value) {
    await commands("Emulation.setDeviceMetricsOverride", { width: value, height: value < 700 ? 860 : 1024,
      deviceScaleFactor: 1, mobile: value < 700 });
    await commands("Emulation.setTouchEmulationEnabled", { enabled: value < 700 });
  }
  async function capture(name) {
    await ev("Promise.all([...document.images].filter(i=>i.getBoundingClientRect().top<innerHeight&&i.currentSrc).map(i=>i.decode().catch(()=>{})))");
    const { data } = await commands("Page.captureScreenshot", { format: "png" });
    await fs.writeFile(path.join(out, name + ".png"), Buffer.from(data, "base64"));
    screenshots.push(name + ".png");
  }
  async function navigate(route, selector = ".shop-surface") {
    const query = JSON.stringify(selector);
    const { loaderId } = await commands("Page.navigate", { url: origin + route });
    assert.ok(loaderId, "Expected new document");
    await until(`location.pathname === ${JSON.stringify(route.split("?")[0])} && document.querySelector(${query})`, route);
  }
  async function inspect(template, size, route = "/store/studio-shop") {
    await width(size);
    await navigate(route);
    const result = await ev(`(() => {
      const shop=document.querySelector('.shop-surface'), header=shop.querySelector('.shop-header');
      return { layout:shop.dataset.shopLayout, dir: getComputedStyle(shop).direction,
        width:innerWidth, scroll:document.documentElement.scrollWidth, header:header.clientHeight,
        controls:[...header.querySelectorAll('a')].map(a=>[a.clientWidth, a.clientHeight]),
        cards:shop.querySelectorAll('.shop-catalog .shop-product').length, marketNav:!!document.querySelector('.app-bottom-nav'),
        loadedStudio:performance.getEntriesByType('resource').some(p=>/SouqakStudio|hello-pangea/.test(p.name)) };
    })()`);
    assert.equal(result.layout, template);
    assert.equal(result.width, size);
    assert.ok(result.scroll <= size, `${template} @ ${size} overflow: ${result.scroll}`);
    assert.equal(result.dir, "rtl");
    assert.equal(result.marketNav, false);
    assert.equal(result.loadedStudio, false);
    assert.ok(result.controls.every(([w, h]) => w >= 44 && h >= 44));
    dimensions.push({ route, ...result });
    return result;
  }
  async function publish(key, templateId) {
    const state = await ownerRequest(key, "draft");
    const theme = STORE_DESIGN_TEMPLATES[templateId];
    const source = state.draft.sections.find(section => section.type === "banner" || section.type === "slideshow");
    const hero = source.type === "banner" ? source.props : source.props.slides[0];
    const banner = { ...hero, buttonLabel: "تسوّق المجموعة", buttonTarget: "products" };
    const sections = [
      templateId === "pulse" ? { id: "hero", type: "slideshow", enabled: true, props: { autoplay: true, intervalMs: 5000,
        slides: [banner, { title: "تشكيلة المنسوجات", text: "درجات طبيعية للبيت.", buttonLabel: "تصفّح المنتجات", buttonTarget: "products" }] } }
        : { id: "hero", type: "banner", enabled: true, props: banner },
      { id: "browse-categories", type: "categories", enabled: true, props: { title: "تسوّق حسب الفئة", items: [{ categoryId: String(fixture.ids.category), image: hero.image, alt: "مستلزمات المنزل" }] } },
      { id: "products", type: "catalog", enabled: true, props: {} },
      { id: "about-collection", type: "text", enabled: true, props: { title: "عن المجموعة", text: "ألوان طبيعية وقطع مختارة بلمسة يمنية." } }
    ];
    if (templateId === "hearth") sections.splice(1, 0, sections.pop());
    const saved = await ownerRequest(key, "draft", "PUT", { expectedRevision: state.draftRevision,
      design: { schemaVersion: 1, templateId, theme: { primaryColor: theme.primaryColor, secondaryColor: theme.secondaryColor, pageBackgroundColor: theme.pageBackgroundColor }, sections } });
    await ownerRequest(key, "publish", "POST", { expectedRevision: saved.draftRevision });
  }

  await commands("Page.enable");
  await commands("Runtime.enable");
  await commands("Network.enable");
  await commands("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await commands("Page.addScriptToEvaluateOnNewDocument", { source: `if (top===self && location.origin===${JSON.stringify(origin)}) {
    const account=new URLSearchParams(location.search).get("account");
    const users=${JSON.stringify({ seller: fixture.users.seller, buyer: fixture.buyer })};
    if (users[account]) { localStorage.setItem("token",users[account].token); localStorage.setItem("user",JSON.stringify(users[account].user)); }
    else { localStorage.removeItem("token"); localStorage.removeItem("user"); }
    localStorage.setItem("onboarding_seen","true");localStorage.setItem("cookieConsent","accepted");
    sessionStorage.setItem("souqak_app_opening_seen","1");sessionStorage.setItem("souqak_guest_prompt_dismissed","1");
    window.shopLcp=0;
    try { new PerformanceObserver(list=>{ for (const entry of list.getEntries()) window.shopLcp=entry.startTime; }).observe({type:"largest-contentful-paint",buffered:true}); } catch {}
  }` });

  async function measure(pwaPath) {
    const timings = {};
    await commands("Network.setBypassServiceWorker", { bypass: true });
    await commands("Network.setCacheDisabled", { cacheDisabled: true });
    await commands("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 75000, connectionType: "cellular3g" });
    await commands("Emulation.setCPUThrottlingRate", { rate: 4 });
    for (const [kind, route] of Object.entries({ web: "/store/studio-shop", pwa: pwaPath })) {
      await navigate(route);
      await until("window.shopLcp > 0", "Largest contentful paint");
      await pause(1800);
      timings[kind] = await ev(`(() => {
        const timing=performance.getEntriesByType("navigation")[0];
        const resources=performance.getEntriesByType("resource").filter(e=>e.name.startsWith(location.origin));
        return { fcp:Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime||0),
          lcp:Math.round(window.shopLcp), loaded:Math.round(timing.loadEventEnd),
          critical:resources.filter(e=>e.name.includes("/api/stores/") || e.name.includes(".webp")).map(e=>({path:new URL(e.name).pathname,start:Math.round(e.startTime),end:Math.round(e.responseEnd)})),
          jsTransfer:resources.filter(e=>new URL(e.name).pathname.endsWith(".js")).reduce((n,e)=>n+e.transferSize,0) };
      })()`);
    }
    await commands("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await commands("Emulation.setCPUThrottlingRate", { rate: 1 });
    return timings;
  }

  if (process.argv.includes("--measure-only")) {
    await publish("shop", "hearth");
    await commands("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    const route = `/store/${fixture.ids.shop}/`;
    const samples = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      samples.push(await measure(route));
    }
    await fs.writeFile(path.join(out, "results.json"), JSON.stringify({ bundles, samples }, null, 2));
    console.log("STOREFRONT_PERFORMANCE_OK", samples.length);
  } else {
  await inspect("market", 320);
  assert.ok(await ev("document.querySelector('[data-store-template^=legacy]') !== null"));
  await capture("legacy-320");
  for (const name of Object.keys(STORE_DESIGN_TEMPLATES)) {
    await publish("shop", name);
    for (const size of [320, 360, 390, 430, 768, 1366]) {
      const view = await inspect(name, size);
      assert.equal(view.cards, 3);
      if ([390, 1366].includes(size)) await capture(`${name}-${size}`);
      if (size === 390) {
        await ev("document.querySelector('#products').scrollIntoView()");
        assert.ok(await ev("Math.abs(document.querySelector('.shop-header').getBoundingClientRect().top) < 2"), "Sticky catalog header");
        await capture(`${name}-catalog-390`);
      }
    }
  }

  await commands("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await publish("shop", "pulse");
  await inspect("pulse", 390);
  await until("document.querySelector('.shop-slide-controls').querySelectorAll('button').length===2", "Reduced-motion controls");
  await pause(5300);
  assert.equal(await ev("document.querySelector('.shop-slide-controls span').textContent"), "1 / 2");
  await click(".shop-slide-controls button:last-child");
  await until("document.querySelector('.shop-banner h2').textContent==='تشكيلة المنسوجات'", "Manual slideshow");
  await commands("Emulation.setEmulatedMedia", { features: [] });
  await publish("shop", "hearth");
  await publish("family", "hearth");
  await inspect("hearth", 360, "/store/studio-family");
  assert.ok(await ev("!document.querySelector('.shop-offers')"));
  await capture("family-360");
  await inspect("market", 320, "/store/studio-empty");
  assert.ok(await ev("document.querySelector('.shop-empty') && !document.querySelector('.shop-cover,.shop-banner,.shop-bag')"));
  await capture("empty-320");

  await width(390);
  await navigate("/store/studio-shop?account=buyer");
  const surface = "document.querySelector('.shop-surface')";
  await ev(`void (window.previousSurface=${surface})`);
  await ev(`(() => {
    const search=document.querySelector('#store-product-search');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(search,'نسيج');
    search.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await until("document.querySelectorAll('.shop-catalog .shop-product').length === 1 && document.querySelector('.shop-product-title').textContent.includes('نسيج')", "Live search");
  await ev(`(() => {
    const search=document.querySelector('#store-product-search');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(search,'');
    search.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await until("document.querySelectorAll('.shop-catalog .shop-product').length === 3", "Search reset");
  await ev(`void [...document.querySelectorAll('.shop-category-artwork button')].find(e=>e.textContent.includes('المنسوجات')).click()`);
  await until("document.querySelectorAll('.shop-catalog .shop-product').length === 1 && document.querySelector('.shop-product-title').textContent.includes('نسيج')", "Illustrated category filter");
  assert.ok(await ev(`previousSurface===${surface}`));
  await click(".shop-category-tabs button");
  await until("document.querySelectorAll('.shop-catalog .shop-product').length === 3", "Category reset");
  await click(".shop-offers");
  await until("document.querySelectorAll('.shop-catalog .shop-product').length === 1 && document.querySelector('.shop-original')", "Discount price");
  assert.equal(await ev("document.querySelector('a[href^=tel]').getAttribute('href')"), "tel:+967712345678");
  assert.ok(await ev("Boolean(document.querySelector('a[href=\"https://wa.me/967712345678\"]'))"));
  await tap(".shop-add");
  await until("document.querySelector('.shop-bag span')?.innerText==='1'", "Add to cart");
  await click(".shop-bag");
  await until("location.pathname==='/cart' && document.querySelector('main h1')?.textContent==='سلة المتجر' && document.body.innerText.includes('إناء خزفي')", "Cart navigation");
  assert.equal(await ev("document.documentElement.scrollWidth"), 390);
  await capture("cart-390");
  await ev(`void [...document.querySelectorAll('button')].find(e=>e.innerText==='إرسال الطلب').click()`);
  await until("document.body.innerText.includes('تم إرسال طلبك بنجاح')", "MongoDB checkout");
  await capture("checkout-390");

  const liveStyling = `doc => {const shop=doc.querySelector('.shop-surface'), banner=shop.querySelector('.shop-banner'), text=shop.querySelector('.shop-banner h2');
    return [shop.dataset.shopLayout,banner.style.cssText,text.textContent,doc.defaultView.getComputedStyle(shop).backgroundColor,
      doc.defaultView.getComputedStyle(banner).borderRadius,doc.defaultView.getComputedStyle(shop.querySelector('.shop-products')).gridTemplateColumns.split(' ').length];}`;
  await navigate("/store/studio-shop");
  const publicStyles = await ev(`(${liveStyling})(document)`);
  await navigate("/my-store/studio?account=seller", ".studio-workspace");
  await until("document.querySelector('iframe')?.contentDocument.querySelector('.shop-product')", "Real Studio preview");
  assert.deepEqual(await ev(`(${liveStyling})(document.querySelector('iframe').contentDocument)`), publicStyles);
  await capture("preview-390");

  const pwaPath = `/store/${fixture.ids.shop}/`;
  await inspect("hearth", 390, pwaPath);
  assert.equal(await ev("document.querySelector('.shop-bag').getAttribute('href')"), pwaPath + "cart");
  assert.ok(await ev("window.__SOUQAK_STORE_PWA_APP__ && document.querySelector('link[rel=manifest]').href.endsWith('manifest.webmanifest')"));
  assert.equal((await fetch(origin + pwaPath + "manifest.webmanifest")).status, 200);
  assert.equal((await fetch(`${origin}/store/${fixture.ids.basic}/`)).status, 404);
  await capture("pwa-390");
  await click(".shop-bag");
  await until(`location.pathname==="${pwaPath}login" && document.querySelector('form')`, "PWA account fallback");
  assert.ok(await ev("document.querySelector('meta[name=robots]').content.includes('noindex')"));
  await until("navigator.serviceWorker.getRegistration().then(reg=>Boolean(reg?.active))", "Active service worker in PWA");
  const pwaStorage = `souqak:store-pwa:${fixture.ids.shop}:`;
  await ev(`(() => { const p=${JSON.stringify(pwaStorage)}, buyer=${JSON.stringify(fixture.buyer)};
    localStorage.setItem(p+"token",buyer.token); localStorage.setItem(p+"user",JSON.stringify(buyer.user)); })()`);
  await navigate(pwaPath);
  await until("document.querySelector('.shop-add:enabled')", "PWA cart action ready");
  await tap(".shop-add");
  await until("document.querySelector('.shop-bag span')?.textContent==='1'", "Authenticated PWA add");
  await click(".shop-bag");
  await until(`location.pathname==="${pwaPath}cart" && document.querySelector('main h1')?.textContent==='سلة المتجر'`, "Authenticated PWA cart");
  const backFromCart = new URL(await ev("[...document.querySelectorAll('main a')].find(a=>a.textContent==='متابعة التسوق').href"));
  assert.equal(backFromCart.pathname.replace(/\/$/, ""), pwaPath.slice(0, -1));
  assert.equal(backFromCart.hash, "#products");
  await capture("pwa-cart-390");
  await ev(`void [...document.querySelectorAll('button')].find(e=>e.innerText==='إرسال الطلب').click()`);
  await until("document.body.innerText.includes('تم إرسال طلبك بنجاح')", "PWA checkout");
  await ev(`localStorage.removeItem(${JSON.stringify(pwaStorage + "token")});localStorage.removeItem(${JSON.stringify(pwaStorage + "user")})`);
  await inspect("hearth", 390, `/store/${fixture.ids.family}/`);

  const timings = await measure(pwaPath);
  await fixture.updateSubscription("shop", { planId: fixture.ids.basicPlan });
  await inspect("market", 320);
  assert.ok(await ev("document.querySelector('[data-store-template^=legacy]') && !document.querySelector('.shop-bag')"));
  assert.equal((await fetch(origin + pwaPath)).status, 404);
  await fixture.updateStore("shop", { status: "suspended" });
  await navigate("/store/studio-shop", "main section h1");
  assert.ok(await ev("document.querySelector('main h1').textContent.includes('تعذر فتح المتجر')"));

  assert.deepEqual(errors, []);
  await fs.writeFile(path.join(out, "results.json"), JSON.stringify({ dimensions, bundles, timings, screenshots,
    legacy: true, empty: true, longFields: true, search: true, category: true, discount: true, cart: true, checkout: true,
    contacts: true, preview: true, reducedMotion: true, pwaCheckout: true, pwa: true, family: true, planAndVisibility: true }, null, 2));
  console.log("STOREFRONT_SMOKE_OK", JSON.stringify({ bundles, timings, views: dimensions.length, screenshots: screenshots.length }));
  }
} finally {
  clearTimeout(watchdog);
  socket?.close();
  chrome?.kill();
  await fixture.close();
}

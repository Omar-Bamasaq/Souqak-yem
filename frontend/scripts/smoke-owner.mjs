import assert from "node:assert/strict";
import { spawn } from "node:child_process";

import fs from "node:fs/promises";
import { createServer as reservePort } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import viteConfig from "../vite.config.js";
import { startStudioServer } from "../../backend/testSupport/studioServer.js";


const frontend = fileURLToPath(new URL("../", import.meta.url));
process.chdir(frontend);
const out = process.env.SOUQAK_RELEASE_EVIDENCE_DIR || path.join(frontend, "..", "backups", "souqak-owner-evidence");
await fs.mkdir(out, { recursive: true });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const allocate = async () => {
  const server = reservePort();
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
};
const baseline = process.argv.includes("--baseline");
const measureOnly = process.argv.includes("--measure-only");
const fixture = await startStudioServer(process.env.SOUQAK_DESIGN_LOCAL_MONGOD, { storefront: true, owner: !baseline && !measureOnly });
const origin = fixture.origin;
const production = path.join(path.dirname(fixture.uploadFixture), "production");
const browserBinary = process.env.SOUQAK_STUDIO_BROWSER || "C:/Program Files/Google/Chrome/Application/chrome.exe";
let chrome, socket;
const watchdog = setTimeout(() => { chrome?.kill(); process.exitCode = 1; void fixture.close(); }, 250000);

function fixtureRequest(route, account = fixture.users.seller, body, method = body ? "POST" : "GET") {
  const headers = { authorization: `Bearer ${account.token}`, cookie: "csrfToken=local-owner-browser",
    "x-csrf-token": "local-owner-browser" };
  if (body && !(body instanceof FormData)) headers["content-type"] = "application/json";
  return fetch(origin + route, { method, headers, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined });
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
  assert.ok(!css.toString().includes(".owner-dashboard"));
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
  const network = new Map();
  let failProductsOnce = false;
  socket.onmessage = event => {
    const msg = JSON.parse(event.data);
    if (msg.method === "Network.requestWillBeSent") network.set(msg.params.requestId,{url:msg.params.request.url,type:msg.params.type});
    if (msg.method === "Network.loadingFinished" && network.has(msg.params.requestId)) network.get(msg.params.requestId).bytes=msg.params.encodedDataLength;
    if (calls.has(msg.id)) {
      const call = calls.get(msg.id);
      calls.delete(msg.id);
      clearTimeout(call.timer);
      if (msg.error) call.reject(new Error(msg.error.message)); else call.resolve(msg.result);
    }
    if (msg.method === "Fetch.requestPaused") {
      const { request, requestId } = msg.params;
      const fail = failProductsOnce && request.url.startsWith(origin + "/api/stores/owner/products");
      if (fail) failProductsOnce = false;
      const allow = !fail && (request.url.startsWith(origin + "/") || request.url.startsWith("blob:" + origin));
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
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      try { if (await ev(`Promise.resolve(${expression}).then(Boolean)`)) return; }
      catch (error) { if (!/context|navigat/i.test(error.message)) throw error; }
      await pause(100);
    }
    const body = await ev("document.body.innerText.slice(0,500)");
    throw new Error(`${label}: ${body}\n${errors.slice(-3).join("\n")}`);
  };

  await commands("Page.enable"); await commands("Runtime.enable"); await commands("Network.enable");
  await commands("Network.setCacheDisabled",{cacheDisabled:true});
  await commands("Network.setBypassServiceWorker",{bypass:true});
  await commands("Fetch.enable",{patterns:[{urlPattern:"*"}]});
  const accounts={ seller:fixture.users.seller, limited:fixture.users.limited, buyer:fixture.buyer };
  await commands("Page.addScriptToEvaluateOnNewDocument",{source:`if(top===self&&location.origin===${JSON.stringify(origin)}) {
    const options=${JSON.stringify(accounts)};
    const account=options[new URLSearchParams(location.search).get("account")]||options.seller;
    localStorage.setItem("token",account.token); localStorage.setItem("user",JSON.stringify(account.user));
    localStorage.setItem("onboarding_seen","true"); localStorage.setItem("cookieConsent","accepted");
    sessionStorage.setItem("souqak_app_opening_seen","1"); sessionStorage.setItem("souqak_guest_prompt_dismissed","1");
  }`});
  await commands("Emulation.setDeviceMetricsOverride",{width:390,height:860,deviceScaleFactor:1,mobile:true});
  await commands("Page.navigate",{url:origin+"/my-store"});

  await until(baseline ? "document.querySelector('#products') && document.body.innerText.includes('سدر للبيت')" : "document.querySelector('.owner-dashboard') && document.querySelector('[data-overview-ready]')", "Dashboard");
  await pause(1300);
  const requests=[...network.values()].filter(row=>row.url.startsWith(origin));
  if (!baseline) {
    const scripts = requests.filter(row => row.type === "Script").map(row => chunks.get(new URL(row.url).pathname.slice(1))).filter(Boolean);
    assert.ok(scripts.every(chunk => chunk.moduleIds.every(id => !/\/studio\/|\/recharts\/|hello-pangea/.test(id))));
  }
  const measured={http:requests.length,api:requests.filter(row=>row.url.includes("/api/")).map(row=>new URL(row.url).pathname),
    js:requests.filter(row=>row.type==="Script").reduce((sum,row)=>sum+(row.bytes||0),0),
    bytes:requests.reduce((sum,row)=>sum+(row.bytes||0),0)};
  await fs.writeFile(path.join(out,baseline?"baseline.json":measureOnly?"owner-network.json":"integration-network.json"),JSON.stringify(measured,null,2));
  const shot=await commands("Page.captureScreenshot",{format:"png"});
  await fs.writeFile(path.join(out,baseline?"baseline-390.png":measureOnly?"measurement-390.png":"home-390.png"),Buffer.from(shot.data,"base64"));
  console.log(JSON.stringify(measured));
  if (!baseline && !measureOnly) {
    const shapes = [];
    const pictures = [];
    const publicRoute = "/store/studio-shop";
    const orderPath = "/my-store/orders";
    async function width(size) {
      const mobile = size <= 430;
      await commands("Emulation.setDeviceMetricsOverride", { width: size, height: mobile ? 850 : 1000, mobile, deviceScaleFactor: 1 });
      await commands("Emulation.setTouchEmulationEnabled", { enabled: mobile });
    }
    async function go(route, condition) {
      if (await ev("location.pathname + location.search") !== route) {
        await commands("Page.navigate", { url: origin + route });
      }
      await until(`location.pathname===${JSON.stringify(route.split("?")[0])} && (${condition})`, route);
    }
    async function picture(name) {
      await ev("Promise.race([Promise.all([...document.images].filter(i=>i.currentSrc&&i.getBoundingClientRect().top<innerHeight).map(i=>i.decode().catch(()=>{}))), new Promise(resolve=>setTimeout(resolve,1500))])");
      const frame = await commands("Page.captureScreenshot", { format: "png" });
      await fs.writeFile(path.join(out, name + ".png"), Buffer.from(frame.data, "base64"));
      pictures.push(name);
    }
    async function inspect(route, size, condition) {
      await width(size);
      await go(route, condition);
      const view = await ev(`(() => {const nav=document.querySelector('.owner-nav'), main=document.querySelector('.owner-main'), rect=nav.getBoundingClientRect();
        return { width:innerWidth, scroll:document.documentElement.scrollWidth, nav:getComputedStyle(nav).position,
          height:innerHeight, navBottom:rect.bottom, mainWidth:main.scrollWidth, mainClient:main.clientWidth,
          rtl:getComputedStyle(main).direction, minNav:Math.min(...[...nav.querySelectorAll('a')].map(a=>a.clientHeight)) }; })()`);
      assert.ok(view.scroll <= size && view.mainWidth <= view.mainClient, JSON.stringify({ route, ...view }));
      assert.equal(view.rtl, "rtl");
      assert.ok(view.minNav >= 44);
      if (size <= 430) {
        assert.equal(view.nav,"fixed");
        assert.ok(Math.abs(view.height-view.navBottom) < 2);
      } else assert.equal(view.nav,"static");
      shapes.push({ route, ...view });
    }
    const button = (label, scope = "document") => `[...${scope}.querySelectorAll('button')].find(b=>!b.disabled&&b.textContent.trim()===${JSON.stringify(label)})`;
    async function press(label, scope) {
      const expression = button(label, scope);
      await until(expression, label);
      await ev(`void ${expression}.click()`);
    }
    async function field(selector, value) {
      await ev(`(() => {const element=document.querySelector(${JSON.stringify(selector)});
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(element,${JSON.stringify(value)});
        element.dispatchEvent(new Event("input",{bubbles:true}));})()`);
    }
    const activeSeller = accounts.seller;

    const summary = await (await fixtureRequest("/api/stores/me?view=summary")).json();
    assert.ok(summary.capabilities.orders);
    assert.ok(!Object.hasOwn(summary, "bankAccounts") && !Object.hasOwn(summary, "advancedCustomization"));
    const checkoutResponse = await fixtureRequest("/api/store-commerce/cart/items", accounts.buyer, { productId: String(fixture.ids.tracked), quantity: 1 });
    assert.equal(checkoutResponse.status, 200, await checkoutResponse.text());
    const receipt = new FormData();
    receipt.append("bankAccountId", String(fixture.ids.bank));
    receipt.append("paymentReceipt", new Blob([await fs.readFile(fixture.uploadFixture)], { type: "image/webp" }), "owner-test.webp");
    const completed = await fixtureRequest("/api/store-commerce/checkout", accounts.buyer, receipt);
    const order = await completed.json();
    assert.equal(completed.status, 201, JSON.stringify(order));
    const orderId = order._id;
    const productPath = "/api/stores/owner/products?storeType=store&q=" + encodeURIComponent("سلة منسوجة");
    const tracked = async () => (await (await fixtureRequest(productPath)).json()).products[0];
    assert.equal((await tracked()).stockQuantity, 3);
    assert.equal((await fixtureRequest(`/api/store-commerce/owner/orders/${orderId}?storeType=family-production`)).status, 404);
    assert.equal((await fixtureRequest(`/api/store-commerce/owner/orders/${orderId}?storeType=store`, accounts.limited)).status, 403);
    const detailResponse = await fixtureRequest(`/api/store-commerce/owner/orders/${orderId}?storeType=store`);
    const paidOrder = await detailResponse.json();
    assert.ok(paidOrder.storePaymentDetails?.receiptImage);
    const receiptPath = "/uploads/" + paidOrder.storePaymentDetails.receiptImage;
    assert.equal((await fixtureRequest(receiptPath)).status, 200);
    assert.equal((await fixtureRequest(receiptPath, accounts.limited)).status, 403);

    const screens = [
      ["home", "/my-store", "[data-overview-ready]"],
      ["orders", orderPath, ".owner-list"],
      ["order", `${orderPath}/${orderId}`, "button"],
      ["products", "/my-store/products", ".owner-list"],
      ["more", "/my-store/more", ".owner-link-card"],
      ["settings", "/my-store/settings", "form"],
      ["analytics", "/my-store/analytics", ".owner-stat-list"],
      ["subscription", "/my-store/subscription", "#subscription"],
      ["app", "/my-store/app", "a[target=_blank]"]
    ];
    for (const [name, route, selector] of screens) {
      const condition = name === "order" ? `document.body.innerText.includes("البنك التجريبي")` :
        `document.querySelector(${JSON.stringify(".owner-main " + selector)})`;
      for (const size of [320, 360, 390, 430, 768, 1366]) {
        await inspect(route, size, condition);
        if ([390,1366].includes(size)) await picture(`${name}-${size}`);
      }
    }
    await width(390);
    await go("/my-store/products", "document.querySelector('.owner-main .owner-list')");
    await press("التالي");
    await until("location.search.includes('page=2') && document.querySelector('.owner-list')", "Product page two");
    await field(".owner-search input", "سلة منسوجة");
    await until("location.search.includes('q=') && document.querySelectorAll('.owner-list-item').length===1", "Server product search");
    await press("تعديل سريع");
    await until("document.querySelector('dialog[open]')", "Quick edit sheet");
    await picture("product-quick-390");
    await field("dialog input[step='0.01']", "1750");
    await field("dialog input[step='1']", "5");
    await press("حفظ التعديلات", "document.querySelector('dialog')");
    await until("document.body.innerText.includes('تم حفظ المنتج.')", "Quick edit saved");
    const changed = await tracked();
    assert.equal(changed.price, 1750);
    assert.equal(changed.stockQuantity, 5);
    assert.equal((await fixtureRequest(`/api/ads/${changed._id}`, activeSeller, { price: 100, ownerStoreType: "family-production", expectedProductUpdate: changed.updatedAt }, "PATCH")).status, 404);
    assert.equal((await fixtureRequest(`/api/ads/${changed._id}`, activeSeller, { price: 100, ownerStoreType: "store", expectedProductUpdate: new Date(0).toISOString() }, "PATCH")).status, 409);
    await ev("void [...document.querySelectorAll('.owner-list-item a')].find(a=>a.textContent.includes('تعديل المنتج')).click()");
    await until("location.pathname.startsWith('/edit-ad/') && document.querySelector('form')", "Existing edit form");
    await ev("void [...document.querySelectorAll('a')].find(a=>a.textContent.includes('إلغاء والعودة إلى منتجات المتجر')).click()");
    await until("location.pathname==='/my-store/products' && location.search.includes('q=')", "Product filter preserved");

    await go(orderPath, "document.querySelector('.owner-list')");
    await press("التالي");
    await until("location.search.includes('page=2') && document.querySelector('.owner-list')", "Order page two");
    await field(".owner-search input", orderId.slice(-8));
    await until("location.search.includes('q=') && document.querySelectorAll('.owner-list-item').length===1", "Server order search");
    await ev("void document.querySelector('.owner-list a').click()");
    await until("document.body.innerText.includes('البنك التجريبي')", "Order detail");
    await press("عرض سند التحويل");
    await until("document.querySelector('img[src^=blob]')?.naturalWidth>0", "Authorized receipt preview");
    await picture("receipt-390");
    await commands("Input.dispatchMouseEvent",{type:"mousePressed",x:8,y:8,button:"left",clickCount:1});
    await commands("Input.dispatchMouseEvent",{type:"mouseReleased",x:8,y:8,button:"left",clickCount:1});
    await ev("void (window.confirm=()=>true)");
    await press("بدء التجهيز");
    await until(button("إكمال الطلب"), "Processing transition");
    await press("إلغاء الطلب");
    await until("document.body.innerText.includes('تم إلغاء الطلب.')", "Cancellation");
    assert.equal((await tracked()).stockQuantity, 6);
    await ev("void [...document.querySelectorAll('.owner-heading a')].find(a=>a.textContent.includes('نتائج الطلبات')).click()");
    await until("location.pathname.endsWith('/orders') && location.search.includes('q=')", "Order filter preserved");

    await go("/my-store/products?q=" + encodeURIComponent("منتج اصطناعي 01"), "document.querySelector('.owner-list input[type=checkbox]')");
    await ev("void (window.confirm=()=>true)");
    await ev("void document.querySelector('.owner-list input[type=checkbox]').click()");
    await press("أرشفة المحدد");
    await until("document.body.innerText.includes('تمت أرشفة المنتجات المحددة.')", "Bulk archive");
    assert.equal((await (await fixtureRequest("/api/stores/owner/products?status=archived")).json()).total, 1);

    await inspect("/my-family-production", 360, "document.querySelector('[data-overview-ready]') && document.body.innerText.includes('صنع في البيت')");
    await picture("family-home-360");
    await go("/my-family-production/products", "document.querySelector('.owner-list')");
    assert.ok(!await ev("document.body.innerText.includes('سلة منسوجة للمخزون')"));
    await ev("void document.querySelector('.owner-nav a[href$=studio]').click()");
    await until("document.querySelector('.studio-workspace')", "Studio entry");
    await picture("studio-entry-390");
    await ev("void document.querySelector('.studio-back').click()");
    await until("location.pathname==='/my-family-production' && document.querySelector('.owner-dashboard')", "Return from Studio");
    await go("/my-store/orders?account=limited", "document.body.innerText.includes('استقبال الطلبات غير متاح')");
    await go("/my-store/settings", "document.querySelector('textarea[name=description]')");
    await ev(`(() => {const node=document.querySelector('textarea[name=description]');node.closest("details").open=true;Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(node,'وصف محفوظ من لوحة الإدارة');node.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await press("حفظ التعديلات");
    await until("document.body.innerText.includes('تم حفظ بيانات النشاط.')", "Settings saved");
    assert.equal((await (await fixtureRequest("/api/stores/me?storeType=store")).json()).description, "وصف محفوظ من لوحة الإدارة");

    await commands("Network.emulateNetworkConditions",{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:75000,connectionType:"cellular3g"});
    failProductsOnce = true;
    await go("/my-store/products", "document.body.innerText.includes('تعذّر تحميل المنتجات')");
    await picture("products-error-390");
    await press("إعادة المحاولة");
    await until("document.querySelector('.owner-list')", "Slow connection retry");
    await commands("Network.emulateNetworkConditions",{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await go(publicRoute, "document.querySelector('.shop-surface')");
    await go(`/store/${fixture.ids.shop}/`, "document.querySelector('.shop-surface') && window.__SOUQAK_STORE_PWA_APP__");
    await go("/categories", "document.body.innerText.includes('الأقسام') || document.body.innerText.includes('الفئات') || document.body.innerText.includes('التصنيفات')");

    assert.deepEqual(errors, []);
    await fs.writeFile(path.join(out,"results.json"),JSON.stringify({ shapes, pictures, checkout: true, receipt: true,
      cancellationAndRestock: true, quickEdit: true, scopedProducts: true, archive: true, searchPagination: true,
      familyStudio: true, planDenied: true, failureRetry: true, settingsSaved: true, publicAndPwa: true },null,2));
    console.log("OWNER_SMOKE_OK", shapes.length, pictures.length);
  }
} finally {
  clearTimeout(watchdog);
  socket?.close(); chrome?.kill();
  await fixture.close();
}

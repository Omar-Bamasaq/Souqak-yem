import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import { createServer as reservePort } from "node:net";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build } from "vite";
import viteConfig from "../vite.config.js";
import { startStudioServer } from "../../backend/testSupport/studioServer.js";

const frontend = fileURLToPath(new URL("../", import.meta.url));
process.chdir(frontend);
const out = process.env.SOUQAK_STUDIO_EVIDENCE_DIR || path.join(frontend, "..", "backups", "souqak-studio-evidence");
await fs.mkdir(out, { recursive: true });
const allocate = async () => {
  const server = reservePort();
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
};
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const fixture = await startStudioServer(process.env.SOUQAK_DESIGN_LOCAL_MONGOD, { storefront: true });
const origin = fixture.origin;
const production = path.join(path.dirname(fixture.uploadFixture), "production");
const browserBinary = process.env.SOUQAK_STUDIO_BROWSER || "C:/Program Files/Google/Chrome/Application/chrome.exe";
let chrome, socket;
const remote = async (operation, { method = "GET", body } = {}) => {
  const response = await fetch(`${fixture.origin}/api/store-designs/${fixture.ids.shop}/${operation}`, {
    method, headers: { authorization: `Bearer ${fixture.users.seller.token}`, cookie: "csrfToken=local-browser-test",
      "x-csrf-token": "local-browser-test", "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();
  assert.ok(response.ok, JSON.stringify(data));
  return data;
};
const watchdog = setTimeout(() => { chrome?.kill(); console.error("Studio browser smoke timed out"); process.exitCode = 1; void fixture.close(); }, 300000);
try {
  await build({
    ...viteConfig, root: frontend, envFile: false, configFile: false, logLevel: "warn",
    define: { ...viteConfig.define, "import.meta.env.VITE_API_URL": JSON.stringify(origin + "/api"),
      "import.meta.env.VITE_UPLOADS_URL": JSON.stringify(origin + "/uploads"),
      "import.meta.env.VITE_STORE_PWA_ORIGIN": JSON.stringify(origin),
      "import.meta.env.PUBLIC_SITE_URL": JSON.stringify("https://souqak.invalid") },
    build: { ...viteConfig.build, outDir: production, emptyOutDir: false, reportCompressedSize: false }
  });
  process.env.NODE_ENV = "test";
  await fixture.mountSite(production);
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
  let losePublishResponse = false;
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
      const { request, requestId, responseStatusCode } = msg.params;
      const drop = responseStatusCode !== undefined && losePublishResponse && request.url.endsWith("/publish");
      if (drop) losePublishResponse = false;
      const allow = request.url.startsWith(origin + "/") || request.url.startsWith("blob:" + origin);
      const action = drop || !allow ? commands("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }) :
        responseStatusCode !== undefined ? commands("Fetch.continueResponse", { requestId }) : commands("Fetch.continueRequest", { requestId });
      action.catch(error => { if (error.message !== "Invalid InterceptionId.") errors.push(error.message); });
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
      try { if (await ev(`Boolean(${expression})`)) return; }
      catch (error) { if (!/context|navigat|Runtime.evaluate/i.test(error.message)) throw error; }
      await pause(100);
    }
    const body = await ev("document.body.innerText.slice(0,500)");
    throw new Error(`${label}: ${body}\n${errors.slice(-3).join("\n")}`);
  };
  const button = (label, prefix = "document") => `[...${prefix}.querySelectorAll("button")].find(x=>x.getClientRects().length&&!x.disabled&&(x.getAttribute('aria-label')===${JSON.stringify(label)}||x.innerText.trim()===${JSON.stringify(label)}))`;
  const click = async (label, prefix) => {
    const expression = button(label, prefix);
    await until(expression, `Missing button ${label}`);
    await ev(`void (${expression}.click())`);
  };
  const fill = async (label, value) => {
    const result = await ev(`(() => {
      const node=[...document.querySelectorAll("label")].find(x=>x.getClientRects().length&&x.querySelector("span")?.textContent===${JSON.stringify(label)})?.querySelector("input,textarea");
      if(!node)return false;
      Object.getOwnPropertyDescriptor(node.tagName==="TEXTAREA"?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,"value").set.call(node,${JSON.stringify(value)});
      node.dispatchEvent(new Event("input",{bubbles:true}));return true;
    })()`);
    assert.ok(result, `Missing field ${label}`);
  };
  const choose = async (label, value) => {
    const result = await ev(`(() => {
      const node=[...document.querySelectorAll("label")].find(x=>x.getClientRects().length&&x.querySelector("span")?.textContent===${JSON.stringify(label)})?.querySelector("select");
      if(!node)return false; node.value=${JSON.stringify(value)}; node.dispatchEvent(new Event("change",{bubbles:true}));return true;
    })()`);
    assert.ok(result, `Missing select ${label}`);
  };
  const capture = async name => {
    const { data } = await commands("Page.captureScreenshot", { format: "png" });
    await fs.writeFile(path.join(out, name + ".png"), Buffer.from(data, "base64"));
  };
  const width = async (value, mobile = true) => {
    await commands("Emulation.setDeviceMetricsOverride", { width: value, height: mobile ? 800 : 920, deviceScaleFactor: 1, mobile });
    await commands("Emulation.setTouchEmulationEnabled", { enabled: mobile });
  };
  const navigate = async (route) => {
    await commands("Page.navigate", { url: origin + route });
    await pause(450);
    await until(`location.pathname === ${JSON.stringify(route.split("?")[0])}`, "Navigation");
  };
  const frame = "document.querySelector('iframe')?.contentDocument";
  const expectShell = () => until("document.querySelector('.studio-workspace')", "Studio did not load");
  const previewReady = () => until(`${frame}?.querySelector('[data-store-template] #products')`, "Preview did not load");
  const order = () => ev("[...document.querySelectorAll('[data-studio-element]')].map(e=>e.dataset.studioElement)");
  const moveDrag = async (from, to, touch) => {
    const points = await ev(`(() => {
      const rows=[...document.querySelectorAll('[data-studio-element]')];
      const grip=rows[${from}].querySelector('.studio-drag');grip.scrollIntoView({block:"center"});
      const a=grip.getBoundingClientRect(),b=rows[${to}].getBoundingClientRect();
      return [{x:a.x+a.width/2,y:a.y+a.height/2},{x:a.x+a.width/2,y:b.y+b.height*.70}];
    })()`);
    const [start, end] = points;
    if (touch) await commands("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
    else {
      await commands("Input.dispatchMouseEvent", { type: "mouseMoved", ...start, button: "none", buttons: 0 });
      await commands("Input.dispatchMouseEvent", { type: "mousePressed", ...start, button: "left", buttons: 1, clickCount: 1 });
    }
    await pause(touch ? 340 : 80);
    for (let i = 1; i <= 12; i++) {
      const point = { x: start.x, y: start.y + (end.y - start.y) * i / 12 };
      if (touch) await commands("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
      else await commands("Input.dispatchMouseEvent", { type: "mouseMoved", ...point, button: "left", buttons: 1 });
      await pause(28);
    }
    if (touch) await commands("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    else await commands("Input.dispatchMouseEvent", { type: "mouseReleased", ...end, button: "left", buttons: 0, clickCount: 1 });
    await pause(350);
  };

  await commands("Page.enable"); await commands("Runtime.enable"); await commands("Network.enable");
  await commands("Network.setBypassServiceWorker", { bypass: true });
  await commands("Fetch.enable", { patterns: [{ urlPattern: "*" }, { urlPattern: origin + "/api/store-designs/*/publish", requestStage: "Response" }] });
  await commands("Page.addScriptToEvaluateOnNewDocument", { source: `if(top===self&&location.origin===${JSON.stringify(origin)}) {
    const users=${JSON.stringify(fixture.users)};
    const owner=new URLSearchParams(location.search).get("account")==="basic"?users.limited:users.seller;
    localStorage.setItem("token",owner.token);localStorage.setItem("user",JSON.stringify(owner.user));
    localStorage.setItem("onboarding_seen","true");localStorage.setItem("cookieConsent","accepted");
    sessionStorage.setItem("souqak_app_opening_seen","1");sessionStorage.setItem("souqak_guest_prompt_dismissed","1");
  }` });

  const dimensions = [];
  await width(390);
  await navigate("/my-store");
  await until("document.querySelector('a[href=\"/my-store/studio\"]')", "Studio owner entry missing");
  await ev("void document.querySelector('a[href=\"/my-store/studio\"]').click()");
  await expectShell();
  for (const value of [320, 360, 390, 430]) {
    await width(value);
    await navigate("/my-store/studio");
    await expectShell();
    await previewReady();
    const actual = await ev(`({ viewport:innerWidth, document:document.documentElement.scrollWidth,
      preview:${frame}.documentElement.scrollWidth, frame:document.querySelector("iframe").clientWidth })`);
    assert.equal(actual.document, value);
    assert.equal(actual.preview, actual.frame);
    assert.ok(await ev(`(() => {const c=${button("نشر")};const r=c.getBoundingClientRect();return c.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()`));
    dimensions.push(actual);
    await capture(`studio-mobile-${value}`);
  }
  console.log("Viewport matrix passed", JSON.stringify(dimensions));
  await click("العناصر");
  let previous = await order();
  await moveDrag(0, 2, true);
  assert.notDeepEqual(await order(), previous, "touch drag must reorder");
  await click("تراجع");
  assert.deepEqual(await order(), previous);
  await click("إعادة التعديل");
  assert.notDeepEqual(await order(), previous);
  await click("تراجع");
  await click("تحريك بنر رئيسي للأسفل");
  assert.notDeepEqual(await order(), previous);

  await click("إضافة عنصر");
  await click("نص", "document.querySelector('dialog')");
  await fill("العنوان", "تفاصيل من الاستوديو");
  await fill("النص", "حفظ النص في المسودة الحقيقية.");
  await click("إخفاء العنصر");
  await click("إظهار العنصر");
  await commands("Emulation.setDeviceMetricsOverride", { width: 430, height: 520, deviceScaleFactor: 1, mobile: true });
  await until("window.visualViewport.height <= 521", "Reduced mobile viewport did not apply");
  await pause(230);
  const sheet = await ev("({rect:document.querySelector('dialog').getBoundingClientRect().toJSON(), top:visualViewport.offsetTop, height:visualViewport.height})");
  assert.ok(sheet.rect.top >= sheet.top - 1 && sheet.rect.bottom <= sheet.top + sheet.height + 1,
    `Inspector stays in the reduced mobile viewport: ${JSON.stringify(sheet)}`);
  await width(430);
  await pause(230);
  await capture("studio-mobile-inspector");
  await click("تكرار العنصر");
  await click("حذف العنصر");
  await click("إضافة عنصر");
  await click("صورة", "document.querySelector('dialog')");
  await click("اختيار صورة");
  const { root } = await commands("DOM.getDocument");
  const { nodeId } = await commands("DOM.querySelector", { nodeId: root.nodeId, selector: 'dialog input[type=file]' });
  assert.ok(nodeId);
  await commands("DOM.setFileInputFiles", { nodeId, files: [fixture.uploadFixture] });
  await until(button("استبدال الصورة"), "Upload did not assign an image");
  await fill("وصف الصورة", "إناء خزفي");
  await click("إغلاق اللوحة");
  await click("المعاينة");
  await until(`${frame}?.querySelector('img[alt="إناء خزفي"]')?.naturalWidth > 0`, "Protected preview image did not load");
  await until("document.querySelector('.studio-status').innerText.includes('المسودة محفوظة')", "Autosave not confirmed");
  let serverDraft = await remote("draft");
  assert.ok(serverDraft.draft.sections.some(section => section.props.title === "تفاصيل من الاستوديو"));
  assert.ok(serverDraft.draft.sections.some(section => section.type === "image" && /^[a-f0-9]{24}$/.test(section.props.image)));
  await ev(`void ${frame}.querySelector('[data-preview-section] .studio-preview-edit').click()`);
  await until("document.querySelector('dialog[open] .studio-inspector')", "Selecting inside preview");
  await click("إغلاق اللوحة");
  await navigate("/my-store/studio");
  await expectShell(); await previewReady();
  assert.ok(await ev(`${frame}.body.innerText.includes('تفاصيل من الاستوديو')`));

  await width(1440, false);
  await pause(350);
  previous = await order();
  await moveDrag(0, 2, false);
  if (JSON.stringify(await order()) === JSON.stringify(previous)) await moveDrag(0, 2, false);
  assert.notDeepEqual(await order(), previous, "mouse drag must reorder");
  await click("تراجع");
  await click("المظهر");
  await click("دار");
  await until(`${frame}?.querySelector('[data-store-template="editorial"]')`, "Template update");
  await choose("الخط", "cairo");
  await choose("المسافة بين العناصر", "compact");
  await until(`${frame}?.querySelector('[data-store-template]').style.fontFamily.includes("Cairo") && ${frame}.querySelector('[data-store-template]').dataset.shopSpacing === "compact"`, "Theme settings update");
  await click("معاينة الكمبيوتر");
  await until("!document.querySelector('.studio-device-phone')", "Desktop device preview");
  await capture("studio-desktop");
  await click("معاينة الهاتف");
  await click("العناصر");
  const editedRow = await ev("[...document.querySelectorAll('[data-studio-element]')].find(x=>x.innerText.includes('تفاصيل من الاستوديو')).dataset.studioElement");
  await ev(`void document.querySelector('[data-studio-element="${editedRow}"] .studio-element-select').click()`);
  await capture("studio-desktop-phone-preview");
  await until("document.querySelector('.studio-status').innerText.includes('المسودة محفوظة')", "Template autosave");
  await ev("void document.querySelector('[data-studio-element=\"featured-products\"] .studio-element-select').click()");
  await fill("بحث في المنتجات", "نسيج");
  const manualProduct = "[...document.querySelectorAll('.studio-options label')].find(x=>x.innerText.trim()==='نسيج طبيعي')?.querySelector('input')";
  await until(manualProduct, "Paginated manual product search");
  await ev(`void (${manualProduct}).click()`);
  await until(`${frame}?.querySelector('#featured-products')?.innerText.includes('نسيج طبيعي')`, "Scoped manual product selection");
  await choose("مصدر المنتجات", "discounts");
  await until(`${frame}?.querySelector('#featured-products')?.innerText.includes('إناء خزفي')`, "Scoped discounts collection");
  await click("إضافة عنصر");
  await click("عرض شرائح", "document.querySelector('dialog')");
  await click("اختيار صورة");
  await click("studio-demo.webp", "document.querySelector('dialog')");
  await until(`${frame}?.querySelector('[aria-label="عرض الشرائح"] img')?.naturalWidth > 0`, "Reusable protected slideshow image");
  await until("document.querySelector('.studio-status').innerText.includes('المسودة محفوظة')", "Collection and slideshow saved");

  const beforeConflict = await remote("draft");
  await commands("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  const textRow = await ev("[...document.querySelectorAll('[data-studio-element]')].find(x=>x.innerText.includes('تفاصيل من الاستوديو')).dataset.studioElement");
  await ev(`void document.querySelector('[data-studio-element="${textRow}"] .studio-element-select').click()`);
  await fill("العنوان", "تعديل محفوظ محليًا");
  await until("Object.keys(localStorage).some(k=>k.startsWith('souqak:studio:')&&localStorage.getItem(k).includes('تعديل محفوظ محليًا'))", "No recovery copy");
  const competing = structuredClone(beforeConflict.draft);
  competing.sections.find(section => section.id === textRow).props.title = "تعديل من جلسة أخرى";
  await remote("draft", { method: "PUT", body: { expectedRevision: beforeConflict.draftRevision, design: competing } });
  await commands("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await navigate("/my-store/studio");
  await expectShell();
  await click("الاحتفاظ بتعديلاتي");
  await until("document.querySelector('.studio-status').innerText.includes('المسودة محفوظة')", "Conflict resolution save");
  serverDraft = await remote("draft");
  assert.ok(serverDraft.draft.sections.some(section => section.props.title === "تعديل محفوظ محليًا"));
  console.log("Touch and mouse reorder, editing, protected upload, recovery and conflict passed");

  await click("نشر");
  losePublishResponse = true;
  await click("نشر التصميم الآن", "document.querySelector('dialog')");
  await until(button("أعد النشر"), "Lost publication response did not offer retry");
  const committed = await remote("draft");
  assert.equal(committed.releases.length, 1);
  await click("أعد النشر");
  await until("document.body.innerText.includes('تم نشر التصميم.')", "Publication retry");
  assert.equal((await remote("draft")).releases.length, 1);
  await navigate("/store/studio-shop");
  await until("document.querySelector('[data-store-template=editorial]') && document.body.innerText.includes('تعديل محفوظ محليًا')", "Public renderer mismatch");
  await navigate("/my-store/studio");
  await expectShell();
  await ev(`void document.querySelector('[data-studio-element="${textRow}"] .studio-element-select').click()`);
  await fill("العنوان", "العنوان المنشور في الإصدار الثاني");
  await until("document.querySelector('.studio-status').innerText.includes('المسودة محفوظة')", "Second design saved");
  await click("نشر");
  await click("نشر التصميم الآن");
  await until("document.body.innerText.includes('تم نشر التصميم.')", "Second publication");
  await click("الإصدارات السابقة");
  await click("استعادة ونشر");
  await until("document.body.innerText.includes('استُعيد الإصدار ونُشر بنجاح.')", "Restore release");
  assert.equal((await remote("draft")).releases.length, 3);
  await navigate("/store/studio-shop");
  await until("document.body.innerText.includes('تعديل محفوظ محليًا') && !document.body.innerText.includes('العنوان المنشور في الإصدار الثاني')", "Restore must change the public design");

  await width(390);
  await navigate("/my-family-production/studio");
  await expectShell(); await previewReady();
  assert.ok(await ev(`${frame}.querySelector("h1").textContent.includes("صنع في البيت")`));
  assert.ok(!await ev(`${frame}.body.innerText.includes("تعديل محفوظ محليًا")`));
  await capture("studio-family-390");
  await navigate("/my-store/studio?account=basic");
  await until("document.body.innerText.includes('لم تعد باقة المتجر تتيح الاستوديو.')", "Plan gating");
  assert.deepEqual(errors, []);
  await fs.writeFile(path.join(out, "results.json"), JSON.stringify({ dimensions, touchDrag: true, mouseDrag: true, alternateReorder: true,
    protectedUpload: true, mediaReuse: true, manualProductSearch: true, discountCollection: true, reopen: true, conflictRecovery: true, idempotentRetry: true,
    restore: true, familyIsolation: true, basicPlanDenied: true, ownerEntry: true, reducedHeight: true }, null, 2));
  console.log("STUDIO_SMOKE_OK", out);
} finally {
  clearTimeout(watchdog);
  socket?.close();
  chrome?.kill();
  await fixture.close();
}

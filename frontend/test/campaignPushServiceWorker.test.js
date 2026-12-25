import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const serviceWorkerPath = new URL("../public/sw.js", import.meta.url);

async function loadHandlers(fetchImpl, openedUrls) {
  const handlers = new Map();
  const self = {
    location: { origin: "https://souqak.local" },
    addEventListener: (type, handler) => handlers.set(type, handler),
    clients: {
      matchAll: async () => [],
      openWindow: async (url) => openedUrls.push(url)
    }
  };
  const source = await readFile(serviceWorkerPath, "utf8");
  vm.runInNewContext(source, {
    self,
    fetch: fetchImpl,
    URL,
    Promise,
    console
  });
  return handlers;
}

test("campaign push clicks fetch a CSRF token before recording and open same-origin destinations", async () => {
  const calls = [];
  const openedUrls = [];
  const handlers = await loadHandlers(async (url, options = {}) => {
    calls.push({ url, options });
    if (url === "/api/csrf-token") {
      return { ok: true, json: async () => ({ csrfToken: "local-csrf-token" }) };
    }
    return { ok: true };
  }, openedUrls);
  const waits = [];

  handlers.get("notificationclick")({
    action: "open",
    notification: {
      data: { url: "/campaigns/sale", campaignPush: { jobId: "local-job-id" } },
      close() {}
    },
    waitUntil: (promise) => waits.push(promise)
  });
  await Promise.all(waits);

  assert.deepEqual(calls.map(({ url }) => url), ["/api/csrf-token", "/api/campaigns/push-click"]);
  assert.equal(calls[0].options.cache, "no-store");
  assert.equal(calls[1].options.credentials, "same-origin");
  assert.equal(calls[1].options.headers["X-CSRF-Token"], "local-csrf-token");
  assert.equal(calls[1].options.body, JSON.stringify({ jobId: "local-job-id" }));
  assert.deepEqual(openedUrls, ["https://souqak.local/campaigns/sale"]);
});

test("campaign push clicks never open off-origin destinations", async () => {
  const openedUrls = [];
  const handlers = await loadHandlers(async () => ({ ok: true }), openedUrls);
  const waits = [];

  handlers.get("notificationclick")({
    action: "open",
    notification: { data: { url: "https://attacker.invalid/" }, close() {} },
    waitUntil: (promise) => waits.push(promise)
  });
  await Promise.all(waits);

  assert.deepEqual(openedUrls, ["https://souqak.local/"]);
});

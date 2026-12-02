import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createPrerenderSnapshot } from "../scripts/exportPrerenderSnapshot.mjs";

const TEST_BUILD_ID = "a".repeat(40);
const originalBuildId = process.env.SOUQAK_BUILD_ID;
process.env.SOUQAK_BUILD_ID = TEST_BUILD_ID;
let viteConfig;
try {
  ({ default: viteConfig } = await import("../vite.config.js"));
} finally {
  if (originalBuildId === undefined) {
    delete process.env.SOUQAK_BUILD_ID;
  } else {
    process.env.SOUQAK_BUILD_ID = originalBuildId;
  }
}

const frontendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const category = {
  _id: "a".repeat(24),
  slug: "cars",
  name: "Cars",
  description: "",
  parentId: null,
  status: "active",
  image: null,
  children: []
};

function createLocalPrerenderApi() {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    let data;
    if (url.pathname === "/api/categories/main") {
      data = [category];
    } else if (url.pathname === "/api/categories/cars") {
      data = category;
    } else if (url.pathname.includes("/breadcrumbs/")) {
      data = [{ name: "Cars", slug: "cars" }];
    } else if (url.pathname === "/api/ads") {
      data = { items: [], page: 1, limit: 2, total: 0, pages: 0 };
    } else {
      response.writeHead(404);
      response.end();
      return;
    }

    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify(data));
  });

  return {
    server,
    async listen() {
      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      return `http://127.0.0.1:${server.address().port}/api`;
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
    }
  };
}

function isolatedBuildEnvironment({ tempDirectory, snapshotPath, distDirectory, buildId }) {
  const inheritedKeys = [
    "PATH",
    "PATHEXT",
    "SystemRoot",
    "WINDIR",
    "ComSpec",
    "TEMP",
    "TMP",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "ProgramFiles"
  ];
  const env = Object.fromEntries(
    inheritedKeys
      .filter((key) => process.env[key] !== undefined)
      .map((key) => [key, process.env[key]])
  );
  return {
    ...env,
    SEO_PRERENDER_DATA_SOURCE: "local",
    SEO_PRERENDER_TEST_MODE: "true",
    SEO_PRERENDER_SNAPSHOT_PATH: snapshotPath,
    SOUQAK_BUILD_DIST_DIR: distDirectory,
    SOUQAK_BUILD_ID: buildId,
    SOUQAK_VITE_ENV_DIR: tempDirectory,
    PUBLIC_SITE_URL: "https://souqak-yem.com",
    VITE_PUBLIC_SITE_URL: "https://souqak-yem.com",
    VITE_API_URL: "http://127.0.0.1:9/api",
    NPM_CONFIG_USERCONFIG: path.join(tempDirectory, "npmrc"),
    NPM_CONFIG_CACHE: path.join(tempDirectory, "npm-cache"),
    NPM_CONFIG_AUDIT: "false",
    NPM_CONFIG_FUND: "false"
  };
}

test("service-worker versioning writes the tracked source when the staging copy is absent", async (t) => {
  const outputDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "souqak-sw-missing-stage-"));
  t.after(() => fs.rm(outputDirectory, { recursive: true, force: true }));

  const plugin = viteConfig.plugins.find(({ name }) => name === "version-service-worker-per-build");
  assert.ok(plugin);
  plugin.configResolved({ root: frontendDirectory, build: { outDir: outputDirectory } });
  await plugin.closeBundle();

  const buildId = JSON.parse(viteConfig.define.__SOUQAK_BUILD_ID__);
  assert.equal(buildId, TEST_BUILD_ID);
  const serviceWorker = await fs.readFile(path.join(outputDirectory, "sw.js"), "utf8");
  assert.match(buildId, /^[a-f0-9]{40}$/);
  assert.ok(serviceWorker.includes(buildId));
  assert.doesNotMatch(serviceWorker, /__SOUQAK_BUILD_ID__/);
});

test("npm run build emits a versioned service worker and complete prerender artifacts in temporary output", async (t) => {
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "souqak-build-artifacts-"));
  const distDirectory = path.join(
    frontendDirectory,
    `.dist-prerender-build-regression-${randomUUID()}`
  );
  const snapshotPath = path.join(tempDirectory, "snapshot.json");
  const buildId = TEST_BUILD_ID;
  assert.match(buildId, /^[a-f0-9]{40}$/);
  const localApi = createLocalPrerenderApi();

  await fs.writeFile(path.join(tempDirectory, "npmrc"), "");
  const apiBase = await localApi.listen();
  t.after(async () => {
    await localApi.close();
    await fs.rm(distDirectory, { recursive: true, force: true });
    await fs.rm(tempDirectory, { recursive: true, force: true });
  });

  const snapshot = await createPrerenderSnapshot({
    apiBase,
    siteBaseUrl: "https://souqak-yem.com",
    expectedCategoryCount: 1,
    pageSize: 2,
    delayMs: 0,
    allowLoopback: true
  });
  await fs.writeFile(snapshotPath, JSON.stringify(snapshot));

  const command = process.platform === "win32" ? process.env.ComSpec || "cmd.exe" : "npm";
  const args = process.platform === "win32"
    ? ["/d", "/s", "/c", "npm run build"]
    : ["run", "build"];
  try {
    execFileSync(command, args, {
      cwd: frontendDirectory,
      env: isolatedBuildEnvironment({ tempDirectory, snapshotPath, distDirectory, buildId }),
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"]
    });
  } catch (error) {
    assert.fail(
      `npm run build failed:\n${error.stdout || ""}\n${error.stderr || ""}`
    );
  }

  const artifactNames = [
    "index.html",
    "sw.js",
    "robots.txt",
    "sitemap.xml",
    "prerender-manifest.json",
    "dynamic-ad-renderer-template.html"
  ];
  const artifacts = Object.fromEntries(await Promise.all(
    artifactNames.map(async (name) => [
      name,
      await fs.readFile(path.join(distDirectory, name), "utf8")
    ])
  ));

  assert.match(artifacts["index.html"], /<!doctype html>/i);
  assert.match(artifacts["sw.js"], new RegExp(buildId));
  assert.doesNotMatch(artifacts["sw.js"], /__SOUQAK_BUILD_ID__/);
  assert.match(artifacts["robots.txt"], /User-agent: \*/);
  assert.match(artifacts["robots.txt"], /Sitemap: https:\/\/souqak-yem\.com\/sitemap\.xml/);
  assert.match(artifacts["sitemap.xml"], /<urlset\b/);

  const manifest = JSON.parse(artifacts["prerender-manifest.json"]);
  assert.equal(manifest.version, 1);
  assert.equal(manifest.source, "local");
  assert.ok(manifest.staticPaths.includes("/"));
  assert.match(artifacts["dynamic-ad-renderer-template.html"], /id=["']root["']/);
  assert.match(artifacts["dynamic-ad-renderer-template.html"], /noindex,nofollow/);
});

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  createSyntheticPrerenderSnapshot,
  writeSyntheticPrerenderSnapshot
} from "../scripts/createSyntheticPrerenderSnapshot.mjs";
import { loadPrerenderSnapshot } from "../scripts/validatePrerenderSnapshot.mjs";

const localBuildEnv = {
  SEO_PRERENDER_TEST_MODE: "true",
  SEO_PRERENDER_DATA_SOURCE: "local",
  PUBLIC_SITE_URL: "https://souqak-yem.com"
};

test("synthetic prerender snapshot contains 22 complete local categories and no ads", () => {
  const snapshot = createSyntheticPrerenderSnapshot({
    now: Date.parse("2026-12-17T00:00:00.000Z")
  });

  assert.equal(snapshot.metadata.source, "synthetic-cam011-local-review");
  assert.equal(snapshot.categories.length, 22);
  assert.equal(snapshot.ads.length, 0);
  assert.equal(Object.keys(snapshot.categorySsgDataBySlug).length, 22);
  assert.ok(snapshot.categories.every((category) => category.status === "active"));
});

test("synthetic snapshot writer requires explicit local test mode and stays outside the repository", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "cam011-seo-snapshot-"));
  const outputPath = path.join(directory, "synthetic.json");
  try {
    await assert.rejects(
      writeSyntheticPrerenderSnapshot(outputPath, {
        env: { SEO_PRERENDER_DATA_SOURCE: "local" }
      }),
      /require SEO_PRERENDER_TEST_MODE/
    );
    await assert.rejects(
      writeSyntheticPrerenderSnapshot(
        path.resolve("../frontend/data/forbidden-synthetic.json"),
        { env: localBuildEnv }
      ),
      /outside the repository/
    );

    const result = await writeSyntheticPrerenderSnapshot(outputPath, {
      env: localBuildEnv
    });
    assert.equal(result.categories, 22);
    assert.equal(result.ads, 0);
    const loaded = await loadPrerenderSnapshot(outputPath, {
      expectedSiteBaseUrl: "https://souqak-yem.com"
    });
    assert.equal(loaded.metadata.sourceDatabase, "synthetic-only");
    await assert.rejects(
      writeSyntheticPrerenderSnapshot(outputPath, { env: localBuildEnv }),
      /EEXIST/
    );
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

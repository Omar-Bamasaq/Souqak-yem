import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  loadPrerenderSnapshot,
  PRERENDER_SNAPSHOT_SCHEMA_VERSION
} from "./validatePrerenderSnapshot.mjs";
import { resolveSiteBaseUrl } from "../src/lib/siteUrl.js";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "../..");
const categoryCount = 22;
const snapshotLifetimeMs = 86_400_000;

function requireSyntheticLocalBuild(env) {
  const testMode = ["true", "1"].includes(
    String(env.SEO_PRERENDER_TEST_MODE || "").trim().toLowerCase()
  );
  if (!testMode || env.SEO_PRERENDER_DATA_SOURCE !== "local") {
    throw new Error(
      'Synthetic SEO snapshots require SEO_PRERENDER_TEST_MODE=true and SEO_PRERENDER_DATA_SOURCE=local.'
    );
  }
  if (env.NODE_ENV === "production") {
    throw new Error("Synthetic SEO snapshots are forbidden in production.");
  }
}

function requireOutsideRepository(targetPath) {
  const relativePath = path.relative(repositoryRoot, targetPath);
  if (
    relativePath === ""
    || (!path.isAbsolute(relativePath)
      && relativePath !== ".."
      && !relativePath.startsWith(`..${path.sep}`))
  ) {
    throw new Error("Synthetic SEO snapshots must be written outside the repository.");
  }
}

export function createSyntheticPrerenderSnapshot({
  now = Date.now(),
  siteBaseUrl = "https://souqak-yem.com"
} = {}) {
  if (!Number.isFinite(now)) throw new TypeError("Snapshot time must be finite.");
  const canonicalSiteBaseUrl = resolveSiteBaseUrl(siteBaseUrl);
  const categories = Array.from({ length: categoryCount }, (_, index) => {
    const number = index + 1;
    return {
      _id: number.toString(16).padStart(24, "0"),
      slug: `cam011-review-category-${String(number).padStart(2, "0")}`,
      name: `تصنيف مراجعة محلي ${String(number).padStart(2, "0")}`,
      description: "بيانات اصطناعية معزولة للتحقق المحلي من البناء.",
      image: null,
      parentId: null,
      status: "active",
      children: []
    };
  });
  const categorySsgDataBySlug = Object.fromEntries(categories.map((category) => [
    category.slug,
    {
      category,
      breadcrumbs: [
        { name: "الرئيسية", slug: "" },
        { name: category.name, slug: category.slug }
      ],
      subcategories: [],
      ads: []
    }
  ]));

  return {
    metadata: {
      source: "synthetic-cam011-local-review",
      sourceDatabase: "synthetic-only",
      exportedAt: new Date(now).toISOString(),
      schemaVersion: PRERENDER_SNAPSHOT_SCHEMA_VERSION,
      siteBaseUrl: canonicalSiteBaseUrl,
      maxAgeMs: snapshotLifetimeMs,
      expiresAt: new Date(now + snapshotLifetimeMs).toISOString()
    },
    categories,
    ads: [],
    categorySsgDataBySlug
  };
}

export async function writeSyntheticPrerenderSnapshot(outputPath, {
  env = process.env,
  now = Date.now()
} = {}) {
  requireSyntheticLocalBuild(env);
  if (typeof outputPath !== "string" || outputPath.trim() === "") {
    throw new Error("An explicit output path is required.");
  }

  const targetPath = path.resolve(outputPath);
  requireOutsideRepository(targetPath);
  const siteBaseUrl = resolveSiteBaseUrl(
    env.PUBLIC_SITE_URL || env.VITE_PUBLIC_SITE_URL || "https://souqak-yem.com"
  );
  const snapshot = createSyntheticPrerenderSnapshot({ now, siteBaseUrl });
  const temporaryPath = `${targetPath}.${randomUUID()}.tmp`;

  try {
    await fs.writeFile(temporaryPath, `${JSON.stringify(snapshot, null, 2)}\n`, {
      flag: "wx",
      mode: 0o600
    });
    await loadPrerenderSnapshot(temporaryPath, {
      now,
      maxAgeMs: snapshotLifetimeMs,
      expectedSiteBaseUrl: siteBaseUrl
    });
    await fs.link(temporaryPath, targetPath);
  } finally {
    await fs.unlink(temporaryPath).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  }

  return { path: targetPath, categories: categoryCount, ads: 0 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [option, outputPath] = process.argv.slice(2);
    if (option !== "--output" || !outputPath || process.argv.length !== 4) {
      throw new Error(
        "Usage: node scripts/createSyntheticPrerenderSnapshot.mjs --output <path-outside-repository>"
      );
    }
    console.log(JSON.stringify(await writeSyntheticPrerenderSnapshot(outputPath)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

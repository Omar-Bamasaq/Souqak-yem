import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { encodeSeoPathSegment } from "../../shared/seoRules.mjs";

const storefrontPath = path.join(
  process.cwd(),
  "src",
  "pages",
  "Storefront.jsx"
);
const storefrontSource = fs.readFileSync(storefrontPath, "utf8");

test("storePath evaluates safely in its source order relative to the store binding", () => {
  const storePathDeclaration = storefrontSource.match(
    /^  const storePath =[\s\S]*?;$/m
  )?.[0];
  const storeBindingDeclaration = storefrontSource.match(
    /^  const \{ store, .*? \} = useStorefrontData\(api, slug, \{[\s\S]*?^  \}\);$/m
  )?.[0];

  assert.ok(storePathDeclaration, "Storefront should declare its store path");
  assert.ok(storeBindingDeclaration, "Storefront should declare its store binding");

  const storePathIndex = storefrontSource.indexOf(storePathDeclaration);
  const storeBindingIndex = storefrontSource.indexOf(storeBindingDeclaration);
  assert.notEqual(storePathIndex, -1);
  assert.notEqual(storeBindingIndex, -1);
  const declarationsInSourceOrder = storePathIndex < storeBindingIndex
    ? `${storePathDeclaration}\n${storeBindingDeclaration}`
    : `${storeBindingDeclaration}\n${storePathDeclaration}`;

  const evaluateStorePath = new Function(
    "useStorefrontData",
    "api",
    "slug",
    "page",
    "productView",
    "debouncedSearch",
    "selectedCategory",
    "encodeSeoPathSegment",
    `${declarationsInSourceOrder}\nreturn storePath;`
  );

  assert.equal(evaluateStorePath(() => ({}), null, "", 1, "products", "", "all", encodeSeoPathSegment), "/");
  assert.equal(
    evaluateStorePath(
      () => ({ store: { slug: "fakhr-al-asima" } }), null, "", 1, "products", "", "all",
      encodeSeoPathSegment
    ),
    "/store/fakhr-al-asima"
  );
});

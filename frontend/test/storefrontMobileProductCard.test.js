import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const renderer = fs.readFileSync(path.join(root, "src", "components", "StoreTemplateRenderer.jsx"), "utf8");
const card = fs.readFileSync(path.join(root, "src", "components", "ProductCard.jsx"), "utf8");

test("catalog and collections share a storefront-specific product card", () => {
  assert.match(renderer, /<StoreProductCard\b/);
  assert.match(renderer, /cards\(ads, "catalog"\)/);
  assert.match(renderer, /cards\(products, "collection"\)/);
  assert.doesNotMatch(renderer, /storefrontMobileCompact|from "\.\/ProductCard\.jsx"/);
});

test("store product cards use responsive images and separate price from availability", () => {
  const storefront = fs.readFileSync(path.join(root, "src", "components", "StoreProductCard.jsx"), "utf8");
  assert.match(storefront, /uploadsUrl\(photo, "thumb"\)/);
  assert.match(storefront, /uploadsUrl\(photo, "med"\)/);
  assert.match(storefront, /stockQuantity.*=== 0/);
  assert.match(storefront, /disabled=\{outOfStock \|\| buying \|\| cartPending\}/);
  assert.match(storefront, /isAvailableForDelivery === true/);
  assert.doesNotMatch(card, /storefrontMobileCompact|storefrontCardColors|presentationVariant/);
});

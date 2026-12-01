import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { SHOW_PUBLIC_PUBLISH_DATE } from "../src/config/publicDisplay.js";

const root = process.cwd();

test("public publish dates are disabled centrally and remain behind the setting", () => {
  const card = fs.readFileSync(path.join(root, "src", "components", "ProductCard.jsx"), "utf8");
  const detail = fs.readFileSync(path.join(root, "src", "pages", "ProductDetail.jsx"), "utf8");
  const quoteRequest = fs.readFileSync(path.join(root, "src", "pages", "QuoteRequestDetail.jsx"), "utf8");

  assert.equal(SHOW_PUBLIC_PUBLISH_DATE, false);
  assert.equal((card.match(/SHOW_PUBLIC_PUBLISH_DATE && \(/g) || []).length, 2);
  assert.match(card, /SHOW_PUBLIC_PUBLISH_DATE && \([\s\S]*?timeAgo\(product\.publishedAt, product\.createdAt\)/);
  assert.match(detail, /SHOW_PUBLIC_PUBLISH_DATE && \([\s\S]*?new Date\(p\.publishedAt \|\| p\.createdAt\)\.toLocaleDateString/);
  assert.doesNotMatch(quoteRequest, /SHOW_PUBLIC_PUBLISH_DATE/);
  assert.match(quoteRequest, /تاريخ النشر[\s\S]*?new Date\(item\.createdAt\)\.toLocaleDateString/);
});

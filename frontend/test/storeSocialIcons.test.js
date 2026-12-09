import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const frontendRoot = fs.existsSync(path.join(process.cwd(), "src"))
  ? process.cwd()
  : path.join(process.cwd(), "frontend");
const surface = fs.readFileSync(path.join(frontendRoot, "src", "components", "StoreSurface.jsx"), "utf8");

test("the shared storefront footer names each social channel and isolates external links", () => {
  for (const platform of ["facebook", "instagram", "tiktok", "youtube", "whatsappChannel"]) {
    assert.match(surface, new RegExp(`${platform}: "[^"]+"`));
  }
  assert.match(surface, /Object\.entries\(socialLabels\)/);
  assert.match(surface, /href=\{item\.href\}/);
  assert.match(surface, /"noreferrer"/);
  assert.match(surface, /id="store-contact"/);
});

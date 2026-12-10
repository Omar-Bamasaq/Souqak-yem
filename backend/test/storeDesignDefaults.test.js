import test from "node:test";
import assert from "node:assert/strict";
import { getDefaultStoreTemplateId } from "../src/services/storeDesigns.js";

test("stable store identifiers distribute across each default template", () => {
  const ids = Array.from({ length: 128 }, (_, index) => index.toString(16).padStart(24, "0"));
  const selected = ids.map(getDefaultStoreTemplateId);
  assert.deepEqual(new Set(selected), new Set(["market", "editorial", "pulse", "hearth"]));
  assert.deepEqual(ids.map(getDefaultStoreTemplateId), selected);
});

test("missing store identifiers use the first available default template", () => {
  assert.equal(getDefaultStoreTemplateId(""), "market");
  assert.equal(getDefaultStoreTemplateId(null), "market");
});

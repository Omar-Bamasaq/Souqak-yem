import test from "node:test";
import assert from "node:assert/strict";
import { isTextInsertionWithinLimit } from "../src/utils/textLength.js";

test("text insertion accepts the exact UTF-16 limit and rejects an over-limit paste without truncation", () => {
  assert.equal(isTextInsertionWithinLimit("a".repeat(999), 999, 999, "b", 1000), true);
  assert.equal(isTextInsertionWithinLimit("a".repeat(1000), 1000, 1000, "b", 1000), false);
  assert.equal(isTextInsertionWithinLimit("a".repeat(999), 999, 999, "bc", 1000), false);
});

test("text insertion counts Arabic, emoji, and newlines like Mongoose string length", () => {
  assert.equal("😀".length, 2);
  assert.equal(isTextInsertionWithinLimit("ا".repeat(998), 998, 998, "😀", 1000), true);
  assert.equal(isTextInsertionWithinLimit("ا".repeat(999), 999, 999, "😀", 1000), false);
  assert.equal(isTextInsertionWithinLimit("ا".repeat(999), 999, 999, "\n", 1000), true);
});

test("text insertion permits replacing selected text when the replacement fits", () => {
  assert.equal(isTextInsertionWithinLimit("a".repeat(1000), 200, 300, "😀".repeat(50), 1000), true);
  assert.equal(isTextInsertionWithinLimit("a".repeat(1000), 200, 300, "😀".repeat(51), 1000), false);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  STORE_FIELD_LIMITS,
  validateStoreDescription
} from "../src/utils/storeValidation.js";

const backendValidationPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../backend/src/utils/storeValidation.js"
);

test("Frontend field limits match Backend limits when the Backend source is available", async (t) => {
  try {
    await fs.access(backendValidationPath);
  } catch (error) {
    if (error.code === "ENOENT") {
      t.skip("Backend validation source is not included in this isolated Frontend workspace.");
      return;
    }
    throw error;
  }

  const backendValidation = await import(pathToFileURL(backendValidationPath).href);
  assert.deepEqual(STORE_FIELD_LIMITS, backendValidation.STORE_FIELD_LIMITS);
  assert.deepEqual(
    validateStoreDescription("😀".repeat(500)),
    backendValidation.validateStoreDescription("😀".repeat(500))
  );
  assert.deepEqual(
    validateStoreDescription("😀".repeat(501)),
    backendValidation.validateStoreDescription("😀".repeat(501))
  );
});

test("Frontend description guard uses the Backend-compatible UTF-16 length limit", () => {
  assert.equal(validateStoreDescription("a".repeat(1000)).valid, true);
  assert.equal(validateStoreDescription("a".repeat(1001)).valid, false);
  assert.equal(validateStoreDescription("😀".repeat(500)).valid, true);
  assert.equal(validateStoreDescription("😀".repeat(501)).valid, false);
});

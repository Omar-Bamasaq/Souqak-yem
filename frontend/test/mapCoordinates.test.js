import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseMapCoordinates, parsePastedMapCoordinates } from "../src/components/mapCoordinates.js";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(testDirectory, "..");

test("map coordinates can be omitted when no exact location is needed", () => {
  assert.deepEqual(parseMapCoordinates("", ""), { valid: true, lat: null, lng: null });
});

test("map coordinates accept valid latitude and longitude", () => {
  assert.deepEqual(parseMapCoordinates("15.3694", "44.1910"), {
    valid: true,
    lat: 15.3694,
    lng: 44.191
  });
});

test("map coordinates reject values outside geographic bounds", () => {
  assert.match(parseMapCoordinates("91", "44").error, /خط العرض/);
  assert.match(parseMapCoordinates("15", "-181").error, /خط الطول/);
  assert.match(parseMapCoordinates("invalid", "44").error, /خط العرض/);
});

test("pasted Google Maps coordinates are split into latitude and longitude", () => {
  assert.deepEqual(parsePastedMapCoordinates("14.52098, 49.08873"), {
    valid: true,
    lat: 14.52098,
    lng: 49.08873
  });
});

test("pasted coordinates reject malformed or out-of-range values", () => {
  assert.match(parsePastedMapCoordinates("14.52098 49.08873").error, /Google Maps/);
  assert.match(parsePastedMapCoordinates("91, 49").error, /خط العرض/);
});

test("map picker is portaled and keeps every map action outside the parent form", () => {
  const source = fs.readFileSync(path.join(frontendRoot, "src/components/MapLocationPicker.jsx"), "utf8");
  assert.match(source, /createPortal/);
  assert.match(source, /document\.body/);
  assert.match(source, /type="button"/);
  assert.match(source, /event\.preventDefault\(\)/);
  assert.match(source, /parsePastedMapCoordinates/);
  assert.doesNotMatch(source, /<button[^>]*onClick=\{[^}]*\}>/);
});

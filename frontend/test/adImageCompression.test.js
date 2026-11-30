import test from "node:test";
import assert from "node:assert/strict";
import { shouldCompressAdImage } from "../src/lib/imageCompression.js";

test("small Android photos are compressed by dimensions when createImageBitmap is unavailable", async () => {
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  delete globalThis.createImageBitmap;
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, 4_000);
  view.setUint32(20, 2_000);
  const file = new File([bytes], "small-photo.png", { type: "image/png" });

  try {
    assert.equal(await shouldCompressAdImage(file), true);
  } finally {
    if (originalCreateImageBitmap) globalThis.createImageBitmap = originalCreateImageBitmap;
    else delete globalThis.createImageBitmap;
  }
});

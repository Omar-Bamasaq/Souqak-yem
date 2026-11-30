import test from "node:test";
import assert from "node:assert/strict";
import {
  getSupportedOutputMimeType,
  ImagePreparationError,
  inspectImageFile,
  normalizeImageUploadFile,
  prepareFilesForUpload
} from "../src/lib/imageCompression.js";

function pngFile(width, height, { name = "photo.png", type = "image/png", size } = {}) {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  const file = new File([bytes], name, { type });
  if (!size) return file;
  return { ...file, size, slice: file.slice.bind(file) };
}

function jpegFile(width, height, { name = "photo.jpg", type = "image/jpeg" } = {}) {
  const bytes = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x11, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
    0xff, 0xd9
  ]);
  return new File([bytes], name, { type });
}

function heifFile() {
  return new File([
    new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])
  ], "camera-photo.jpg", { type: "image/jpeg" });
}

function webpFile(width, height) {
  const bytes = new Uint8Array(30);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0);
  bytes.set([0x57, 0x45, 0x42, 0x50], 8);
  bytes.set([0x56, 0x50, 0x38, 0x58], 12);
  bytes[24] = (width - 1) & 0xff;
  bytes[25] = ((width - 1) >> 8) & 0xff;
  bytes[26] = ((width - 1) >> 16) & 0xff;
  bytes[27] = (height - 1) & 0xff;
  bytes[28] = ((height - 1) >> 8) & 0xff;
  bytes[29] = ((height - 1) >> 16) & 0xff;
  return new File([bytes], "camera-upload", { type: "" });
}

test("normalizes the MIME and extension from the detected image bytes, not the filename", async () => {
  const mislabeledPng = pngFile(320, 240, { name: "photo.jpg", type: "image/jpeg" });
  const [normalized] = await prepareFilesForUpload([mislabeledPng], { requireImage: true });

  assert.equal(normalized.name, "upload-image-1.png");
  assert.equal(normalized.type, "image/png");
  assert.equal(normalized.size, mislabeledPng.size);
});

test("recognizes an image with no MIME or recognized extension from its content", async () => {
  const file = jpegFile(320, 240, { name: "camera-upload", type: "" });
  const [normalized] = await prepareFilesForUpload([file], { requireImage: true });

  assert.equal(normalized.name, "upload-image-1.jpg");
  assert.equal(normalized.type, "image/jpeg");
});

test("recognizes WebP content and reads its dimensions from the image header", async () => {
  const file = webpFile(640, 480);
  const inspected = await inspectImageFile(file);

  assert.deepEqual(inspected, { format: "webp", width: 640, height: 480 });
});

test("uses an Image decoder when createImageBitmap is unavailable and releases its object URL", async () => {
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  const originalImage = globalThis.Image;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  let revokedUrl = null;
  let decodeFails = false;
  delete globalThis.createImageBitmap;
  globalThis.Image = class {
    set src(value) {
      this.source = value;
      queueMicrotask(() => (decodeFails ? this.onerror?.() : this.onload?.()));
    }
    removeAttribute() {
      this.source = "";
    }
  };
  URL.createObjectURL = () => "blob:test-image";
  URL.revokeObjectURL = (value) => { revokedUrl = value; };

  try {
    await prepareFilesForUpload([jpegFile(320, 240)], { requireImage: true });
    assert.equal(revokedUrl, "blob:test-image");
    decodeFails = true;
    await assert.rejects(
      prepareFilesForUpload([jpegFile(320, 240)], { requireImage: true }),
      (error) => error instanceof ImagePreparationError
        && error.code === "IMAGE_CORRUPT"
        && error.imageIndex === 1
        && error.fileName === "photo.jpg"
    );
    assert.equal(revokedUrl, "blob:test-image");
  } finally {
    if (originalCreateImageBitmap) globalThis.createImageBitmap = originalCreateImageBitmap;
    else delete globalThis.createImageBitmap;
    if (originalImage) globalThis.Image = originalImage;
    else delete globalThis.Image;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  }
});

test("detects oversized dimensions before any browser image decoder is available", async () => {
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  delete globalThis.createImageBitmap;

  try {
    await assert.rejects(
      inspectImageFile(pngFile(12_001, 2_000)),
      (error) => error instanceof ImagePreparationError && error.code === "IMAGE_DIMENSIONS_EXCEEDED"
    );
    await assert.rejects(
      inspectImageFile(pngFile(8_000, 6_000)),
      (error) => error instanceof ImagePreparationError && error.code === "IMAGE_DIMENSIONS_EXCEEDED"
    );
  } finally {
    if (originalCreateImageBitmap) globalThis.createImageBitmap = originalCreateImageBitmap;
    else delete globalThis.createImageBitmap;
  }
});

test("detects HEIC/HEIF from its actual file signature despite misleading metadata", async () => {
  await assert.rejects(
    inspectImageFile(heifFile()),
    (error) => error instanceof ImagePreparationError && error.code === "IMAGE_HEIF_UNSUPPORTED"
  );
});

test("rejects corrupt image bytes and image inputs exceeding the local processing bound", async () => {
  await assert.rejects(
    inspectImageFile(new File(["not an image"], "broken.png", { type: "image/png" })),
    (error) => error instanceof ImagePreparationError && error.code === "IMAGE_CONTENT_INVALID"
  );

  await assert.rejects(
    inspectImageFile({ name: "huge.jpg", size: 25 * 1024 * 1024 + 1 }),
    (error) => error instanceof ImagePreparationError && error.code === "IMAGE_SOURCE_TOO_LARGE"
  );
});

test("does not infer image MIME from an unverified extension", () => {
  assert.throws(
    () => normalizeImageUploadFile(new File(["not an image"], "photo.png", { type: "" })),
    (error) => error instanceof ImagePreparationError && error.code === "IMAGE_FORMAT_UNSUPPORTED"
  );
  const jpegByMime = normalizeImageUploadFile(
    new File(["jpeg"], "photo.jpeg", { type: "image/jpg" })
  );
  assert.equal(jpegByMime.name, "upload-image-1.jpg");
  assert.equal(jpegByMime.type, "image/jpeg");
});

test("falls back to JPEG output when browser WebP encoding is unavailable", () => {
  const originalDocument = globalThis.document;
  globalThis.document = {
    createElement: () => ({ toDataURL: () => "data:image/png;base64," })
  };

  try {
    assert.equal(getSupportedOutputMimeType("image/webp"), "image/jpeg");
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

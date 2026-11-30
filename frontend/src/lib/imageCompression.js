import imageCompression from "browser-image-compression";

const MAX_IMAGE_PIXELS = 40_000_000;
const MAX_IMAGE_DIMENSION = 12_000;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const IMAGE_HEADER_BYTES = 1024 * 1024;
const SUPPORTED_IMAGE_FORMATS = new Set(["jpeg", "png", "webp"]);
const FORMAT_DETAILS = {
  jpeg: { mimeType: "image/jpeg", extension: "jpg" },
  png: { mimeType: "image/png", extension: "png" },
  webp: { mimeType: "image/webp", extension: "webp" }
};

export class ImagePreparationError extends Error {
  constructor(code, message, { file, index, cause } = {}) {
    const fileName = String(file?.name || "").trim();
    super(fileName ? `الصورة "${fileName}": ${message}` : message);
    this.name = "ImagePreparationError";
    this.code = code;
    this.fileName = fileName;
    this.imageIndex = Number.isInteger(index) ? index + 1 : null;
    if (cause) this.cause = cause;
  }
}

export function supportsWebp() {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return canvas.toDataURL("image/webp").startsWith("data:image/webp");
  } catch {
    return false;
  }
}

export function getSupportedOutputMimeType(requestedType) {
  return requestedType === "image/webp" && !supportsWebp() ? "image/jpeg" : requestedType;
}

export function isImageFile(file) {
  if (!file) return false;
  const type = String(file.type || "").toLowerCase();
  const name = String(file.name || "").toLowerCase();
  return type.startsWith("image/") || /\.(?:jpe?g|jfif|png|webp|heic|heif)$/i.test(name);
}

export function isPdfFile(file) {
  if (!file) return false;
  const type = String(file.type || "").toLowerCase();
  const name = String(file.name || "").toLowerCase();
  return type === "application/pdf" || name.endsWith(".pdf");
}

function isHeifBrand(brand) {
  return /^(?:heic|heix|hevc|hevx|heif|heis|hevm|heim|mif1|msf1)$/i.test(brand);
}

function identifyImageFormat(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }
  if (
    bytes.length >= 8
    && bytes[0] === 0x89
    && bytes[1] === 0x50
    && bytes[2] === 0x4e
    && bytes[3] === 0x47
    && bytes[4] === 0x0d
    && bytes[5] === 0x0a
    && bytes[6] === 0x1a
    && bytes[7] === 0x0a
  ) {
    return "png";
  }
  if (
    bytes.length >= 12
    && String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF"
    && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP"
  ) {
    return "webp";
  }
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(4, 8)) === "ftyp") {
    const brands = [];
    for (let offset = 8; offset + 4 <= Math.min(bytes.length, 64); offset += 4) {
      brands.push(String.fromCharCode(...bytes.subarray(offset, offset + 4)));
    }
    if (brands.some((brand) => /^(?:avif|avis)$/i.test(brand))) return "unsupported";
    if (brands.some(isHeifBrand)) return "heif";
  }
  if (bytes.length >= 6) {
    const gifHeader = String.fromCharCode(...bytes.subarray(0, 6));
    if (gifHeader === "GIF87a" || gifHeader === "GIF89a") return "unsupported";
  }
  return null;
}

function jpegDimensions(bytes) {
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) break;
    const marker = bytes[offset];
    offset += 1;

    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (offset + 2 > bytes.length) break;

    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > bytes.length) break;
    const isStartOfFrame = [
      0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
      0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf
    ].includes(marker);
    if (isStartOfFrame && segmentLength >= 7) {
      return {
        height: (bytes[offset + 3] << 8) | bytes[offset + 4],
        width: (bytes[offset + 5] << 8) | bytes[offset + 6]
      };
    }
    offset += segmentLength;
  }
  return null;
}

function pngDimensions(bytes) {
  if (
    bytes.length < 24
    || bytes[12] !== 0x49
    || bytes[13] !== 0x48
    || bytes[14] !== 0x44
    || bytes[15] !== 0x52
  ) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function webpDimensions(bytes) {
  if (bytes.length < 30) return null;
  const chunk = String.fromCharCode(...bytes.subarray(12, 16));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (chunk === "VP8X") {
    return {
      width: 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16),
      height: 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16)
    };
  }
  if (chunk === "VP8 " && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
    return {
      width: view.getUint16(26, true) & 0x3fff,
      height: view.getUint16(28, true) & 0x3fff
    };
  }
  if (chunk === "VP8L" && bytes[20] === 0x2f) {
    const b1 = bytes[21];
    const b2 = bytes[22];
    const b3 = bytes[23];
    const b4 = bytes[24];
    return {
      width: 1 + (((b2 & 0x3f) << 8) | b1),
      height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6))
    };
  }
  return null;
}

function getImageDimensions(bytes, format) {
  if (format === "jpeg") return jpegDimensions(bytes);
  if (format === "png") return pngDimensions(bytes);
  if (format === "webp") return webpDimensions(bytes);
  return null;
}

function validateDimensions(file, index, dimensions) {
  const { width, height } = dimensions || {};
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    throw new ImagePreparationError("IMAGE_CORRUPT", "تعذر قراءة أبعادها؛ قد تكون الصورة تالفة.", { file, index });
  }
  if (
    width > MAX_IMAGE_DIMENSION
    || height > MAX_IMAGE_DIMENSION
    || width * height > MAX_IMAGE_PIXELS
  ) {
    throw new ImagePreparationError(
      "IMAGE_DIMENSIONS_EXCEEDED",
      "أبعادها تتجاوز الحد الآمن المسموح به. صغّر الصورة ثم أعد المحاولة.",
      { file, index }
    );
  }
  return { width, height };
}

export async function inspectImageFile(file, index = 0, { maxSourceBytes = MAX_SOURCE_BYTES } = {}) {
  if (!file || !Number.isFinite(file.size) || file.size <= 0) {
    throw new ImagePreparationError("IMAGE_EMPTY", "الملف فارغ أو غير صالح.", { file, index });
  }
  if (file.size > maxSourceBytes) {
    throw new ImagePreparationError(
      "IMAGE_SOURCE_TOO_LARGE",
      "حجمها يتجاوز 25 ميجابايت، ولا يمكن تجهيزها بأمان على هذا الجهاز.",
      { file, index }
    );
  }

  let bytes;
  try {
    bytes = new Uint8Array(await file.slice(0, IMAGE_HEADER_BYTES).arrayBuffer());
  } catch (error) {
    throw new ImagePreparationError("IMAGE_READ_FAILED", "تعذر قراءة محتوى الملف.", { file, index, cause: error });
  }

  const format = identifyImageFormat(bytes);
  if (format === "heif") {
    throw new ImagePreparationError(
      "IMAGE_HEIF_UNSUPPORTED",
      "صيغة HEIC/HEIF غير مدعومة. حوّلها إلى JPG أو PNG على جهازك ثم أعد المحاولة.",
      { file, index }
    );
  }
  if (format === "unsupported") {
    throw new ImagePreparationError(
      "IMAGE_FORMAT_UNSUPPORTED",
      "هذه الصيغة غير مدعومة. استخدم JPG أو PNG أو WebP.",
      { file, index }
    );
  }
  if (!SUPPORTED_IMAGE_FORMATS.has(format)) {
    const declaredImage = isImageFile(file);
    throw new ImagePreparationError(
      declaredImage ? "IMAGE_CONTENT_INVALID" : "IMAGE_FORMAT_UNSUPPORTED",
      declaredImage
        ? "محتوى الملف لا يطابق صورة JPG أو PNG أو WebP صالحة."
        : "صيغة الصورة غير مدعومة. استخدم JPG أو PNG أو WebP.",
      { file, index }
    );
  }

  const dimensions = validateDimensions(file, index, getImageDimensions(bytes, format));
  return { format, ...dimensions };
}

async function verifyImageDecodes(file, index) {
  if (typeof createImageBitmap === "function") {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
      if (!bitmap.width || !bitmap.height) throw new Error("Missing image dimensions");
      return;
    } catch (error) {
      if (typeof Image !== "function") {
        throw new ImagePreparationError("IMAGE_CORRUPT", "تعذر فك ترميزها؛ قد تكون الصورة تالفة.", { file, index, cause: error });
      }
    } finally {
      bitmap?.close();
    }
  }

  if (typeof Image !== "function" || typeof URL?.createObjectURL !== "function") return;
  const objectUrl = URL.createObjectURL(file);
  const image = new Image();
  image.decoding = "async";
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Image decoding failed"));
      image.src = objectUrl;
    });
  } catch (error) {
    throw new ImagePreparationError("IMAGE_CORRUPT", "تعذر فك ترميزها؛ قد تكون الصورة تالفة.", { file, index, cause: error });
  } finally {
    image.onload = null;
    image.onerror = null;
    image.removeAttribute("src");
    URL.revokeObjectURL(objectUrl);
  }
}

export async function shouldCompressAdImage(file, isHeic = false) {
  if (!file) return false;
  if (isHeic) return true;
  const image = await inspectImageFile(file);
  return file.size > 500 * 1024 || image.width > 1600 || image.height > 1600;
}

export function normalizeImageUploadFile(file, index = 0, format) {
  const mimeType = String(file?.type || "").toLowerCase();
  const normalizedFormat = format || ({
    "image/jpg": "jpeg",
    "image/jpeg": "jpeg",
    "image/png": "png",
    "image/webp": "webp"
  })[mimeType];
  const details = FORMAT_DETAILS[normalizedFormat];
  if (!details) {
    throw new ImagePreparationError(
      "IMAGE_FORMAT_UNSUPPORTED",
      "صيغة الصورة غير مدعومة. استخدم JPG أو PNG أو WebP.",
      { file, index }
    );
  }

  return new File([file], `upload-image-${index + 1}.${details.extension}`, {
    type: details.mimeType,
    lastModified: file.lastModified || Date.now()
  });
}

export async function compressImageFile(file, options = {}) {
  if (!file || (!isImageFile(file) && !options.sourceMetadata)) return file;

  const index = Number.isInteger(options.index) ? options.index : 0;
  const source = options.sourceMetadata || await inspectImageFile(file, index, options);
  const maxWidthOrHeight = options.maxWidthOrHeight ?? 1800;
  const maxOutputBytes = options.maxUploadBytes ?? MAX_UPLOAD_BYTES;
  const shouldCompress = options.forceCompression === true
    || file.size > (options.compressAboveBytes ?? 500 * 1024)
    || source.width > maxWidthOrHeight
    || source.height > maxWidthOrHeight
    || file.size > maxOutputBytes;

  if (!shouldCompress) {
    await verifyImageDecodes(file, index);
    return normalizeImageUploadFile(file, index, source.format);
  }

  const requestedType = options.fileType || (supportsWebp() ? "image/webp" : "image/jpeg");
  const fileType = getSupportedOutputMimeType(requestedType);
  const compressionOptions = {
    maxSizeMB: options.maxSizeMB ?? 0.9,
    maxWidthOrHeight,
    useWebWorker: options.useWebWorker ?? true,
    initialQuality: options.initialQuality ?? 0.85,
    fileType,
    alwaysKeepResolution: false,
    maxIteration: options.maxIteration ?? 10,
    onProgress: options.onProgress
  };

  let compressed;
  try {
    compressed = await imageCompression(file, compressionOptions);
  } catch (error) {
    try {
      await verifyImageDecodes(file, index);
    } catch (decodeError) {
      throw decodeError;
    }
    throw new ImagePreparationError(
      "IMAGE_COMPRESSION_FAILED",
      "تعذر ضغطها في المتصفح. جرّب صورة JPG أو PNG أصغر حجمًا.",
      { file, index, cause: error }
    );
  }
  if (!compressed || compressed.size > maxOutputBytes) {
    throw new ImagePreparationError(
      "IMAGE_OUTPUT_TOO_LARGE",
      "ظل حجمها أكبر من 5 ميجابايت بعد الضغط. اختر صورة أصغر.",
      { file, index }
    );
  }

  const compressedFile = new File([compressed], file.name || `upload-image-${index + 1}`, {
    type: compressed.type || "",
    lastModified: file.lastModified || Date.now()
  });
  const output = await inspectImageFile(compressedFile, index, { maxSourceBytes: maxOutputBytes });
  await verifyImageDecodes(compressedFile, index);
  return normalizeImageUploadFile(compressedFile, index, output.format);
}

export async function prepareReceiptImage(file) {
  const sourceMetadata = await inspectImageFile(file);
  const targetType = supportsWebp() ? "image/webp" : "image/jpeg";
  return compressImageFile(file, {
    sourceMetadata,
    forceCompression: true,
    maxSizeMB: 1,
    maxUploadBytes: 2 * 1024 * 1024,
    maxWidthOrHeight: 1800,
    initialQuality: 0.85,
    fileType: targetType
  });
}

export async function prepareFilesForUpload(files, options = {}) {
  const prepared = [];
  const items = Array.isArray(files) ? files : [files];

  for (let index = 0; index < items.length; index += 1) {
    const file = items[index];
    if (!file) continue;

    if (isPdfFile(file) && options.requireImage !== true) {
      prepared.push(file);
      continue;
    }

    const declaredImage = isImageFile(file);
    let isImage = declaredImage || options.requireImage === true;
    if (!isImage && typeof file.slice === "function") {
      const signature = new Uint8Array(await file.slice(0, 32).arrayBuffer());
      isImage = SUPPORTED_IMAGE_FORMATS.has(identifyImageFormat(signature))
        || identifyImageFormat(signature) === "heif";
    }
    if (!isImage) {
      prepared.push(file);
      continue;
    }

    const onProgress = options.onProgress;
    if (typeof onProgress === "function") {
      onProgress({ index, total: items.length, progress: 0, fileName: file.name });
    }

    const sourceMetadata = await inspectImageFile(file, index, options);
    const compressed = await compressImageFile(file, {
      ...options,
      index,
      sourceMetadata,
      maxSizeMB: options.maxSizeMB ?? 0.9,
      maxWidthOrHeight: options.maxWidthOrHeight ?? 1800,
      initialQuality: options.initialQuality ?? 0.85,
      fileType: options.fileType ?? (supportsWebp() ? "image/webp" : "image/jpeg"),
      useWebWorker: options.useWebWorker ?? true,
      maxIteration: options.maxIteration ?? 10,
      onProgress: (progress) => {
        if (typeof onProgress === "function") {
          onProgress({ index, total: items.length, progress, fileName: file.name });
        }
      }
    });
    prepared.push(compressed);
  }

  return prepared;
}

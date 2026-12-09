import { Router } from "express";
import path from "node:path";
import { z } from "zod";
import auth from "../middleware/auth.js";
import { createSafeUpload } from "../middleware/upload.js";
import { storeDesignMediaDirectory } from "../config/uploadPaths.js";
import StoreDesignMedia from "../models/StoreDesignMedia.js";
import {
  StoreDesignError, getDesignStore, isPublishedStoreMedia, previewStoreDesign,
  publishStoreDesign, readStoreDesign, saveStoreDesign
} from "../services/storeDesigns.js";
import { STORE_OBJECT_ID, storeDesignContract } from "../utils/storeDesignContract.js";

const releaseId = z.string().regex(/^[a-zA-Z0-9_-]{8,80}$/);
const revision = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1);
const savePayload = z.strictObject({ expectedRevision: revision, design: storeDesignContract });
const releasePayload = z.strictObject({ expectedRevision: revision });
const previewPayload = z.strictObject({ design: storeDesignContract });
const mediaVariants = new Set(["full", "med", "thumb"]);
const variantFilename = /^public-[a-f0-9-]+(?:\.(?:med|thumb))?\.webp$/i;

function parse(schema, input) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new StoreDesignError(400, "STORE_DESIGN_INPUT_INVALID", parsed.error.issues.map(issue => ({
      path: issue.path.join("."), message: issue.message
    })));
  }
  return parsed.data;
}

function noStore(_req, res, next) {
  res.set("Cache-Control", "private, no-store");
  next();
}

function endpoint(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(error => {
    if (error instanceof StoreDesignError) {
      return res.status(error.status).json({ error: error.code, code: error.code, details: error.details });
    }
    next(error);
  });
}

function ownerId(req) {
  if (!req.user?.id) throw new StoreDesignError(401, "UNAUTHORIZED");
  return req.user.id;
}

function mediaMetadata(media, storeId) {
  const id = String(media._id);
  return { id, name: media.name, createdAt: media.createdAt, preview: `store-design-preview/${storeId}/${id}/thumb` };
}

function mediaLocation(directory, storeId, name) {
  return path.join(directory, String(storeId), name);
}

export function createStoreDesignRouters({ authenticate = auth, mediaDirectory = storeDesignMediaDirectory } = {}) {
  const owner = Router();
  const files = Router();
  const receiveImage = createSafeUpload({
    destinationForFile: (_file, req) => mediaLocation(mediaDirectory, req.designStoreId, ""),
    limits: { files: 1, fields: 0, fileSize: 5 * 1024 * 1024 },
    publicImageVariants: true
  }).single("image");

  owner.use(noStore, authenticate);
  owner.get("/:storeId/draft", endpoint(async (req, res) => {
    res.json(await readStoreDesign(req.params.storeId, ownerId(req)));
  }));
  owner.put("/:storeId/draft", endpoint(async (req, res) => {
    const payload = parse(savePayload, req.body);
    res.json(await saveStoreDesign(req.params.storeId, ownerId(req), payload));
  }));
  owner.get("/:storeId/preview", endpoint(async (req, res) => {
    res.json(await previewStoreDesign(req.params.storeId, ownerId(req)));
  }));
  owner.post("/:storeId/preview", endpoint(async (req, res) => {
    const { design } = parse(previewPayload, req.body);
    res.json(await previewStoreDesign(req.params.storeId, ownerId(req), design));
  }));
  owner.post("/:storeId/publish", endpoint(async (req, res) => {
    const payload = parse(releasePayload, req.body);
    const key = parse(releaseId, req.get("Idempotency-Key"));
    const release = await publishStoreDesign(req.params.storeId, ownerId(req), { ...payload, key });
    res.status(release.replayed ? 200 : 201).json(release);
  }));
  owner.post("/:storeId/releases/:releaseId/restore", endpoint(async (req, res) => {
    const payload = parse(releasePayload, req.body);
    const key = parse(releaseId, req.get("Idempotency-Key"));
    const restoreId = parse(releaseId, req.params.releaseId);
    const release = await publishStoreDesign(req.params.storeId, ownerId(req), { ...payload, key, restoreId });
    res.status(release.replayed ? 200 : 201).json(release);
  }));
  owner.get("/:storeId/media", endpoint(async (req, res) => {
    const store = await getDesignStore(req.params.storeId, { userId: ownerId(req) });
    const before = req.query.before === undefined ? null : parse(z.string().regex(STORE_OBJECT_ID), req.query.before);
    const media = await StoreDesignMedia.find({ storeId: store._id, ...(before ? { _id: { $lt: before } } : {}) })
      .select("_id name createdAt").sort({ _id: -1 }).limit(25).lean();
    const page = media.slice(0, 24).map(item => mediaMetadata(item, store._id));
    res.json({ items: page, next: media.length === 25 ? page.at(-1).id : null });
  }));
  owner.post("/:storeId/media", endpoint(async (req, _res, next) => {
    const store = await getDesignStore(req.params.storeId, { userId: ownerId(req) });
    req.designStoreId = store._id;
    next();
  }), receiveImage, endpoint(async (req, res) => {
    if (!req.file?.imageVariants) throw new StoreDesignError(400, "STORE_DESIGN_IMAGE_REQUIRED");
    const store = await getDesignStore(req.designStoreId, { userId: ownerId(req) });
    const media = await StoreDesignMedia.create({
      storeId: store._id,
      variants: req.file.imageVariants,
      name: path.basename(String(req.file.originalname || "").replaceAll("\\", "/")).slice(0, 120)
    });
    res.status(201).json(mediaMetadata(media, store._id));
  }));

  function serveImage(preview) {
    return endpoint(async (req, res, next) => {
      const { storeId, assetId, variant } = req.params;
      if (!STORE_OBJECT_ID.test(assetId) || !mediaVariants.has(variant)) throw new StoreDesignError(404, "STORE_DESIGN_MEDIA_NOT_FOUND");
      const store = await getDesignStore(storeId, preview ? { userId: ownerId(req) } : {});
      if (!preview && !await isPublishedStoreMedia(store._id, assetId.toLowerCase())) {
        throw new StoreDesignError(404, "STORE_DESIGN_MEDIA_NOT_FOUND");
      }
      const media = await StoreDesignMedia.findOne({ _id: assetId, storeId: store._id }).select("variants").lean();
      const name = media?.variants?.[variant];
      if (!name || !variantFilename.test(name)) throw new StoreDesignError(404, "STORE_DESIGN_MEDIA_NOT_FOUND");
      res.type("image/webp").set("X-Content-Type-Options", "nosniff");
      res.sendFile(mediaLocation(mediaDirectory, store._id, name), { cacheControl: false, lastModified: false }, error => {
        if (error && !res.headersSent && error.status === 404) res.status(404).json({ error: "STORE_DESIGN_MEDIA_NOT_FOUND" });
        else if (error) next(error);
      });
    });
  }

  files.get("/store-design-media/:storeId/:assetId/:variant", noStore, serveImage(false));
  files.get("/store-design-preview/:storeId/:assetId/:variant", noStore, authenticate, serveImage(true));
  return { owner, files };
}

export const storeDesignRouters = createStoreDesignRouters();

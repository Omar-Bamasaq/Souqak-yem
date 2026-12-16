import crypto from "crypto";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import mongoose from "mongoose";
import AdminCampaignMedia from "../models/AdminCampaignMedia.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";
import { campaignMediaDirectory } from "../config/uploadPaths.js";

export function mediaPublicUrl(media, variant = "original") {
  const name = media?.variants?.[variant] || media?.variants?.original;
  return name ? `/api/admin/campaign-media/${media._id}/file/${variant}` : null;
}

export async function createCampaignMediaRecord({ file, actorId, metadata = {} }) {
  const buffer = await fs.promises.readFile(file.path);
  const image = await sharp(buffer, { failOn: "warning", limitInputPixels: 40_000_000 }).metadata();
  const checksum = crypto.createHash("sha256").update(buffer).digest("hex");
  const existing = await AdminCampaignMedia.findOne({ checksum, status: { $ne: "archived" } }).lean();
  if (existing) {
    await fs.promises.rm(file.path, { force: true });
    for (const variant of Object.values(file.imageVariants || {})) {
      await fs.promises.rm(path.join(campaignMediaDirectory, variant), { force: true });
    }
    return existing;
  }
  const name = String(metadata.name || file.originalname || "صورة حملة").trim().slice(0, 160);
  return AdminCampaignMedia.create({
    storageKey: `campaign-media/${file.filename}`,
    variants: {
      original: file.filename,
      small: file.imageVariants?.thumb || null,
      medium: file.imageVariants?.med || null,
      large: file.imageVariants?.full || null
    },
    mimeType: file.mimetype,
    bytes: file.size,
    width: image.width,
    height: image.height,
    checksum,
    ownerId: actorId,
    name,
    description: String(metadata.description || "").trim().slice(0, 1_000),
    altText: String(metadata.altText || "").trim().slice(0, 300),
    tags: Array.isArray(metadata.tags) ? [...new Set(metadata.tags.map((tag) => String(tag).trim().toLowerCase()).filter(Boolean))].slice(0, 20) : [],
    status: "ready"
  });
}

export async function getCampaignMediaUsage(mediaId) {
  if (!mongoose.isObjectIdOrHexString(mediaId)) throw new Error("Invalid media ID");
  const revisions = await AdminCampaignRevision.find({
    $or: [{ "content.imageMediaId": mediaId }, { mediaIds: mediaId }]
  })
    .select("_id campaignId version publishedAt")
    .populate("campaignId", "name key status")
    .sort({ publishedAt: -1, version: -1 })
    .lean();
  return revisions;
}

export async function deleteCampaignMedia(mediaId) {
  const usage = await getCampaignMediaUsage(mediaId);
  if (usage.length) throw new Error("لا يمكن حذف صورة مستخدمة في حملة أو نسخة تاريخية.");
  const media = await AdminCampaignMedia.findById(mediaId);
  if (!media) throw new Error("Media not found");
  for (const filename of Object.values(media.variants).filter(Boolean)) {
    await fs.promises.rm(path.join(campaignMediaDirectory, filename), { force: true });
  }
  await media.deleteOne();
  return { deleted: true };
}

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import sharp from "sharp";
import AdminCampaign from "../models/AdminCampaign.js";
import AdminCampaignMigrationLedger from "../models/AdminCampaignMigrationLedger.js";
import AdminCampaignMedia from "../models/AdminCampaignMedia.js";
import AdminCampaignPlacement from "../models/AdminCampaignPlacement.js";
import AdminCampaignRevision from "../models/AdminCampaignRevision.js";
import User from "../models/User.js";
import { ADMIN_CAMPAIGN_PLACEMENTS } from "../config/adminCampaigns.js";
import {
  LEGACY_CAMPAIGN_CATALOG,
  LEGACY_CAMPAIGN_MIGRATION_SOURCE,
  LEGACY_CAMPAIGN_MIGRATION_VERSION
} from "../config/adminCampaignLegacyCatalog.js";
import {
  createAdministrativeCampaignDraft
} from "./adminCampaignAdmin.js";
import {
  createAdministrativeCampaignRevision,
  publishAdministrativeCampaignRevision
} from "./adminCampaignRevisions.js";
import {
  ensureMissingAdministrativeCampaignPlacements
} from "./adminCampaignPlacements.js";
import {
  isAdministrativeCampaignEmergencyActive
} from "./adminCampaignEmergency.js";
import {
  transitionAdministrativeCampaign
} from "./adminCampaignLifecycle.js";
import { campaignMediaDirectory } from "../config/uploadPaths.js";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const repositoryRoot = path.resolve(backendRoot, "..");
const EVERGREEN_END_AT = new Date("2099-12-31T23:59:59.999Z");
const MIGRATION_LEASE_MS = 5 * 60_000;
const SERVICE_CAMPAIGN_TYPE = "service_card";
const CAMPAIGN_MIGRATION_TAG = (key) => `CAM-006:${key}:v${LEGACY_CAMPAIGN_MIGRATION_VERSION}`;

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function normalizeRevision(revision) {
  const content = revision.content || {};
  const design = revision.design || {};
  const cta = revision.cta || {};
  return {
    content: {
      title: content.title || "",
      description: content.description || "",
      icon: content.icon || null,
      eyebrow: content.eyebrow || "",
      detailHeading: content.detailHeading || "",
      detailPoints: content.detailPoints || [],
      illustration: content.illustration || null,
      imageMediaId: content.imageMediaId ? String(content.imageMediaId) : null
    },
    design: {
      theme: design.theme || "adaptive",
      backgroundColor: design.backgroundColor ?? null,
      textColor: design.textColor ?? null,
      accentColor: design.accentColor ?? null,
      gradient: design.gradient || null,
      layout: design.layout || "standard",
      textAlign: design.textAlign || "right",
      imageFit: design.imageFit || "cover",
      imagePosition: design.imagePosition || "center"
    },
    cta: {
      label: cta.label || "",
      url: cta.url || null,
      kind: cta.kind || "internal"
    },
    links: revision.links || [],
    mediaIds: (revision.mediaIds || []).map(String),
    placements: revision.placements || [],
    targeting: {
      audience: revision.targeting?.audience || "all",
      categoryIds: (revision.targeting?.categoryIds || []).map(String),
      platforms: revision.targeting?.platforms || ["web", "native"]
    },
    frequency: { mode: revision.frequency?.mode || "always" },
    schedule: {
      mode: revision.schedule?.mode || "campaign_window",
      timezone: revision.schedule?.timezone || null
    },
    campaignType: revision.campaignType
  };
}

function revisionHash(revision) {
  return sha256(JSON.stringify(normalizeRevision(revision)));
}

function makeRevisionInput(definition, mediaId = null) {
  const type = definition.type || SERVICE_CAMPAIGN_TYPE;
  const design = {
    theme: "adaptive",
    layout: "service_promo",
    textAlign: "right",
    imageFit: "contain",
    imagePosition: "center",
    backgroundColor: null,
    textColor: "#ffffff",
    accentColor: "#ffffff",
    ...(definition.gradient ? { gradient: definition.gradient } : {}),
    ...(definition.design || {})
  };
  const content = {
    title: definition.content.title,
    description: definition.content.description || "",
    icon: null,
    eyebrow: definition.content.eyebrow || "",
    detailHeading: definition.content.detailHeading || "",
    detailPoints: definition.content.detailPoints || [],
    illustration: definition.content.illustration || null,
    imageMediaId: mediaId
  };
  if (definition.mediaAsset) {
    design.layout = "partner";
  }
  if (definition.type === "feed") {
    design.layout = "standard";
    design.textColor = "#ffffff";
    design.backgroundColor = definition.design.backgroundColor;
    design.accentColor = definition.design.accentColor;
  }
  return {
    type,
    revision: {
      content,
      design,
      cta: {
        label: definition.cta.label,
        url: definition.cta.url,
        kind: "internal"
      },
      links: [],
      mediaIds: mediaId ? [mediaId] : [],
      placements: definition.placements,
      targeting: { audience: "all", categoryIds: [], platforms: ["web"] },
      frequency: { mode: "always" },
      schedule: { mode: "campaign_window", timezone: "Asia/Aden" }
    }
  };
}

async function buildPartnerArtwork() {
  const amanaPath = path.join(repositoryRoot, "frontend", "public", "Amana-Logo.svg");
  const tmamPath = path.join(repositoryRoot, "frontend", "public", "tmam-full-logo.png");
  const [amana, tmam] = await Promise.all([
    fs.readFile(amanaPath),
    fs.readFile(tmamPath)
  ]);
  const [amanaLogo, tmamLogo] = await Promise.all([
    sharp(amana, { failOn: "warning", limitInputPixels: 40_000_000 })
      .resize(380, 240, { fit: "contain", withoutEnlargement: true })
      .png()
      .toBuffer(),
    sharp(tmam, { failOn: "warning", limitInputPixels: 40_000_000 })
      .resize(480, 240, { fit: "contain", withoutEnlargement: true })
      .png()
      .toBuffer()
  ]);
  const image = await sharp({
    create: {
      width: 1_280,
      height: 420,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 0 }
    }
  })
    .composite([
      { input: amanaLogo, left: 110, top: 90 },
      { input: tmamLogo, left: 650, top: 90 }
    ])
    .webp({ quality: 88, effort: 6, alphaQuality: 100 })
    .toBuffer();
  return {
    image,
    sourceHashes: {
      "frontend/public/Amana-Logo.svg": sha256(amana),
      "frontend/public/tmam-full-logo.png": sha256(tmam)
    }
  };
}

async function prepareCatalog(catalog = LEGACY_CAMPAIGN_CATALOG) {
  const partnerArtwork = await buildPartnerArtwork();
  return catalog.map((definition) => {
    const sourceHashes = definition.mediaAsset ? partnerArtwork.sourceHashes : {};
    const sourceHash = sha256(JSON.stringify({
      version: LEGACY_CAMPAIGN_MIGRATION_VERSION,
      source: LEGACY_CAMPAIGN_MIGRATION_SOURCE,
      definition,
      sourceHashes
    }));
    return {
      definition,
      sourceHash,
      mediaBuffer: definition.mediaAsset ? partnerArtwork.image : null
    };
  });
}

function makeReport({ dryRun, rollback = false }) {
  return {
    migrationVersion: LEGACY_CAMPAIGN_MIGRATION_VERSION,
    migrationSource: LEGACY_CAMPAIGN_MIGRATION_SOURCE,
    dryRun,
    rollback,
    summary: { planned: 0, created: 0, skipped: 0, conflicts: 0, failed: 0, rolledBack: 0 },
    items: []
  };
}

function addResult(report, definition, status, reason = "") {
  report.summary[status] = (report.summary[status] || 0) + 1;
  report.items.push({
    campaignKey: definition.key,
    migrationKey: definition.migrationKey,
    placements: definition.placements,
    sourcePaths: definition.sourcePaths,
    status,
    ...(reason ? { reason } : {})
  });
}

async function validateCompletedMigration(ledger, definition) {
  const campaign = await AdminCampaign.findById(ledger.campaignId).select("_id key").lean();
  if (!campaign || campaign.key !== definition.key) {
    return { status: "conflicts", reason: "completed_campaign_record_missing" };
  }
  const revision = ledger.revisionId
    ? await AdminCampaignRevision.findOne({
        _id: ledger.revisionId,
        campaignId: ledger.campaignId
      }).select("_id").lean()
    : null;
  if (!revision) return { status: "conflicts", reason: "completed_campaign_revision_missing" };
  return { status: "skipped", reason: "already_migrated" };
}

async function publishCompletedMigration({ ledger, actorId, now }) {
  if (ledger.rolledBackAt) return null;
  const [campaign, revision] = await Promise.all([
    AdminCampaign.findById(ledger.campaignId).lean(),
    AdminCampaignRevision.findOne({
      _id: ledger.revisionId,
      campaignId: ledger.campaignId
    }).lean()
  ]);
  if (!campaign || !revision || revisionHash(revision) !== ledger.revisionHash
    || campaign.endAt <= now || campaign.emergencyStopped) {
    return null;
  }

  if (campaign.status === "draft"
    && !revision.publishedAt
    && !campaign.currentRevisionId) {
    return (await publishAdministrativeCampaignRevision({
      campaignId: campaign._id,
      revisionId: revision._id,
      actorId,
      now
    })).campaign;
  }

  if (campaign.status === "scheduled"
    && revision.publishedAt
    && String(campaign.currentRevisionId) === String(revision._id)
    && campaign.startAt <= now) {
    return transitionAdministrativeCampaign({
      campaignId: campaign._id,
      toStatus: "published",
      actorId,
      now
    });
  }
  return null;
}

async function inspectEntry({ definition, sourceHash }) {
  const ledger = await AdminCampaignMigrationLedger.findOne({
    migrationKey: definition.migrationKey
  }).lean();
  if (ledger) {
    if (ledger.migrationVersion !== LEGACY_CAMPAIGN_MIGRATION_VERSION
      || ledger.sourceHash !== sourceHash
      || ledger.campaignKey !== definition.key) {
      return { status: "conflicts", reason: "migration_source_changed" };
    }
    if (ledger.status === "completed") return validateCompletedMigration(ledger, definition);
    if (ledger.status === "processing" && ledger.leaseUntil > new Date()) {
      return { status: "conflicts", reason: "migration_in_progress" };
    }
    return { status: "planned", reason: "resume_incomplete_migration" };
  }
  const existing = await AdminCampaign.findOne({ key: definition.key }).select("_id").lean();
  if (existing) return { status: "conflicts", reason: "campaign_key_already_owned" };
  return { status: "planned", reason: "not_migrated" };
}

async function validateExistingPlacements(definition) {
  const placements = await AdminCampaignPlacement.find({
    key: { $in: definition.placements }
  }).lean();
  const byKey = new Map(placements.map((placement) => [placement.key, placement]));
  for (const key of definition.placements) {
    const registry = ADMIN_CAMPAIGN_PLACEMENTS.find((item) => item.key === key);
    const placement = byKey.get(key);
    if (!registry) throw new Error(`Unknown placement ${key}`);
    if (placement && !placement.enabled) throw new Error(`Placement ${key} is disabled by administration`);
    const campaignType = definition.type || SERVICE_CAMPAIGN_TYPE;
    if (placement && !placement.allowedTypes.includes(campaignType)) {
      throw new Error(`Placement ${key} no longer allows ${campaignType}`);
    }
    if (!registry.allowedTypes.includes(campaignType)) {
      throw new Error(`Placement ${key} does not support ${campaignType}`);
    }
  }
}

async function assertMigrationActor(actorId) {
  if (!mongoose.isObjectIdOrHexString(actorId)) throw new Error("A valid migration actor ID is required");
  const actor = await User.findOne({ _id: actorId, role: "admin" }).select("_id").lean();
  if (!actor) throw new Error("The migration actor must be an existing local administrator");
}

async function writeVariant(buffer, filename, mediaDirectory) {
  const destination = path.join(mediaDirectory, filename);
  const existing = await fs.readFile(destination).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (existing) {
    if (sha256(existing) !== sha256(buffer)) {
      throw new Error(`Campaign media path already contains different bytes: ${filename}`);
    }
    return;
  }
  try {
    await fs.writeFile(destination, buffer, { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const raced = await fs.readFile(destination);
    if (sha256(raced) !== sha256(buffer)) {
      throw new Error(`Campaign media path changed concurrently: ${filename}`);
    }
  }
}

async function ensurePartnerMedia({ definition, buffer, actorId, mediaDirectory }) {
  const image = sharp(buffer, { failOn: "warning", limitInputPixels: 40_000_000 });
  const [metadata, checksum] = await Promise.all([
    image.metadata(),
    Promise.resolve(sha256(buffer))
  ]);
  const existing = await AdminCampaignMedia.findOne({
    checksum,
    status: { $ne: "archived" }
  }).lean();
  if (existing) {
    for (const filename of Object.values(existing.variants).filter(Boolean)) {
      await fs.access(path.join(mediaDirectory, filename));
    }
    return existing;
  }

  const base = `cam006-partners-${checksum.slice(0, 20)}`;
  const variants = {
    original: `${base}.webp`,
    small: `${base}.thumb.webp`,
    medium: `${base}.med.webp`,
    large: `${base}.full.webp`
  };
  const variantBuffers = await Promise.all([
    image.clone().webp({ quality: 88, effort: 6, alphaQuality: 100 }).toBuffer(),
    image.clone().resize(300, 300, { fit: "cover", withoutEnlargement: true })
      .webp({ quality: 60, effort: 6, alphaQuality: 100 }).toBuffer(),
    image.clone().resize(600, 600, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 70, effort: 6, alphaQuality: 100 }).toBuffer(),
    image.clone().resize(1_200, 1_200, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80, effort: 6, alphaQuality: 100 }).toBuffer()
  ]);
  const filenames = Object.values(variants);
  await fs.mkdir(mediaDirectory, { recursive: true });
  await Promise.all(filenames.map((filename, index) =>
    writeVariant(variantBuffers[index], filename, mediaDirectory)
  ));
  const originalStats = await fs.stat(path.join(mediaDirectory, variants.original));

  return AdminCampaignMedia.create({
    storageKey: `campaign-media/${variants.original}`,
    variants,
    mimeType: "image/webp",
    bytes: originalStats.size,
    width: metadata.width,
    height: metadata.height,
    checksum,
    ownerId: actorId,
    name: definition.mediaAsset.name,
    description: definition.mediaAsset.description,
    altText: definition.mediaAsset.altText,
    tags: ["cam-006", "legacy-migration", "partners"],
    status: "ready"
  });
}

async function createOrReadLedger({ definition, sourceHash }) {
  const campaignId = new mongoose.Types.ObjectId();
  try {
    return await AdminCampaignMigrationLedger.findOneAndUpdate(
      { migrationKey: definition.migrationKey },
      {
        $setOnInsert: {
          migrationKey: definition.migrationKey,
          migrationVersion: LEGACY_CAMPAIGN_MIGRATION_VERSION,
          sourcePaths: definition.sourcePaths,
          sourceHash,
          campaignKey: definition.key,
          campaignId,
          status: "pending"
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const existing = await AdminCampaignMigrationLedger.findOne({
      migrationKey: definition.migrationKey
    });
    if (existing) return existing;
    throw error;
  }
}

async function claimLedger(ledger, now) {
  return AdminCampaignMigrationLedger.findOneAndUpdate(
    {
      _id: ledger._id,
      $or: [
        { status: { $in: ["pending", "failed"] } },
        { status: "processing", leaseUntil: null },
        { status: "processing", leaseUntil: { $lte: now } }
      ]
    },
    {
      $set: {
        status: "processing",
        leaseUntil: new Date(now.getTime() + MIGRATION_LEASE_MS),
        lastError: ""
      }
    },
    { new: true }
  );
}

async function markFailed(ledgerId, error) {
  await AdminCampaignMigrationLedger.updateOne(
    { _id: ledgerId, status: "processing" },
    {
      $set: {
        status: "failed",
        leaseUntil: null,
        lastError: String(error?.message || "Campaign migration failed").slice(0, 500)
      }
    }
  );
}

async function markConflict(ledgerId, reason) {
  await markFailed(ledgerId, new Error(reason));
  return { status: "conflicts", reason };
}

async function migrateOne({
  entry,
  actorId,
  publish,
  now,
  mediaDirectory
}) {
  const { definition, sourceHash, mediaBuffer } = entry;
  await validateExistingPlacements(definition);

  const preexistingCampaign = await AdminCampaign.findOne({ key: definition.key }).lean();
  const existingLedger = await AdminCampaignMigrationLedger.findOne({
    migrationKey: definition.migrationKey
  }).lean();
  if (preexistingCampaign && !existingLedger) {
    return { status: "conflicts", reason: "campaign_key_already_owned" };
  }

  const ledger = await createOrReadLedger({ definition, sourceHash });
  if (ledger.migrationVersion !== LEGACY_CAMPAIGN_MIGRATION_VERSION
    || ledger.sourceHash !== sourceHash
    || ledger.campaignKey !== definition.key) {
    return { status: "conflicts", reason: "migration_source_changed" };
  }
  if (ledger.status === "completed") {
    const result = await validateCompletedMigration(ledger, definition);
    if (publish && result.status === "skipped") {
      const campaign = await publishCompletedMigration({ ledger, actorId, now });
      if (campaign) {
        return {
          ...result,
          campaignId: String(campaign._id),
          revisionId: String(ledger.revisionId),
          campaignStatus: campaign.status
        };
      }
    }
    return result;
  }

  const claimed = await claimLedger(ledger, now);
  if (!claimed) return { status: "conflicts", reason: "migration_in_progress" };

  try {
    let media = null;
    if (mediaBuffer) {
      media = await ensurePartnerMedia({
        definition,
        buffer: mediaBuffer,
        actorId,
        mediaDirectory
      });
      await AdminCampaignMigrationLedger.updateOne(
        { _id: claimed._id, status: "processing" },
        { $addToSet: { mediaIds: media._id } }
      );
    }

    let campaign = await AdminCampaign.findById(claimed.campaignId).lean();
    if (!campaign) {
      const competing = await AdminCampaign.findOne({ key: definition.key }).select("_id").lean();
      if (competing) throw new Error("Campaign key is already owned by another record");
      campaign = await createAdministrativeCampaignDraft({
        actorId,
        campaignId: claimed.campaignId,
        input: {
          key: definition.key,
          name: definition.name,
          type: definition.type || SERVICE_CAMPAIGN_TYPE,
          priority: definition.priority ?? 100,
          startAt: now,
          endAt: EVERGREEN_END_AT,
          timezone: "Asia/Aden"
        }
      });
      campaign = campaign.toObject ? campaign.toObject() : campaign;
    }

    if (campaign.key !== definition.key
      || String(campaign.createdBy) !== String(actorId)
      || campaign.type !== (definition.type || SERVICE_CAMPAIGN_TYPE)) {
      throw new Error("Partially migrated campaign no longer matches its migration record");
    }

    const prepared = makeRevisionInput(definition, media?._id || null);
    const expectedHash = revisionHash({
      ...prepared.revision,
      campaignType: prepared.type
    });
    let revision = claimed.revisionId
      ? await AdminCampaignRevision.findOne({
          _id: claimed.revisionId,
          campaignId: claimed.campaignId
        }).lean()
      : null;

    if (!revision) {
      const existingRevisions = await AdminCampaignRevision.find({
        campaignId: claimed.campaignId
      }).lean();
      const migrationRevision = existingRevisions.find(({ changeSummary }) =>
        changeSummary === CAMPAIGN_MIGRATION_TAG(definition.migrationKey)
      );
      if (migrationRevision) {
        revision = migrationRevision;
      } else if (existingRevisions.length === 0) {
        revision = await createAdministrativeCampaignRevision({
          campaignId: claimed.campaignId,
          actorId,
          changeSummary: CAMPAIGN_MIGRATION_TAG(definition.migrationKey),
          revision: prepared.revision
        });
        revision = revision.toObject ? revision.toObject() : revision;
      } else {
        throw new Error("An unrelated campaign revision exists; preserving it without changes");
      }
    }

    if (revisionHash(revision) !== expectedHash) {
      return markConflict(claimed._id, "migration_revision_was_modified");
    }
    if (revision.changeSummary !== CAMPAIGN_MIGRATION_TAG(definition.migrationKey)) {
      throw new Error("Migration revision marker does not match");
    }

    await AdminCampaignMigrationLedger.updateOne(
      { _id: claimed._id, status: "processing" },
      {
        $set: {
          revisionId: revision._id,
          revisionHash: expectedHash,
          ...(media ? { mediaIds: [media._id] } : {})
        }
      }
    );

    campaign = await AdminCampaign.findById(claimed.campaignId).lean();
    if (revision.publishedAt) {
      if (String(campaign.currentRevisionId) !== String(revision._id)) {
        return markConflict(claimed._id, "published_revision_is_not_current");
      }
    } else if (publish) {
      if (await isAdministrativeCampaignEmergencyActive()) {
        throw new Error("Administrative campaign emergency stop is active");
      }
      if (campaign.status !== "draft") {
        return markConflict(claimed._id, "campaign_state_changed_before_publish");
      }
      const result = await publishAdministrativeCampaignRevision({
        campaignId: claimed.campaignId,
        revisionId: revision._id,
        actorId,
        now
      });
      campaign = result.campaign;
    }

    await AdminCampaignMigrationLedger.updateOne(
      { _id: claimed._id, status: "processing" },
      {
        $set: {
          status: "completed",
          leaseUntil: null,
          lastError: "",
          completedAt: new Date()
        }
      }
    );
    return {
      status: "created",
      campaignId: String(campaign._id),
      revisionId: String(revision._id),
      campaignStatus: campaign.status,
      mediaId: media ? String(media._id) : null
    };
  } catch (error) {
    await markFailed(claimed._id, error);
    throw error;
  }
}

async function rollbackMigration({ actorId, now, report }) {
  await assertMigrationActor(actorId);
  const ledgers = await AdminCampaignMigrationLedger.find({ status: "completed" }).sort({ campaignKey: 1 }).lean();
  for (const ledger of ledgers) {
    const definition = LEGACY_CAMPAIGN_CATALOG.find(({ migrationKey }) => migrationKey === ledger.migrationKey);
    if (!definition) continue;
    const campaign = await AdminCampaign.findById(ledger.campaignId).lean();
    if (!campaign) {
      addResult(report, definition, "conflicts", "campaign_record_missing");
      continue;
    }
    if (!ledger.revisionId || String(campaign.currentRevisionId) !== String(ledger.revisionId)) {
      addResult(report, definition, "skipped", "administrator_revision_preserved");
      continue;
    }
    if (!["published", "scheduled"].includes(campaign.status)) {
      addResult(report, definition, "skipped", "campaign_not_active");
      continue;
    }
    const revision = await AdminCampaignRevision.findOne({
      _id: ledger.revisionId,
      campaignId: ledger.campaignId,
      publishedAt: { $ne: null }
    }).lean();
    if (!revision || revisionHash(revision) !== ledger.revisionHash) {
      addResult(report, definition, "skipped", "administrator_revision_preserved");
      continue;
    }
    await transitionAdministrativeCampaign({
      campaignId: ledger.campaignId,
      toStatus: "paused",
      actorId,
      now
    });
    await AdminCampaignMigrationLedger.updateOne(
      { _id: ledger._id, status: "completed" },
      { $set: { rolledBackAt: now } }
    );
    addResult(report, definition, "rolledBack", "paused_without_deleting_campaign_or_media");
  }
  return report;
}

async function planRollbackMigration({ report }) {
  const ledgers = await AdminCampaignMigrationLedger.find({ status: "completed" }).sort({ campaignKey: 1 }).lean();
  for (const ledger of ledgers) {
    const definition = LEGACY_CAMPAIGN_CATALOG.find(({ migrationKey }) => migrationKey === ledger.migrationKey);
    if (!definition) continue;
    const campaign = await AdminCampaign.findById(ledger.campaignId).lean();
    if (!campaign) {
      addResult(report, definition, "conflicts", "campaign_record_missing");
      continue;
    }
    if (!["published", "scheduled"].includes(campaign.status)) {
      addResult(report, definition, "skipped", "campaign_not_active");
      continue;
    }
    if (!ledger.revisionId || String(campaign.currentRevisionId) !== String(ledger.revisionId)) {
      addResult(report, definition, "skipped", "administrator_revision_preserved");
      continue;
    }
    const revision = await AdminCampaignRevision.findOne({
      _id: ledger.revisionId,
      campaignId: ledger.campaignId,
      publishedAt: { $ne: null }
    }).lean();
    if (!revision) {
      addResult(report, definition, "conflicts", "published_revision_missing");
      continue;
    }
    if (revisionHash(revision) !== ledger.revisionHash) {
      addResult(report, definition, "skipped", "administrator_revision_preserved");
      continue;
    }
    addResult(report, definition, "planned", "would_pause_without_deleting_campaign_or_media");
  }
  return report;
}

export async function planLegacyCampaignMigration({
  catalog = LEGACY_CAMPAIGN_CATALOG
} = {}) {
  await assertIsolatedCampaignMigrationConnection();
  const prepared = await prepareCatalog(catalog);
  const report = makeReport({ dryRun: true });
  for (const entry of prepared) {
    try {
      const inspection = await inspectEntry(entry);
      addResult(report, entry.definition, inspection.status, inspection.reason);
    } catch (error) {
      addResult(report, entry.definition, "failed", error.message);
    }
  }
  return report;
}

export async function runLegacyCampaignMigration({
  actorId,
  dryRun = true,
  publish = false,
  rollback = false,
  now = new Date(),
  catalog = LEGACY_CAMPAIGN_CATALOG,
  mediaDirectory = campaignMediaDirectory
} = {}) {
  await assertIsolatedCampaignMigrationConnection();
  if (publish && (dryRun || rollback)) {
    throw new Error("Publishing requires an apply run and cannot be combined with rollback");
  }
  if (!dryRun && !mongoose.isObjectIdOrHexString(actorId)) {
    throw new Error("A valid migration actor ID is required for writes");
  }
  if (!dryRun && !rollback) await assertMigrationActor(actorId);
  if (rollback) {
    const report = makeReport({ dryRun, rollback: true });
    return dryRun
      ? planRollbackMigration({ report })
      : rollbackMigration({ actorId, now, report });
  }

  const prepared = await prepareCatalog(catalog);
  const report = makeReport({ dryRun });
  if (!dryRun) {
    const keys = [...new Set(catalog.flatMap(({ placements }) => placements))];
    await ensureMissingAdministrativeCampaignPlacements(keys);
  }

  for (const entry of prepared) {
    if (dryRun) {
      try {
        const inspection = await inspectEntry(entry);
        addResult(report, entry.definition, inspection.status, inspection.reason);
      } catch (error) {
        addResult(report, entry.definition, "failed", error.message);
      }
      continue;
    }

    try {
      const result = await migrateOne({
        entry,
        actorId,
        publish,
        now,
        mediaDirectory
      });
      addResult(report, entry.definition, result.status, result.reason);
      const summaryEntry = report.items[report.items.length - 1];
      if (result.campaignId) summaryEntry.campaignId = result.campaignId;
      if (result.revisionId) summaryEntry.revisionId = result.revisionId;
      if (result.campaignStatus) summaryEntry.campaignStatus = result.campaignStatus;
      if (result.mediaId) summaryEntry.mediaId = result.mediaId;
    } catch (error) {
      addResult(report, entry.definition, "failed", error.message);
    }
  }
  return report;
}

export async function assertIsolatedCampaignMigrationConnection(connection = mongoose.connection) {
  if (connection.readyState !== 1 || !/^souqak_[a-z0-9_]+_(?:review|test)$/i.test(connection.name || "")) {
    throw new Error("Campaign migration requires a connected dedicated review or test database");
  }
  const hello = await connection.db.admin().command({ hello: 1 });
  const hosts = hello.hosts || [hello.me, hello.primary].filter(Boolean);
  const loopbackAddress = /^(?:localhost|127\.0\.0\.1|\[::1\]):\d+$/;
  if (!hello.setName || !hello.isWritablePrimary || !hosts.length
    || hosts.some((host) => !loopbackAddress.test(host))
    || (hello.me && !loopbackAddress.test(hello.me))
    || (hello.primary && !loopbackAddress.test(hello.primary))) {
    throw new Error("Campaign migration requires a writable loopback-only MongoDB replica set");
  }
  return { database: connection.name, hosts };
}

export function validateLocalCampaignMigrationUri(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("ADMIN_CAMPAIGN_MIGRATION_MONGODB_URI is required");
  }
  let uri;
  try {
    uri = new URL(value);
  } catch {
    throw new Error("The campaign migration MongoDB URI is invalid");
  }
  if (!["mongodb:", "mongodb+srv:"].includes(uri.protocol)
    || uri.protocol !== "mongodb:"
    || !["localhost", "127.0.0.1", "::1", "[::1]"].includes(uri.hostname)
    || !uri.port
    || uri.username
    || uri.password) {
    throw new Error("Campaign migration accepts only a credential-free loopback MongoDB URI with an explicit port");
  }
  const database = decodeURIComponent(uri.pathname.replace(/^\/+/, ""));
  if (!/^souqak_[a-z0-9_]+_(?:review|test)$/i.test(database)) {
    throw new Error("Campaign migration accepts only a dedicated souqak_*_review or souqak_*_test database");
  }
  const tlsValues = ["true", "1", "yes"];
  if (tlsValues.includes(uri.searchParams.get("tls")?.toLowerCase())
    || tlsValues.includes(uri.searchParams.get("ssl")?.toLowerCase())) {
    throw new Error("TLS MongoDB targets are not accepted by the local campaign migration");
  }
  return { database, hostname: uri.hostname, port: Number(uri.port) };
}

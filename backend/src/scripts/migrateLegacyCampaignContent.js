import mongoose from "mongoose";
import {
  assertIsolatedCampaignMigrationConnection,
  runLegacyCampaignMigration,
  validateLocalCampaignMigrationUri
} from "../services/adminCampaignLegacyMigration.js";

const allowedArguments = new Set(["--dry-run", "--apply", "--publish", "--rollback"]);

async function main() {
  const args = process.argv.slice(2);
  const unknown = args.filter((argument) => !allowedArguments.has(argument));
  if (unknown.length) throw new Error(`Unknown argument: ${unknown.join(", ")}`);
  if (args.includes("--apply") && args.includes("--rollback")) {
    throw new Error("--apply and --rollback cannot be combined");
  }
  if (args.includes("--publish") && !args.includes("--apply")) {
    throw new Error("--publish requires --apply");
  }
  if (args.includes("--dry-run") && (args.includes("--apply") || args.includes("--rollback"))) {
    throw new Error("--dry-run cannot be combined with a write operation");
  }

  const uri = process.env.ADMIN_CAMPAIGN_MIGRATION_MONGODB_URI;
  validateLocalCampaignMigrationUri(uri);
  const actorId = process.env.ADMIN_CAMPAIGN_MIGRATION_ACTOR_ID;
  const rollback = args.includes("--rollback");
  const dryRun = !args.includes("--apply") && !rollback;
  if ((!dryRun || rollback) && !mongoose.isObjectIdOrHexString(actorId)) {
    throw new Error("Set ADMIN_CAMPAIGN_MIGRATION_ACTOR_ID to an existing local administrator ID");
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  await assertIsolatedCampaignMigrationConnection();
  const report = await runLegacyCampaignMigration({
    actorId,
    dryRun,
    publish: args.includes("--publish"),
    rollback
  });
  console.log(JSON.stringify(report, null, 2));
  if (report.summary.conflicts > 0 || report.summary.failed > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(`Legacy campaign migration failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });

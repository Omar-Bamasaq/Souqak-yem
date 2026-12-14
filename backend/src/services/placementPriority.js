import { createHash } from "node:crypto";
import PurchaseRequest from "../models/PurchaseRequest.js";

export async function getPlacementPriority(now = new Date()) {
  const campaigns = await PurchaseRequest.find({
    status: "Approved",
    "campaign.serviceType": "placement",
    "campaign.isActive": true,
    "campaign.endsAt": { $gt: now }
  })
    .select("product plan campaign.startsAt campaign.endsAt")
    .populate({ path: "plan", match: { type: "featured" }, select: "_id" })
    .lean();

  const active = new Map();
  const sponsoredUntil = new Map();
  let nextChange = Infinity;
  for (const { product, plan, campaign } of campaigns) {
    if (!product || !plan || !campaign.startsAt) continue;
    const start = campaign.startsAt.getTime();
    const end = campaign.endsAt.getTime();
    if (start >= end) continue;
    nextChange = Math.min(nextChange, start > now ? start : end);
    if (start <= now) {
      const id = String(product);
      active.set(id, product);
      sponsoredUntil.set(id, Math.max(sponsoredUntil.get(id) ?? 0, end));
    }
  }

  return {
    ids: [...active.values()],
    sponsoredUntil,
    revision: createHash("sha256").update([...active.keys()].sort().join(",")).digest("hex"),
    refreshInMs: Number.isFinite(nextChange) ? Math.max(0, nextChange - Date.now()) : null
  };
}

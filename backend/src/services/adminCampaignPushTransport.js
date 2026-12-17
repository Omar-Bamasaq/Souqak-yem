import webPush from "web-push";
import User from "../models/User.js";
import { isPushConfigured } from "./pushService.js";

export function getAdministrativeCampaignPushTransportStatus() {
  if (process.env.ADMIN_CAMPAIGN_PUSH_TRANSPORT === "mock" && process.env.NODE_ENV !== "production") {
    return { mode: "local-mock", configured: true };
  }
  return { mode: "web-push", configured: isPushConfigured };
}

function providerResult(error) {
  const statusCode = Number(error?.statusCode);
  if ([401, 403, 404, 410].includes(statusCode)) return { status: "expired", statusCode };
  if (statusCode === 429 || statusCode >= 500) return { status: "retryable", statusCode };
  if (statusCode > 0) return { status: "failed", statusCode };
  return { status: "unknown", statusCode: null };
}

export async function sendAdministrativeCampaignPushSubscription(subscription, payload) {
  if (process.env.ADMIN_CAMPAIGN_PUSH_TRANSPORT === "mock" && process.env.NODE_ENV !== "production") {
    return { status: "accepted", provider: "local-mock" };
  }
  if (!isPushConfigured) return { status: "failed", reason: "provider_not_configured" };

  try {
    await webPush.sendNotification(
      { endpoint: subscription.endpoint, keys: subscription.keys },
      JSON.stringify(payload)
    );
    return { status: "accepted", provider: "web-push" };
  } catch (error) {
    return { ...providerResult(error), provider: "web-push" };
  }
}

export async function removeExpiredAdministrativeCampaignPushSubscriptions(userId, endpoints) {
  if (endpoints.length === 0) return;
  await User.updateOne(
    { _id: userId },
    { $pull: { pushSubscriptions: { endpoint: { $in: endpoints } } } }
  );
}

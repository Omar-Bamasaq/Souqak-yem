import webPush from "web-push";
import User from "../models/User.js";
import { isPushConfigured } from "./pushService.js";
import { nativePushAvailable } from "./nativePush.js";
import { recordNativePushTicket, validPushTicketId } from "./nativePushReceipts.js";

export function getAdministrativeCampaignPushTransportStatus(platform = "web") {
  if (process.env.ADMIN_CAMPAIGN_PUSH_TRANSPORT === "mock" && process.env.NODE_ENV !== "production") {
    return { mode: "local-mock", configured: true };
  }
  if (platform === "native") return { mode: "expo", configured: nativePushAvailable() };
  return { mode: "web-push", configured: isPushConfigured };
}

export async function sendAdministrativeCampaignNativePush(device, payload, transport = fetch) {
  const provider = getAdministrativeCampaignPushTransportStatus("native");
  if (provider.mode === "local-mock") return { status: "accepted", provider: provider.mode };
  if (!provider.configured) return { status: "failed", reason: "provider_not_configured" };
  try {
    const response = await transport("https://exp.host/--/api/v2/push/send", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { Authorization: `Bearer ${process.env.EXPO_PUSH_ACCESS_TOKEN.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify([{
        to: device.token, title: payload.title, body: payload.body, channelId: "souqak-notifications",
        data: { ...payload.data, destination: "notifications" }
      }])
    });
    if (response.status === 429) return { status: "retryable", provider: "expo" };
    if (!response.ok) return { status: response.status >= 500 ? "unknown" : "failed", provider: "expo" };
    const { data } = await response.json();
    const ticket = Array.isArray(data) && data.length === 1 ? data[0] : null;
    if (!ticket) return { status: "unknown", provider: "expo" };
    await recordNativePushTicket(ticket, device);
    if (ticket.status === "ok") return { status: validPushTicketId(ticket.id) ? "accepted" : "unknown", provider: "expo" };
    if (ticket.details?.error === "DeviceNotRegistered") return { status: "expired", provider: "expo" };
    if (ticket.details?.error === "MessageRateExceeded") return { status: "retryable", provider: "expo" };
    return { status: ticket.status === "error" ? "failed" : "unknown", provider: "expo" };
  } catch {
    return { status: "unknown", provider: "expo" };
  }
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

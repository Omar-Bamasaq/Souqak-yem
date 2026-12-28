import NativePushDevice from "../models/NativePushDevice.js";
import NativePushReceipt from "../models/NativePushReceipt.js";

const minute = 60_000;
export const validPushTicketId = (id) => typeof id === "string" && /^[\w-]{1,100}$/.test(id);

export function removeRejectedNativePushDevice(device) {
  return NativePushDevice.deleteOne({ _id: device._id, sessionId: device.sessionId, updatedAt: device.updatedAt });
}

export async function recordNativePushTicket(ticket, device, now = new Date()) {
  if (ticket?.details?.error === "DeviceNotRegistered") {
    await removeRejectedNativePushDevice(device);
  } else if (ticket?.status === "ok" && validPushTicketId(ticket.id)) {
    await NativePushReceipt.updateOne({ ticketId: ticket.id }, { $setOnInsert: {
      deviceId: device._id, deviceSessionId: device.sessionId, deviceUpdatedAt: device.updatedAt,
      nextCheckAt: new Date(now.getTime() + 15 * minute),
      expiresAt: new Date(now.getTime() + 2 * 24 * 60 * minute),
    } }, { upsert: true });
  }
}

export async function checkNativePushReceipts({ now = new Date(), transport = fetch, credential } = {}) {
  if (!credential) return;
  const claimed = [];
  const leaseUntil = new Date(now.getTime() + 2 * minute);
  for (let index = 0; index < 100; index++) {
    const record = await NativePushReceipt.findOneAndUpdate({
      status: "pending", nextCheckAt: { $lte: now }, expiresAt: { $gt: now },
    }, {
      $set: { nextCheckAt: leaseUntil }, $inc: { attempts: 1 },
    }, { sort: { nextCheckAt: 1 }, returnDocument: "after" }).lean();
    if (!record) break;
    claimed.push(record);
  }
  if (!claimed.length) return;
  let results;
  try {
    const response = await transport("https://exp.host/--/api/v2/push/getReceipts", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { Authorization: `Bearer ${credential}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ids: claimed.map(({ ticketId }) => ticketId) }),
    });
    if (response.ok) results = (await response.json()).data;
  } catch {
    // The lease protects concurrent workers. Missing receipts are queried again, never resent.
  }
  await Promise.all(claimed.map(async (record) => {
    const receipt = results && Object.hasOwn(results, record.ticketId) ? results[record.ticketId] : null;
    if (receipt?.details?.error === "DeviceNotRegistered") {
      await removeRejectedNativePushDevice({
        _id: record.deviceId, sessionId: record.deviceSessionId, updatedAt: record.deviceUpdatedAt,
      });
    }
    const status = receipt?.status === "ok" ? "delivered" : receipt?.status === "error" ? "failed"
      : record.attempts >= 6 ? "unknown" : "pending";
    const retryAt = new Date(now.getTime() + 15 * minute * Math.min(record.attempts, 4));
    await NativePushReceipt.updateOne({
      _id: record._id, status: "pending", attempts: record.attempts, nextCheckAt: leaseUntil,
    }, { $set: { status, nextCheckAt: retryAt } });
  }));
}

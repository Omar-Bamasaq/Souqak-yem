import NativePushDevice from "../models/NativePushDevice.js";
import User from "../models/User.js";
import { isAuthSessionActive } from "./authSessions.js";
import { checkNativePushReceipts, recordNativePushTicket } from "./nativePushReceipts.js";

export const nativePushAvailable = () => process.env.NATIVE_PUSH_ENABLED === "true" && Boolean(process.env.EXPO_PUSH_ACCESS_TOKEN?.trim());
export const expoPushToken = /^(?:Expo|Exponent)PushToken\[[A-Za-z0-9_-]{16,160}\]$/;

export async function registerNativePushDevice(req, res) {
  if (!nativePushAvailable()) return res.status(503).json({ code: "NATIVE_PUSH_UNAVAILABLE" });
  const { token, platform, appVersion } = req.body;
  const userId = req.user.id;
  const sessionId = req.nativeSessionId;
  const now = new Date();
  try {
    await NativePushDevice.findOneAndUpdate({ token, $or: [{ userId }, { expiresAt: { $lte: now } }] }, {
      $set: { userId, sessionId, platform, appVersion: appVersion ?? null, expiresAt: new Date(now.getTime() + 30 * 86400_000) }
    }, { upsert: true, runValidators: true });
    return res.json({ enabled: true });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ code: "NATIVE_PUSH_DEVICE_IN_USE" });
    throw error;
  }
}

export async function unregisterNativePushDevice(req, res) {
  await NativePushDevice.deleteMany({ userId: req.user.id, sessionId: req.nativeSessionId });
  return res.json({ enabled: false });
}

export async function sendNativeNotification(userId, preferenceKey) {
  if (!nativePushAvailable()) return;
  const user = await User.findById(userId).select("notificationPrefs isDisabled isDeleted").lean();
  if (!user || user.isDisabled || user.isDeleted || user.notificationPrefs?.[preferenceKey]?.push === false) return;
  const candidates = await NativePushDevice.find({ userId, expiresAt: { $gt: new Date() } }).select("+token").sort({ updatedAt: -1 }).limit(8).lean();
  const devices = (await Promise.all(candidates.map(async (device) =>
    await isAuthSessionActive(device.sessionId, userId) ? device : null))).filter(Boolean);
  if (!devices.length) return;
  const response = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: { Authorization: `Bearer ${process.env.EXPO_PUSH_ACCESS_TOKEN.trim()}`, "Content-Type": "application/json" },
    body: JSON.stringify(devices.map(({ token }) => ({
      to: token, title: "سوقك", body: "لديك إشعار جديد في سوقك.", channelId: "souqak-notifications",
      data: { destination: "notifications" }
    })))
  });
  if (!response.ok) throw new Error(`Expo Push returned HTTP ${response.status}`);
  const { data } = await response.json();
  if (!Array.isArray(data) || data.length !== devices.length) throw new Error("Invalid Expo Push tickets");
  await Promise.all(data.map((ticket, index) => recordNativePushTicket(ticket, devices[index])));
}

export function startNativePushReceiptWorker() {
  let running = false;
  const timer = setInterval(async () => {
    if (running || !nativePushAvailable()) return;
    running = true;
    try {
      await checkNativePushReceipts({ credential: process.env.EXPO_PUSH_ACCESS_TOKEN.trim() });
    } catch (error) {
      console.error("Native Push receipt worker failed:", error.name);
    } finally {
      running = false;
    }
  }, 60_000);
  timer.unref();
}

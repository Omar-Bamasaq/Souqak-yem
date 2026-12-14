import bcrypt from "bcryptjs";
import User from "../models/User.js";
import { phoneNumberQuery } from "../utils/securityRules.js";

export function canUseEmailAccountRecovery(user) {
  return ["admin", "supervisor"].includes(user.role) || Boolean(user.managedAccount?.createdByAdmin);
}

export async function findLoginAccount(input, mode) {
  const escaped = input.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
  if (mode === "identifier") {
    const phone = phoneNumberQuery(input);
    if (phone) {
      const user = await User.findOne(phone);
      if (user) return user;
    }
  }
  const field = mode === "email" ? "email" : "name";
  return (await User.findOne({ [field]: input })) ||
    User.findOne({ [field]: new RegExp(`^${escaped}$`, "i") });
}

export async function verifyLoginPassword(user, password, allowTemporary = false) {
  if (await bcrypt.compare(password, user.password)) return "password";
  if (allowTemporary && user.temporaryPassword && user.temporaryPassword === password &&
    (!user.temporaryPasswordExpiresAt || user.temporaryPasswordExpiresAt > new Date())) return "temporary";
  return null;
}

export async function recordFailedLogin(user) {
  const now = new Date();
  const attempts = { $add: [{ $ifNull: ["$loginAttempts", 0] }, 1] };
  const threshold = { $gte: [attempts, 5] };
  await User.updateOne({ _id: user._id, $or: [{ lockUntil: null }, { lockUntil: { $lte: now } }] }, [{
    $set: {
      loginAttempts: { $cond: [threshold, 0, attempts] },
      lockUntil: { $cond: [threshold, new Date(now.getTime() + 15 * 60_000), "$lockUntil"] },
    },
  }], { updatePipeline: true });
}

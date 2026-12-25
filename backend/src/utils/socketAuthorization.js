import crypto from "crypto";

export function getSocketAccessToken(cookieHeader = "") {
  const cookies = new Map();
  for (const entry of String(cookieHeader).split(";")) {
    const separator = entry.indexOf("=");
    if (separator < 0) continue;
    const name = entry.slice(0, separator).trim();
    if (name !== "accessToken" && name !== "token") continue;
    try {
      cookies.set(name, decodeURIComponent(entry.slice(separator + 1).trim()));
    } catch {
      return null;
    }
  }
  return cookies.get("accessToken") || cookies.get("token") || null;
}

export function getAuthenticatedSocketUserId(accessToken, requestedUserId, verifyAccessToken) {
  if (!accessToken) return null;
  const payload = verifyAccessToken(accessToken);
  const authenticatedUserId = String(payload.userId || payload.id || "");
  if (!authenticatedUserId || (requestedUserId && String(requestedUserId) !== authenticatedUserId)) {
    return null;
  }
  return authenticatedUserId;
}

export function syncSocketAdminRoom(socket, user) {
  if (user?.role === "admin" && !user.isDisabled && !user.isDeleted) {
    socket.join("role:admin");
  } else {
    socket.leave("role:admin");
  }
}

export function createSocketHandshakeAuth(verifyAccessToken, validateSession = async () => true, allowNative = () => false) {
  return async (socket, next) => {
    const native = socket.handshake?.auth?.appType === "native";
    if (native && !allowNative(socket)) return next(new Error("Unauthorized"));
    const accessToken = socket.handshake?.auth?.token
      || (!native && getSocketAccessToken(socket.handshake?.headers?.cookie));
    if (!accessToken) return next(new Error("Unauthorized"));

    try {
      const payload = native ? verifyAccessToken(accessToken, { allowNative: true }) : verifyAccessToken(accessToken);
      if (native && (payload.appType !== "native" || !payload.sid || !Number.isFinite(payload.exp))) {
        return next(new Error("Unauthorized"));
      }
      const authenticatedUserId = String(payload.userId || payload.id || "");
      if (!authenticatedUserId) return next(new Error("Unauthorized"));
      if (!(await validateSession(payload.sid || null, authenticatedUserId, accessToken, payload))) {
        return next(new Error("Unauthorized"));
      }
      socket.data.authenticatedUserId = authenticatedUserId;
      socket.data.authenticatedSessionId = payload.sid || null;
      socket.data.authenticatedAccessTokenHash = crypto.createHash("sha256").update(accessToken).digest("hex");
      if (native) socket.data.nativeAccessExpiresAt = payload.exp * 1000;
      return next();
    } catch (error) {
      if (["JsonWebTokenError", "TokenExpiredError", "NotBeforeError"].includes(error?.name)) {
        return next(new Error("Unauthorized"));
      }
      return next(error);
    }
  };
}

export async function isConversationParticipant(Conversation, userId, conversationId) {
  if (!userId || !/^[a-f\d]{24}$/i.test(String(conversationId || ""))) return false;
  return Boolean(await Conversation.exists({
    _id: conversationId,
    participants: userId
  }));
}

export async function isChatParticipant(Chat, userId, chatId) {
  if (!userId || !/^[a-f\d]{24}$/i.test(String(chatId || ""))) return false;
  return Boolean(await Chat.exists({
    _id: chatId,
    $or: [{ buyer: userId }, { seller: userId }]
  }));
}

import { useEffect } from "react";
import { useAuth } from "../store/AuthContext.jsx";
import { subscribeToPush } from "../utils/pushNotifications.js";
import { useApi } from "../api/axios.js";

export default function PushSubscriptionManager() {
  const { user } = useAuth();
  const api = useApi();

  useEffect(() => {
    if (!user || typeof Notification === "undefined" || Notification.permission !== "granted"
      || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
    subscribeToPush(api, { requestPermission: false }).catch((error) => {
      console.error("Existing push subscription could not be synchronized:", error);
    });
  }, [user, api]);

  return null;
}

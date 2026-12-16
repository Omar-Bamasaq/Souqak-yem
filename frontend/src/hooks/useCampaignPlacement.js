import { useCallback, useEffect, useRef, useState } from "react";
import { useApi } from "../api/axios.js";
import { useAuth } from "../store/AuthContext.jsx";

const REFRESH_MS = 60_000;

function createEventId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function useCampaignPlacement(placementKey, categoryId = null) {
  const api = useApi();
  const { loading: authLoading } = useAuth();
  const [campaigns, setCampaigns] = useState([]);
  const [emergencyStopped, setEmergencyStopped] = useState(false);
  const [error, setError] = useState(null);
  const inFlightRef = useRef(new Set());
  const timerRef = useRef(null);
  const activePlacementRef = useRef(placementKey);
  activePlacementRef.current = placementKey;

  const load = useCallback(async () => {
    if (!placementKey || authLoading || inFlightRef.current.has(placementKey)) return;
    const requestedPlacementKey = placementKey;
    inFlightRef.current.add(requestedPlacementKey);
    try {
      const { data } = await api.post("campaigns/eligible", {
        placementKey: requestedPlacementKey,
        platform: "web",
        appVersion: "1.0.1",
        categoryId: categoryId || null
      });
      if (activePlacementRef.current === requestedPlacementKey) {
        setCampaigns(Array.isArray(data?.campaigns) ? data.campaigns : []);
        setEmergencyStopped(Boolean(data?.emergencyStopped));
        setError(null);
      }
    } catch (requestError) {
      if (activePlacementRef.current === requestedPlacementKey) {
        setCampaigns([]);
        setEmergencyStopped(false);
        setError(requestError);
      }
    } finally {
      inFlightRef.current.delete(requestedPlacementKey);
    }
  }, [api, authLoading, categoryId, placementKey]);

  useEffect(() => {
    setCampaigns([]);
    setError(null);
    setEmergencyStopped(false);
    if (!placementKey) return undefined;
    load();
    timerRef.current = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, REFRESH_MS);
    const refresh = () => {
      if (document.visibilityState === "visible") load();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timerRef.current);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  const recordEvent = useCallback(async (campaign, eventType, categoryIdForEvent = null) => {
    if (!campaign?.id || !campaign?.eligibilityToken) return;
    try {
      await api.post(`campaigns/${campaign.id}/events`, {
        eligibilityToken: campaign.eligibilityToken,
        eventId: createEventId(),
        eventType,
        categoryId: categoryIdForEvent || null
      });
    } catch (requestError) {
      if (requestError?.response?.status !== 403) {
        console.warn("Administrative campaign event could not be recorded:", requestError);
      }
    }
  }, [api]);

  return { campaigns, emergencyStopped, error, recordEvent, reload: load };
}

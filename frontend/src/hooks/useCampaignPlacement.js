import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { useAuth } from "../store/AuthContext.jsx";
import { createCampaignEventId, getEventId } from "../lib/campaignEventIds.js";

const REFRESH_MS = 60_000;
const pageViewIds = new Map();

function getPageViewId(location) {
  const cacheKey = `${location.key || "default"}:${location.pathname}`;
  if (pageViewIds.has(cacheKey)) return pageViewIds.get(cacheKey);
  const storageKey = `souqak_campaign_page_view_${cacheKey}`;
  try {
    const stored = window.sessionStorage.getItem(storageKey);
    if (stored) {
      pageViewIds.set(cacheKey, stored);
      return stored;
    }
  } catch {
    // The in-memory key keeps the page budget consistent when storage is disabled.
  }
  const value = createCampaignEventId();
  pageViewIds.set(cacheKey, value);
  try {
    window.sessionStorage.setItem(storageKey, value);
  } catch {
    // Session storage is optional; the server still applies per-session limits.
  }
  return value;
}

export function useCampaignPlacement(placementKey, categoryId = null) {
  const api = useApi();
  const location = useLocation();
  const { loading: authLoading } = useAuth();
  const [campaigns, setCampaigns] = useState([]);
  const [emergencyStopped, setEmergencyStopped] = useState(false);
  const [error, setError] = useState(null);
  const inFlightRef = useRef(new Set());
  const timerRef = useRef(null);
  const activePlacementRef = useRef(placementKey);
  activePlacementRef.current = placementKey;
  const pageViewId = getPageViewId(location);

  const load = useCallback(async () => {
    if (!placementKey || authLoading || inFlightRef.current.has(placementKey)) return;
    const requestedPlacementKey = placementKey;
    inFlightRef.current.add(requestedPlacementKey);
    try {
      const { data } = await api.post("campaigns/eligible", {
        placementKey: requestedPlacementKey,
        platform: "web",
        appVersion: "1.0.1",
        categoryId: categoryId || new URLSearchParams(location.search).get("categoryId") || null,
        cityId: new URLSearchParams(location.search).get("cityId") || null,
        governorateId: new URLSearchParams(location.search).get("governorateId") || null,
        pageViewId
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
  }, [api, authLoading, categoryId, location.search, pageViewId, placementKey]);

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
    const eventId = getEventId(campaign, eventType);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await api.post(`campaigns/${campaign.id}/events`, {
          eligibilityToken: campaign.eligibilityToken,
          eventId,
          eventType,
          categoryId: categoryIdForEvent || categoryId || new URLSearchParams(location.search).get("categoryId") || null
        });
        return;
      } catch (requestError) {
        if (requestError?.response?.status === 403) return;
        await new Promise((resolve) => window.setTimeout(resolve, 150 * (attempt + 1)));
      }
    }
    console.warn("Administrative campaign event could not be recorded after retries.");
  }, [api, categoryId, location.search]);

  return { campaigns, emergencyStopped, error, recordEvent, reload: load };
}

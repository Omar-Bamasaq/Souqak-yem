import { useEffect } from "react";

export function usePlacementRefresh(refreshAt, refresh) {
  useEffect(() => {
    if (refreshAt == null) return;
    const remaining = refreshAt - Date.now();
    // The browser clamps larger delays to a signed 32-bit integer.
    if (remaining > 2_147_483_647) return;
    const timeout = window.setTimeout(refresh, Math.max(0, remaining) + 100);
    return () => window.clearTimeout(timeout);
  }, [refreshAt, refresh]);
}

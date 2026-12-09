import { useEffect, useRef, useState } from "react";

const EMPTY_CATALOG = { ads: [], total: 0, pages: 1 };

export function useStorefrontData(api, slug, params) {
  const [opening, setOpening] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const [storeAttempt, setStoreAttempt] = useState(0);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [initialParams] = useState(params);
  const seededOpening = useRef(null);
  const requestKey = JSON.stringify(params);
  const url = `/stores/${encodeURIComponent(slug || "")}`;

  useEffect(() => {
    const controller = new AbortController();
    if (!slug) {
      setOpening({ unavailable: true });
      return undefined;
    }
    setOpening(null);
    api.get(url, { params: initialParams, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          setOpening(data?.store ? { data, requestKey: JSON.stringify(initialParams) } : { unavailable: true });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setOpening({ unavailable: true });
      });
    return () => controller.abort();
  }, [api, initialParams, slug, storeAttempt, url]);

  useEffect(() => {
    if (!opening?.data) return undefined;
    if (seededOpening.current !== opening) {
      seededOpening.current = opening;
      if (opening.requestKey === requestKey) return undefined;
    }
    const controller = new AbortController();
    const request = { opening, requestKey, attempt: catalogAttempt };
    setCatalog({ ...request, status: "loading" });
    api.get(`${url}/catalog`, { params: JSON.parse(requestKey), signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setCatalog({ ...request, status: "ready", data });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error.response?.status === 404) {
          setOpening({ unavailable: true });
        } else {
          setCatalog({ ...request, status: "error" });
        }
      });
    return () => controller.abort();
  }, [api, catalogAttempt, opening, requestKey, url]);

  const seeded = opening?.requestKey === requestKey && catalog?.opening !== opening;
  const current = catalog?.opening === opening
    && catalog.requestKey === requestKey
    && catalog.attempt === catalogAttempt;
  const result = seeded ? opening.data : current ? catalog.data : null;

  return {
    store: opening?.data?.store,
    loading: !opening,
    unavailable: opening?.unavailable === true,
    catalog: result || EMPTY_CATALOG,
    catalogStatus: !opening?.data || seeded ? "ready" : current ? catalog.status : "loading",
    retryStore: () => setStoreAttempt((attempt) => attempt + 1),
    retryCatalog: () => setCatalogAttempt((attempt) => attempt + 1)
  };
}

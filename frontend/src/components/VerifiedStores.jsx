import { useEffect, useRef } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { uploadsUrl } from "../lib/uploads.js";

const REFRESH_INTERVAL = 5 * 60_000;

export default function VerifiedStores() {
  const api = useApi();
  const tailRef = useRef(null);
  const {
    data, fetchNextPage, hasNextPage, isFetching, isFetchNextPageError, isRefetchError
  } = useInfiniteQuery({
    queryKey: ["verified-public-stores"],
    initialPageParam: null,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await api.get("/stores/discovery/verified", {
        params: pageParam ? { cursor: pageParam } : undefined,
        signal
      });
      return data;
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: REFRESH_INTERVAL,
    refetchOnWindowFocus: true,
    refetchInterval: REFRESH_INTERVAL,
    retry: false
  });

  const stores = new Map();
  for (const page of data?.pages ?? []) {
    for (const store of page.items) stores.set(store._id, store);
  }
  const hasStores = stores.size > 0 && !isRefetchError;

  useEffect(() => {
    if (!hasStores || !hasNextPage || isFetching || isFetchNextPageError || !tailRef.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void fetchNextPage({ cancelRefetch: false });
    });
    observer.observe(tailRef.current);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, hasStores, isFetching, isFetchNextPageError]);

  if (!hasStores) return null;

  return (
    <section dir="rtl" aria-labelledby="verified-stores-heading" className="mb-8 min-w-0 sm:mb-14">
      <h3 id="verified-stores-heading" className="mb-2 px-1 text-lg font-black text-slate-900 dark:text-white sm:px-2 sm:text-2xl">
        المتاجر الموثقة
      </h3>
      <ul className="flex snap-x gap-2 overflow-x-auto overscroll-x-contain px-1 pb-2 pt-1">
        {Array.from(stores.values(), (store) => (
          <li key={store._id} className="w-[9.5rem] shrink-0 snap-start sm:w-48">
            <Link
              to={`/store/${encodeURIComponent(store.slug)}`}
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 text-slate-900 transition-colors hover:border-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:border-blue-400"
            >
              <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-blue-50 font-black text-blue-700 dark:bg-slate-800 dark:text-blue-300">
                {store.image ? (
                  <img src={uploadsUrl(store.image, "thumb")} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                ) : store.storeName.charAt(0)}
              </span>
              <span title={store.storeName} className="min-w-0 flex-1 truncate text-xs font-bold sm:text-sm">{store.storeName}</span>
              <span className="shrink-0 text-blue-600 dark:text-blue-400">
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                  <path fillRule="evenodd" d="M10 1.7 3.5 4v5.2c0 4.2 2.7 7.2 6.5 9.1 3.8-1.9 6.5-4.9 6.5-9.1V4L10 1.7Zm3.1 6.1a.8.8 0 0 1 0 1.1l-3.7 3.7a.8.8 0 0 1-1.1 0l-1.8-1.8a.8.8 0 0 1 1.1-1.1l1.2 1.2 3.2-3.1a.8.8 0 0 1 1.1 0Z" clipRule="evenodd" />
                </svg>
                <span className="sr-only">موثق</span>
              </span>
            </Link>
          </li>
        ))}
        {hasNextPage && (
          <li ref={tailRef} className="flex min-w-px shrink-0 items-center">
            {isFetchNextPageError && (
              <button
                type="button"
                disabled={isFetching}
                onClick={() => void fetchNextPage({ cancelRefetch: false })}
                className="rounded-lg px-2 py-2 text-xs font-bold text-blue-700 dark:text-blue-300"
              >
                إعادة المحاولة
              </button>
            )}
          </li>
        )}
      </ul>
    </section>
  );
}

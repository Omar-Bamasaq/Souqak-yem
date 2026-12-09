import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useHref, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useApi } from "../api/axios.js";
import { useAuth } from "../store/AuthContext.jsx";
import { uploadsUrl } from "../lib/uploads.js";
import StorePwaInstallGuideModal from "../components/StorePwaInstallGuideModal.jsx";
import StoreSurface, { ShopIcon } from "../components/StoreSurface.jsx";
import StoreDesignRenderer from "../components/StoreTemplateRenderer.jsx";
import PWAInstallPrompt from "../components/PWAInstallPrompt.jsx";
import SEO from "../components/SEO.jsx";
import { canInstallPWA, installPWA, isStandalonePWA } from "../utils/pwaInstall.js";
import { buildStorePwaAppUrl, buildStorePwaLaunchUrl, getStorePwaInstallInstructions } from "../utils/storePwa.js";
import {
  continueStorePwaInstallNavigation,
  getStorePwaInstallGuidePlatform
} from "../utils/storePwaInstallGuide.js";
import { resolveStorefrontDesign } from "../utils/storeDesign.js";
import { useStorefrontData } from "../hooks/useStorefrontData.js";
import { claimStoreAnalyticsView } from "../utils/storeAnalyticsTracking.js";
import { getStorePwaInstallationId } from "../utils/storePwaInstallTracking.js";
import { subscribeToPush } from "../utils/pushNotifications.js";
import { StoreLoadingCards } from "../components/StoreUi.jsx";
import {
  encodeSeoPathSegment,
  hasMeaningfulQueryParameters,
  isPublicStoreIndexable
} from "../../../shared/seoRules.mjs";
import { createStoreStructuredData } from "../lib/structuredData.js";
import { resolveSiteBaseUrl } from "../lib/siteUrl.js";

export default function Storefront() {
  const { slug: routeSlug } = useParams();
  const storePwaAppContext = typeof window !== "undefined" ? window.__SOUQAK_STORE_PWA_APP__ : null;
  const slug = routeSlug || storePwaAppContext?.slug;
  return <StorefrontPage key={slug} slug={slug} storePwaAppContext={storePwaAppContext} />;
}

function StorefrontPage({ slug, storePwaAppContext }) {
  const location = useLocation();
  const { hash } = location;
  const [searchParams, setSearchParams] = useSearchParams();
  const api = useApi();
  const navigate = useNavigate();
  const cartPath = useHref("/cart");
  const { user, loading: authLoading } = useAuth();
  const [verifiedStoreOwnerKey, setVerifiedStoreOwnerKey] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [storeSearch, setStoreSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [installFallbackMessage, setInstallFallbackMessage] = useState("");
  const [installGuide, setInstallGuide] = useState(null);
  const [preparedHandoff, setPreparedHandoff] = useState(null);
  const [handoffPreparingStoreId, setHandoffPreparingStoreId] = useState(null);
  const [handoffFailedStoreId, setHandoffFailedStoreId] = useState(null);
  const [handoffAttemptedKey, setHandoffAttemptedKey] = useState(null);
  const [buyingProductId, setBuyingProductId] = useState(null);
  const [cartMessage, setCartMessage] = useState("");
  const [cartItemCount, setCartItemCount] = useState(null);
  const [followerCount, setFollowerCount] = useState(0);
  const [following, setFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [followError, setFollowError] = useState("");
  const [storeNotificationSubscription, setStoreNotificationSubscription] = useState(null);
  const [storeNotificationLoading, setStoreNotificationLoading] = useState(false);
  const [storeNotificationSaving, setStoreNotificationSaving] = useState(false);
  const [storeNotificationError, setStoreNotificationError] = useState("");
  const page = Math.max(parseInt(searchParams.get("page"), 10) || 1, 1);
  const productView = searchParams.get("view") === "discounts" ? "discounts" : "products";

  const { store, loading, unavailable, catalog, catalogStatus, retryStore, retryCatalog } = useStorefrontData(api, slug, {
    page,
    limit: 12,
    ...(productView === "discounts" ? { view: productView } : {}),
    ...(debouncedSearch ? { q: debouncedSearch } : {}),
    ...(selectedCategory !== "all" ? { categoryId: selectedCategory } : {})
  });
  const indexableStore = isPublicStoreIndexable({
    store: store,
    hasActiveSubscription: true,
    isDedicatedPwa: Boolean(storePwaAppContext),
    hasMeaningfulFilters: hasMeaningfulQueryParameters(searchParams)
  });
  const storePath = store?.slug
    ? `/store/${encodeSeoPathSegment(store.slug)}`
    : "/";
  const design = useMemo(() => resolveStorefrontDesign(store), [store]);

  useEffect(() => {
    if (loading || hash !== "#products") return;
    const productsSection = document.getElementById("products");
    if (!productsSection) return;
    const frameId = requestAnimationFrame(() => {
      productsSection.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frameId);
  }, [loading, hash, store]);

  useEffect(() => {
    const storeId = store?._id;
    if (!storeId) return;
    let cancelled = false;

    api.get(`/follows/store/${storeId}/count`)
      .then((response) => {
        if (!cancelled) setFollowerCount(Number(response.data?.count || 0));
      })
      .catch((error) => {
        if (!cancelled) {
          setFollowError("تعذر تحميل عدد المتابعين.");
          console.error("Store follower count error:", error);
        }
      });

    if (!user) {
      setFollowing(false);
      return () => { cancelled = true; };
    }

    api.get(`/follows/store/${storeId}/status`)
      .then((response) => {
        if (!cancelled) setFollowing(response.data?.following === true);
      })
      .catch((error) => {
        if (!cancelled) console.error("Store follow status error:", error);
      });

    return () => { cancelled = true; };
  }, [api, store?._id, user]);

  useEffect(() => {
    let cancelled = false;
    const storeId = store?._id;
    if (!storeId || !store?.notificationsEnabled || !user) {
      setStoreNotificationSubscription(null);
      return () => { cancelled = true; };
    }
    setStoreNotificationLoading(true);
    api.get(`/stores/${storeId}/notifications/subscription`)
      .then((response) => {
        if (!cancelled) setStoreNotificationSubscription(response.data);
      })
      .catch((error) => {
        if (!cancelled) {
          setStoreNotificationError(error?.response?.data?.error || "تعذر تحميل تفضيلات إشعارات المتجر.");
        }
      })
      .finally(() => {
        if (!cancelled) setStoreNotificationLoading(false);
      });
    return () => { cancelled = true; };
  }, [api, store?._id, store?.notificationsEnabled, user]);

  useEffect(() => {
    const storeId = store?._id;
    if (!storeId || store.analyticsEnabled !== true) return;
    if (!claimStoreAnalyticsView({ storeId })) return;
    api.post(`/stores/${storeId}/analytics/views`).catch((error) => {
      console.error("Store analytics tracking error:", error);
    });
  }, [api, store?._id, store?.analyticsEnabled]);

  useEffect(() => {
    setSelectedCategory("all");
    setInstallFallbackMessage("");
  }, [slug]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(storeSearch.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [storeSearch]);

  const installTarget = store?.pwaEnabled && store._id ? `store:${store._id}` : null;

  useEffect(() => {
    const handleInstalled = (event) => {
      if (!store || event.detail?.target !== installTarget) return;
      if (store.analyticsEnabled !== true) return;
      try {
        const installationId = getStorePwaInstallationId({ storeId: store._id });
        api.post(`/stores/${store._id}/pwa-installs`, { installationId }).catch((error) => {
          console.error("Store PWA install tracking error:", error);
        });
      } catch (error) {
        console.error("Store PWA install tracking error:", error);
      }
    };

    window.addEventListener("pwa:installed", handleInstalled);

    return () => {
      window.removeEventListener("pwa:installed", handleInstalled);
    };
  }, [api, store?._id, store?.slug, installTarget]);

  const storeId = String(store?._id || "");
  const userId = String(user?._id || user?.id || "");
  const storeOwnerKey = storeId && userId ? `${storeId}:${userId}` : "";
  const isDedicatedStorePwa = Boolean(storePwaAppContext?.storeId)
    && storePwaAppContext.storeId === String(store?._id);
  const isAndroid = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
  const installGuidePlatform = getStorePwaInstallGuidePlatform({
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints
  });
  const isMobileInstallGuidePlatform = isAndroid || installGuidePlatform === "iphone";

  useEffect(() => {
    if (authLoading || !storeId || !userId) return undefined;
    let active = true;
    setVerifiedStoreOwnerKey("");
    api.get("/stores/me", {
      params: {
        storeType: store?.storeType === "family-production" ? "family-production" : "store"
      }
    })
      .then(({ data: ownerStore }) => {
        if (active && String(ownerStore?._id || "") === storeId) {
          setVerifiedStoreOwnerKey(`${storeId}:${userId}`);
        }
      })
      .catch((error) => {
        if (active) console.error("Store owner shortcut check failed:", error);
      });
    return () => { active = false; };
  }, [api, authLoading, store?.storeType, storeId, userId]);

  const storePwaOrigin = import.meta.env.VITE_STORE_PWA_ORIGIN || "https://apps.souqak-yem.com";
  const storeAppUrl = store?._id ? buildStorePwaAppUrl(store._id, storePwaOrigin) : "";
  const storeAppLaunchUrl = store?._id ? buildStorePwaLaunchUrl(store._id, {
    userAgent: navigator.userAgent,
    origin: storePwaOrigin,
    installAttempt: true
  }) : "";
  const preparedHandoffIsCurrent = Boolean(
    store?._id
    && preparedHandoff?.storeId === String(store._id)
    && preparedHandoff.expiresAt > Date.now()
  );
  const handoffIsPreparing = Boolean(
    store?._id && handoffPreparingStoreId === String(store._id)
  );
  const handoffFailed = Boolean(
    store?._id && handoffFailedStoreId === String(store._id)
  );
  const image = store?.cover || store?.logo;
  const storeCategories = store?.selectedCategories || [];
  const categoryOptions = useMemo(() => storeCategories.map((category) => ({
    id: category?._id || category?.id,
    name: category?.name || "تصنيف",
    slug: category?.slug
  })).filter((category) => category.id), [storeCategories]);

  const prepareStorePwaHandoff = useCallback(async (storeId) => {
    const targetStoreId = String(storeId);
    setHandoffPreparingStoreId(targetStoreId);
    setHandoffFailedStoreId(null);
    try {
      const response = await api.post(`/auth/store-pwa/${targetStoreId}/handoff`, {});
      const serverExpiry = Date.parse(response.data?.expiresAt || "");
      setPreparedHandoff({
        storeId: targetStoreId,
        expiresAt: Number.isFinite(serverExpiry) ? serverExpiry - 5_000 : Date.now() + 40_000
      });
      setInstallFallbackMessage("");
      return true;
    } catch (error) {
      setPreparedHandoff((current) => (
        current?.storeId === targetStoreId ? null : current
      ));
      setHandoffFailedStoreId(targetStoreId);
      setInstallFallbackMessage("تعذر تجهيز نقل جلسة الدخول. يمكنك المحاولة مجددًا أو متابعة التطبيق كزائر.");
      console.warn("[Store PWA] Handoff preparation failed:", {
        status: error.response?.status || null,
        code: error.response?.data?.code || "NETWORK_OR_SERVER_ERROR"
      });
      return false;
    } finally {
      setHandoffPreparingStoreId((current) => (
        current === targetStoreId ? null : current
      ));
    }
  }, [api]);

  useEffect(() => {
    if (!preparedHandoff) return undefined;
    const timer = window.setTimeout(
      () => setPreparedHandoff((current) => (
        current === preparedHandoff ? null : current
      )),
      Math.max(0, preparedHandoff.expiresAt - Date.now())
    );
    return () => window.clearTimeout(timer);
  }, [preparedHandoff]);

  useEffect(() => {
    const storeId = String(store?._id || "");
    const userId = String(user?._id || user?.id || "");
    const attemptKey = storeId && userId ? `${storeId}:${userId}` : null;
    if (
      authLoading
      || !user
      || !storeId
      || store?.pwaEnabled !== true
      || isDedicatedStorePwa
      || !attemptKey
      || handoffAttemptedKey === attemptKey
      || (preparedHandoff?.storeId === storeId && preparedHandoff.expiresAt > Date.now())
      || handoffPreparingStoreId === storeId
    ) return;

    setHandoffAttemptedKey(attemptKey);
    void prepareStorePwaHandoff(storeId);
  }, [
    authLoading,
    handoffAttemptedKey,
    handoffPreparingStoreId,
    isDedicatedStorePwa,
    prepareStorePwaHandoff,
    preparedHandoff,
    store?._id,
    store?.pwaEnabled,
    user
  ]);

  const resetStorePage = () => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("page");
      return next;
    }, { replace: true });
  };

  const selectStoreCategory = (categoryId) => {
    setSelectedCategory((current) => categoryId !== "all" && current === categoryId ? "all" : categoryId);
    resetStorePage();
  };

  const updateStoreSearch = (value) => {
    setStoreSearch(value);
    resetStorePage();
  };

  const changeStorePage = (nextPage) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set("page", String(nextPage));
      return next;
    });
  };

  const changeProductView = (nextView) => {
    const next = new URLSearchParams(searchParams);
    next.delete("page");
    if (nextView === "discounts") next.set("view", nextView);
    else next.delete("view");
    navigate({ search: next.toString(), hash: "#products" }, { replace: true });
  };

  const addToCart = async (product) => {
    if (buyingProductId || authLoading) return;
    if (!user) {
      navigate("/login", { state: { from: location } });
      return;
    }
    setBuyingProductId(product._id);
    setCartMessage("");
    try {
      const response = await api.post("/store-commerce/cart/items", { productId: product._id, quantity: 1 });
      if (Number.isSafeInteger(response.data?.itemCount)) setCartItemCount(response.data.itemCount);
      setCartMessage("تمت إضافة المنتج إلى السلة.");
    } catch (requestError) {
      setCartMessage(requestError.response?.data?.error || "تعذرت إضافة المنتج إلى السلة.");
    } finally {
      setBuyingProductId(null);
    }
  };
  const toggleStoreFollow = async () => {
    if (!user) {
      navigate("/login", { state: { from: location } });
      return;
    }
    if (!store?._id || followLoading) return;
    setFollowLoading(true);
    setFollowError("");
    try {
      const response = await api.post(`/follows/store/${store._id}`);
      setFollowing(response.data?.following === true);
      setFollowerCount(Number(response.data?.count || 0));
    } catch (requestError) {
      setFollowError(requestError.response?.data?.error || "تعذرت متابعة هذا الحساب.");
    } finally {
      setFollowLoading(false);
    }
  };

  const toggleStoreNotifications = async () => {
    if (!store?._id || storeNotificationSaving) return;
    setStoreNotificationError("");
    if (!user) {
      navigate("/login");
      return;
    }
    setStoreNotificationSaving(true);
    try {
      if (storeNotificationSubscription?.enabled) {
        await api.delete(`/stores/${store._id}/notifications/subscription`);
        setStoreNotificationSubscription((current) => ({ ...current, enabled: false }));
      } else {
        let subscription = null;
        let pushUnavailableMessage = "";
        try {
          subscription = await subscribeToPush(api, { storeScoped: true });
        } catch (error) {
          console.error("Store Push subscription setup failed:", error);
          pushUnavailableMessage = "تعذر تفعيل إشعارات المتصفح؛ تمت متابعة المتجر داخل مركز الإشعارات فقط.";
        }
        if (!subscription) {
          pushUnavailableMessage = typeof Notification !== "undefined" && Notification.permission === "denied"
            ? "إذن المتصفح مرفوض؛ تمت متابعة المتجر داخل مركز الإشعارات فقط."
            : "إشعارات المتصفح غير متاحة؛ تمت متابعة المتجر داخل مركز الإشعارات فقط.";
        }
        const response = await api.put(`/stores/${store._id}/notifications/subscription`, {
          ...(subscription ? { subscription } : {}),
          orderNotifications: true,
          messageNotifications: true,
          marketingNotifications: true
        });
        setStoreNotificationSubscription({
          ...response.data,
          enabled: true
        });
        setStoreNotificationError(pushUnavailableMessage);
      }
    } catch (error) {
      setStoreNotificationError(error?.response?.data?.error || "تعذر تحديث اشتراك إشعارات المتجر.");
    } finally {
      setStoreNotificationSaving(false);
    }
  };

  if (loading) return (
    <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6 sm:py-8" dir="rtl" aria-busy="true">
      <div className="ds-skeleton h-52 rounded-3xl sm:h-64" />
      <div className="ds-skeleton h-24 rounded-2xl" />
      <StoreLoadingCards count={4} />
    </main>
  );
  if (unavailable || !store) return (
    <main className="mx-auto max-w-xl px-4 py-12" dir="rtl">
      <section className="rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-sm">
        <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-xl text-slate-600">!</span>
        <h1 className="mt-4 text-xl font-black text-slate-950">تعذر فتح المتجر</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">قد يكون الرابط غير صحيح أو تعذر الاتصال مؤقتًا.</p>
        <button type="button" onClick={retryStore} className="mt-5 min-h-11 rounded-xl bg-slate-950 px-5 text-sm font-extrabold text-white transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2">إعادة المحاولة</button>
      </section>
    </main>
  );

  const handleInstallClick = async () => {
    if (!installTarget) return;
    if (storePwaAppContext?.storeId !== String(store?._id)) return;
    if (canInstallPWA(installTarget)) {
      setInstallFallbackMessage("");
      window.dispatchEvent(new CustomEvent("pwa:store-install-started", {
        detail: { target: installTarget }
      }));
      await installPWA(installTarget);
      return;
    }

    if (isDedicatedStorePwa && isAndroid) {
      setInstallFallbackMessage("");
      window.dispatchEvent(new CustomEvent("pwa:store-install-request", {
        detail: { target: installTarget, source: "method-button" }
      }));
      return;
    }

    setInstallFallbackMessage(getStorePwaInstallInstructions({
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      maxTouchPoints: navigator.maxTouchPoints
    }));
  };

  const openInstallGuide = (navigation = null) => {
    setInstallGuide({ platform: installGuidePlatform, navigation });
  };

  const closeInstallGuide = () => setInstallGuide(null);

  const handleExternalStorePwaClick = (event, href, target) => {
    if (canInstallPWA(installTarget)) {
      event.preventDefault();
      window.dispatchEvent(new CustomEvent("pwa:store-install-started", {
        detail: { target: installTarget }
      }));
      void installPWA(installTarget);
      return;
    }

    if (!isMobileInstallGuidePlatform) return;
    event.preventDefault();
    openInstallGuide({ href, target });
  };

  const continueStorePwaInstall = () => {
    const navigation = installGuide?.navigation;
    if (!navigation) return;
    setInstallGuide(null);
    continueStorePwaInstallNavigation(navigation.href, navigation.target);
  };

  const handlePrepareStorePwa = () => {
    if (!store?._id || authLoading || handoffIsPreparing) return;
    void prepareStorePwaHandoff(store._id);
  };

  const installLabel = isMobileInstallGuidePlatform && isDedicatedStorePwa && !canInstallPWA(installTarget) ? "طريقة تثبيت التطبيق" : "تثبيت التطبيق";
  const installAction = store.pwaEnabled && (isDedicatedStorePwa
    ? (!isStandalonePWA() && <button type="button" className="shop-outline" aria-label="تنزيل التطبيق" onClick={handleInstallClick}><ShopIcon name="download" size={16} />{installLabel}</button>)
    : !authLoading && (!user || preparedHandoffIsCurrent)
      ? <a className="shop-outline" href={isAndroid ? storeAppLaunchUrl : storeAppUrl}
          onClick={event => handleExternalStorePwaClick(event, isAndroid ? storeAppLaunchUrl : storeAppUrl, isAndroid ? "_self" : "_blank")}
          target={isAndroid ? undefined : "_blank"} rel={isAndroid ? undefined : "noopener noreferrer"}><ShopIcon name="download" size={16} />{installLabel}</a>
      : <button type="button" className="shop-outline" disabled={authLoading || handoffIsPreparing} onClick={handlePrepareStorePwa}>
          {authLoading ? "جارٍ التحقق من الدخول" : handoffIsPreparing ? "جارٍ تجهيز التطبيق" : "تجهيز فتح التطبيق"}
        </button>);
  const footerActions = <div className="shop-footer-actions">
    <h2>المتابعة</h2>
    <button type="button" className="shop-outline" onClick={toggleStoreFollow} disabled={followLoading} aria-pressed={following}>
      {following ? "إلغاء المتابعة" : store.storeType === "family-production" ? "متابعة الأسرة المنتجة" : "متابعة المتجر"}
    </button>
    {followerCount > 0 && <p>{followerCount.toLocaleString("ar-YE")} متابع</p>}
    {store.notificationsEnabled && <button type="button" className="shop-outline" onClick={toggleStoreNotifications}
      disabled={storeNotificationLoading || storeNotificationSaving} aria-pressed={storeNotificationSubscription?.enabled === true}>
      {storeNotificationSubscription?.enabled ? "إيقاف إشعارات المتجر" : "تفعيل إشعارات المتجر"}
    </button>}
    {installAction}
    {verifiedStoreOwnerKey === storeOwnerKey && <Link className="shop-outline" to={store.storeType === "family-production" ? "/my-family-production" : "/my-store"}>
      {store.storeType === "family-production" ? "إدارة مشروعي" : "إدارة متجري"}
    </Link>}
    {(followError || storeNotificationError) && <p role="alert">{followError || storeNotificationError}</p>}
    {installFallbackMessage && <p role="status">{installFallbackMessage}</p>}
    {handoffFailed && <p role="status">تعذّر تجهيز فتح التطبيق. يمكنك إعادة المحاولة.</p>}
  </div>;
  const siteOrigin = import.meta.env.PUBLIC_SITE_URL || "https://souqak-yem.com";

  return <>
    <PWAInstallPrompt store={store} apiBase={api.defaults.baseURL} />
      {installGuide && (
        <StorePwaInstallGuideModal
          initialPlatform={installGuide.platform}
          onClose={closeInstallGuide}
          onContinue={installGuide.navigation ? continueStorePwaInstall : undefined}
        />
      )}
      <SEO
        title={store.storeName}
        description={store.description || `${store.storeName}، ${store.businessActivity}`}
        image={image ? uploadsUrl(image) : undefined}
        url={storePath}
        canonicalUrl={storePath}
        indexable={indexableStore}
        type="collection"
        jsonLd={indexableStore ? createStoreStructuredData({
          store,
          url: storePath,
          products: catalog.ads,
          image: image ? uploadsUrl(image) : null,
          siteBaseUrl: resolveSiteBaseUrl(import.meta.env.PUBLIC_SITE_URL)
        }) : null}
      />
    <StoreSurface store={store} design={design} cartPath={cartPath} cartCount={cartItemCount} footerActions={footerActions}
      marketHref={storePwaAppContext ? siteOrigin : "/"} onCart={event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        navigate("/cart", { state: { storeSlug: store.slug } });
      }}>
      <StoreDesignRenderer store={store} design={design}
        catalog={{
          ...catalog, page, status: catalogStatus, productView, categoryOptions, selectedCategory, storeSearch,
          onSelectCategory: selectStoreCategory, onSearchChange: updateStoreSearch, onPageChange: changeStorePage,
          onProductViewChange: changeProductView, onRetry: retryCatalog
        }}
        collectionProducts={store.advancedCustomizationEnabled ? store.designProducts || store.advancedCustomization?.featuredProducts : undefined}
        collections={store.designCollections} onAddToCart={store.cartEnabled ? addToCart : null}
        buyingProductId={buyingProductId} cartPending={authLoading} />
      {cartMessage && <p role="status" className="shop-toast">{cartMessage}</p>}
    </StoreSurface>
  </>;
}

import React, { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { AuthProvider, useAuth } from "./store/AuthContext.jsx";
import { ThemeProvider } from "./store/ThemeContext.jsx";
import { IS_MAINTENANCE } from "./config/maintenance.js";
import LoadingSpinner from "./components/LoadingSpinner.jsx";
import RouteErrorBoundary from "./components/RouteErrorBoundary.jsx";
import ScrollToTop from "./components/ScrollToTop.jsx";
import FormErrorNavigation from "./components/FormErrorNavigation.jsx";
import PushSubscriptionManager from "./components/PushSubscriptionManager.jsx";
import Storefront from "./pages/Storefront.jsx";
import { startPwaUpdateManager } from "./utils/pwaUpdate.js";
import "./api/setupAxios.js";
import "./utils/pwaInstall.js";
import "./index.css";

const StoreCart = lazy(() => import("./pages/StoreCart.jsx"));
const MarketRoutes = lazy(() => import("./StorePwaMarketRoutes.jsx"));

function StoreCartRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingSpinner fullPage />;
  return user ? <StoreCart /> : <Navigate to="/login" replace state={{ from: location }} />;
}

function StorePwa() {
  const { pathname } = useLocation();
  const storefrontRoute = pathname === "/" || /^\/(?:cart|store\/[^/]+)\/?$/.test(pathname);
  return <RouteErrorBoundary>
    <Suspense fallback={<LoadingSpinner fullPage />}>
      {storefrontRoute && !IS_MAINTENANCE ? <>
        <ScrollToTop />
        <PushSubscriptionManager />
        <FormErrorNavigation />
        <Routes>
          <Route path="/" element={<Storefront />} />
          <Route path="/cart" element={<StoreCartRoute />} />
          <Route path="/store/:slug" element={<Storefront />} />
        </Routes>
      </> : <MarketRoutes />}
    </Suspense>
  </RouteErrorBoundary>;
}

createRoot(document.getElementById("root")).render(
  <BrowserRouter basename={window.__SOUQAK_STORE_PWA_APP__?.basePath}
    future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <HelmetProvider>
      <ThemeProvider>
        <AuthProvider><StorePwa /></AuthProvider>
      </ThemeProvider>
    </HelmetProvider>
  </BrowserRouter>
);

if (import.meta.env.PROD) startPwaUpdateManager(__SOUQAK_BUILD_ID__);

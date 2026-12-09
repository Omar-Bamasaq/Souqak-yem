import React, { useEffect, useState } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HelmetProvider } from "react-helmet-async";
import App from "./App.jsx";
import { AuthProvider } from "./store/AuthContext.jsx";
import { ChatProvider } from "./store/ChatContext.jsx";
import { ThemeProvider } from "./store/ThemeContext.jsx";
import { BrokerageStatusProvider } from "./store/BrokerageStatusContext.jsx";
import { PublicSsgContent } from "./ssg/PublicSsgContent.mjs";
import { SsgDataProvider } from "./ssg/SsgDataContext.jsx";
import { resolveSiteBaseUrl } from "./lib/siteUrl.js";
import { startPwaUpdateManager } from "./utils/pwaUpdate.js";
import "./api/setupAxios.js";
import "./utils/pwaInstall.js";
import "./index.css";

const publicSiteBaseUrl = resolveSiteBaseUrl(import.meta.env.PUBLIC_SITE_URL);
const publicApiOrigin = (import.meta.env.VITE_API_URL || "https://api.souqak-yem.com/api")
  .replace(/\/api\/?$/, "");

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      cacheTime: 1000 * 60 * 10, // 10 minutes
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const appTree = (
  <BrowserRouter
    basename={window.__SOUQAK_STORE_PWA_APP__?.basePath}
    future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
  >
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthProvider>
            <ChatProvider>
              <BrokerageStatusProvider>
                <SsgDataProvider value={window.__SOUQAK_SSG_DATA__}>
                  <App />
                </SsgDataProvider>
              </BrokerageStatusProvider>
            </ChatProvider>
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </HelmetProvider>
  </BrowserRouter>
);

function SsgAppTransition({ ssgData, app }) {
  const [showSsg, setShowSsg] = useState(true);

  useEffect(() => {
    setShowSsg(false);
  }, []);

  return showSsg ? (
    <PublicSsgContent
      kind={ssgData.kind}
      data={ssgData.data}
      siteBaseUrl={publicSiteBaseUrl}
      apiOrigin={ssgData.apiOrigin || publicApiOrigin}
    />
  ) : app;
}

const rootElement = document.getElementById("root");
const ssgData = window.__SOUQAK_SSG_DATA__;

if (ssgData && rootElement?.childNodes.length) {
  hydrateRoot(rootElement, <SsgAppTransition ssgData={ssgData} app={appTree} />);
} else {
  createRoot(rootElement).render(appTree);
}

if (import.meta.env.PROD) {
  startPwaUpdateManager(__SOUQAK_BUILD_ID__);
} else if ("serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) =>
    Promise.all(registrations.map((registration) => registration.unregister()))
  );
}

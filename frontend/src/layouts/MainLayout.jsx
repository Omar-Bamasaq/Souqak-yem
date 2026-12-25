import React, { useEffect, useRef, useState } from "react";
import Footer from "../components/Footer.jsx";
import NavBar from "../components/NavBar.jsx";
import BottomNavBar from "../components/BottomNavBar.jsx";
import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import NotificationPrompt from "../components/NotificationPrompt.jsx";
import PWAInstallPrompt from "../components/PWAInstallPrompt.jsx";
import CookieConsent from "../components/CookieConsent.jsx";
import CommissionReminderBar from "../components/CommissionReminderBar.jsx";
import PendingReviewModal from "../components/PendingReviewModal.jsx";
import SmartFollowUpModal from "../components/SmartFollowUpModal.jsx";
import FloatingAdhkar from "../components/FloatingAdhkar.jsx";
import InterstitialCampaign from "../components/InterstitialCampaign.jsx";
import { useAuth } from "../store/AuthContext.jsx";
import { getWalletServicesBackTarget } from "../lib/walletServicesNavigation.js";
import { AD_COMMISSION_ENABLED } from "../config/commission.js";
import PaidPromotionBanner from "../components/PaidPromotionBanner.jsx";
import { getServiceCampaignPlacement, isPaidPromotionPath } from "../lib/serviceCampaignRoutes.js";
import { CHROME_NOTICE_DISMISSED_KEY, shouldShowChromeBrowserNotice } from "../utils/chromeBrowserNotice.js";
import { ensureCsrfToken } from "../api/csrf.js";
import AdministrativeCampaignPopup from "../components/AdministrativeCampaignPopup.jsx";
import CampaignDeliveryCard from "../components/CampaignDeliveryCard.jsx";
import { useCampaignPlacement } from "../hooks/useCampaignPlacement.js";

const getOrCreateVisitorId = () => {
  const key = "souqak_visitor_id";

  try {
    let currentValue = localStorage.getItem(key);

    if (!currentValue) {
      const cookieMatch = document.cookie
        .split("; ")
        .find((entry) => entry.startsWith(`${key}=`));
      if (cookieMatch) {
        currentValue = decodeURIComponent(cookieMatch.split("=")[1]);
      }
    }

    if (!currentValue) {
      const nextValue = window.crypto && window.crypto.randomUUID
        ? window.crypto.randomUUID()
        : `v-${Date.now()}-${Math.random().toString(16).slice(2)}`;

      localStorage.setItem(key, nextValue);
      document.cookie = `${key}=${encodeURIComponent(nextValue)}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;
      return nextValue;
    }

    localStorage.setItem(key, currentValue);
    document.cookie = `${key}=${encodeURIComponent(currentValue)}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;
    return currentValue;
  } catch (error) {
    return null;
  }
};

export default function MainLayout() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const isMessagesRoute = location.pathname.startsWith("/messages");
  const isAdminRoute = location.pathname.startsWith("/admin");
  const servicePlacementKey = getServiceCampaignPlacement(location.pathname);
  const showPaidPromotion = isPaidPromotionPath(location.pathname);
  const hasDedicatedBackLink = location.pathname.startsWith("/wallet-services/order/")
    || location.pathname === "/wallet-services/custom-order";
  const backTarget = getWalletServicesBackTarget(location.pathname, location.search);
  const [isChatRoom, setIsChatRoom] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return Boolean(params.get("c") || params.get("am") || params.get("direct"));
  });
  const showBack = location.pathname !== "/" && !location.pathname.startsWith("/admin") && !hasDedicatedBackLink;
  const trackedVisitorRef = useRef(false);
  const globalNotice = useCampaignPlacement(isAdminRoute ? null : "global.notice");
  const serviceCampaign = useCampaignPlacement(servicePlacementKey);
  const legacyServiceCampaign = useCampaignPlacement(servicePlacementKey ? "service.detail" : null);
  const activeServiceCampaign = serviceCampaign.campaigns.length ? serviceCampaign : legacyServiceCampaign;
  const activeServicePlacement = serviceCampaign.campaigns.length ? servicePlacementKey : "service.detail";

  const [toast, setToast] = useState({ open: false, message: "", type: "info" });
  const [showChromeBrowserNotice, setShowChromeBrowserNotice] = useState(() => shouldShowChromeBrowserNotice());

  useEffect(() => {
    const handler = (e) => {
      const d = e.detail || {};
      setToast({ open: true, message: d.message || "", type: d.type || "info" });
      setTimeout(() => setToast((t) => ({ ...t, open: false })), 2500);
    };
    window.addEventListener("app:toast", handler);
    return () => window.removeEventListener("app:toast", handler);
  }, []);

  useEffect(() => {
    setShowChromeBrowserNotice(shouldShowChromeBrowserNotice());
  }, [location.pathname]);

  const handleDismissChromeBrowserNotice = () => {
    try {
      sessionStorage.setItem(CHROME_NOTICE_DISMISSED_KEY, "true");
    } catch {}
    setShowChromeBrowserNotice(false);
  };

  const handleCopyPageUrl = async () => {
    const pageUrl = window.location.href;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(pageUrl);
      } else {
        const tempInput = document.createElement("input");
        tempInput.value = pageUrl;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand("copy");
        document.body.removeChild(tempInput);
      }
      window.dispatchEvent(new CustomEvent("app:toast", { detail: { message: "تم نسخ الرابط", type: "success" } }));
    } catch {
      window.dispatchEvent(new CustomEvent("app:toast", { detail: { message: "تعذر نسخ الرابط", type: "error" } }));
    }
  };

  useEffect(() => {
    if (!isMessagesRoute) {
      setIsChatRoom(false);
      return undefined;
    }

    const params = new URLSearchParams(window.location.search);
    setIsChatRoom(Boolean(params.get("c") || params.get("am") || params.get("direct")));

    const handleConversationActive = () => setIsChatRoom(true);
    const handleConversationClear = () => setIsChatRoom(false);
    window.addEventListener("conversation:active", handleConversationActive);
    window.addEventListener("conversation:clear", handleConversationClear);
    return () => {
      window.removeEventListener("conversation:active", handleConversationActive);
      window.removeEventListener("conversation:clear", handleConversationClear);
    };
  }, [isMessagesRoute, location.search]);

  useEffect(() => {
    if (trackedVisitorRef.current) return;
    if (!user || user.role !== "admin") return;
    trackedVisitorRef.current = true;

    const trackVisitor = async () => {
      try {
        const apiBase = (import.meta.env.VITE_API_URL || "http://localhost:5000/api").replace(/\/$/, "");
        const csrfToken = await ensureCsrfToken();
        await fetch(`${apiBase}/admin/analytics/visitors/track`, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken
          },
          body: JSON.stringify({
            userAgent: navigator.userAgent
          })
        });
      } catch (error) {
        console.warn("Visitor tracking request failed:", error.message);
      }
    };
    void trackVisitor();
  }, [user]);
  
  const toastContent = toast.open && (
        <div className="fixed bottom-24 md:bottom-10 right-4 left-4 md:right-10 md:left-auto z-[9999] animate-in fade-in slide-in-from-bottom duration-300 pointer-events-none">
          <div
            className={
              "mx-auto md:mx-0 max-w-xs rounded-2xl px-6 py-4 text-sm font-black shadow-2xl backdrop-blur-md border flex items-center gap-3 " +
              (toast.type === "success"
                ? "bg-green-50/90 text-green-700 border-green-200"
                : toast.type === "error"
                ? "bg-red-50/90 text-red-700 border-red-200"
                : "bg-blue-50/90 text-blue-700 border-blue-200")
            }
          >
            {toast.type === "success" && (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
              </svg>
            )}
            {toast.message}
          </div>
        </div>
  );

  if (isAdminRoute) {
    return <main className="w-full max-w-none px-0 py-0"><Outlet />{toastContent}</main>;
  }

  return (
    <div className={`app-shell ${isChatRoom ? "app-shell--chat" : ""} relative min-h-screen bg-gradient-to-b from-slate-50 via-blue-50/40 to-slate-50 ${isChatRoom ? "overflow-hidden pt-[60px] md:pt-[70px]" : "pb-20 pt-[60px] md:pb-0 md:pt-[70px]"} dark:from-slate-950 dark:via-slate-900 dark:to-slate-950`}>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-gradient-to-b from-blue-600/10 to-transparent" />
      {loading && (
        <div className="fixed top-20 right-4 z-50">
          <div className="flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 shadow-lg border border-gray-100 backdrop-blur-sm">
            <div className="h-3 w-3 animate-spin rounded-full border-2 border-gray-200 border-t-blue-600"></div>
            <div className="text-[10px] font-bold text-gray-600">جارٍ التحقق...</div>
          </div>
        </div>
      )}
      
      <NavBar />
      <FloatingAdhkar />
      {AD_COMMISSION_ENABLED && <CommissionReminderBar />}
      <NotificationPrompt />
      <PWAInstallPrompt />
      {showChromeBrowserNotice && (
        <div className="fixed bottom-20 left-4 right-4 z-[100] md:bottom-8 md:left-auto md:right-8 md:w-80">
          <div className="pointer-events-auto rounded-2xl border border-amber-200 bg-white/95 p-3 text-right shadow-2xl backdrop-blur-sm dark:border-amber-500/30 dark:bg-slate-900/95">
            <p className="text-sm font-black leading-6 text-slate-800 dark:text-slate-100">لتجربة أفضل وتثبيت التطبيق، افتح سوقك عبر Google Chrome</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={handleCopyPageUrl} className="flex-1 rounded-xl bg-blue-600 px-3 py-2 text-sm font-black text-white transition hover:bg-blue-700 active:scale-[.98]">نسخ الرابط</button>
              <button type="button" onClick={handleDismissChromeBrowserNotice} className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">إغلاق</button>
            </div>
          </div>
        </div>
      )}
      {globalNotice.campaigns.map((campaign) => (
        <div key={`global-${campaign.id}`} className="mx-auto max-w-6xl px-3 pt-3 sm:px-4">
          <CampaignDeliveryCard
            campaign={campaign}
            placement="global.notice"
            recordEvent={globalNotice.recordEvent}
          />
        </div>
      ))}
      <InterstitialCampaign />
      {location.pathname === "/" && <AdministrativeCampaignPopup placementKey="popup.home" />}
      {user && (
        <>
          <PendingReviewModal />
          <SmartFollowUpModal />
        </>
      )}

      {!isChatRoom && <CookieConsent />}

      <main className={`app-main relative mx-auto ${isChatRoom ? "flex h-[calc(100dvh-60px-env(safe-area-inset-top,0px))] min-h-0 w-full max-w-none flex-col px-0 py-0 md:h-[calc(100dvh-70px)]" : "max-w-6xl px-3 py-4 sm:px-4 sm:py-6 min-h-[calc(100vh-160px)]"}`}>
        {showBack && !isChatRoom && (
          <div className="mb-3 sm:mb-6">
            <button 
              onClick={() => backTarget ? navigate(backTarget, { replace: true }) : window.history.back()}
              className="inline-flex items-center gap-2 rounded-full bg-white border border-gray-200 px-4 py-2 text-sm font-bold text-gray-700 hover:bg-gray-50 shadow-sm transition-all active:scale-95"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
              </svg>
              <span>العودة</span>
            </button>
          </div>
        )}
        {servicePlacementKey && activeServiceCampaign.campaigns.map((campaign) => (
          <div key={`service-${campaign.id}`} className="mb-4 sm:mb-6">
            <CampaignDeliveryCard
              campaign={campaign}
              placement={activeServicePlacement}
              recordEvent={activeServiceCampaign.recordEvent}
            />
          </div>
        ))}
        {!isChatRoom && showPaidPromotion && (
          <PaidPromotionBanner variant="service" className="mb-4 sm:mb-6" />
        )}
        <div id="service-page-content" className={isChatRoom ? "min-h-0 flex-1 overflow-hidden" : ""}><Outlet /></div>
      </main>

      {!isChatRoom && (
        <div className={location.pathname === "/account-settings" ? "" : "hidden md:block"}>
          <Footer />
        </div>
      )}
      {!isChatRoom && <BottomNavBar />}

      {toastContent}
    </div>
  );
}

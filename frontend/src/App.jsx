import React, { lazy, Suspense } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";

// Components
import ScrollToTop from "./components/ScrollToTop.jsx";
import FormErrorNavigation from "./components/FormErrorNavigation.jsx";
import WelcomePromotionSummary from "./components/WelcomePromotionSummary.jsx";
import FirstVisitSessionIntro from "./components/FirstVisitSessionIntro.jsx";
import AppOpeningIntro from "./components/AppOpeningIntro.jsx";
import SupportChatFAB from "./components/SupportChatFAB.jsx";
import OnboardingTour from "./components/OnboardingTour.jsx";
import LoadingSpinner from "./components/LoadingSpinner.jsx";
import RouteErrorBoundary from "./components/RouteErrorBoundary.jsx";
import PushSubscriptionManager from "./components/PushSubscriptionManager.jsx";

import AuthLayout from "./layouts/AuthLayout.jsx";

import { useAuth } from "./store/AuthContext.jsx";
import { useBrokerageStatus } from "./store/BrokerageStatusContext.jsx";
import { AD_COMMISSION_ENABLED } from "./config/commission.js";
import { IS_MAINTENANCE } from "./config/maintenance.js";
import Logo from "./components/Logo.jsx";
import { getAppRobotsDirective } from "../../shared/seoRules.mjs";

const MainLayout = lazy(() => import("./layouts/MainLayout.jsx"));
const AdminLayout = lazy(() => import("./pages/AdminLayout.jsx"));

// Pages
const Home = lazy(() => import("./pages/Home.jsx"));
const Partners = lazy(() => import("./pages/Partners.jsx"));
const Login = lazy(() => import("./pages/Login.jsx"));
const AdminLogin = lazy(() => import("./pages/AdminLogin.jsx"));
const Register = lazy(() => import("./pages/Register.jsx"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword.jsx"));
const PhoneForgotPassword = lazy(() => import("./pages/PhoneForgotPassword.jsx"));
const SellerStatistics = lazy(() => import("./pages/SellerStatistics.jsx"));
const AccountHub = lazy(() => import("./pages/AccountHub.jsx"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard.jsx"));
const AdminAds = lazy(() => import("./pages/AdminAds.jsx"));
const AdminManagedSellerAd = lazy(() => import("./pages/AdminManagedSellerAd.jsx"));
const AdminManagedSellers = lazy(() => import("./pages/AdminManagedSellers.jsx"));
const AdminUsers = lazy(() => import("./pages/AdminUsers.jsx"));
const AdminSupervisors = lazy(() => import("./pages/AdminSupervisors.jsx"));
const AdminGovernorates = lazy(() => import("./pages/AdminGovernorates.jsx"));
const AdminCities = lazy(() => import("./pages/AdminCities.jsx"));
const ProductDetail = lazy(() => import("./pages/ProductDetail.jsx"));
const AddProduct = lazy(() => import("./pages/AddProduct.jsx"));
const NotFound = lazy(() => import("./pages/NotFound.jsx"));
const VerifyEmail = lazy(() => import("./pages/VerifyEmail.jsx"));
const Terms = lazy(() => import("./pages/Terms.jsx"));
const Privacy = lazy(() => import("./pages/Privacy.jsx"));
const RefundEscrow = lazy(() => import("./pages/RefundEscrow.jsx"));
const Chat = lazy(() => import("./pages/Chat.jsx"));
const Pricing = lazy(() => import("./pages/Pricing.jsx"));
const MyAds = lazy(() => import("./pages/MyAds.jsx"));
const Messages = lazy(() => import("./pages/Messages.jsx"));
const Notifications = lazy(() => import("./pages/Notifications.jsx"));
const EditAd = lazy(() => import("./pages/EditAd.jsx"));
const SellerPublic = lazy(() => import("./pages/SellerPublic.jsx"));
const Favorites = lazy(() => import("./pages/Favorites.jsx"));
const Following = lazy(() => import("./pages/Following.jsx"));
const AdminReports = lazy(() => import("./pages/AdminReports.jsx"));
const AdminAuditLogs = lazy(() => import("./pages/AdminAuditLogs.jsx"));
const AdminTags = lazy(() => import("./pages/AdminTags.jsx"));
const TagPage = lazy(() => import("./pages/TagPage.jsx"));
const AdminCategories = lazy(() => import("./pages/AdminCategories.jsx"));
const CategoryPage = lazy(() => import("./pages/CategoryPage.jsx"));
const SearchResults = lazy(() => import("./pages/SearchResults.jsx"));
const SellerFeaturedAd = lazy(() => import("./pages/SellerFeaturedAd.jsx"));
const SellerVerification = lazy(() => import("./pages/SellerVerification.jsx"));
const StoreDirectory = lazy(() => import("./pages/StoreDirectory.jsx"));
const Categories = lazy(() => import("./pages/Categories.jsx"));
const AdminPlans = lazy(() => import("./pages/AdminPlans.jsx"));
const AdminBankAccounts = lazy(() => import("./pages/AdminBankAccounts.jsx"));
const AdminFinanceHub = lazy(() => import("./pages/AdminFinanceHub.jsx"));
const AdminFeaturedRequests = lazy(() => import("./pages/AdminFeaturedRequests.jsx"));
const AdminVerificationRequests = lazy(() => import("./pages/AdminVerificationRequests.jsx"));
const SellerSubscriptions = lazy(() => import("./pages/SellerSubscriptions.jsx"));
const CreateStore = lazy(() => import("./pages/CreateStore.jsx"));
const MyStore = lazy(() => import("./pages/MyStore.jsx"));
const OwnerDashboard = lazy(() => import("./owner/OwnerDashboard.jsx"));
const StoreOwnerHome = lazy(() => import("./owner/StoreOwnerHome.jsx"));
const StoreOwnerProducts = lazy(() => import("./owner/StoreOwnerProducts.jsx"));
const StoreOwnerAnalytics = lazy(() => import("./owner/StoreOwnerAnalytics.jsx"));
const StoreOwnerSubscription = lazy(() => import("./owner/StoreOwnerSubscription.jsx"));
const OwnerMore = lazy(() => import("./owner/OwnerMore.jsx").then(module => ({ default: module.OwnerMore })));
const OwnerApp = lazy(() => import("./owner/OwnerMore.jsx").then(module => ({ default: module.OwnerApp })));
const SouqakStudio = lazy(() => import("./pages/SouqakStudio.jsx"));
const AdminStoreRequests = lazy(() => import("./pages/AdminStoreRequests.jsx"));
const BookingDirectory = lazy(() => import("./pages/BookingDirectory.jsx"));
const AdminBookings = lazy(() => import("./pages/AdminBookings.jsx"));
const AdminStoreDirectory = lazy(() => import("./pages/AdminStoreDirectory.jsx"));
const Storefront = lazy(() => import("./pages/Storefront.jsx"));
const StoreCart = lazy(() => import("./pages/StoreCart.jsx"));
const StoreOrders = lazy(() => import("./pages/StoreOrders.jsx"));
const StoreOrderDetail = lazy(() => import("./pages/StoreOrders.jsx").then(module => ({ default: module.StoreOrderDetail })));
const AdminPhoneUsers = lazy(() => import("./pages/AdminPhoneUsers.jsx"));
const PhoneVerification = lazy(() => import("./pages/PhoneVerification.jsx"));
const AdminPhoneVerificationRequests = lazy(() => import("./pages/AdminPhoneVerificationRequests.jsx"));
const AdminPasswordResetRequests = lazy(() => import("./pages/AdminPasswordResetRequests.jsx"));
const SetNewPassword = lazy(() => import("./pages/SetNewPassword.jsx"));
const ChooseAddType = lazy(() => import("./pages/ChooseAddType.jsx"));
const CommissionPay = lazy(() => import("./pages/CommissionPay.jsx"));
const AdminSoldAds = lazy(() => import("./pages/AdminSoldAds.jsx"));
const AdminMessaging = lazy(() => import("./pages/AdminMessaging.jsx"));
const AdminSettings = lazy(() => import("./pages/AdminSettings.jsx"));
const AdminSupportInbox = lazy(() => import("./pages/AdminSupportInbox.jsx"));
const SellerCommissions = lazy(() => import("./pages/SellerCommissions.jsx"));
const AdminEscrowDashboard = lazy(() => import("./pages/AdminEscrowDashboard.jsx"));
const AdminAnalyticsDashboard = lazy(() => import("./pages/AdminAnalyticsDashboard.jsx"));
const AdminDeletedUsers = lazy(() => import("./pages/AdminDeletedUsers.jsx"));
const AdminRecycleBin = lazy(() => import("./pages/AdminRecycleBin.jsx"));
const AdminActivityLogs = lazy(() => import("./pages/AdminActivityLogs.jsx"));
const AdminSystemHealth = lazy(() => import("./pages/AdminSystemHealth.jsx"));
const AdminWelcomePromotion = lazy(() => import("./pages/AdminWelcomePromotion.jsx"));
const AdminCampaigns = lazy(() => import("./pages/AdminCampaigns.jsx"));
const AdminCampaignEditor = lazy(() => import("./pages/AdminCampaignEditor.jsx"));
const AdminCampaignDetails = lazy(() => import("./pages/AdminCampaignDetails.jsx"));
const AdminCampaignPlacements = lazy(() => import("./pages/AdminCampaignPlacements.jsx"));
const AdminCampaignMedia = lazy(() => import("./pages/AdminCampaignMedia.jsx"));
const AdminCampaignTemplates = lazy(() => import("./pages/AdminCampaignTemplates.jsx"));
const AdminCampaignPlacementMap = lazy(() => import("./pages/AdminCampaignPlacementMap.jsx"));
const AdminCampaignCalendar = lazy(() => import("./pages/AdminCampaignCalendar.jsx"));
const AdminCampaignAudiences = lazy(() => import("./pages/AdminCampaignAudiences.jsx"));
const AdminCampaignAttentionSettings = lazy(() => import("./pages/AdminCampaignAttentionSettings.jsx"));
const AdminCampaignAnalytics = lazy(() => import("./pages/AdminCampaignAnalytics.jsx"));
const AdminCampaignExperiments = lazy(() => import("./pages/AdminCampaignExperiments.jsx"));
const AdminCampaignSequences = lazy(() => import("./pages/AdminCampaignSequences.jsx"));
const AdminCampaignPush = lazy(() => import("./pages/AdminCampaignPush.jsx"));
const AdminDeletedAds = lazy(() => import("./pages/AdminDeletedAds.jsx"));
const AdminArchivedAds = lazy(() => import("./pages/AdminArchivedAds.jsx"));
const AdminPlatformReviews = lazy(() => import("./pages/AdminPlatformReviews.jsx"));
const AdminEscrowMonitoring = lazy(() => import("./pages/AdminEscrowMonitoring.jsx"));
const AdminBrokerage = lazy(() => import("./pages/AdminBrokerage.jsx"));
const PlatformReviews = lazy(() => import("./pages/PlatformReviews.jsx"));
const OrderDetail = lazy(() => import("./pages/OrderDetail.jsx"));
const Wallet = lazy(() => import("./pages/Wallet.jsx"));
const WalletServices = lazy(() => import("./pages/WalletServices.jsx"));
const WalletServicePayment = lazy(() => import("./pages/WalletServicePayment.jsx"));
const AdminWalletServices = lazy(() => import("./pages/AdminWalletServices.jsx"));
const AdminWalletServiceOrders = lazy(() => import("./pages/AdminWalletServiceOrders.jsx"));
const AdminQuoteRequests = lazy(() => import("./pages/AdminQuoteRequests.jsx"));
const AccountSettings = lazy(() => import("./pages/AccountSettings.jsx"));
const HowItWorks = lazy(() => import("./pages/HowItWorks.jsx"));
const SecureDealExplanation = lazy(() => import("./pages/SecureDealExplanation.jsx"));
// Brokerage Pages
const BrokerDashboard = lazy(() => import("./pages/BrokerDashboard.jsx"));
const BrokerageCampaigns = lazy(() => import("./pages/BrokerageCampaigns.jsx"));
const BrokerageMemberships = lazy(() => import("./pages/BrokerageMemberships.jsx"));
const BrokerageDeals = lazy(() => import("./pages/BrokerageDeals.jsx"));
const BrokerageAchievements = lazy(() => import("./pages/BrokerageAchievements.jsx"));
const BrokerageSellerCampaigns = lazy(() => import("./pages/BrokerageSellerCampaigns.jsx"));
const BrokerageCampaignDetails = lazy(() => import("./pages/BrokerageCampaignDetails.jsx"));
const ReferralDashboard = lazy(() => import("./pages/ReferralDashboard.jsx"));
const AdminReferrals = lazy(() => import("./pages/AdminReferrals.jsx"));
const ReferralRedirect = lazy(() => import("./pages/ReferralRedirect.jsx"));
const QuoteRequests = lazy(() => import("./pages/QuoteRequests.jsx"));
const QuoteRequestForm = lazy(() => import("./pages/QuoteRequestForm.jsx"));
const QuoteRequestDetail = lazy(() => import("./pages/QuoteRequestDetail.jsx"));
const Auctions = lazy(() => import("./pages/Auctions.jsx"));
const AuctionDetail = lazy(() => import("./pages/AuctionDetail.jsx"));
const CreateAuction = lazy(() => import("./pages/CreateAuction.jsx"));
const MyAuctions = lazy(() => import("./pages/MyAuctions.jsx"));
const AdminAuctions = lazy(() => import("./pages/AdminAuctions.jsx"));
const storePwaAppContext = typeof window !== "undefined" ? window.__SOUQAK_STORE_PWA_APP__ : null;

function RequireRole({ role, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingSpinner fullPage />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (role === null && ["admin", "supervisor"].includes(user.role) && location.pathname.startsWith("/seller")) {
    return <Navigate to="/admin" replace />;
  }
  if (role === "admin" && !["admin", "supervisor"].includes(user.role)) return <Navigate to="/login" replace />;
  if (role && role !== "admin" && user.role !== role) return <Navigate to="/login" replace />;
  return children;
}

function RequireAuthenticated({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingSpinner fullPage />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}

function RequireMainAdmin({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingSpinner fullPage />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (user.role !== "admin") return <Navigate to="/admin" replace />;
  return children;
}

function RequireCampaignPermission({ permission, children }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner fullPage />;
  const required = Array.isArray(permission) ? permission : [permission];
  const allowed = user?.role === "admin" || required.some((key) => user?.permissions?.includes(key));
  return allowed ? children : <Navigate to="/admin" replace />;
}

function RequireBrokerageEnabled({ children }) {
  const { enabled, loading } = useBrokerageStatus();
  const location = useLocation();
  if (loading) return <LoadingSpinner fullPage />;
  if (!enabled) return <Navigate to="/" replace state={{ from: location }} />;
  return children;
}

function MaintenanceScreen() {
  return (
    <div className="min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(96,165,250,0.18),_transparent_30%),radial-gradient(circle_at_bottom,_rgba(251,191,36,0.14),_transparent_35%),linear-gradient(135deg,_#020817_0%,_#0f172a_30%,_#111827_100%)] text-slate-50 dark:bg-slate-950 dark:text-slate-50">
      <div className="flex min-h-screen items-center justify-center px-4 py-10">
        <div className="w-full max-w-3xl rounded-[30px] border border-white/10 bg-white/5 p-6 shadow-[0_25px_80px_rgba(15,23,42,0.75)] backdrop-blur-sm sm:p-8 lg:p-12">
          <div className="flex flex-col items-center text-center">
            <div className="relative mb-6 flex items-center justify-center">
              <div className="absolute inset-0 scale-125 rounded-full bg-brand-500/20 blur-3xl" />
              <div className="relative flex items-center justify-center rounded-full border border-brand-400/40 bg-gradient-to-br from-brand-500/20 via-sky-500/10 to-amber-400/15 p-4 shadow-[0_0_50px_rgba(59,130,246,0.25)] animate-[pulse_2.8s_ease-in-out_infinite]">
                <div className="relative flex h-20 w-20 items-center justify-center rounded-full border border-white/10 bg-slate-950/40 shadow-inner">
                  <div className="absolute inset-2 rounded-full border border-dashed border-brand-300/60 animate-spin-slow" />
                  <div className="absolute -right-3 -top-2 flex h-9 w-9 items-center justify-center rounded-full border border-amber-300/50 bg-amber-400/20 text-lg text-amber-200 shadow-lg shadow-amber-500/20 animate-bounce">
                    🔧
                  </div>
                  <img
                    src="/assets/logo/app-icon.svg"
                    alt="سوقك"
                    className="h-11 w-11 object-contain"
                  />
                </div>
              </div>
            </div>

            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-amber-500/10 px-4 py-2 text-xs font-black tracking-[0.18em] text-amber-200 uppercase shadow-[0_0_22px_rgba(251,191,36,0.18)]">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-300 animate-pulse" />
              صيانة
            </div>

            <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl lg:text-5xl">
              التطبيق قيد الصيانة والتطوير 🛠️
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-8 text-slate-200 sm:text-lg">
              نقوم حالياً بإجراء تحديثات وتحسينات شاملة لمنصة سوقك لتقديم تجربة أفضل وأكثر أماناً.
            </p>

            <div className="mt-8 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-slate-800">
              <div className="h-full w-full animate-pulse rounded-full bg-gradient-to-r from-brand-400 via-sky-400 to-amber-300" />
            </div>

            <p className="mt-8 text-lg font-bold text-brand-200">
              انتظرونا بحلة جديدة قريباً جداً!
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const location = useLocation();
  const initialPathname = React.useRef(location.pathname);
  const standaloneStore = /^\/(?:store\/[^/]+|cart)\/?$/.test(location.pathname) || (Boolean(storePwaAppContext) && location.pathname === "/");
  const isOwnerDashboard = /^\/my-(?:store|family-production)(?:\/|$)/.test(location.pathname);
  const isAdminRoute = /^\/admin(?:-login\/?$|\/|$)/.test(location.pathname);
  const isStudio = /^\/my-(?:store|family-production)\/studio\/?$/.test(location.pathname);

  if (IS_MAINTENANCE) {
    return <MaintenanceScreen />;
  }

  React.useEffect(() => {
    let robotsMeta = document.querySelector('meta[name="robots"]');
    const prerenderedPath = document
      .querySelector('meta[name="souqak-prerendered-path"]')
      ?.getAttribute("content");
    const directive = storePwaAppContext
      ? "noindex,nofollow"
      : getAppRobotsDirective(location.pathname, {
        hasTrustedPrerender: Boolean(robotsMeta && prerenderedPath === location.pathname),
        isInitialPath: location.pathname === initialPathname.current
      });
    if (directive === null) return;
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.setAttribute('name', 'robots');
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.setAttribute('content', directive);
  }, [location.pathname]);

  return (
    <>
      {!isAdminRoute && !isOwnerDashboard && !standaloneStore && <AppOpeningIntro />}
      {!isStudio && <PushSubscriptionManager />}
      {!isStudio && <FormErrorNavigation />}
      {!isAdminRoute && !isOwnerDashboard && !standaloneStore && <FirstVisitSessionIntro />}
      <ScrollToTop />
      {!standaloneStore && location.pathname === "/" && <SupportChatFAB />}
      {!isOwnerDashboard && !standaloneStore && <WelcomePromotionSummary />}
      {!isAdminRoute && !isOwnerDashboard && !standaloneStore && <OnboardingTour />}
      <RouteErrorBoundary>
        <Suspense fallback={<LoadingSpinner fullPage />}>
          <Routes>
          <Route element={<AuthLayout />}>
        <Route path="/login" element={<Login />} />
            <Route path="/admin-login" element={<AdminLogin />} />
            <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/phone-forgot-password" element={<PhoneForgotPassword />} />
        <Route path="/set-new-password" element={<SetNewPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
      </Route>

      <Route path="/my-store/studio" element={<RequireRole role={null}><SouqakStudio storeType="store" /></RequireRole>} />
      <Route path="/my-family-production/studio" element={<RequireRole role={null}><SouqakStudio storeType="family-production" /></RequireRole>} />

      {[["/my-store", "store"], ["/my-family-production", "family-production"]].map(([path, storeType]) => (
        <Route key={storeType} path={path} element={<RequireRole role={null}><OwnerDashboard key={storeType} storeType={storeType} /></RequireRole>}>
          <Route index element={<StoreOwnerHome />} />
          <Route path="orders" element={<StoreOrders />} />
          <Route path="orders/:orderId" element={<StoreOrderDetail />} />
          <Route path="products" element={<StoreOwnerProducts />} />
          <Route path="more" element={<OwnerMore />} />
          <Route path="settings" element={<MyStore />} />
          <Route path="analytics" element={<StoreOwnerAnalytics />} />
          <Route path="subscription" element={<StoreOwnerSubscription />} />
          <Route path="app" element={<OwnerApp />} />
        </Route>
      ))}
      <Route path="/store/:slug" element={<Storefront />} />
      <Route path="/cart" element={<RequireRole role={null}><StoreCart /></RequireRole>} />
      {storePwaAppContext && <Route path="/" element={<Storefront />} />}
      <Route element={<MainLayout />}>
        {!storePwaAppContext && <Route path="/" element={<Home />} />}
        <Route path="/partners" element={<Partners />} />
        <Route path="/bookings" element={<BookingDirectory />} />
        <Route path="/account" element={<RequireAuthenticated><AccountHub /></RequireAuthenticated>} />
        <Route path="/seller" element={<RequireAuthenticated><Navigate to="/account" replace /></RequireAuthenticated>} />
        <Route path="/account/statistics" element={<RequireAuthenticated><SellerStatistics /></RequireAuthenticated>} />
        <Route path="/seller/statistics" element={<RequireAuthenticated><Navigate to="/account/statistics" replace /></RequireAuthenticated>} />
        <Route path="/seller/featured-ad" element={<RequireRole role={null}><SellerFeaturedAd /></RequireRole>} />
        <Route path="/seller/feature-ad" element={<RequireRole role={null}><SellerFeaturedAd /></RequireRole>} />
        <Route path="/seller/verification" element={<RequireRole role={null}><SellerVerification /></RequireRole>} />
        <Route path="/verify-phone" element={<RequireRole role={null}><PhoneVerification /></RequireRole>} />
        <Route path="/seller/subscriptions" element={<RequireRole role={null}><SellerSubscriptions /></RequireRole>} />
        <Route path="/stores" element={<StoreDirectory storeType="store" />} />
        <Route path="/family-production" element={<StoreDirectory storeType="family-production" />} />
        <Route path="/wallet-services" element={<RequireRole role={null}><WalletServices /></RequireRole>} />
        <Route path="/wallet-services/my-orders" element={<RequireRole role={null}><WalletServices /></RequireRole>} />
        <Route path="/wallet-services/category/:categorySlug" element={<RequireRole role={null}><WalletServices /></RequireRole>} />
        <Route path="/wallet-services/order/:serviceId" element={<RequireRole role={null}><WalletServices /></RequireRole>} />
        <Route path="/wallet-services/custom-order" element={<RequireRole role={null}><WalletServices /></RequireRole>} />
        <Route path="/wallet-services/:orderId/payment" element={<RequireRole role={null}><WalletServicePayment /></RequireRole>} />
        <Route path="/seller/store/create" element={<RequireRole role={null}><CreateStore /></RequireRole>} />
        <Route path="/family-production/register" element={<RequireRole role={null}><CreateStore storeType="family-production" /></RequireRole>} />
        <Route path="/seller/commissions" element={AD_COMMISSION_ENABLED ? <RequireRole role={null}><SellerCommissions /></RequireRole> : <Navigate to="/" replace />} />
        <Route path="/add-product" element={<RequireRole role={null}><AddProduct /></RequireRole>} />
        <Route path="/choose-add-type" element={<RequireRole role={null}><ChooseAddType /></RequireRole>} />
        <Route path="/commission/pay" element={AD_COMMISSION_ENABLED ? <RequireRole role={null}><CommissionPay /></RequireRole> : <Navigate to="/" replace />} />
        <Route path="/admin/*"
          element={
            <RequireRole role="admin">
              <AdminLayout />
            </RequireRole>
          }
        >
          <Route index element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboard />} />
          <Route path="audit-logs" element={<AdminAuditLogs />} />
          <Route path="tags" element={<AdminTags />} />
          <Route path="ads" element={<AdminAds />} />
          <Route path="auctions" element={<AdminAuctions />} />
          <Route path="managed-sellers/new-ad" element={<AdminManagedSellerAd />} />
          <Route path="managed-sellers" element={<AdminManagedSellers />} />
          <Route path="governorates" element={<AdminGovernorates />} />
          <Route path="cities" element={<AdminCities />} />
          <Route path="categories" element={<AdminCategories />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="supervisors" element={<RequireMainAdmin><AdminSupervisors /></RequireMainAdmin>} />
          <Route path="deleted-users" element={<AdminDeletedUsers />} />
          <Route path="reports" element={<AdminReports />} />
          <Route path="plans" element={<AdminPlans />} />
          <Route path="wallet-services" element={<AdminWalletServices />} />
          <Route path="wallet-service-orders" element={<AdminWalletServiceOrders />} />
          <Route path="store-directory" element={<AdminStoreDirectory />} />
          <Route path="store-requests" element={<AdminStoreRequests />} />
          <Route path="bookings" element={<AdminBookings />} />
          <Route path="bank-accounts" element={<AdminBankAccounts />} />
          <Route path="featured-requests" element={<AdminFeaturedRequests />} />
          <Route path="verification-requests" element={<AdminVerificationRequests />} />
          <Route path="quote-requests" element={<AdminQuoteRequests />} />
          <Route path="sold-ads" element={<AdminSoldAds />} />
          <Route path="phone-users" element={<AdminPhoneUsers />} />
          <Route path="phone-verification" element={<AdminPhoneVerificationRequests />} />
          <Route path="password-reset-requests" element={<AdminPasswordResetRequests />} />
          <Route path="finance-hub" element={<AdminFinanceHub />} />
          <Route path="support-inbox" element={<AdminSupportInbox />} />
          <Route path="messaging" element={<AdminMessaging />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="escrow" element={<AdminEscrowDashboard />} />
          <Route path="escrow-monitoring" element={<AdminEscrowMonitoring />} />
          <Route path="analytics" element={<AdminAnalyticsDashboard />} />
          <Route path="activity-logs" element={<AdminActivityLogs />} />
          <Route path="platform-reviews" element={<AdminPlatformReviews />} />
          <Route path="recycle-bin" element={<AdminRecycleBin />} />
          <Route path="system-health" element={<AdminSystemHealth />} />
          <Route path="welcome-promotion" element={<AdminWelcomePromotion />} />
          <Route path="campaigns" element={<RequireCampaignPermission permission={["campaigns_read", "campaigns_write", "campaigns_publish", "campaigns_placements"]}><AdminCampaigns /></RequireCampaignPermission>} />
          <Route path="campaigns/calendar" element={<RequireCampaignPermission permission="campaigns_read"><AdminCampaignCalendar /></RequireCampaignPermission>} />
          <Route path="campaigns/audiences" element={<RequireCampaignPermission permission="campaigns_read"><AdminCampaignAudiences /></RequireCampaignPermission>} />
          <Route path="campaigns/attention-settings" element={<RequireCampaignPermission permission="campaigns_read"><AdminCampaignAttentionSettings /></RequireCampaignPermission>} />
          <Route path="campaigns/analytics" element={<RequireCampaignPermission permission="campaigns_read"><AdminCampaignAnalytics /></RequireCampaignPermission>} />
          <Route path="campaigns/experiments" element={<RequireCampaignPermission permission="campaigns_read"><AdminCampaignExperiments /></RequireCampaignPermission>} />
          <Route path="campaigns/sequences" element={<RequireCampaignPermission permission="campaigns_read"><AdminCampaignSequences /></RequireCampaignPermission>} />
          <Route path="campaigns/push" element={<RequireCampaignPermission permission="campaigns_read"><AdminCampaignPush /></RequireCampaignPermission>} />
          <Route path="campaigns/new" element={<RequireCampaignPermission permission="campaigns_write"><AdminCampaignEditor /></RequireCampaignPermission>} />
          <Route path="campaigns/:id/edit" element={<RequireCampaignPermission permission="campaigns_write"><AdminCampaignEditor /></RequireCampaignPermission>} />
          <Route path="campaigns/:id" element={<RequireCampaignPermission permission="campaigns_read"><AdminCampaignDetails /></RequireCampaignPermission>} />
          <Route path="campaigns/placements" element={<RequireCampaignPermission permission="campaigns_placements"><AdminCampaignPlacements /></RequireCampaignPermission>} />
          <Route path="campaigns/placements/map" element={<RequireCampaignPermission permission="campaigns_placements"><AdminCampaignPlacementMap /></RequireCampaignPermission>} />
          <Route path="campaign-media" element={<RequireCampaignPermission permission="campaigns_read"><AdminCampaignMedia /></RequireCampaignPermission>} />
          <Route path="campaign-templates" element={<RequireCampaignPermission permission="campaigns_read"><AdminCampaignTemplates /></RequireCampaignPermission>} />
          <Route path="deleted-ads" element={<AdminDeletedAds />} />
          <Route path="archived-ads" element={<AdminArchivedAds />} />
          <Route path="brokerage" element={<AdminBrokerage />} />
          <Route path="referrals" element={<AdminReferrals />} />
        </Route>
        <Route path="/categories" element={<Categories />} />
        <Route path="/auctions" element={<Auctions />} />
        <Route path="/auctions/new" element={<RequireRole role={null}><CreateAuction /></RequireRole>} />
        <Route path="/auctions/:id" element={<AuctionDetail />} />
        <Route path="/my-auctions" element={<RequireRole role={null}><MyAuctions /></RequireRole>} />
        <Route path="/category/:slug" element={<CategoryPage />} />
        <Route path="/category/:slug/:subSlug" element={<CategoryPage />} />
        <Route path="/search" element={<SearchResults />} />
        <Route path="/quote-requests" element={<QuoteRequests />} />
        <Route path="/quote-requests/new" element={<RequireRole role={null}><QuoteRequestForm /></RequireRole>} />
        <Route path="/quote-requests/:id" element={<QuoteRequestDetail />} />
        <Route path="/my-quote-requests" element={<RequireRole role={null}><QuoteRequests /></RequireRole>} />
        <Route path="/my-quote-offers" element={<RequireRole role={null}><QuoteRequests /></RequireRole>} />
        <Route path="/tag/:slug" element={<TagPage />} />
        <Route path="/product/:id" element={<ProductDetail />} />
        <Route path="/ad/:id" element={<ProductDetail />} />
        <Route path="/ad/:id/:slug" element={<ProductDetail />} />
        <Route path="/user/:id" element={<SellerPublic />} />
        <Route
          path="/messages"
          element={
            <RequireRole role={null}>
              <Messages />
            </RequireRole>
          }
        />
        <Route path="/s/:id" element={<SellerPublic />} />
        <Route
          path="/following"
          element={
            <RequireRole role={null}>
              <Following />
            </RequireRole>
          }
        />
        <Route
          path="/favorites"
          element={
            <RequireRole role={null}>
              <Favorites />
            </RequireRole>
          }
        />
        <Route
          path="/notifications"
          element={
            <RequireRole role={null}>
              <Notifications />
            </RequireRole>
          }
        />
        <Route path="/edit-ad/:id" element={<RequireRole role={null}><EditAd /></RequireRole>} />
        <Route path="/my-ads" element={<RequireRole role={null}><MyAds /></RequireRole>} />
        <Route path="/account-settings" element={<RequireRole role={null}><AccountSettings /></RequireRole>} />
        <Route path="/orders/:id" element={<RequireRole role={null}><OrderDetail /></RequireRole>} />
        <Route path="/wallet" element={<RequireRole role={null}><Wallet /></RequireRole>} />
        
        <Route
          path="/chat/:productId"
          element={
            <RequireRole role={null}>
              <Chat />
            </RequireRole>
          }
        />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/how-it-works" element={<HowItWorks />} />
        <Route path="/secure-deal-explanation" element={<SecureDealExplanation />} />
        <Route path="/refund-escrow" element={<RefundEscrow />} />
        <Route path="/platform-reviews" element={<PlatformReviews />} />
        <Route path="/pricing" element={<Pricing />} />
        
        {/* Brokerage Routes */}
        <Route path="/brokerage" element={<RequireBrokerageEnabled><RequireRole role={null}><BrokerDashboard /></RequireRole></RequireBrokerageEnabled>} />
        <Route path="/referrals" element={<RequireRole role={null}><ReferralDashboard /></RequireRole>} />
        <Route path="/r/:code" element={<ReferralRedirect />} />
        <Route path="/brokerage/campaigns" element={<RequireBrokerageEnabled><RequireRole role={null}><BrokerageCampaigns /></RequireRole></RequireBrokerageEnabled>} />
        <Route path="/brokerage/memberships" element={<RequireBrokerageEnabled><RequireRole role={null}><BrokerageMemberships /></RequireRole></RequireBrokerageEnabled>} />
        <Route path="/brokerage/deals" element={<RequireBrokerageEnabled><RequireRole role={null}><BrokerageDeals /></RequireRole></RequireBrokerageEnabled>} />
        <Route path="/brokerage/achievements" element={<RequireBrokerageEnabled><RequireRole role={null}><BrokerageAchievements /></RequireRole></RequireBrokerageEnabled>} />
        <Route path="/brokerage/my-campaigns" element={<RequireBrokerageEnabled><RequireRole role={null}><BrokerageSellerCampaigns /></RequireRole></RequireBrokerageEnabled>} />
        <Route path="/brokerage/campaigns/:id" element={<RequireBrokerageEnabled><RequireRole role={null}><BrokerageCampaignDetails /></RequireRole></RequireBrokerageEnabled>} />
        
        <Route path="*" element={<NotFound />} />
      </Route>
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    </>
  );
}

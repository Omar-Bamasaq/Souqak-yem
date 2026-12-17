import React, { useEffect, useRef, useState } from "react";
import CampaignDeliveryCard from "./CampaignDeliveryCard.jsx";
import { useCampaignPlacement } from "../hooks/useCampaignPlacement.js";
import { acquirePromotionOverlay, isPromotionOverlayOwner, releasePromotionOverlay } from "../lib/promotionOverlay.js";

export default function AdministrativeCampaignPopup({ placementKey, categoryId = null }) {
  const { campaigns, recordEvent } = useCampaignPlacement(placementKey, categoryId);
  const [visible, setVisible] = useState(false);
  const [paidInterstitialActive, setPaidInterstitialActive] = useState(false);
  const campaign = campaigns[0] || null;
  const checkedKey = campaign ? `souqak_admin_popup_checked_${campaign.id}_${placementKey}` : null;
  const ownerId = `admin-popup:${placementKey}`;
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);

  useEffect(() => {
    const onPaidState = (event) => setPaidInterstitialActive(Boolean(event.detail?.active));
    window.addEventListener("souqak-paid-interstitial-state", onPaidState);
    const onOverlayChanged = () => {
      if (!isPromotionOverlayOwner(ownerId)) setVisible(false);
    };
    window.addEventListener("souqak-promotion-overlay-changed", onOverlayChanged);
    return () => {
      window.removeEventListener("souqak-paid-interstitial-state", onPaidState);
      window.removeEventListener("souqak-promotion-overlay-changed", onOverlayChanged);
    };
  }, []);

  useEffect(() => {
    if (!campaign || paidInterstitialActive) {
      if (campaign && paidInterstitialActive) recordEvent(campaign, "suppressed", categoryId);
      setVisible(false);
      return;
    }
    try {
      if (window.sessionStorage.getItem(checkedKey)) {
        recordEvent(campaign, "suppressed", categoryId);
        setVisible(false);
        return;
      }
    } catch {
      // Session storage is optional; API remains authoritative.
    }
    setVisible(true);
  }, [campaign, categoryId, checkedKey, paidInterstitialActive, recordEvent]);

  useEffect(() => {
    if (!visible || !campaign) return undefined;
    if (!acquirePromotionOverlay(ownerId, "admin")) {
      recordEvent(campaign, "suppressed", categoryId);
      setVisible(false);
      return undefined;
    }
    previousFocusRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    try {
      window.sessionStorage.setItem(checkedKey, "1");
    } catch {
      // Session storage is optional.
    }
    window.requestAnimationFrame(() => {
      dialogRef.current?.querySelector("button, [href], [tabindex]:not([tabindex='-1'])")?.focus();
    });
    const onKeyDown = (event) => {
      if (event.key === "Escape") closePopup();
    };
    const closePopup = () => {
      releasePromotionOverlay(ownerId);
      setVisible(false);
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus?.();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      releasePromotionOverlay(ownerId);
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [campaign, categoryId, checkedKey, ownerId, recordEvent, visible]);

  if (!visible || !campaign) return null;

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[119] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="حملة سوقك الإدارية"
    >
      <div className="w-full max-w-md">
        <CampaignDeliveryCard
          campaign={campaign}
          placement={placementKey}
          categoryId={categoryId}
          recordEvent={recordEvent}
          compact
          dismissible
          onDismiss={() => {
            releasePromotionOverlay(ownerId);
            setVisible(false);
          }}
        />
      </div>
    </div>
  );
}

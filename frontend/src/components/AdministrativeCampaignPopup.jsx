import React, { useEffect, useRef, useState } from "react";
import CampaignDeliveryCard from "./CampaignDeliveryCard.jsx";
import { useCampaignPlacement } from "../hooks/useCampaignPlacement.js";

export default function AdministrativeCampaignPopup({ placementKey, categoryId = null }) {
  const { campaigns, recordEvent } = useCampaignPlacement(placementKey, categoryId);
  const [visible, setVisible] = useState(false);
  const [paidInterstitialActive, setPaidInterstitialActive] = useState(false);
  const campaign = campaigns[0] || null;
  const checkedKey = campaign ? `souqak_admin_popup_checked_${campaign.id}_${placementKey}` : null;

  useEffect(() => {
    const onPaidState = (event) => setPaidInterstitialActive(Boolean(event.detail?.active));
    window.addEventListener("souqak-paid-interstitial-state", onPaidState);
    return () => window.removeEventListener("souqak-paid-interstitial-state", onPaidState);
  }, []);

  useEffect(() => {
    if (!campaign || paidInterstitialActive) {
      setVisible(false);
      return;
    }
    try {
      if (window.sessionStorage.getItem(checkedKey)) {
        setVisible(false);
        return;
      }
    } catch {
      // Session storage is optional; API remains authoritative.
    }
    setVisible(true);
  }, [campaign, checkedKey, paidInterstitialActive]);

  useEffect(() => {
    if (!visible || !campaign) return;
    try {
      window.sessionStorage.setItem(checkedKey, "1");
    } catch {
      // Session storage is optional.
    }
  }, [campaign, checkedKey, visible]);

  if (!visible || !campaign) return null;

  return (
    <div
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
        />
      </div>
    </div>
  );
}

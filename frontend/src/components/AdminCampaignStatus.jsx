import React from "react";
import { campaignStatusLabel, statusTone } from "../lib/adminCampaigns.js";

export default function AdminCampaignStatus({ status }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-black ${statusTone(status)}`}>
      {campaignStatusLabel(status)}
    </span>
  );
}

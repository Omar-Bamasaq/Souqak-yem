import React from "react";

const iconPaths = {
  popup: "M4 5h16v11H8l-4 4V5Zm4 4h8M8 12h5",
  banner: "M3 6h18v12H3V6Zm3 4h12M6 14h7",
  inline: "M4 5h16v14H4V5Zm3 4h10M7 13h6",
  feed: "M4 6h16M4 12h16M4 18h10",
  notice: "M12 3 3 20h18L12 3Zm0 6v5m0 3h.01",
  fullscreen: "M4 4h16v16H4V4Zm3 3h10v10H7V7Z",
  service_card: "M4 7h16v12H4V7Zm4-3h8v3H8V4Zm2 7h4",
  push: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4",
  welcome: "M12 3v18M3 12h18m-13-7 4 4 4-4m-8 14 4-4 4 4",
  seasonal: "M12 3l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7L12 3Z",
  feature_launch: "M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48 2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48 2.83-2.83"
};

export default function CampaignTypeIcon({ type, className = "h-5 w-5" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d={iconPaths[type] || iconPaths.banner} />
    </svg>
  );
}

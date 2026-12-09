import React from "react";
import { uploadsUrl } from "../lib/uploads.js";

export default function StoreIdentity({ store }) {
  return <div className="shop-identity">
    {store.logo
      ? <img src={uploadsUrl(store.logo, "thumb")} width="46" height="46" alt="" decoding="async" />
      : <span className="shop-monogram" aria-hidden="true">{Array.from(store.storeName.trim())[0]}</span>}
    <h1>{store.storeName}</h1>
  </div>;
}

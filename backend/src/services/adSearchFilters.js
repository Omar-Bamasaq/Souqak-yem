import mongoose from "mongoose";
import ListingAttributeValue from "../models/ListingAttributeValue.js";

export async function applyAdditionalAdSearchFilters(filter, query) {
  const { cities, currency, isResellEnabled, lat, lng, radiusKm } = query;
  if (currency) filter.currency = currency;
  if (isResellEnabled === "true" || isResellEnabled === true) filter.isResellEnabled = true;
  if (cities) {
    const cityIds = cities.split(",").map((city) => city.trim()).filter(Boolean);
    if (cityIds.length) filter.cityId = { $in: cityIds };
  }
  if ([lat, lng, radiusKm].every(Number.isFinite) && radiusKm > 0) {
    filter.location = { $geoWithin: { $centerSphere: [[lng, lat], radiusKm / 6378.1] } };
  }

  let matchingIds;
  for (const [key, rawValue] of Object.entries(query)) {
    if (!key.startsWith("attr_")) continue;
    const attributeId = key.slice(5);
    const values = String(rawValue).split(",").map((value) => value.trim()).filter(Boolean);
    if (!attributeId || !values.length) continue;
    const rows = await ListingAttributeValue.find({
      attributeId,
      value: values.length === 1 ? values[0] : { $in: values }
    }).select("listingId").lean();
    const ids = new Set(rows.map(({ listingId }) => String(listingId)));
    matchingIds = matchingIds ? matchingIds.filter((id) => ids.has(id)) : [...ids];
    if (!matchingIds.length) break;
  }
  if (matchingIds) filter._id = { $in: matchingIds.map((id) => new mongoose.Types.ObjectId(id)) };
}

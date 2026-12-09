export const OWNER_LOW_STOCK = 5;

export function ownerListQuery(query) {
  const integer = (value, fallback, max) => /^\d+$/.test(String(value ?? "")) ? Math.min(max, Math.max(1, Number(value))) : fallback;
  const page = integer(query.page, 1, 10000);
  const limit = integer(query.limit, 12, 30);
  const input = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const search = input ? new RegExp(input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") : null;
  return { page, limit, skip: (page - 1) * limit, search, input };
}

export function ownerProductFilter(status, inventory, now = new Date()) {
  if (status === "archived") return { $or: [{ isArchived: true }, { status: "archived" }] };
  const active = { isArchived: { $ne: true }, sold: { $ne: true } };
  const approved = { ...active, status: "approved", expiresAt: { $gt: now } };
  const noStock = inventory ? [{ inventoryEnabled: true, stockQuantity: 0 }] : [];
  if (status === "available") return { ...approved, isVisible: { $ne: false }, isAvailable: { $ne: false },
    ...(noStock.length ? { $nor: noStock } : {}) };
  if (status === "unavailable") return { ...approved, $or: [{ isAvailable: false }, { isVisible: false }, ...noStock] };
  if (status === "low" && inventory) return { ...approved, inventoryEnabled: true, stockQuantity: { $gte: 0, $lte: OWNER_LOW_STOCK } };
  if (status === "discounts") return { ...approved, discountEnabled: true };
  if (status === "sold") return { isArchived: { $ne: true }, $or: [{ sold: true }, { status: { $in: ["sold", "SOLD"] } }] };
  if (status === "expired") return { ...active, $or: [
    { status: "expired" },
    { status: "approved", expiresAt: { $lte: now } },
    { status: "approved", expiresAt: null }
  ] };
  if (["pending", "rejected"].includes(status)) return { ...active, status };
  return {};
}

export const ownerProductFields = "_id title images categoryId status isAvailable isVisible isArchived sold price priceOnContact currency inventoryEnabled stockQuantity expiresAt discountEnabled discountType discountValue updatedAt";

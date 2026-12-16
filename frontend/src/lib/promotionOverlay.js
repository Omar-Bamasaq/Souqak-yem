const ownerByOverlay = new Map();
const priorities = Object.freeze({
  paid: 300,
  pwa: 250,
  admin: 200,
  other: 50
});

function currentOwner() {
  return [...ownerByOverlay.entries()]
    .sort((left, right) => right[1] - left[1])[0]?.[0] || null;
}

export function acquirePromotionOverlay(ownerId, kind = "other") {
  if (!ownerId) return false;
  const priority = priorities[kind] || priorities.other;
  const active = ownerByOverlay.get(ownerId);
  if (active) {
    ownerByOverlay.set(ownerId, priority);
  } else {
    const current = currentOwner();
    if (current) {
      const currentPriority = ownerByOverlay.get(current) || 0;
      if (priority < currentPriority) return false;
    }
    ownerByOverlay.set(ownerId, priority);
  }
  return currentOwner() === ownerId;
}

export function releasePromotionOverlay(ownerId) {
  ownerByOverlay.delete(ownerId);
  window.dispatchEvent(new CustomEvent("souqak-promotion-overlay-changed", {
    detail: { activeOwner: currentOwner() }
  }));
}

export function isPromotionOverlayOwner(ownerId) {
  return currentOwner() === ownerId;
}

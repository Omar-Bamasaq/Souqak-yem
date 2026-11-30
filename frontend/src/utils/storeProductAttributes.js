export function shouldSendStoreAttributes({
  attributesToSave,
  categoryAttributes,
  hasExistingAttributes,
  originalCategoryId,
  categoryId,
  supportsDynamicAttributes
}) {
  if (attributesToSave.length > 0) return true;
  if (!supportsDynamicAttributes) return false;
  if (categoryAttributes.length > 0) return true;
  return hasExistingAttributes && String(originalCategoryId) !== String(categoryId);
}

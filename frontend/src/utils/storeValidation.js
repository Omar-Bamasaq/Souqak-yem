export const STORE_FIELD_LIMITS = Object.freeze({
  storeName: 80,
  storeSlug: 60,
  businessActivity: 200,
  description: 1000,
  location: 200,
  customCityName: 80,
  phone: 30,
  email: 200,
  socialLink: 300,
  bankName: 120,
  accountHolderName: 120,
  accountNumber: 80,
  advancedTitle: 100,
  advancedText: 300,
  advancedButtonLabel: 30,
  advancedStoryText: 1200
});

export function validateStoreDescription(value) {
  if (value === undefined || value === null) return { valid: true, description: "" };
  if (typeof value !== "string") {
    return { valid: false, message: "يجب أن يكون وصف المتجر نصًا." };
  }
  if (value.length > STORE_FIELD_LIMITS.description) {
    return {
      valid: false,
      message: `تجاوز الوصف الحد الأقصى البالغ ${STORE_FIELD_LIMITS.description} حرفًا.`,
      field: "description"
    };
  }
  return { valid: true, description: value };
}

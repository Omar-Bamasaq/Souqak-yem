import { asRecord } from './contracts.ts';
import { isPublicId } from './marketplace.ts';

const ids = ['subCategoryId', 'governorateId', 'cityId'] as const;
const prices = ['minPrice', 'maxPrice'] as const;
const options = {
  sort: ['new', 'old', 'views', 'price_asc', 'price_desc', 'featured', 'rating'],
  adType: ['sell', 'order'],
  currency: ['YER', 'YER_ADEN', 'YER_SANAA', 'SAR', 'USD'],
  verifiedOnly: ['true'],
} as const;

export function searchFilters(input: Readonly<Record<string, unknown>>) {
  const filters: Record<string, string> = {};
  for (const key of ids) {
    const value = input[key];
    if (isPublicId(value)) filters[key] = value;
  }
  for (const key of prices) {
    const value = input[key];
    if (typeof value === 'string' && /^\d{1,15}$/.test(value)) filters[key] = value;
  }
  for (const [key, allowed] of Object.entries(options)) {
    const value = input[key];
    if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) filters[key] = value;
  }
  if (typeof input.conditions === 'string') {
    const valid = [...new Set(input.conditions.split(','))].filter((value) => ['new', 'used', 'like_new'].includes(value));
    if (valid.length) filters.conditions = valid.join(',');
  }
  for (const [key, value] of Object.entries(input)) {
    if (/^attr_[a-f\d]{24}$/i.test(key) && typeof value === 'string' && value.trim()) {
      filters[key] = value.trim().slice(0, 200);
    }
  }
  return filters;
}

export function decodeSearchAttributes(input: unknown) {
  if (!Array.isArray(input)) throw new Error('Expected category attributes');
  return input.map((entry) => {
    const { _id, name, label, type, options, placeholder, required, isRequired } = asRecord(entry) ?? {};
    const title = typeof label === 'string' && label.trim() ? label : name;
    if (!isPublicId(_id) || typeof title !== 'string' || !title.trim()) throw new Error('Invalid category attribute');
    return {
      id: _id, name: title, type, required: required === true || isRequired === true,
      options: Array.isArray(options) ? [...new Set(options.filter((option): option is string => typeof option === 'string' && option.length > 0))] : [],
      placeholder: typeof placeholder === 'string' ? placeholder : undefined,
    };
  });
}

export function decodeLocations(input: unknown) {
  if (!Array.isArray(input)) throw new Error('Expected locations');
  const seen = new Set<string>();
  return input.map((entry) => {
    const { _id, name } = asRecord(entry) ?? {};
    if (!isPublicId(_id) || typeof name !== 'string' || !name.trim() || seen.has(_id)) {
      throw new Error('Invalid location');
    }
    seen.add(_id);
    return { id: _id, name };
  });
}

export function decodeSuggestions(input: unknown) {
  const response = asRecord(input);
  if (!response) throw new Error('Invalid suggestions');
  const values = [response.corrections, response.titles, response.synonyms].flatMap((value) =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []);
  return [...new Set(values)].slice(0, 5);
}

import { File, Paths } from 'expo-file-system';
import { api } from '../../api/api';
import { asRecord } from '../../api/contracts';

export type ListingForm = Record<string, string>;
const fields = ['title', 'description', 'price', 'currency', 'category', 'subcategory', 'governorate', 'city',
  'adType', 'condition', 'onContact', 'negotiable', 'phone', 'whatsapp'] as const;

function files(userId: string) {
  const site = api.origin?.startsWith('https://') ? 'release' : 'local';
  const filename = `listing-draft-${site}-${userId}`;
  return { target: new File(Paths.document, filename + '.json'), temporary: new File(Paths.document, filename + '.tmp') };
}

export async function readListingDraft(userId: string) {
  const { target } = files(userId);
  if (!target.exists || target.size > 32 * 1024) return undefined;
  const data = asRecord(JSON.parse(await target.text()));
  if (!data || (data.adType !== 'sell' && data.adType !== 'order')) return undefined;
  return Object.fromEntries(Object.entries(data).filter(([key, value]) =>
    (fields as readonly string[]).includes(key) || /^attr_[a-f\d]{24}$/i.test(key))
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
}

export async function saveListingDraft(userId: string, draft: ListingForm) {
  const { target, temporary } = files(userId);
  await temporary.write(JSON.stringify(draft));
  await temporary.move(target, { overwrite: true });
}

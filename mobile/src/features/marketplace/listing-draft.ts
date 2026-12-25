import { Directory, File, Paths } from 'expo-file-system';
import { api } from '../../api/api';
import { asRecord } from '../../api/contracts';
import { prepareImage, type SelectedImage } from '../../storage/upload-images';

export type ListingForm = Record<string, string>;
const fields = ['title', 'description', 'price', 'currency', 'category', 'subcategory', 'governorate', 'city',
  'adType', 'condition', 'onContact', 'negotiable', 'phone', 'whatsapp'] as const;

function files(userId: string) {
  const site = api.origin?.startsWith('https://') ? 'release' : 'local';
  const filename = `listing-draft-${site}-${userId}`;
  return { target: new File(Paths.document, filename + '.json'), temporary: new File(Paths.document, filename + '.tmp'),
    media: new Directory(Paths.document, filename + '-media') };
}

export async function readListingDraft(userId: string) {
  const { target, media } = files(userId);
  if (!target.exists || target.size > 32 * 1024) return undefined;
  const root = asRecord(JSON.parse(await target.text()));
  const data = asRecord(root?.form) ?? root;
  if (!data || (data.adType !== 'sell' && data.adType !== 'order')) return undefined;
  const form = Object.fromEntries(Object.entries(data).filter(([key]) =>
    (fields as readonly string[]).includes(key) || /^attr_[a-f\d]{24}$/i.test(key))
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  const images = Array.isArray(root?.images) ? root.images.slice(0, 10).flatMap((raw) => {
    const item = asRecord(raw);
    if (typeof item?.name !== 'string' || !/^draft-[a-z0-9-]+\.jpg$/.test(item.name) ||
        typeof item.width !== 'number' || item.width <= 0 || item.width > 1600 ||
        typeof item.height !== 'number' || item.height <= 0 || item.height > 1600) return [];
    const file = new File(media, item.name);
    return file.exists ? [{ uri: file.uri, width: item.width, height: item.height }] : [];
  }) : [];
  return { form, images };
}

export async function saveListingDraft(userId: string, form: ListingForm, photos: SelectedImage[]) {
  const { target, temporary, media } = files(userId);
  media.create({ idempotent: true, intermediates: true });
  const generation = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  const written: File[] = [];
  const images: { name: string; width: number; height: number }[] = [];
  try {
    for (const [index, photo] of photos.slice(0, 10).entries()) {
      const cached = new File(photo.uri);
      if (/^draft-[a-z0-9-]+\.jpg$/.test(cached.name) &&
          cached.uri === new File(media, cached.name).uri && cached.exists) {
        images.push({ name: cached.name, width: photo.width, height: photo.height });
        continue;
      }
      const prepared = await prepareImage(photo);
      const name = `draft-${generation}-${index}.jpg`;
      const saved = new File(media, name);
      written.push(saved);
      await new File(prepared.uri).move(saved);
      images.push({ name, width: prepared.width, height: prepared.height });
    }
    await temporary.write(JSON.stringify({ form, images }));
    await temporary.move(target, { overwrite: true });
  } catch (error) {
    for (const file of written) { if (file.exists) file.delete(); }
    throw error;
  }
  try {
    const retained = new Set(images.map(({ name }) => name));
    for (const file of media.list()) {
      if (file instanceof File && /^draft-[a-z0-9-]+\.jpg$/.test(file.name) && !retained.has(file.name)) file.delete();
    }
  } catch { /* A later save can remove unused draft media. */ }
  return { form, images: images.map(({ name, width, height }) => ({ uri: new File(media, name).uri, width, height })) };
}

export function clearListingDraft(userId: string) {
  const { target, temporary, media } = files(userId);
  if (target.exists) target.delete();
  if (temporary.exists) temporary.delete();
  if (media.exists) media.delete();
}

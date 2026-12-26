import { useQuery } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { api } from '../../api/api';
import { AppButton } from '../../components/AppButton';
import { AppInput } from '../../components/AppInput';
import { AppOptionPicker, type Option } from '../../components/AppOptionPicker';
import { AppText } from '../../components/AppText';
import { prepareImage } from '../../storage/upload-images';

export function NewQuote({ areas, categories, busy, submit }: {
  areas: Option[]; categories: Option[]; busy: boolean; submit: (form: FormData) => Promise<void>;
}) {
  const [fields, setFields] = useState({ itemName: '', quantity: '', description: '', specifications: '', governorateId: '', cityId: '', categoryId: '' });
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset>();
  const [picking, setPicking] = useState(false);
  const [imageError, setImageError] = useState('');
  const cities = useQuery({ queryKey: ['public', api.origin, 'quotes', 'cities', fields.governorateId], enabled: !!fields.governorateId,
    queryFn: ({ signal }) => api.cities(fields.governorateId, signal) });
  async function pick() {
    setPicking(true);
    setImageError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      if (!result.canceled) setPhoto(result.assets[0]);
    } catch { setImageError('تعذر فتح معرض الصور.'); }
    finally { setPicking(false); }
  }
  async function save() {
    setPicking(true);
    setImageError('');
    try {
      const body = new FormData();
      for (const [key, value] of Object.entries(fields)) body.set(key, value);
      if (photo) {
        const image = await prepareImage(photo);
        body.append('images', { uri: image.uri, name: 'quote.jpg', type: 'image/jpeg' } as unknown as Blob);
      }
      await submit(body);
    } catch { setImageError('تعذر تجهيز الصورة.'); }
    finally { setPicking(false); }
  }
  return <>
    {([['itemName', 'اسم السلعة', 160], ['quantity', 'الكمية', 15], ['description', 'الوصف', 2000], ['specifications', 'المواصفات', 2000]] as const).map(([key, title, length]) =>
      <AppInput key={key} label={title} maxLength={length} value={fields[key]} editable={!busy && !picking} onChangeText={(value) => setFields({ ...fields, [key]: value })} />)}
    <AppOptionPicker label="المحافظة" options={areas} value={fields.governorateId} change={(governorateId) => setFields({ ...fields, governorateId, cityId: '' })} />
    <AppOptionPicker label="المدينة" options={cities.data ?? []} value={fields.cityId} change={(cityId) => setFields({ ...fields, cityId })} />
    <AppOptionPicker label="التصنيف" options={categories} value={fields.categoryId} change={(categoryId) => setFields({ ...fields, categoryId })} />
    <AppButton label={photo ? 'استبدال الصورة' : 'إرفاق صورة'} tone="secondary" disabled={busy || picking} onPress={() => void pick()} />
    {photo ? <AppButton label="إزالة الصورة" tone="secondary" disabled={busy || picking} onPress={() => setPhoto(undefined)} /> : null}
    {imageError ? <AppText accessibilityRole="alert">{imageError}</AppText> : null}
    <AppButton label="إنشاء الطلب" loading={busy || picking} disabled={!fields.itemName.trim() || !fields.governorateId || !fields.cityId || !(Number(fields.quantity) > 0)} onPress={() => void save()} />
  </>;
}

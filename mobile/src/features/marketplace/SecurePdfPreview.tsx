import { requireOptionalNativeModule } from 'expo';
import { useEffect, useState } from 'react';
import { Image } from 'react-native';
import { AppButton } from '../../components/AppButton';
import { AppText } from '../../components/AppText';
import { LoadingState } from '../../components/ScreenStates';

const renderer = requireOptionalNativeModule<{ renderPage: (encoded: string, pageIndex: number) => Promise<{ image: string; pages: number }> }>('SouqakSecurePdf');

export function SecurePdfPreview({ data, close }: { data: string; close: () => void }) {
  const [index, setIndex] = useState(0);
  const [image, setImage] = useState('');
  const [pages, setPages] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!renderer) return;
    let current = true;
    setImage('');
    setError('');
    void renderer.renderPage(data, index).then((result) => {
      if (!current) return;
      setImage(`data:image/png;base64,${result.image}`);
      setPages(result.pages);
    }).catch(() => { if (current) setError('تعذر عرض الصفحة.'); });
    return () => { current = false; };
  }, [data, index]);
  return <>
    {!renderer ? <AppText>يتطلب عرض PDF بناء Android يدعم معاينة السندات.</AppText> : error ? <AppText accessibilityRole="alert">{error}</AppText> : !image ? <LoadingState /> :
      <Image source={{ uri: image }} accessibilityLabel={`سند الدفع، صفحة ${index + 1} من ${pages}`} resizeMode="contain" style={{ width: '100%', height: 360 }} />}
    {pages > 1 ? <AppText>صفحة {index + 1} من {pages}</AppText> : null}
    {index > 0 ? <AppButton label="الصفحة السابقة" tone="secondary" onPress={() => setIndex(index - 1)} /> : null}
    {index + 1 < pages ? <AppButton label="الصفحة التالية" tone="secondary" onPress={() => setIndex(index + 1)} /> : null}
    <AppButton label="إغلاق معاينة السند" tone="secondary" onPress={close} />
  </>;
}

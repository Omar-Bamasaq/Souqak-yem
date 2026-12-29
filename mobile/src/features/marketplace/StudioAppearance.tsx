import { useEffect, useState } from 'react';
import { designColor, storeColorNames, storeDesignFont, type StoreColorKey } from '../../api/store-design';
import { AppInput } from '../../components/AppInput';
import { AppOptionPicker } from '../../components/AppOptionPicker';

export function StudioAppearance({ theme, disabled, update }: {
  theme: Record<string, unknown> | null; disabled: boolean; update: (key: string, value: string | undefined) => void;
}) {
  return <>
    {(Object.keys(storeColorNames) as StoreColorKey[]).map((key) => <StudioColor key={key} name={storeColorNames[key]}
      value={designColor(theme?.[key]) ?? ''} disabled={disabled} change={(value) => update(key, value)} />)}
    <AppOptionPicker label="شكل البطاقة" value={typeof theme?.cardStyle === 'string' ? theme.cardStyle : 'default'} disabled={disabled} allowEmpty={false}
      options={[{ id: 'default', name: 'افتراضي' }, { id: 'soft', name: 'حواف مستديرة' }, { id: 'square', name: 'حواف مستقيمة' }]}
      change={(value) => update('cardStyle', value)} />
    <AppOptionPicker label="التباعد" value={typeof theme?.spacing === 'string' ? theme.spacing : 'default'} disabled={disabled} allowEmpty={false}
      options={[{ id: 'default', name: 'افتراضي' }, { id: 'compact', name: 'متقارب' }, { id: 'spacious', name: 'واسع' }]}
      change={(value) => update('spacing', value)} />
    <AppOptionPicker label="الخط" value={storeDesignFont(theme?.font)} disabled={disabled} allowEmpty={false}
      options={[{ id: 'default', name: 'خط سوقك' }, { id: 'cairo', name: 'القاهرة' }, { id: 'tajawal', name: 'تجوال' }]}
      change={(value) => update('font', value === 'default' ? undefined : value)} />
  </>;
}

function StudioColor({ name, value, disabled, change }: { name: string; value: string; disabled: boolean; change: (value?: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return <AppInput label={name} placeholder="#1A6B61" maxLength={7} value={draft} editable={!disabled}
    error={draft && !designColor(draft) ? 'أدخل لونًا بصيغة ‎#RGB أو ‎#RRGGBB.' : undefined} autoCapitalize="none"
    onChangeText={(text) => { setDraft(text); if (designColor(text)) change(text); }}
    onEndEditing={() => { if (!draft) change(undefined); }} />;
}

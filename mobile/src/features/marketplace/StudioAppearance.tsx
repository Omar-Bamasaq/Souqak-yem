import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { designColor, storeColorNames, storeDesignFont, type StoreColorKey } from '../../api/store-design';
import { AppInput } from '../../components/AppInput';
import { AppOptionPicker } from '../../components/AppOptionPicker';
import { AppButton } from '../../components/AppButton';
import { AppModal } from '../../components/AppModal';
import { AppText } from '../../components/AppText';
import { useAppTheme } from '../../design/theme';
import { size, space } from '../../design/tokens';
import { StoreTypography } from './StoreTypography';

const palette = ['#ffffff', '#f1f6f3', '#f8f0e5', '#edf1fb', '#f9eee5', '#172e2a', '#176b61',
  '#263b9b', '#78532f', '#984d36', '#7e3f8e', '#172348', '#101724', '#000000'];

export function StudioAppearance({ theme, disabled, update }: {
  theme: Record<string, unknown> | null; disabled: boolean; update: (key: string, value: string | undefined) => void;
}) {
  return <>
    {(Object.keys(storeColorNames) as StoreColorKey[]).map((key) => <StudioColor key={key} name={storeColorNames[key]}
      value={designColor(theme?.[key]) ?? ''} disabled={disabled} change={(value) => update(key, value)} />)}
    <AppText variant="label">شكل البطاقة</AppText>
    <View style={styles.choices}>
      {([{ id: 'default', name: 'افتراضي', radius: 12 }, { id: 'soft', name: 'مستديرة', radius: 20 },
        { id: 'square', name: 'مستقيمة', radius: 2 }] as const).map(({ id, name, radius }) =>
        <AppearanceChoice key={id} label={name} selected={(theme?.cardStyle ?? 'default') === id}
          disabled={disabled} onPress={() => update('cardStyle', id)} radius={radius} />)}
    </View>
    <AppOptionPicker label="التباعد" value={typeof theme?.spacing === 'string' ? theme.spacing : 'default'} disabled={disabled} allowEmpty={false}
      options={[{ id: 'default', name: 'افتراضي' }, { id: 'compact', name: 'متقارب' }, { id: 'spacious', name: 'واسع' }]}
      change={(value) => update('spacing', value)} />
    <AppText variant="label">خط واجهة النشاط</AppText>
    <View style={styles.choices}>
      {([{ id: 'default', name: 'خط سوقك' }, { id: 'cairo', name: 'القاهرة' }, { id: 'tajawal', name: 'تجوال' }] as const)
        .map(({ id, name }) => <StoreTypography key={id} font={id}>
          <AppearanceChoice label={name} selected={storeDesignFont(theme?.font) === id} disabled={disabled}
            onPress={() => update('font', id === 'default' ? undefined : id)} />
        </StoreTypography>)}
    </View>
  </>;
}

function StudioColor({ name, value, disabled, change }: { name: string; value: string; disabled: boolean; change: (value?: string) => void }) {
  const { colors } = useAppTheme();
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);
  useEffect(() => setDraft(value), [value]);
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={name} disabled={disabled}
      style={[styles.colorRow, { borderColor: colors.border }]} onPress={() => { setDraft(value); setOpen(true); }}>
      <AppText variant="label" style={styles.grow}>{name}</AppText>
      {value ? <View style={[styles.sample, { backgroundColor: value, borderColor: colors.inputBorder }]} />
        : <AppText variant="caption" color={colors.muted}>افتراضي</AppText>}
    </Pressable>
    {open && <AppModal open sheet title={name} onClose={() => setOpen(false)}
      footer={<AppButton label="تطبيق اللون" disabled={disabled || (!!draft && !designColor(draft))}
        onPress={() => { change(designColor(draft) ?? undefined); setOpen(false); }} />}>
      <View style={styles.choices}>
        {palette.map((color) => <Pressable key={color} accessibilityRole="button" accessibilityLabel={color}
          accessibilityState={{ selected: draft.toLowerCase() === color }}
          style={[styles.swatch, { backgroundColor: color, borderColor: colors.inputBorder },
            draft.toLowerCase() === color && { borderWidth: 4, borderColor: colors.selected }]}
          onPress={() => setDraft(color)} />)}
      </View>
      <RgbControls value={draft} change={setDraft} />
      <AppButton layout="compact" tone="secondary" label="اللون الافتراضي" onPress={() => setDraft('')} />
      <AppInput label="لون مخصص (اختياري)" placeholder="#1A6B61" maxLength={7} value={draft}
        error={draft && !designColor(draft) ? 'أدخل لونًا بصيغة ‎#RGB أو ‎#RRGGBB.' : undefined}
        autoCapitalize="none" onChangeText={setDraft} />
    </AppModal>}
  </>;
}

function RgbControls({ value, change }: { value: string; change: (color: string) => void }) {
  const { colors } = useAppTheme();
  const hex = (designColor(value) ?? '#000000').slice(1);
  const expanded = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex;
  const channels = [0, 2, 4].map((offset) => parseInt(expanded.slice(offset, offset + 2), 16));
  const labels = ['الأحمر', 'الأخضر', 'الأزرق'];
  const hues = ['#ed4545', '#229459', '#3278ed'];
  function setChannel(index: number, requested: number) {
    const next = Math.round(Math.min(255, Math.max(0, requested)));
    change('#' + channels.map((channel, channelIndex) =>
      (channelIndex === index ? next : channel).toString(16).padStart(2, '0')).join(''));
  }
  return <>
    <View accessibilityLabel="معاينة اللون" style={{ height: 52, borderWidth: 1, borderColor: colors.border,
      borderRadius: 12, backgroundColor: designColor(value) ?? colors.surface }} />
    {channels.map((channel, index) => <View key={labels[index]} style={styles.colorRow}>
      <AppText style={styles.grow}>{labels[index]}</AppText>
      <AppButton layout="icon" tone="secondary" icon="remove-outline" label={`خفض ${labels[index]}`}
        disabled={channel === 0} onPress={() => setChannel(index, channel - 1)} />
      <AppText color={hues[index]}>{channel}</AppText>
      <AppButton layout="icon" tone="secondary" icon="add-outline" label={`زيادة ${labels[index]}`}
        disabled={channel === 255} onPress={() => setChannel(index, channel + 1)} />
      <View style={{ width: 68 }}><AppInput hideLabel label={labels[index]} value={String(channel)} maxLength={3} keyboardType="number-pad"
        onChangeText={(text) => { if (/^\d{0,3}$/.test(text)) setChannel(index, Number(text)); }} /></View>
    </View>)}
  </>;
}

function AppearanceChoice({ label, selected, disabled, onPress, radius = 8 }: {
  label: string; selected: boolean; disabled: boolean; onPress: () => void; radius?: number;
}) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected, disabled }}
    disabled={disabled} onPress={onPress} style={[styles.choice, { borderRadius: radius,
      borderColor: selected ? colors.selected : colors.border, backgroundColor: selected ? colors.tint : colors.surface }]}>
    <AppText variant="label">{label}</AppText>
  </Pressable>;
}

const styles = StyleSheet.create({
  choices: { direction: 'rtl', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choice: { minHeight: size.touch, minWidth: size.touch, justifyContent: 'center', paddingHorizontal: space.md, borderWidth: 1 },
  colorRow: { minHeight: size.touch, direction: 'rtl', flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  grow: { flex: 1 },
  sample: { width: 28, height: 28, borderWidth: 1, borderRadius: 7 },
  swatch: { width: size.touch, height: size.touch, borderRadius: 10, borderWidth: 1 },
});

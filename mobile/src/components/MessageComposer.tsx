import { StyleSheet, View } from 'react-native';
import { space } from '../design/tokens';
import { AppInput } from './AppInput';
import { AppButton } from './AppButton';

export function MessageComposer({ text, onChange, maxLength, attach, send, sending, picking,
  attachmentsDisabled, sendDisabled, attachmentLabel = 'إرفاق صور' }: {
  text: string; onChange: (value: string) => void; maxLength: number;
  attach: () => void; send: () => void; sending?: boolean; picking?: boolean;
  attachmentsDisabled?: boolean; sendDisabled?: boolean; attachmentLabel?: string;
}) {
  return <View style={styles.row}>
    <AppButton label={attachmentLabel} icon="attach-outline" layout="icon" tone="secondary"
      loading={picking} disabled={sending || attachmentsDisabled} onPress={attach} />
    <AppInput label="الرسالة" hideLabel placeholder="اكتب رسالة" value={text} onChangeText={onChange}
      multiline maxLength={maxLength} editable={!sending} fieldStyle={styles.field} style={styles.input} />
    <AppButton label="إرسال" icon="send-outline" layout="icon" loading={sending}
      disabled={picking || sendDisabled} onPress={send} />
  </View>;
}

const styles = StyleSheet.create({
  row: { direction: 'rtl', flexDirection: 'row', alignItems: 'flex-end', gap: space.xs },
  field: { flex: 1 },
  input: { maxHeight: 120 },
});

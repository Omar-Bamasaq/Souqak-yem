import { useState } from 'react';
import { AppButton } from './AppButton';
import { AppModal } from './AppModal';

export type Option = { id: string; name: string };

export function AppOptionPicker({ label, options, value, change, disabled, allowEmpty = true }: {
  label: string; options: readonly Option[]; value?: string; change: (value: string) => void; disabled?: boolean;
  allowEmpty?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <AppButton label={options.find(({ id }) => id === value)?.name ?? label}
      tone="secondary" icon="chevron-down" disabled={disabled} onPress={() => setOpen(true)} />
    {open && <AppModal open title={label} onClose={() => setOpen(false)}>
      {(allowEmpty ? [{ id: '', name: 'الكل' }, ...options] : options).map((item) => <AppButton key={item.id} label={item.name}
        tone={item.id === (value ?? '') ? 'primary' : 'secondary'} onPress={() => { change(item.id); setOpen(false); }} />)}
    </AppModal>}
  </>;
}

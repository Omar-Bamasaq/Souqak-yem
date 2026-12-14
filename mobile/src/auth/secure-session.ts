import * as SecureStore from 'expo-secure-store';
import { File, Paths } from 'expo-file-system';
import { asRecord } from '../api/contracts';
import type { Stored } from './session';

const key = 'souqak.native.session.v1';
const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const valid = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);

export function secureSession(origin: string | null) {
  const storageKey = origin?.startsWith('https:') ? `${key}.release` : `${key}.development`;
  const marker = new File(Paths.document, `${storageKey}.signed-out`);
  return {
    blockRestore() {
      if (!marker.exists) marker.create();
    },
    allowRestore() {
      if (marker.exists) marker.delete();
    },
    async read(): Promise<Stored> {
      if (!origin) return { active: null, pending: [] };
      const saved = await SecureStore.getItemAsync(storageKey, options);
      try {
        const data = asRecord(saved ? JSON.parse(saved) : undefined);
        if (data?.origin === origin) {
          const active = valid(data.active) ? data.active : null;
          const pending = Array.isArray(data.pending) ? data.pending.filter(valid) : [];
          if (marker.exists && active) return { active: null, pending: [...new Set([...pending, active])].slice(-8) };
          return { active, pending: pending.slice(-8) };
        }
      } catch {
        // Corrupt encrypted data cannot establish a session.
      }
      return { active: null, pending: [] };
    },
    async write(value: Stored) {
      if (!origin) return;
      if (value.active || value.pending.length) {
        try {
          await SecureStore.setItemAsync(storageKey, JSON.stringify({ origin, ...value }), options);
        } catch (error) {
          if (!value.active) await SecureStore.deleteItemAsync(storageKey, options);
          throw error;
        }
      } else {
        await SecureStore.deleteItemAsync(storageKey, options);
      }
    },
  };
}

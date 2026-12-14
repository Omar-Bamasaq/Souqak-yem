import * as SecureStore from 'expo-secure-store';
import { asRecord } from '../api/contracts';
import type { Stored } from './session';

const key = 'souqak.native.session.v1';
const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const valid = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);

export function secureSession(origin: string | null) {
  const storageKey = origin?.startsWith('https:') ? `${key}.release` : `${key}.development`;
  return {
    async read(): Promise<Stored> {
      if (!origin) return { active: null, pending: [] };
      const saved = await SecureStore.getItemAsync(storageKey, options);
      try {
        const data = asRecord(saved ? JSON.parse(saved) : undefined);
        if (data?.origin === origin) return {
          active: valid(data.active) ? data.active : null,
          pending: Array.isArray(data.pending) ? data.pending.filter(valid) : [],
        };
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

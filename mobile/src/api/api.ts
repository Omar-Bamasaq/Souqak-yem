import { fetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import { createApiClient } from './client';
import { localPerformance } from '../performance/local-profile';

function expoMultipart(body: FormData) {
  const form = new FormData();
  body.forEach((value, field) => {
    if (typeof value === 'object' && value !== null && 'uri' in value && typeof value.uri === 'string' && !(value instanceof File)) {
      // Expo fetch serializes byte-backed files. The React Native URI descriptor is only supported by the legacy transport.
      const file = new File(value.uri);
      const name = 'name' in value && typeof value.name === 'string' ? value.name : file.name;
      const type = 'type' in value && typeof value.type === 'string' ? value.type : file.type;
      form.append(field, { name, type, bytes: () => file.bytes() } as unknown as Blob);
    } else {
      form.append(field, value);
    }
  });
  return form;
}

export const api = createApiClient({
  configuredOrigin: process.env.EXPO_PUBLIC_API_ORIGIN,
  development: __DEV__,
  localPerformance: localPerformance || process.env.EXPO_PUBLIC_SOUQAK_BUILD === 'local-qualification',
  transport: (url, options) => fetch(url, options.body instanceof FormData
    ? { ...options, body: expoMultipart(options.body) } : options),
});

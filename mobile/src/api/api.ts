import { fetch } from 'expo/fetch';
import { createApiClient } from './client';

export const api = createApiClient({
  configuredOrigin: process.env.EXPO_PUBLIC_API_ORIGIN,
  development: __DEV__,
  transport: (url, options) => fetch(url, options),
});

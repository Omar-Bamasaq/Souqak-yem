import { fetch } from 'expo/fetch';
import { createApiClient } from './client';
import { localPerformance } from '../performance/local-profile';

export const api = createApiClient({
  configuredOrigin: process.env.EXPO_PUBLIC_API_ORIGIN,
  development: __DEV__,
  localPerformance: localPerformance || process.env.EXPO_PUBLIC_SOUQAK_BUILD === 'local-qualification',
  transport: (url, options) => fetch(url, options),
});

export const developmentOrigin = 'http://127.0.0.1:5000';
const productionOrigin = 'https://api.souqak-yem.com';

export function resolveApiOrigin(configured: string | undefined, development: boolean, localPerformance = false) {
  const allowed = development || localPerformance ? developmentOrigin : productionOrigin;
  const origin = configured?.trim().replace(/\/$/, '') || allowed;
  if (origin === allowed) return origin;
  return null;
}

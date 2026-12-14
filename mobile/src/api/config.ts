export const developmentOrigin = 'http://127.0.0.1:5000';
const productionOrigin = 'https://api.souqak-yem.com';

export function resolveApiOrigin(configured: string | undefined, development: boolean) {
  const origin = configured?.trim().replace(/\/$/, '') || (development ? developmentOrigin : productionOrigin);
  if (origin === productionOrigin || (development && origin === developmentOrigin)) return origin;
  return null;
}

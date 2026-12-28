export function validMapTileTemplate(value: string | undefined) {
  if (!value || !['{z}', '{x}', '{y}'].every((part) => value.includes(part))) return undefined;
  const authority = /^https:\/\/([^/?#]+)/.exec(value)?.[1];
  if (!authority || /[{}\\\s]/.test(authority)) return undefined;
  try {
    const probe = value.replaceAll('{z}', '8').replaceAll('{x}', '128').replaceAll('{y}', '128');
    const url = new URL(probe);
    if (url.protocol === 'https:' && url.hostname && !url.username && !url.password &&
        !url.hash && !/[{}\\\s]/.test(probe)) return value;
  } catch {
    return undefined;
  }
}

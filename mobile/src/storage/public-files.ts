import { File, Paths } from 'expo-file-system';

type PublicFile = 'nat003-appearance' | 'nat003-categories' | 'nat005-home';

export async function readPublicFile(key: PublicFile): Promise<unknown> {
  try {
    const file = new File(Paths.document, `${key}.json`);
    if (file.exists && file.size <= 128 * 1024) return JSON.parse(await file.text());
  } catch {
    // Invalid or unavailable data is equivalent to a cold start.
  }
  return undefined;
}

const queues = new Map<PublicFile, Promise<void>>();

export function writePublicFile(key: PublicFile, value: unknown) {
  const pending = queues.get(key) ?? Promise.resolve();
  const next = pending.then(async () => {
    const destination = new File(Paths.document, `${key}.json`);
    const temporary = new File(Paths.document, `${key}.tmp`);
    await temporary.write(JSON.stringify(value));
    await temporary.move(destination, { overwrite: true });
  }).catch(() => {
    // A storage error must not interrupt server reads or theme changes.
  });
  queues.set(key, next);
  return next;
}

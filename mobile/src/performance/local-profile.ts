export const localPerformance = process.env.EXPO_PUBLIC_SOUQAK_BUILD === 'local-performance';

const renders: Record<string, number> = {};
const marks = new Set<string>();

export function countRender(name: string) {
  if (localPerformance) renders[name] = (renders[name] ?? 0) + 1;
}

export function markPerformance(name: string) {
  if (!localPerformance || marks.has(name)) return;
  marks.add(name);
  console.info('SOUQAK_PERF ' + name);
  if (name === 'home') {
    const hermes = 'HermesInternal' in globalThis;
    console.info('SOUQAK_PERF runtime ' + JSON.stringify({ hermes, dev: __DEV__ }));
    setTimeout(() => console.info('SOUQAK_PERF renders ' + JSON.stringify(renders)), 23_000);
  }
}

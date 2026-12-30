export function galleryRows<Ad, Placement extends { key: string }>(
  rows: readonly ({ key: string; ad: Ad } | Placement)[],
) {
  const grouped: (Placement | { key: string; pair: Ad[] })[] = [];
  for (const row of rows) {
    if (!('ad' in row)) {
      grouped.push(row);
      continue;
    }
    const last = grouped.at(-1);
    if (last && 'pair' in last && last.pair.length === 1) last.pair.push(row.ad);
    else grouped.push({ key: 'gallery:' + row.key, pair: [row.ad] });
  }
  return grouped;
}

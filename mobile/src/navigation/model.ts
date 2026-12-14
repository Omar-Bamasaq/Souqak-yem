export type Viewer =
  | { kind: 'guest' }
  | { kind: 'member'; store: 'unknown' | 'ineligible' | 'eligible' };

export function canShowStore(viewer: Viewer) {
  return viewer.kind === 'member' && viewer.store === 'eligible';
}

const baseTabs = [
  { name: 'index', label: 'الرئيسية', icon: 'home-outline', activeIcon: 'home' },
  { name: 'search', label: 'البحث', icon: 'search-outline', activeIcon: 'search' },
  { name: 'add', label: 'الإضافة', icon: 'add', activeIcon: 'add' },
  { name: 'messages', label: 'رسائلي', icon: 'chatbubble-outline', activeIcon: 'chatbubble' },
] as const;

export function getTabs(viewer: Viewer) {
  return [
    ...baseTabs,
    ...(canShowStore(viewer)
      ? [{ name: 'store', label: 'متجري', icon: 'storefront-outline', activeIcon: 'storefront' } as const]
      : []),
    { name: 'account', label: viewer.kind === 'guest' ? 'دخول' : 'حسابي', icon: 'person-outline', activeIcon: 'person' } as const,
  ];
}

const brand = { action: '#0846fe', ink: '#0526a3', bright: '#0b89ed', rose: '#e11d48' };

export const palettes = {
  light: {
    background: '#f7f8fb', surface: '#ffffff', border: '#d9e2ef', inputBorder: '#7990ae',
    text: '#142238', muted: '#49607c', primary: brand.action, selected: brand.ink,
    tint: '#eaf1ff', pressed: '#dae7ff', skeleton: '#dce6f3',
    hero: brand.ink, heroText: '#ffffff', heroMuted: '#d4e5ff', heroAccent: '#99ceff',
    onPrimary: '#ffffff', scrim: '#0c173c88',
    danger: '#ad183a', dangerSurface: '#ffedf1', success: '#166342', successSurface: '#e6f6ef',
    warning: '#775000', warningSurface: '#fff2d4', accent: brand.rose,
  },
  dark: {
    background: '#101724', surface: '#192436', border: '#34445d', inputBorder: '#7d91af',
    text: '#eef5ff', muted: '#b5c7df', primary: '#9aceff', selected: '#b9deff',
    tint: '#213955', pressed: '#2b4768', skeleton: '#354862',
    hero: '#153c80', heroText: '#ffffff', heroMuted: '#dceaff', heroAccent: '#a4dbff',
    onPrimary: '#102441', scrim: '#050917b3',
    danger: '#ffb1c2', dangerSurface: '#482637', success: '#a2e7cc', successSurface: '#1c3b33',
    warning: '#ffdb8d', warningSurface: '#3e321c', accent: '#ff92a7',
  },
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { control: 14, card: 18, hero: 26, round: 999 };
export const size = { touch: 48, page: 560 };
export const shadow = {
  floating: { elevation: 3, shadowOpacity: 0.14, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
};
export const type = {
  label: { fontSize: 14, weight: 'semibold' },
  caption: { fontSize: 12, weight: 'regular' },
  body: { fontSize: 16, weight: 'regular' },
  subtitle: { fontSize: 19, weight: 'semibold' },
  title: { fontSize: 26, weight: 'semibold' },
  hero: { fontSize: 34, weight: 'semibold' },
} as const;

export type Palette = (typeof palettes)[keyof typeof palettes];

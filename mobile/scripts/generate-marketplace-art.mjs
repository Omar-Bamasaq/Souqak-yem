import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { SERVICE_FEATURE_BANNERS } from '../../frontend/src/lib/serviceFeatureBanners.js';
import { CATEGORY_ICON_BY_SLUG } from '../../frontend/src/components/categoryIconMap.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const fromWeb = createRequire(path.join(root, 'frontend/package.json'));
const fromBackend = createRequire(path.join(root, 'backend/package.json'));
const sharp = fromBackend('sharp');
const { transformSync } = fromWeb('esbuild');
const React = fromWeb('react');
const { renderToStaticMarkup } = fromWeb('react-dom/server');
const palette = fromWeb('tailwindcss/colors');
const output = path.join(root, 'mobile/assets/marketplace');
await fs.mkdir(output, { recursive: true });
const read = (name) => fs.readFile(path.join(root, 'frontend/src/components', name), 'utf8');
const render = (source, expression) => {
  const { code } = transformSync(source, { loader: 'jsx' });
  return new Function('React', code + ';return ' + expression)(React);
};
const category = await read('CategoryIcon.jsx');
const artwork = category.slice(category.indexOf('const stroke'), category.indexOf('export default'));
const icon = render(artwork, 'Artwork');
const carousel = await read('ServiceFeatureCarousel.jsx');
const illustration = render(carousel.slice(carousel.indexOf('function ServiceIllustration'), carousel.indexOf('\nfunction ', carousel.indexOf('function ServiceIllustration') + 1)), 'ServiceIllustration');
const svg = (markup, size, color = '#64748b') => sharp(Buffer.from(markup.replaceAll('currentColor', color))).resize(size).png();
const webPublic = path.join(root, 'frontend/public');
await svg(await fs.readFile(path.join(webPublic, 'Amana-Logo.svg'), 'utf8'), 160).toFile(path.join(output, 'amana.png'));
await sharp(path.join(webPublic, 'tmam-full-logo.png')).resize({ width: 216, withoutEnlargement: true }).png().toFile(path.join(output, 'tmam.png'));

const icons = [...new Set([...Object.values(CATEGORY_ICON_BY_SLUG), 'other'])];
for (const kind of icons) {
  const markup = renderToStaticMarkup(React.createElement('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 48 48' }, React.createElement(icon, { kind })));
  await svg(markup, 120).webp({ lossless: true }).toFile(path.join(output, kind + '.webp'));
}
const color = (token) => {
  const [, name, shade] = /^(?:from|via|to)-([a-z]+)-(\d+)$/.exec(token);
  return palette[name][shade];
};
for (const banner of SERVICE_FEATURE_BANNERS) {
  if (!['secure-deal', 'wallet-services'].includes(banner.id)) {
    const markup = renderToStaticMarkup(React.createElement(illustration, { id: banner.id }));
    await svg(markup, 240).toFile(path.join(output, banner.id + '.png'));
  }
}
const serviceSource = await fs.readFile(path.join(root,'frontend/src/pages/Home.jsx'),'utf8');
const serviceSvg = serviceSource.slice(serviceSource.indexOf('function HomeServiceIcon'),serviceSource.indexOf('export default function Home'));
const serviceIcon = render(serviceSvg.slice(0, serviceSvg.indexOf('\n}',serviceSvg.indexOf('return (')) + 2),'HomeServiceIcon');
for (const name of ['store','family','payment','quote','auction','booking']) {
  const markup = renderToStaticMarkup(React.createElement(serviceIcon,{name})).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  await svg(markup, 96, '#000').toFile(path.join(output,'service-'+name+'.png'));
}
const navbar = await read('BottomNavBar.jsx');
const tabNames = ['index', 'search', 'add', 'messages', 'store', 'account'];
const tabPaths = [...navbar.matchAll(/<path strokeLinecap="round" strokeLinejoin="round" strokeWidth=\{2\} d="([^"]+)"/g)];
for (const [index, name] of tabNames.entries()) {
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${tabPaths[index][1]}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  await svg(markup, 96, '#000').toFile(path.join(output, 'tab-' + name + '.png'));
}
const asset = (name) => `require('../../../assets/marketplace/${name}')`;
const notes = '// Generated from the mobile website artwork by scripts/generate-marketplace-art.mjs.\n';
async function gradient(name, colors) {
  const stops = colors.map((color, index) => `<stop offset="${index / (colors.length - 1)}" stop-color="${color}"/>`).join('');
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="384" height="96"><defs><linearGradient id="fill" x1="1" x2="0" y1="0" y2="0.4">${stops}</linearGradient></defs><path fill="url(#fill)" d="M0 0h384v96H0z"/></svg>`;
  await sharp(Buffer.from(markup)).webp({ quality: 94 }).toFile(path.join(output, name + '.webp'));
  return asset(name + '.webp');
}
const gradients = await Promise.all(SERVICE_FEATURE_BANNERS.map(({ id, theme }) =>
  gradient(id + '-gradient', theme.split(' ').map(color))));
const blocks = await Promise.all([
  gradient('referral-block', ['#0f766e', '#059669']),
  gradient('secure-block', ['#4338ca', '#2563eb']),
  gradient('auction-block', ['#be123c', '#dc2626', '#f97316']),
  gradient('add-tab', ['#4f46e5', '#2563eb']),
]);
const rows = SERVICE_FEATURE_BANNERS.map(({ id, title, description, action, detailHeading, details }, index) => {
  const picture = id === 'secure-deal' ? 'amana.png' : id === 'wallet-services' ? 'tmam.png' : id + '.png';
  return '  { ...' + JSON.stringify({ id,title,description,action,detailHeading,details }) + ', art: ' + asset(picture) + ', gradient: ' + gradients[index] + ' },';
});
await fs.writeFile(path.join(root,'mobile/src/features/marketplace/service-content.ts'),notes+'export const serviceBanners = [\n'+rows.join('\n')+'\n];\n'
  +'export const homeGradients = { referral: '+blocks[0]+', secure: '+blocks[1]+', auction: '+blocks[2]+', add: '+blocks[3]+' };\n');
await fs.writeFile(path.join(root,'mobile/src/features/marketplace/site-icons.ts'),notes
  +'export const categoryIcons: Record<string, number> = {\n'+icons.map(k=>"  "+JSON.stringify(k)+": "+asset(k+'.webp')+',').join('\n')+'\n};\n'
  +'export const categoryIconBySlug: Record<string, string> = '+JSON.stringify(CATEGORY_ICON_BY_SLUG,null,2)+';\n'
  +'export const serviceIcons: Record<string, number> = {\n'+['store','family','payment','quote','auction','booking'].map(k=>"  "+k+": "+asset('service-'+k+'.png')+',').join('\n')+'\n};\n'
  +'export const tabIcons = {\n'+tabNames.map(k=>"  "+k+": "+asset('tab-'+k+'.png')+',').join('\n')+'\n};\n');

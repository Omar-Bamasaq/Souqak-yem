import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const sharp = createRequire(import.meta.url)('../../backend/node_modules/sharp');
const directory = new URL('../docs/ui-requalification/listing-store-evidence/', import.meta.url);
const adb = (...args) => execFileSync('adb', args, { maxBuffer: 16 * 1024 * 1024, timeout: 22_000 });
const shell = (...args) => adb('shell', ...args).toString();
const app = 'com.souqak.yem.qual';
const night = shell('cmd', 'uimode', 'night').trim().split(' ').at(-1);
const checks = [];
const selected = process.argv.slice(2);
await fs.mkdir(directory, { recursive: true });
const ads = await fetch('http://127.0.0.1:5000/api/ads?limit=20').then(response => response.json());
const ad = ads.items.find(item => item.images?.length && !item.storeProfileId) ?? ads.items.find(item => item.images?.length);
assert.ok(ad?._id);

async function open(path) {
  shell('am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', 'souqak-local-test:///' + path, '-p', app);
  await sleep(1600);
  const foreground = shell('dumpsys', 'activity', 'activities').split('\n').find(line => line.includes('mResumedActivity'));
  assert.ok(foreground?.includes(app));
}
function xml() {
  shell('uiautomator', 'dump', '/data/local/tmp/souqak-listing-audit.xml');
  return shell('cat', '/data/local/tmp/souqak-listing-audit.xml');
}
function tap(attribute, value) {
  const bounds = [...xml().matchAll(/<node\s+[^>]+>/g)].flatMap(([node]) => {
    if (!node.includes(attribute + '="' + value + '"') || !node.includes('enabled="true"')) return [];
    const match = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (!match) return [];
    const [left, top, right, bottom] = match.slice(1).map(Number);
    return right > left && bottom > top ? [{ left, top, right, bottom }] : [];
  })[0];
  assert.ok(bounds, 'Control not enabled and visible: ' + value);
  shell('input', 'tap', String((bounds.left + bounds.right) >> 1), String((bounds.top + bounds.bottom) >> 1));
}
async function capture(name) {
  const image = sharp(adb('exec-out', 'screencap', '-p'));
  const { width, height } = await image.metadata();
  await fs.writeFile(new URL(name + '.webp', directory), await image.extract({ left: 0, top: 90, width, height: height - 139 })
    .resize({ width: 393 }).webp({ quality: 84 }).toBuffer());
}
async function verify(name, verifyScreen) {
  if (selected.length && !selected.includes(name)) return;
  try { await verifyScreen(); checks.push({ name, ok: true }); }
  catch (error) { checks.push({ name, ok: false, error: error.message.split('\n')[0].slice(0, 150) }); }
  const index = new URL('device-checks.json', directory);
  const previous = selected.length ? await fs.readFile(index, 'utf8').then(JSON.parse).catch(() => []) : [];
  const merged = [...previous.filter(item => !checks.some(check => check.name === item.name)), ...checks];
  await fs.writeFile(index, JSON.stringify(merged, null, 2) + '\n');
}
try {
  for (const theme of ['light', 'dark']) {
    shell('cmd', 'uimode', 'night', theme === 'dark' ? 'yes' : 'no');
    if (selected.includes(theme + '-currency')) await verify(theme + '-currency', async () => {
      shell('am', 'force-stop', app);
      await open('market/ad/' + ad._id);
      for (let attempt = 0; attempt < 6 && !xml().includes('تحويل العملة'); attempt++) {
        shell('input', 'swipe', '550', '1780', '550', '950', '400');
      }
      tap('content-desc', 'تحويل العملة');
      for (let attempt = 0; attempt < 5 && !xml().includes('أسعار الصرف'); attempt++) {
        if (/آخر تحديث للأسعار|لم يُسجّل تاريخ تحديث للأسعار بعد/.test(xml())) break;
        shell('input', 'swipe', '550', '1580', '550', '1300', '400');
      }
      await capture(theme + '-currency');
      assert.match(xml(), /آخر تحديث للأسعار|لم يُسجّل تاريخ تحديث للأسعار بعد/);
    });
    await verify(theme + '-ad', async () => {
      shell('am', 'force-stop', app);
      await open('market/ad/' + ad._id);
      assert.ok(xml().includes(ad.title));
      await capture(theme + '-ad');
      tap('resource-id', 'ad-gallery-cover');
      await sleep(500);
      assert.match(xml(), /تكبير/);
      await capture(theme + '-gallery');
      shell('input', 'keyevent', '4');
    });
    await verify(theme + '-directory', async () => {
      shell('am', 'force-stop', app);
      await open('market/store-directory');
      if (xml().includes('تسجيل أسرة منتجة')) { tap('content-desc', 'المتاجر'); await sleep(700); }
      assert.match(xml(), /تسجيل متجر/);
      await capture(theme + '-directory');
      const screen = sharp(adb('exec-out', 'screencap', '-p'));
      const { width, height } = await screen.metadata();
      shell('input', 'tap', String(Math.round(width * 0.63)), String(Math.round((height - 139) * 0.38 + 90)));
      await sleep(1400);
      assert.match(xml(), /تسجيل أسرة منتجة/);
      await capture(theme + '-family-directory');
    });
    for (const type of ['store', 'family-production']) {
      await verify(theme + '-' + type, async () => {
        await open('market/store/owner-qa-' + type);
        assert.ok(xml().includes('نشاط تأهيل ' + type));
        await capture(theme + '-' + type);
      });
    }
  }
  if (selected.includes('store-product')) await verify('store-product', async () => {
    const catalog = await fetch('http://127.0.0.1:5000/api/stores/owner-qa-store').then(response => response.json());
    const product = catalog.ads.find(item => item.images?.length);
    assert.ok(product?._id);
    await open('market/ad/' + product._id);
    const visible = xml();
    assert.ok(visible.includes(product.title));
    assert.match(visible, /متوفر|نفد المخزون|غير متوفر/);
    await capture('store-product');
  });
  if (selected.includes('owner-route')) await verify('owner-route', async () => {
    await open('market/my-store');
    const visible = xml();
    const owner = visible.includes('إدارة النشاط');
    assert.ok(owner || /دخول|جلسة/.test(visible), 'Expected owner dashboard or authentication gate');
    await capture('owner-route');
    if (owner) {
      tap('content-desc', 'مشروع الأسرة');
      await sleep(850);
      assert.match(xml(), /مشروع الأسرة/);
      await capture('owner-family-route');
    }
  });
  if (selected.includes('owner-roles')) await verify('owner-roles', async () => {
    const secret = JSON.parse(await fs.readFile(new URL('../.expo/nat-003/auth-local.json', import.meta.url), 'utf8')).password;
    assert.match(secret, /^[a-zA-Z0-9-]+$/);

    function scrollTo(label) {
      for (let attempt = 0; attempt < 7; attempt++) {
        if (xml().includes(label)) return;
        shell('input', 'swipe', '530', '1860', '530', '720', '350');
      }
      throw new Error('Control not found: ' + label);
    }
    async function logout() {
      await open('account');
      if (xml().includes('تسجيل الدخول')) return;
      scrollTo('تسجيل الخروج');
      tap('content-desc', 'تسجيل الخروج');
      await sleep(1000);
    }
    async function login(username) {
      await open('account');
      if (!xml().includes('رقم الهاتف أو اسم المستخدم')) tap('content-desc', 'الهاتف أو اسم المستخدم');
      tap('content-desc', 'رقم الهاتف أو اسم المستخدم');
      shell('input', 'text', username);
      tap('content-desc', 'كلمة المرور');
      // Keep the local fixture password out of the tool output and evidence.
      try { shell('input', 'text', secret); } catch { throw new Error('Could not enter fixture credentials.'); }
      shell('input', 'keyevent', '66');
      await sleep(2100);
      assert.ok(xml().includes(username), 'Synthetic login did not finish');
    }
    await open('account');
    let account = xml();
    for (let attempt = 0; attempt < 3 && account.includes('جارٍ التحقق من الجلسة'); attempt++) {
      await sleep(1200);
      account = xml();
    }
    const original = ['Nat-Member', 'QA-Buyer', 'QA-Seller', 'QA-Family'].find(name => account.includes(name));
    assert.ok(original || account.includes('تسجيل الدخول'), 'The existing phone session is not a known fixture.');
    try {
      for (const [username, type] of [['QA-Seller', 'store'], ['QA-Family', 'family-production']]) {
        await logout();
        await login(username);
        await open('market/my-store?type=' + type);
        if (type === 'family-production') tap('content-desc', 'مشروع الأسرة');
        await sleep(900);
        assert.ok(xml().includes('نشاط تأهيل ' + type), 'Expected the owner activity');
        await capture('managed-' + type);
        scrollTo('الطلبات');
        assert.match(xml(), /الطلبات/);
      }
    } finally {
      await logout();
      if (original) await login(original);
    }
  });
} finally {
  if (['yes', 'no', 'auto', 'custom'].includes(night)) shell('cmd', 'uimode', 'night', night);
}
console.log(checks);
if (checks.some(check => !check.ok)) process.exitCode = 1;

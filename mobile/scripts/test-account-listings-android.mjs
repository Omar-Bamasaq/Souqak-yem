import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const sharp = createRequire(import.meta.url)('../../backend/node_modules/sharp');
const directory = new URL('../docs/ui-requalification/account-listings-evidence/', import.meta.url);
const adb = (...args) => execFileSync('adb', args, { maxBuffer: 16 * 1024 * 1024, timeout: 22_000 });
const shell = (...args) => adb('shell', ...args).toString();
const app = 'com.souqak.yem.qual';
const night = shell('cmd', 'uimode', 'night').trim().split(' ').at(-1);
const checks = [];
const selected = process.argv.slice(2);
await fs.mkdir(directory, { recursive: true });
async function open(path) {
  shell('am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', 'souqak-local-test:///' + path, '-p', app);
  await sleep(1600);
  const foreground = shell('dumpsys', 'activity', 'activities').split('\n').find(line => line.includes('mResumedActivity'));
  assert.ok(foreground?.includes(app));
}
function xml() {
  const target = '/data/local/tmp/souqak-listing-audit.xml';
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (shell('uiautomator', 'dump', target).includes('dumped to')) return shell('cat', target);
    } catch (error) {
      if (attempt === 2) throw error;
    }
  }
  throw new Error('Android did not return an accessibility tree for the screen.');

}
function tap(attribute, value) {
  const node = [...xml().matchAll(/<node\s+[^>]+>/g)].map(match => match[0])
    .find(entry => entry.includes(attribute + '="' + value + '"'));
  assert.ok(node, 'Control not visible: ' + value);
  const [left, top, right, bottom] = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number);
  shell('input', 'tap', String((left + right) >> 1), String((top + bottom) >> 1));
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
    if (selected.includes(theme + '-quotes')) await verify(theme + '-quotes', async () => {
      await open('market/quotes');
      if (!xml().includes('إخفاء خيارات التصفية')) tap('content-desc', 'خيارات التصفية والترتيب');
      assert.match(xml(), /الأحدث|القسم|من تاريخ/);
      await capture(theme + '-quote-filters');
      tap('content-desc', 'إخفاء خيارات التصفية');
      assert.doesNotMatch(xml(), /من تاريخ/);
    });
    if (selected.includes(theme + '-bookings')) await verify(theme + '-bookings', async () => {
      await open('market/bookings');
      if (!xml().includes('إخفاء الفلاتر')) tap('content-desc', 'تصفية الخدمات والترتيب');
      assert.match(xml(), /نوع الخدمة/);
      await capture(theme + '-booking-filters');
      tap('content-desc', 'إخفاء الفلاتر');
      assert.doesNotMatch(xml(), /أقل تقييم/);
    });
    if (selected.includes(theme + '-notification-delete')) await verify(theme + '-notification-delete', async () => {
      const { MongoClient, ObjectId } = createRequire(new URL('../../backend/package.json', import.meta.url))('mongoose').mongo;
      const client = await MongoClient.connect('mongodb://127.0.0.1:27103/souqak_nat_004b?directConnection=true');
      const id = new ObjectId();
      const title = 'إشعار تأهيل ' + id.toString().slice(-6);
      const notifications = client.db().collection('notifications');
      try {
        await open('account');
        const account = xml();
        const name = ['Nat-Member', 'QA-Seller', 'QA-Buyer'].find((fixture) => account.includes(fixture));
        assert.ok(name, 'Expected a signed-in local fixture');
        const user = await client.db().collection('users').findOne({ name });
        assert.ok(user);
        await notifications.insertOne({ _id: id, userId: user._id, type: 'system',
          title, body: 'بيانات اختبار معزولة', isRead: false, createdAt: new Date() });
        shell('am','force-stop',app);
        await open('market/notifications');
        shell('input', 'swipe', '550', '590', '550', '1370', '450');
        await sleep(1300);
        for (let attempt = 0; attempt < 4 && !xml().includes(title); attempt++) {
          shell('input', 'swipe', '550', '1800', '550', '820', '420');
        }
        assert.ok(xml().includes(title), 'Expected the synthetic notification on screen');
        tap('content-desc', 'حذف الإشعار');
        assert.ok([...xml().matchAll(/<node\s+[^>]+>/g)].some(([node]) =>
          node.includes('resource-id="android:id/message"') && node.includes('text="' + title + '"')),
        'Confirm only the synthetic notification');
        await capture(theme + '-notification-delete');
        tap('text', 'إلغاء');
        assert.ok(await notifications.findOne({ _id: id }));
        tap('content-desc', 'حذف الإشعار');
        assert.ok([...xml().matchAll(/<node\s+[^>]+>/g)].some(([node]) =>
          node.includes('resource-id="android:id/message"') && node.includes('text="' + title + '"')),
        'Confirm only the synthetic notification');
        tap('text', 'حذف');
        for (let attempt = 0; attempt < 12 && await notifications.findOne({ _id: id }); attempt++) await sleep(350);
        assert.equal(await notifications.findOne({ _id: id }), null);
      } finally {
        await notifications.deleteOne({ _id: id });
        await client.close();
      }
    });
    await verify(theme + '-account', async () => {
      await open('account');
      assert.match(xml(), /نشاطي في السوق/);
      await capture(theme + '-account');
      tap('content-desc', 'إعلاناتي');
      await sleep(950);
      assert.match(xml(), /إعلاناتي/);
      await capture(theme + '-my-listings');
    });
    if (selected.includes(theme + '-wallet')) await verify(theme + '-wallet', async () => {
      await open('market/wallet');
      for (let attempt = 0; attempt < 4 && !xml().includes('content-desc="طلبات السحب"'); attempt++) {
        shell('input', 'swipe', '550', '1800', '550', '900', '400');
      }
      tap('content-desc', 'طلبات السحب');
      assert.match(xml(), /سجل المحفظة|لا توجد طلبات سحب/);
      await capture(theme + '-wallet');
    });
    await verify(theme + '-edit', async () => {
      await open('market/my-listings');
      for (let attempt = 0; attempt < 5 && !xml().includes('content-desc="تعديل"'); attempt++) {
        shell('input', 'swipe', '550', '1800', '550', '780', '400');
      }
      tap('content-desc', 'تعديل');
      await sleep(1100);
      const editor = xml();
      assert.match(editor, /تعديل الإعلان/);
      assert.match(editor, /معلومات الإعلان والموقع/);
      await capture(theme + '-edit');
    });
    await verify(theme + '-composer', async () => {
      await open('add');
      const initial = xml();
      if (!initial.includes('معلومات الإعلان والموقع')) tap('content-desc', 'بيع غرض');
      await sleep(750);
      assert.match(xml(), /معلومات الإعلان والموقع/);
      await capture(theme + '-composer');
      tap('content-desc', 'تغيير نوع الإعلان');
      assert.match(xml(), /متابعة التحرير/);
      await capture(theme + '-confirm-type');
      tap('text', 'متابعة التحرير');
      assert.match(xml(), /معلومات الإعلان والموقع/);
    });
  }
} finally {
  if (['yes', 'no', 'auto', 'custom'].includes(night)) shell('cmd', 'uimode', 'night', night);
}
console.log(checks);
if (checks.some(check => !check.ok)) process.exitCode = 1;

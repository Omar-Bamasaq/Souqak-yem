import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {setTimeout as wait} from 'node:timers/promises';
const sharp=createRequire(import.meta.url)('../../backend/node_modules/sharp');
const output=new URL('../docs/ui-requalification/nat-ui-search-evidence/',import.meta.url);
await fs.mkdir(output,{recursive:true});
const app='com.souqak.yem.qual';
const adb=(...args)=>execFileSync('adb',args,{timeout:24000,maxBuffer:24*1024*1024});
const sh=(...args)=>adb('shell',...args).toString();
const key=(id)=>sh('input','keyevent',String(id));
const route=async(path)=>{
 sh('am','start','-W','-a','android.intent.action.VIEW','-d','souqak-local-test:///'+path,'-p',app);
 await wait(1500);
 assert.match(sh('dumpsys','activity','activities').split('\n').find(line=>line.includes('mResumedActivity'))??'',/com\.souqak\.yem\.qual/);
};
const xml=()=>{sh('uiautomator','dump','/data/local/tmp/nat-ui.xml');return sh('cat','/data/local/tmp/nat-ui.xml');};
const nodes=source=>Array.from(source.matchAll(/<node\s+([^>]+)>/g),match=>Object.fromEntries(Array.from(match[1].matchAll(/([\w-]+)="([^"]*)"/g),x=>[x[1],x[2]])));
function tap(label,kind) {
 const available=nodes(xml()).filter(x=>!kind||x.class===kind);
 const item=available.find(x=>x.text===label||x['content-desc']===label)
   ?? available.find(x=>x['content-desc']?.startsWith(label+' ('));
 assert.ok(item,'missing '+label);
 const [a,b,c,d]=item.bounds.match(/\d+/g).map(Number);
 sh('input','tap',String((a+c)>>1),String((b+d)>>1));
}
async function capture(name) {
 const frame=sharp(adb('exec-out','screencap','-p'));
 const {width,height}=await frame.metadata();
 await fs.writeFile(new URL(name+'.webp',output),await frame.extract({left:0,top:90,width,height:height-139}).resize({width:393}).webp({quality:84}).toBuffer());
}
const results=[];
const selected=process.argv.slice(2);
const check=async(name,scenario)=>{
 if(selected.length && !selected.includes(name))return;
 try{await scenario();results.push({name,ok:true});}
 catch(e){results.push({name,ok:false,error:String(e.message).slice(0,180)});console.log(name,e.message.slice(0,180));}
 const previous = selected.length ? await fs.readFile(new URL('device-checks.json',output),'utf8').then(JSON.parse).catch(()=>[]) : [];
 const merged = [...previous.filter(item=>!results.some(result=>result.name===item.name)),...results];
 await fs.writeFile(new URL('device-checks.json',output),JSON.stringify(merged,null,2)+'\n');
};
const night=sh('cmd','uimode','night').trim().split(' ').at(-1);
try {
 for (const scheme of ['light','dark']) {
  sh('cmd','uimode','night',scheme==='dark'?'yes':'no');
  await check(scheme+'-search',async()=>{
   await route('search');
   const initial = xml();
   assert.match(initial,/عرض النتائج/);
   if (initial.includes('إخفاء الفلاتر')) { tap('إخفاء الفلاتر'); await wait(350); }
   await capture(scheme+'-search');
   await wait(1000);
   tap('الفلاتر');
   await wait(400);
   assert.match(xml(),/الفئة الرئيسية/);
   await capture(scheme+'-filters');
  });
  await check(scheme+'-categories',async()=>{
   await route('market/categories');
   assert.match(xml(),/جوالات وإلكترونيات/);
   await capture(scheme+'-categories');
   tap('جوالات وإلكترونيات');
   await wait(1000);
   assert.match(xml(),/عرض جميع إعلانات القسم/);
   await capture(scheme+'-subcategories');
   tap('عرض جميع إعلانات القسم');
   await wait(1300);
   assert.match(xml(),/البحث والفلاتر/);
   await capture(scheme+'-category-results');
  });
 }
 await check('governorate-and-city',async()=>{
  await route('search');
  if (!xml().includes('إخفاء الفلاتر')) tap('الفلاتر');
  tap('المحافظة');
  tap('عدن');
  await wait(900);
  tap('المدينة');
  tap('كريتر');
  tap('عرض النتائج');
  await wait(1400);
  assert.match(xml(),/إزالة المحافظة/);
  assert.match(xml(),/إزالة المدينة/);
  await capture('dark-location-results');
  tap('إزالة المحافظة');
  await wait(900);
  assert.doesNotMatch(xml(),/إزالة المدينة/);
 });
 await check('search-empty-and-sort',async()=>{
  await route('search');
  tap('عبارة البحث','android.widget.EditText');
  sh('input','text','zznatui002nomatches');
  key(4);
  await wait(700);
  tap('عرض النتائج');
  await wait(1200);
  assert.match(xml(),/لا توجد إعلانات مطابقة/);
  await capture('dark-empty');
  tap('الترتيب');
  tap('الأقل سعرًا');
  await wait(850);
  assert.match(xml(),/إزالة الترتيب/);
  await capture('dark-sorted');
  tap('مسح الفلاتر');
  await wait(850);
  assert.doesNotMatch(xml(),/إزالة الترتيب/);
 });
}finally{
 if(['yes','no','auto','custom'].includes(night))sh('cmd','uimode','night',night);
}
console.log(JSON.stringify(results));
if(results.some(x=>!x.ok))process.exitCode=1;

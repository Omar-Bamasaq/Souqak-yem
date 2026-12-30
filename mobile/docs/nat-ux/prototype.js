const shape={home:'M3 10 12 3l9 7v10H3z M9 20v-6h6v6',search:'M15 15l5 5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',plus:'M12 5v14 M5 12h14',chat:'M4 4h16v13H9l-5 4z M8 9h8 M8 13h5',user:'M5 21v-3a7 7 0 0 1 14 0v3 M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0',help:'M4 13v-1a8 8 0 0 1 16 0v1 M4 12h4v7H4z M16 12h4v7h-4z M20 18q0 4-8 4',back:'M4 12h15 M13 6l6 6-6 6',next:'m14 6-6 6 6 6',bell:'M5 17h14l-2-3V9A5 5 0 0 0 7 9v5z M10 20h4',dots:'M5 12h.1 M12 12h.1 M19 12h.1',heart:'M12 21 4 13a5 5 0 0 1 8-6 5 5 0 0 1 8 6z',filter:'M4 6h16 M4 12h16 M4 18h16 M8 4v4 M16 10v4 M10 16v4',send:'m3 11 18-7-6 17-4-7z M11 14 21 4',attach:'m8 14 6-6q2-2 4 0t0 4l-8 8q-3 3-6 0t0-6l9-9',close:'m6 6 12 12 M18 6 6 18',image:'M4 4h16v16H4z M4 17l5-5 4 4 3-3 4 4 M14 8h.1',check:'m4 12 5 5 11-11',pin:'M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 0 1 14 0z M12 10h.1',shield:'m12 3 8 4v5q0 5-8 9-8-4-8-9V7z m-3 9 2 2 4-4',store:'M4 10v10h16V10 M3 10l2-6h14l2 6z M9 20v-6h6v6'};
const icon=(key)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+shape[key]+'"/></svg>';
const screens={home:['الرئيسية','home'],search:['البحث','search'],account:['الحساب','user'],add:['إضافة إعلان','plus'],detail:['تفاصيل الإعلان','image'],messages:['المحادثات','chat'],support:['الدعم الفني','help']};
const arts='../../assets/marketplace/';
const logo='<div class="brand"><img src="../../assets/souqak.png" alt="">سوقك</div>';
const productData=[['هاتف ذكي بحالة ممتازة','128,000','جوالات','tablet'],['كنبة ثلاثية بلون رملي','89,000','أثاث ومنزل','sofa'],['كاميرا بعدسة قابلة للتبديل','240,000','تصوير وصوتيات','camera'],['حاسوب محمول للعمل','185,000','إلكترونيات','laptop']];
const params=new URLSearchParams(location.search);
let page=Object.hasOwn(screens,params.get('screen'))?params.get('screen'):'home';
let theme=params.get('theme')==='dark'?'dark':'light';
let section=0, sheet=null, state='ready', saved=false, thread=false, filter='عدن';
const replies={messages:[],support:[]};
const draft={title:'',price:'',description:''};
const screen=document.querySelector('#screen'), phone=document.querySelector('.phone');
if(params.has('capture'))document.body.classList.add('capture');
const nav=(id,label,cls='link')=>'<button class="'+cls+'" data-go="'+id+'">'+label+'</button>';
const action=(id,label,cls='link')=>'<button class="'+cls+'" data-action="'+id+'">'+label+'</button>';
const iconBtn=(id,key,label)=>'<button class="icon" data-action="'+id+'" aria-label="'+label+'">'+icon(key)+'</button>';
const tab=()=>'<nav class="tabbar" aria-label="التنقل الرئيسي">'+['home','search','add','messages','account'].map(id=>'<button data-go="'+id+'" aria-current="'+(id===page)+'"><span class="'+(id==='add'?'plus':'')+'">'+icon(screens[id][1])+'</span>'+screens[id][0]+'</button>').join('')+'</nav>';
const header=(title,extra='',back=true)=>'<header class="head">'+(back?iconBtn('back','back','رجوع'):'')+'<h2>'+title+'</h2>'+extra+'</header>';
const product=(p)=>'<button class="product" data-action="listing"><img src="'+arts+p[3]+'.webp" alt=""><div><strong>'+p[1]+' ريال عدن</strong>'+p[0]+'<br><small class="muted">عدن · '+p[2]+'</small></div></button>';
const list=(items)=>'<div class="list">'+items.map(([key,label,dest])=>'<button '+(screens[dest]?'data-go':'data-action')+'="'+dest+'">'+icon(key)+'<span class="grow">'+label+'</span>'+icon('next')+'</button>').join('')+'</div>';
const searchBox=()=>'<form class="searchbox" id="search-form">'+icon('search')+'<input aria-label="عبارة البحث" placeholder="ابحث عن إعلان أو فئة"><button>بحث</button></form>';
const avatar=(letter)=>'<span class="avatar">'+letter+'</span>';
const catalog=()=>productData.map(product).join('');
const home=()=>'<header class="head">'+logo+iconBtn('notifications','bell','الإشعارات')+'</header><div class="content"><div class="section">'+searchBox()+'</div><div class="section"><div class="between"><h3>الأقسام</h3>'+action('categories','عرض الكل')+'</div><div class="categories">'+[['مركبات','car'],['إلكترونيات','tablet'],['أثاث','sofa'],['تصوير','camera']].map(([label,art])=>'<button data-go="search"><img src="'+arts+art+'.webp" alt="">'+label+'</button>').join('')+'</div></div><div class="hero section"><div><h3>الشراء الآمن</h3><p>تعرّف على خطوات الشراء وحماية المبلغ.</p>'+action('safe','طريقة الاستخدام')+'</div><img src="'+arts+'box.webp" alt=""></div><div class="section"><div class="between"><h3>أحدث الإعلانات</h3>'+nav('search','عرض الكل')+'</div><div class="products">'+catalog()+'</div></div><div class="section"><h3>خدمات سوقك</h3>'+list([['store','المتاجر والأسر المنتجة','services'],['shield','المزادات والخدمات','services']])+'</div></div>'+tab();
const search=()=>header('البحث في السوق','',false)+'<div class="content"><div class="stack section">'+searchBox()+'<div class="between">'+action('filters',icon('filter')+' الفلاتر','chip')+action('sort','الترتيب · الأحدث','chip')+'</div><div class="scroll">'+(filter?action('clear-filter',filter+' ×','chip active'):'')+action('filters','الفئة','chip')+action('filters','السعر','chip')+'</div></div><div class="between section"><strong>الإعلانات المطابقة</strong>'+action('preview-state','حالات النتائج')+'</div>'+(state==='empty'?'<div class="state"><strong>لا توجد نتائج</strong><p class="muted">جرّب تغيير عبارة البحث أو إزالة بعض الفلاتر.</p>'+action('clear-filter','مسح الفلاتر','outline')+'</div>':state==='error'?'<div class="state"><strong>تعذّر تحميل النتائج</strong><p class="muted">تحقق من اتصالك. بقيت اختياراتك محفوظة.</p>'+action('reset-state','إعادة المحاولة','solid')+'</div>':state==='loading'?'<div class="state" aria-label="جارٍ التحميل"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div>':'<div class="product-list">'+catalog()+'</div>')+'</div>'+tab();
const account=()=>header('حسابي',iconBtn('settings','dots','إعدادات الحساب'),false)+'<div class="content"><div class="profile card section">'+avatar('م')+'<div><strong>محمد أحمد</strong><br><small class="muted">حساب شخصي · رقم موثّق</small></div>'+action('profile','تعديل')+'</div><section class="section"><h3>نشاطي في السوق</h3>'+list([['image','إعلاناتي','listings'],['heart','المفضلة','favorites'],['store','إدارة النشاط','stores'],['shield','الطلبات والمحفظة','commerce']])+'</section><section class="section"><h3>الحساب والمساعدة</h3>'+list([['user','الملف والأمان','settings'],['bell','الإشعارات','notifications'],['help','الدعم الفني','support']])+'</section></div>'+tab();
const add=()=>header('إضافة إعلان',action('save','حفظ المسودة'))+'<div class="content"><div class="steps section">'+['المعلومات','الصور والسعر','المراجعة'].map((x,i)=>i===section?'<b>'+x+'</b>':'<span class="muted">'+x+'</span>').join('')+'</div><form class="compose" id="ad-form">'+(section===0?'<h3>ما الذي تريد الإعلان عنه؟</h3><label>نوع الإعلان<select><option>بيع غرض</option><option>طلب شراء</option></select></label><label>عنوان الإعلان<input data-draft="title" placeholder="مثال: هاتف ذكي بحالة ممتازة"></label><label>الفئة<select><option>اختر الفئة</option><option>جوالات وإلكترونيات</option><option>أثاث ومنزل</option></select></label><label>المحافظة والمدينة<select><option>عدن · كريتر</option><option>اختر من القائمة</option></select></label><label>الوصف<textarea data-draft="description" placeholder="صف الغرض وأبرز التفاصيل"></textarea></label>'+action('more-fields','المواصفات والموقع والوسوم'):section===1?'<h3>الصور والسعر</h3>'+action('images',icon('image')+' أضف صورًا','upload')+'<label>السعر<input data-draft="price" inputmode="decimal" placeholder="أدخل المبلغ"></label><label>العملة<select><option>ريال عدن</option><option>ريال صنعاء</option><option>دولار أمريكي</option><option>ريال سعودي</option></select></label>'+action('price-options','خيارات السعر والتواصل'): '<div class="card"><strong>راجع معلومات إعلانك</strong><p class="muted">تحقّق من الصور والسعر والمواصفات قبل الإرسال.</p></div>'+action('previous','تعديل المعلومات'))+'</form></div><footer class="bottom">'+(section?action('previous','السابق','outline'):'')+action('step',section===2?'إرسال للمراجعة':'متابعة','solid')+'</footer>';
const detail=()=>header('تفاصيل الإعلان',iconBtn('favorite','heart',saved?'إزالة من المفضلة':'أضف إلى المفضلة')+iconBtn('detail-actions','dots','إجراءات الإعلان'))+'<div class="content"><div class="gallery"><button data-action="gallery" aria-label="فتح معرض الصور"><img src="'+arts+'tablet.webp" alt="صورة الهاتف المعروض"></button></div><div class="section"><div class="between"><span class="badge">كالجديد</span>'+action('currency','تحويل العملة')+'</div><h3>هاتف ذكي بحالة ممتازة</h3><p class="price">128,000 <small>ريال عدن</small></p><p class="muted">عدن · كريتر</p></div><div class="card profile section">'+avatar('ع')+'<div><b>علي سالم</b><br><small class="muted">بائع موثّق · التقييم 4.8 من 5</small></div>'+action('seller','الملف')+'</div><section class="section"><h3>الوصف والمواصفات</h3><p>هاتف بحالة ممتازة، مع العلبة والشاحن الأصلي.</p><div class="divider"></div><p>السعة · 128 GB</p><p>الحالة · كالجديد</p></section><section class="section">'+list([['pin','الموقع','location'],['chat','التعليقات وتقييمات البائع','reviews']])+'</section><section class="section"><h3>إعلانات مشابهة</h3><div class="products">'+catalog()+'</div></section></div><footer class="bottom">'+action('contact','اتصال','outline')+action('message','مراسلة البائع','solid')+'</footer>';
const bubbles=(id)=>'<div class="conversation"><p class="muted">اليوم</p>'+(id==='support'?'<div class="bubble">مرحبًا، كيف يمكننا مساعدتك؟<small>الدعم الفني · 9:20</small></div>':'<div class="bubble mine">السلام عليكم، هل الهاتف ما زال متاحًا؟<small>9:23 · تمّت القراءة</small></div><div class="bubble">وعليكم السلام، نعم متاح.<small>9:24</small></div>')+'<div id="replies"></div></div>';
const composer=()=>'<form id="message-form" class="composer">'+iconBtn('attach','attach','إرفاق صورة')+'<input aria-label="الرسالة" placeholder="اكتب رسالة"><button class="icon" aria-label="إرسال">'+icon('send')+'</button></form>';
const messages=()=>thread?header('علي سالم',iconBtn('thread-actions','dots','خيارات المحادثة'))+'<div class="content"><div class="card between section"><strong>هاتف ذكي بحالة ممتازة</strong>'+nav('detail','عرض الإعلان')+'</div>'+bubbles('messages')+'</div>'+composer():header('المحادثات',iconBtn('message-actions','dots','خيارات الرسائل'),false)+'<div class="content"><div class="searchbox section">'+icon('search')+'<input aria-label="البحث في المحادثات" placeholder="اسم الطرف أو الإعلان"></div><div class="scroll section">'+action('all-messages','الكل','chip active')+action('unread','غير المقروءة','chip')+action('inbox','رسائل الإدارة','chip')+'</div><div class="list"><button data-action="message">'+avatar('ع')+'<span class="grow"><b>علي سالم</b><br><small>نعم، الهاتف متاح.</small></span><small class="badge">1</small></button><button data-go="support">'+avatar('د')+'<span class="grow"><b>الدعم الفني</b><br><small class="muted">محادثتك مع فريق سوقك</small></span>'+icon('next')+'</button></div></div>'+tab();
const support=()=>header('الدعم الفني',iconBtn('support-info','help','معلومات التواصل'))+'<div class="content"><div class="support-note section"><strong>محادثة الدعم</strong><p class="muted">أرسل سؤالك أو أرفق صورة توضح المشكلة.</p></div>'+bubbles('support')+'</div>'+composer();
const templates={home,search,account,add,detail,messages,support};
const panels={
filters:['تصفية النتائج','<div class="compose"><label>الفئة<select><option>كل الفئات</option><option>جوالات وإلكترونيات</option></select></label><label>المحافظة والمدينة<select><option>عدن · كريتر</option><option>كل المناطق</option></select></label><label>السعر من<input inputmode="numeric"></label><label>السعر إلى<input inputmode="numeric"></label><label>حالة السلعة<select><option>الكل</option><option>جديد</option><option>مستعمل</option></select></label></div>',action('apply','عرض النتائج','solid')],
sort:['ترتيب النتائج',list([['check','الأحدث','apply'],['check','الأقل سعرًا','apply'],['check','الأعلى تقييمًا','apply']])],
'preview-state':['حالات النتائج',list([['check','نتائج متاحة','reset-state'],['check','لا توجد نتائج','empty'],['check','تعذر التحميل','error'],['check','جارٍ التحميل','loading']])],
'detail-actions':['إجراءات الإعلان',list([['heart','المفضلة','favorite'],['next','مشاركة الإعلان','share'],['shield','الإبلاغ عن الإعلان','report']])],
'thread-actions':['خيارات المحادثة',list([['image','عرض الإعلان','detail'],['pin','تثبيت المحادثة','pin'],['bell','كتم المحادثة','mute'],['shield','الإبلاغ أو الحظر','report']])],
'message-actions':['المحادثات',list([['bell','رسائل الإدارة','inbox'],['help','الدعم الفني','support']])],
currency:['تحويل العملة','<div class="compose"><label>المبلغ<input value="128000" inputmode="decimal"></label><label>إلى<select><option>دولار أمريكي</option><option>ريال سعودي</option></select></label><p class="muted">تُحسب النتيجة باستخدام أسعار الخادم عند التنفيذ.</p></div>'],
gallery:['معرض الصور','<div class="gallery"><img src="'+arts+'tablet.webp" alt="صورة الهاتف المعروض"></div>'],
settings:['الملف والأمان',list([['user','تعديل الملف','profile'],['shield','توثيق الهاتف','verify'],['shield','تغيير كلمة المرور','password'],['back','تسجيل الخروج','logout']])],
'more-fields':['المواصفات والموقع والوسوم','<div class="compose"><label>الوسوم<input></label><label>الموقع<input placeholder="اختيار الموقع"></label><label>السعة<select><option>128 GB</option></select></label></div>',action('close','تم','solid')],
'price-options':['خيارات السعر والتواصل','<div class="compose"><label>طريقة عرض السعر<select><option>إظهار السعر</option><option>السعر عند التواصل</option></select></label><label>رقم التواصل<input inputmode="tel"></label></div>',action('close','تم','solid')],
images:['صور الإعلان',list([['image','اختيار الصور','photo'],['image','التقاط صورة','camera']])],
attach:['المرفقات',list([['image','اختيار صورة','photo']])]
};
function render(){
  phone.dataset.theme=theme;
  document.querySelector('#review-nav').innerHTML=Object.entries(screens).map(([id,[label,key]])=>'<button data-go="'+id+'" aria-current="'+(id===page)+'">'+icon(key)+label+'</button>').join('');
  document.querySelectorAll('[data-theme]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.theme===theme)));
  screen.innerHTML=templates[page]();
  screen.querySelectorAll('[data-draft]').forEach(input=>{input.value=draft[input.dataset.draft];input.addEventListener('input',()=>draft[input.dataset.draft]=input.value);});
  const holder=document.querySelector('#replies');
  if(holder)for(const msg of replies[page]){const b=document.createElement('p');b.className='bubble mine';b.textContent=msg;holder.append(b);}
  if(sheet){
    const config=panels[sheet]??[({contact:'التواصل مع البائع',seller:'بيانات البائع',services:'خدمات سوقك',notifications:'الإشعارات',categories:'الأقسام','support-info':'معلومات الدعم الفني'})[sheet]??'معاينة الإجراء', '<p class="muted">يُعرض محتوى هذه الوجهة وفق الحساب والأهلية في التطبيق.</p>'];
    screen.insertAdjacentHTML('beforeend','<div class="overlay" data-overlay><section class="sheet" role="dialog" aria-modal="true" aria-label="'+config[0]+'"><header class="head"><h2>'+config[0]+'</h2>'+iconBtn('close','close','إغلاق')+'</header><div class="content">'+config[1]+'</div>'+(config[2]?'<footer class="bottom">'+config[2]+'</footer>':'')+'</section></div>');
  }
}
function go(id){page=id;sheet=null;render();}
function toast(message){const box=document.createElement('div');box.className='toast';box.role='status';box.textContent=message;screen.append(box);setTimeout(()=>box.remove(),1800);}
document.addEventListener('click',event=>{
  const target=event.target.closest('button');
  if(!target){if(event.target.hasAttribute('data-overlay')){sheet=null;render();}return;}
  if(target.dataset.theme){theme=target.dataset.theme;render();return;}
  if(target.dataset.go){if(target.dataset.go==='messages')thread=false;go(target.dataset.go);return;}
  const id=target.dataset.action;if(!id)return;
  event.preventDefault();
  if(id==='close'){sheet=null;render();return;}
  if(id==='back'){if(page==='messages'&&thread){thread=false;go('messages');}else go(page==='detail'?'search':'home');return;}
  if(id==='listing'){go('detail');return;}
  if(id==='message'){thread=true;go('messages');return;}
  if(id==='step'){if(section<2){section++;render();}else toast('معاينة الإرسال للمراجعة');return;}
  if(id==='previous'){section=Math.max(0,section-1);render();return;}
  if(id==='save'){toast('حُفظت المسودة داخل النموذج');return;}
  if(id==='favorite'){saved=!saved;sheet=null;render();toast(saved?'أُضيف إلى المفضلة':'أُزيل من المفضلة');return;}
  if(['empty','error','loading','reset-state','clear-filter','apply'].includes(id)){state=['empty','error','loading'].includes(id)?id:'ready';if(id==='clear-filter')filter='';if(id==='apply')filter='عدن';go('search');return;}
  if(['all-messages','unread'].includes(id)){target.classList.toggle('active');return;}
  sheet=id;render();
});
document.addEventListener('submit',event=>{
  event.preventDefault();
  if(event.target.id==='search-form'){state='ready';go('search');return;}
  if(event.target.id==='message-form'){
    const input=event.target.querySelector('input');if(!input.value.trim())return;
    replies[page].push(input.value.trim());render();return;
  }
});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&sheet){sheet=null;render();}});
render();

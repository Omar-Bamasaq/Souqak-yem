const photos = Object.fromEntries(
  Object.entries({tablet:'phone', sofa:'sofa', camera:'camera', laptop:'laptop'})
    .map(([iconName, filename]) => [arts + iconName + '.webp', 'high-fidelity/photos/' + filename + '.jpg'])
);
const photo = key => photos[arts + key + '.webp'];
const listPhoto = (key, label) => '<img class="mini-photo" src="' + photo(key) + '" alt="' + label + '">';
const host = document.querySelector('.phone');
host.dataset.direction = params.get('direction') === 'b' ? 'b' : 'a';
host.dataset.page = page;
thread = page === 'messages' && params.get('view') === 'thread';
const baseRender = render;
render = function () {
  host.dataset.page = page;
  document.querySelectorAll('[data-direction]').forEach(button =>
    button.setAttribute('aria-pressed', String(button.dataset.direction === host.dataset.direction)));
  baseRender();
  screen.querySelectorAll('.product img,.gallery img').forEach(img => {
    const path = img.getAttribute('src');
    if (photos[path]) img.src = photos[path];
  });
};
document.querySelectorAll('[data-direction]').forEach(button => button.addEventListener('click', () => {
  host.dataset.direction = button.dataset.direction;
  render();
}));

templates.home = () => '<div class="home-reference"><img src="../ui-requalification/evidence/native-' + theme + '-home.webp" alt="الشاشة الرئيسية الحالية، لقطة من التطبيق">' +
  '<button data-go="search" aria-label="فتح البحث" class="home-hotspot"></button>' + tab() + '</div>';

templates.search = () => header('استكشف السوق','',false) + '<div class="content">' +
  searchBox() +
  '<div class="toolbar">' + action('filters',icon('filter')+' الفلاتر'+(filter?' <b>1</b>':''),'chip') + action('sort','الأحدث '+icon('next'),'chip') + '</div>' +
  '<div class="scroll active-set">' + (filter?action('clear-filter',filter+' ×','chip active'):'') +
  action('filters','الفئة','chip')+action('filters','السعر','chip')+'</div>' +
  '<div class="between result-heading"><h3>نتائج البحث</h3>' + action('preview-state','حالات العرض') + '</div>' +
  (state === 'ready' ? '<div class="product-list">'+catalog()+'</div>' : search().match(/<div class="state"[\s\S]*?(?=<\/div><nav class="tabbar")/)[0]) +
  '</div>' + tab();

templates.account = () => header('حسابي',iconBtn('settings','dots','إعدادات الحساب'),false)+'<div class="content">' +
  '<div class="account-profile">'+avatar('م')+'<div><h3>محمد أحمد</h3><small>'+icon('check')+' رقم الهاتف موثّق</small></div>'+action('profile','تعديل الملف','outline')+'</div>' +
  '<div class="quick-actions">'+[['image','إعلاناتي','listings'],['heart','المفضلة','favorites'],['store','إدارة النشاط','stores'],['shield','المحفظة','commerce']].map(([key,label,id])=>action(id,icon(key)+label,'quick')).join('')+'</div>' +
  '<section class="section account-group"><h3>المعاملات</h3>'+list([['shield','الطلبات والشراء الآمن','commerce'],['bell','الإشعارات','notifications']])+'</section>' +
  '<section class="section account-group"><h3>الإعدادات والمساعدة</h3>'+list([['user','الملف والأمان','settings'],['help','الدعم الفني','support']])+'</section></div>'+tab();

templates.add = () => add()
  .replace('<div class="steps section">','<div class="steps section" aria-label="مراحل إضافة الإعلان">')
  .replace(action('more-fields','المواصفات والموقع والوسوم'),
    '<fieldset class="spec-fields"><legend>مواصفات الفئة</legend><label>الحالة <span>مطلوب</span><select required><option>كالجديد</option><option>مستعمل</option><option>جديد</option></select></label><label>السعة <span>مطلوب</span><select required><option value="">اختر السعة</option><option>128 GB</option><option>256 GB</option></select></label></fieldset>'+
    '<label>الوسوم<input placeholder="أضف وسومًا تفصلها فاصلة"></label>'+action('more-fields','تحديد موقع الإعلان','outline'))
  .replace('<h3>ما الذي تريد الإعلان عنه؟</h3>','<h3>معلومات الإعلان</h3>');

const role = ['owner','blocked','guest','sold'].includes(params.get('role')) ? params.get('role') : 'buyer';
templates.detail = () => {
  const markup = detail().replace('<div class="gallery">','<div class="gallery gallery-hero">')
    .replace('</button></div><div class="section">','</button><span class="photo-count">١ / ١</span></div><div class="section detail-title">')
    .replace('بائع موثّق · التقييم 4.8 من 5','✓ بائع موثّق <span class="rating">★ 4.8 / 5</span>');
  const footer = role === 'owner' ? action('edit-ad','تعديل الإعلان','outline') + action('sold-action','تسجيل البيع','solid') :
    role === 'blocked' ? '<p>التواصل غير متاح مع هذا الحساب.</p>' :
    role === 'sold' ? '<p>تم بيع السلعة</p>' :
    role === 'guest' ? action('contact','خيارات التواصل','solid') :
    action('contact','اتصال','outline')+action('message','مراسلة البائع','solid');
  return markup.replace(/<footer class="bottom">.*<\/footer>/,'<footer class="bottom">'+footer+'</footer>');
};
templates.messages = () => {
  const markup = messages();
  if (!thread) return markup.replace('<div class="list"><button data-action="message">','<div class="list inbox-list"><button data-action="message">')
    .replace('<small class="badge">1</small>','<span class="inbox-meta"><small>9:24</small><small class="badge">1</small></span>');
  const transaction = '<div class="transaction">'+listPhoto('tablet','الهاتف المعروض')+
    '<div><strong>هاتف ذكي بحالة ممتازة</strong><small>128,000 ريال عدن</small></div>'+nav('detail','الإعلان')+'</div>';
  const context = role === 'owner' ? '<div class="transaction-status">'+action('sold-action','إتمام البيع','solid')+'</div>' :
    role === 'sold' ? '<p class="transaction-status">تم تسجيل البيع · المحادثة مغلقة</p>' : '';
  return markup.replace(/<div class="card between section">.*?<\/div>/,transaction+context)
    .replace(role === 'sold' || role === 'blocked' ? composer() : /$^/, role === 'sold' || role === 'blocked' ? '<p class="bottom">إرسال الرسائل غير متاح حاليًا.</p>' : '');
};
templates.support = () => header('الدعم الفني')+'<div class="content"><div class="support-entry">'+icon('help')+
  '<div><strong>الأسئلة الشائعة</strong><small>إجابات حول حسابك واستخدام سوقك</small></div>'+
  action('faq','عرض الأسئلة','outline')+'</div>'+bubbles('support')+'</div>'+composer();
panels.faq = ['الأسئلة الشائعة','<details><summary>كيف أراجع حالة إعلاني؟</summary><p>افتح إعلاناتي من حسابك للاطلاع على الحالة.</p></details><details><summary>كيف أتابع طلبًا مع فريق الدعم؟</summary><p>عد إلى محادثتك مع الدعم وأرسل تفاصيل الطلب.</p></details>'];
panels['more-fields'] = ['موقع الإعلان','<div class="compose"><label>الموقع<input placeholder="اختيار الموقع"></label></div>',action('close','تم','solid')];
panels.contact = ['خيارات التواصل', list([
  ['chat','اتصال هاتفي','phone'],
  ['chat','واتساب','whatsapp'],
])];
panels['detail-actions'] = ['إجراءات الإعلان',list([
  ['next','مشاركة الإعلان','share'],
  ...(role !== 'owner' ? [['shield','الإبلاغ عن الإعلان','report']] : []),
  ...(role === 'buyer' ? [['shield','الشراء الآمن','secure-purchase']] : []),
])];
panels['sold-action'] = ['إتمام البيع','<div class="compose"><label>السعر النهائي المتفق عليه<input inputmode="decimal" value="128000"></label><label>العملة<select><option>ريال عدن</option><option>ريال صنعاء</option><option>دولار أمريكي</option><option>ريال سعودي</option></select></label></div>',action('close','رجوع','outline')+action('confirm-demo','تأكيد البيع والإغلاق','solid')];
panels['thread-actions'] = ['خيارات المحادثة',list([['image','عرض الإعلان','detail'],['pin','تثبيت المحادثة','pin'],['bell','كتم المحادثة','mute'],['shield','حظر المستخدم','block'],['shield','الإبلاغ عن المستخدم','report-user'],['shield','الإبلاغ عن الإعلان','report'],['close','إخفاء المحادثة من قائمتي','hide']])];
document.addEventListener('click', event => {
  if (!event.target.closest('[data-action="confirm-demo"]')) return;
  event.stopImmediatePropagation();
  sheet = null;
  render();
  toast('تمت معاينة التأكيد');
}, true);
render();
Promise.all([
  document.fonts.load('15px Plex', 'سوقك'),
  document.fonts.load('600 22px Plex', 'سوقك'),
  ...Array.from(screen.querySelectorAll('img'), image => image.decode()),
]).then(() => document.fonts.ready).then(() => document.body.classList.add('assets-ready'));

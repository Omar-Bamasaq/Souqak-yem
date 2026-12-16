# شروط القبول — CAM-000 وما بعدها

## 1. CAM-000

- [x] وجود الملفات السبعة داخل `docs/campaigns`.
- [x] جميع الروابط تشير إلى ملفات ومسارات حقيقية.
- [x] الفصل بين الإعلانات المدفوعة والحملات الإدارية موثق.
- [x] حصر المحتوى التسويقي الحالي، شامل 11 banner، الشراء الآمن، السفراء، الخدمات الرقمية، تمام باي، إنشاء المتاجر، صناعات سوقك، التوثيق، المزادات، التسعيرة، المحفظة، الشركاء، والعناصر داخل التطبيق.
- [x] توثيق المكونات القابلة لإعادة الاستخدام وما يجب بناؤه جديدًا.
- [x] توثيق React Native وواجهات الاتصال والجلسة والـPush والـRTL/dark.
- [x] نماذج وبنية/فهرسة ودورة حياة/واجهات/قياس محددة كمقترح.
- [x] خطة ترحيل وتراجع وإصدارات قديمة.
- [x] شروط قبول قابلة للتحقق لكل مرحلة CAM-001 إلى CAM-013.
- [x] التغييرات مقتصرة على Markdown.
- [x] commit على `feature/admin-campaign-manager` ورفع إلى origin؛ لا merge إلى main.

## 2. CAM-001

- [x] نماذج مستقلة ولا `PurchaseRequest` أو `Plan` كمرجع للحملات الإدارية.
- [x] indexes مطابقة للمخطط ومختبرة.
- [x] lifecycle يمنع انتقالات غير صالحة.
- [x] revision immutable واستعادة نسخة.
- [x] eligibility unit tests لجميع الحالات.
- [x] لا بيانات إنتاج أو seeds وهمية.

## 3. CAM-002

- [x] admin APIs محمية بـauth/role/permission/audit.
- [x] public APIs validate وrate limit وCORS.
- [x] supervisor لا يحصل على campaigns إلا عبر permission صريح.
- [x] content/link validation يمنع XSS وschemes خطرة.
- [x] error contract موحد؛ لا silent fallback.
- [x] API tests تغطي authorization، validation، idempotency.

## 4. CAM-003

- [x] overview/list/editor يعملان في desktop/mobile.
- [x] draft/publish/pause/resume/archive/duplicate وrevisions.
- [x] preview غير منشور، وlight/dark، وmobile/desktop.
- [x] operation log يعرض من/متى/ما تغير.
- [x] لا يمكن نشر حملة غير مكتملة.
- [x] لا يخرج شريط البحث أو التصفية أو الأزرار خارج الحاوية عند 1920/1440/1280/1024/768/390.
- [x] تستخدم صفحات الحملات العرض الداخلي المتاح داخل لوحة الإدارة دون تمرير أفقي داخلي.
- [x] قائمة الحملات تعرض الأيقونات والحالة والأولوية والمنصة والمساحات والتواريخ والإجراءات الصالحة.
- [x] المحرر يعرض خطوات مكتملة/حالية وأزرار السابق/التالي ومفتاحًا تلقائيًا ووصفًا عربيًا للحقول التقنية.
- [x] المعاينة غير منشورة وتتغير حسب النوع والتصميم دون تسجيل أحداث.
- [x] بطاقات المساحات تعرب أسماء المواقع وتبقي المفاتيح التقنية ثانوية.

## 5. CAM-004
- [x] templates قابلة للاستخدام ومحددة النوع.
- [x] upload يرفض MIME/extension غير متطابق، يضغط ويصنع variants.
- [x] media library تدعم الاستخدام والحذف الآمن.
- [x] placement map يوضح المساحات والقواعد.
- [x] preview يمثل المساحة الفعلية.
- [x] مكتبة الوسائط تدعم رفع صور ومعالجة ومسارات ملفات محمية.
- [x] معرض القوالب يعرض قوالب أساسية ومخصصة ويوفر إنشاء مسودة.
- [x] خريطة المساحات تعرض صفحة ومنصة ومساحة وحالة الأنواع والحدود.
- [x] المعاينة تدعم desktop/tablet/mobile وlight/dark وRTL.
- [x] مكتبة وسائط حملات حقيقية ترفع وتعرض وتعدل وتؤرشف وتحمي المراجع.
- [x] معرض قوالب أساسي ومخصص مع إنشاء مسودة ونسخ وتعديل وأرشفة.
- [x] خريطة مساحات تفاعلية مرتبطة بـAdminCampaignPlacement.
- [x] معاينة desktop/tablet/mobile وlight/dark وRTL قابلة لإعادة الاستخدام.

## 6. CAM-005

- [ ] Web يطلب الحملات من endpoint مستقل.
- [ ] fallback لا يعطل الصفحة عند خطأ أو timeout.
- [ ] cache يحترم endAt.
- [ ] لا popup فوق popup؛ سياسة priority قابلة للاختبار.
- [ ] لا حملات في authentication/payment/sensitive routes.
- [ ] paid ad placements لا تتأثر.

## 7. CAM-006

- [ ] جميع العناصر المدرجة مستوردة ومراجعة.
- [ ] هوية الشركاء والنصوص محفوظة.
- [ ] routes موجودة ومختبرة.
- [ ] القديم يعمل حتى acceptance.
- [ ] rollback لكل مساحة.

## 8. CAM-007

- [ ] كل شرط استهداف مدعوم ببيانات موجودة.
- [ ] account/device/session frequency يعملان.
- [ ] timezone وcalendar وendAt دقيقة.
- [ ] لا تكرار منبثق؛ budget attention قابل للاختبار.
- [ ] المستخدمون المسجلون والزوّار يعاملون بصورة آمنة.

## 9. CAM-008

- [ ] impression لا يُسجل عند fetch فقط.
- [ ] unique view، click، close/dismiss، conversion مميزة ومكررة بمنع dedupe.
- [ ] CTR محسوب بمعادلة موثقة.
- [ ] التقارير حسب المنصة والفئة والمدينة والمساحة.
- [ ] export يتضمن نطاقًا وحقولًا موثقة.
- [ ] روابط خارجية لا تُحسب تحويلًا بلا تكامل.

## 10. CAM-009

- [ ] allocation ثابت للمستخدم/الجهاز.
- [ ] متغيرات لها نسب واضحة ولا تتغير أثناء التجربة.
- [ ] decision rule موثق وwinner قابل لاعتماد.
- [ ] sequences/journeys لها entry/exit/cooldown.
- [ ] اختبارات تمنع حلقات أو تجاوز التكرار.

## 11. CAM-010

- [ ] Web Push يفحص موافقات وتفضيلات.
- [ ] جدولة وإلغاء قبل الإرسال.
- [ ] نتائج sent/skipped/failed موثقة.
- [ ] Deep link داخلي آمن.
- [ ] Native Push لا يُفعل قبل جاهزية التطبيق.

## 12. CAM-011

- [ ] security review بلا XSS أو open redirect أو unauthorized admin.
- [ ] abuse/rate limit/dedupe.
- [ ] load test يثبت عدم إبطاء الواجهة.
- [ ] failure injection لا يوقف التطبيق.
- [ ] ضغط صور وlazy loading وnetwork failure.
- [ ] emergency stop يوقف الحملات الإدارية فقط.

## 13. CAM-012

- [ ] Native يستهلك endpoint موحدًا ويتحقق من schema.
- [ ] appVersion/platform مدعومان.
- [ ] RTL/dark mode ومقاسات الشاشة.
- [ ] FlatList لا يتأثر بالـcampaign load.
- [ ] deep links آمنة.
- [ ] Native Push وموافقات المستخدم.
- [ ] عميل قديم ينجو من حقول جديدة.

## 14. CAM-013

- [ ] migration rehearsal وrollback rehearsal ناجحان.
- [ ] monitoring/alerts ومؤشرات صحة.
- [ ] لا تغييرات production غير معتمدة.
- [ ] owner sign-off، release checklist، وقرار إيقاف القديم.
- [ ] جميع الاختبارات ذات الصلة خضراء.
- [ ] لا دمج قبل الموافقة.

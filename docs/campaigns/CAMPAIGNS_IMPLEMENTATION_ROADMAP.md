# خارطة التنفيذ والتبعيات — CAM-000

> النطاق المعلن للمراحل CAM-000 إلى CAM-013، مع ترتيب مقترح قائم على البنية الحالية.

## 1. التبعيات

| المرحلة | الهدف | يعتمد على | مخرجات القبول |
|---|---|---|---|
| CAM-000 | فحص وتوثيق | لا شيء | الوثائق السبعة؛ فصل النظام؛ خطة قابلة للمراجعة |
| CAM-001 | قاعدة البيانات ومحرك الحملات | CAM-000 | نماذج مستقلة، indexes، lifecycle، validation، unit tests |
| CAM-002 | API والصلاحيات والأمان | CAM-001 | APIs إدارية وعامة، permission مستقل، audit، rate limits |
| CAM-003 | لوحة الإدارة ومحرر الحملات | CAM-002 | CRUD، نسخ، معاينة، حالة، سجل، responsive |
| CAM-004 | القوالب والوسائط والمعاينة وخريطة المساحات | CAM-001، CAM-003 | media pipeline، templates، placement map، preview |
| CAM-005 | ربط الحملات بالموقع | CAM-002، CAM-004 | eligible API، rendering، fallback، عدم التعارض |
| CAM-006 | ترحيل المحتوى القديم | CAM-003، CAM-004، CAM-005 | migration staging، QA، rollback، تفعيل تدريجي |
| CAM-007 | الاستهداف والجدولة والتكرار والتقويم | CAM-001، CAM-002، CAM-004 | محرك target، scheduler، frequency، calendar |
| CAM-008 | الإحصاءات والتحويلات والتقارير | CAM-005، CAM-007 | events، dedupe، unique، CTR، exports |
| CAM-009 | A/B والحملات المتسلسلة | CAM-007، CAM-008 | allocation ثابت، decision، sequences، tests |
| CAM-010 | الحملات الإشعارية | CAM-002، CAM-007، CAM-008 | Web Push، schedule، preferences، Native readiness |
| CAM-011 | منع التعارض والأمان والأداء والاختبارات | CAM-005 إلى CAM-010 | policy، load/error tests، security review |
| CAM-012 | الربط بتطبيق React Native | CAM-005، CAM-007، CAM-010، CAM-011 | client contract، placement، frequency، push، RTL/dark |
| CAM-013 | مراجعة نهائية وجاهزية الإنتاج | جميع المراحل | migration rehearsal، release gate، rollback، sign-off |

## 2. ترتيب مقترح

1. CAM-000.
2. CAM-001 وCAM-002 لأنهما أساس كل شيء.
3. CAM-003 وCAM-004 بالتوازي، مع توافق schema.
4. CAM-005، ثم CAM-006.
5. CAM-007 قبل القياس المتقدم، ويمكن البدء في قياس baseline داخل CAM-005.
6. CAM-008.
7. CAM-009 وCAM-010 بالتوازي إن أمكن، مع اختبارات تكامل منفصلة.
8. CAM-011.
9. CAM-012.
10. CAM-013.

لا يُسقط أي مكون بسبب ترتيب التنفيذ؛ ترتيب CAM-006 بعد CAM-005 يمنع استبدال واجهات فعالة قبل جاهزية البديل.

## 3. مراحل تفصيلية

### CAM-001 — قاعدة البيانات والمحرك

- نماذج مستقلة ومؤشرات ودورة حياة ونسخ.
- محرك eligibility منفصل عن paid ads.
- اختبارات lifecycle/validation.

### CAM-002 — APIs والصلاحيات

- endpoints إدارية وعامة، `campaigns` permission، audit.
- validation وrate limit وerror contract.

### CAM-003 — لوحة الإدارة

- overview، list، editor، preview، draft/publish/pause/resume/archive/duplicate، revisions، operation log.

### CAM-004 — القوالب والوسائط والمساحات

- library، templates، image variants، placement map، معاينة desktop/mobile/dark/light.

### CAM-005 — الموقع

- خادم مركزي؛ عرض مساحات، fallback، منع popup overlap، cache TTL، lazy loading.

### CAM-006 — الترحيل

- استيراد الـ11 banner ومحتوى الشركاء والـin-feed؛ الإبقاء على القديم حتى acceptance.

### CAM-007 — الاستهداف والجدولة والتكرار

- rule engine، timezone، تقويم، frequency، audience، account/device state.

### CAM-008 — التحليلات

- منفذة برمجيًا: event pipeline، unique، CTR، conversion داخلي، تقارير وتصدير CSV. اختبارات الملكية/القبول البصري واليدوي مؤجلة إلى CAM-013. مدة الاحتفاظ ما تزال قرارًا مفتوحًا للمراجعة الأمنية قبل النشر.

### CAM-009 — A/B والتسلسل

- منفذ برمجيًا: إسناد حتمي دائم، مراجعات ثابتة، تقرير Fisher exact وقرار يدوي، دخول رحلات خادمي وإعادة معالجة وتقدم على impression موثق. اختبارات MongoDB/API معزولة ناجحة؛ المراجعة البصرية واليدوية الشاملة مؤجلة إلى CAM-013. لم يكن CAM-010 قد بدأ وقت تسليم CAM-009.

### CAM-010 — Push

- منفذ برمجيًا: Web Push بموافقة تسويقية مستقلة، حالة نقل محلية mock، مهمة دائمة ومفتاح idempotency، جدولة وإلغاء وعامل lease قابل للاستعادة، إعادة محاولة محدودة وحالة نتيجة غير مؤكدة، ونقرة منفصلة في القياس.
- اختبار push يرسل إلى حساب المدير نفسه. Native Push مؤجل إلى CAM-012؛ لا تُستخدم بيانات أو مفاتيح مزود حقيقية في CAM-010.
- الاختبارات البرمجية ضرورية قبل كل مرحلة؛ المراجعة البصرية/اليدوية الشاملة مؤجلة إلى CAM-013 بقرار المالك.

### CAM-011 — الأمان والأداء

- نُفذت مراجعة تكامل CAM-000 إلى CAM-010، واختبارات Mongo المحلية المعزولة، وإصلاح CORS loopback وReact keys ومشكلات Joi وإعداد المساحات، مع الحفاظ على فصل الإعلانات المدفوعة.
- أُصلح مسار البناء الكامل/prerender عبر مولد snapshot اصطناعي صريح ومحلي، محظور في الإنتاج وخارج checkout؛ لم تُستخدم بيانات مستخدمين أو إنتاج.
- خريطة المحرر تعرض المساحات المسجلة غير المتوافقة أو المتوقفة بوضوح؛ خريطة التطبيق والانتقال إلى المحرر اختُبرا في المتصفح، واستُعيدت إعدادات المساحة بعد اختبار التعطيل.
- اختبارات حملات مختارة: Backend 51/51، تكاملات Mongo المرتبطة 5/5، API/Core 10/10، Frontend المستهدف سابقًا 49/49، CORS 3/3، وE2E واجهة Push المحلية mock ‏1/1. أضيفت بعد ذلك اختبارات خريطة المساحات ومفاتيح React وسيعاد تشغيلها قبل التسليم.
- بناء الإنتاج البرمجي الكامل محليًا: 13 صفحة ثابتة، 22 فئة اصطناعية، 0 إعلان اصطناعي، و35 رابط sitemap. قياس تجميع 10,000 حدث كان 199.0 ms على MongoDB المحلية.
- لم يُختبر مزود Web Push حقيقي أو حمل إنتاجي؛ مدة الاحتفاظ تحتاج موافقة المالك، والمراجعة اليدوية/البصرية النهائية مؤجلة إلى CAM-013. Native مؤجل إلى CAM-012.

### CAM-012 — Native

- API contract، placement، local frequency، deep links، appVersion، RTL/dark، push، أداء FlatList.

### CAM-013 — الإنتاج

- rehearsal، migrations، feature flags، monitoring، rollback، owner sign-off.

## 4. نقاط قرار

- هل يسمح owner بوجود حقول target غير متاحة؟ لا.
- هل تُستخدم `AdminPushNotification` كحملة؟ لا؛ يُبنى نموذج مستقل.
- هل تُدمج البيانات المالية؟ لا.
- هل يُفعّل Native قبل اكتمال API contract؟ لا.
- هل يُحذف القديم بعد الترحيل؟ فقط بعد QA وتوافق المالك ومدة rollback.

## 5. مخاطر الجدول

- إنشاء APIs قبل تصميم الاستهداف قد يسبب إعادة العمل.
- الترحيل قبل إعداد feature flags يعرّض الإنتاج.
- Native Push يضيف dependency خارجية ويجب فصله عن Web Push.
- القياس قبل dedupe سيولد أرقامًا غير موثوقة.

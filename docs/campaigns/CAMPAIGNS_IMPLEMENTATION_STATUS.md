# حالة تنفيذ حملات سوقك — CAM-000

## الحالة الحالية

**CAM-000: مكتمل توثيقًا ومرفوع على الفرع المستقل.**

**CAM-001: مكتمل برمجيًا ومرفوع على الفرع المستقل.**

**CAM-002: مكتمل برمجيًا ومرفوع على الفرع المستقل.**

**CAM-003: مكتمل برمجيًا ومرفوع على الفرع المستقل.**

**CAM-003-FIX: مكتمل برمجيًا؛ الاعتماد البصري الشامل مؤجل إلى CAM-013 بقرار المالك.**

**CAM-004: مكتمل برمجيًا للاختبار الداخلي، ولم يعتمد المالك التصميم النهائي.**

**CAM-004-FIX: الإصلاحات التقنية واختباراتها ناجحة؛ التصميم لم يعتمد بصريًا.** مراجعة المالك البصرية الشاملة مؤجلة إلى CAM-013، ولا تمنع استمرار المراحل.

**CAM-005: التنفيذ البرمجي بدأ واكتمل الربط الأساسي للموقع؛ الاعتماد البصري والمالك متبقيان.**

**CAM-005-FIX: الإصلاحات الوظيفية والبصرية التقنية نفذت؛ الاعتماد البصري الشامل مؤجل إلى CAM-013 بقرار المالك.**

**CAM-006: ترحيل Web منفذ ومختبر على MongoDB محلية معزولة.** جُردت 13 قطعة تسويقية، ونُقلت إلى الحملات الإدارية، واستبدل عرضها الثابت في Web. فُصل بانر الترويج المدفوع والوظائف والمسارات الأساسية. لم يُتصل ببيئة staging أو الإنتاج، ولم يُعدل تطبيق React Native. مراجعة المالك النهائية والبصرية لا تزال مؤجلة إلى CAM-013.

**CAM-007: منفذ ومختبر برمجيًا.** أُضيفت قواعد الاستهداف، الجماهير المحفوظة، الجدولة الأسبوعية والتكرار وحجوزات الانتباه وتقويم الحملات. الاعتماد البصري النهائي والشامل مؤجل إلى CAM-013 بقرار المالك.

## نطاق التحديث الحالي

- CAM-006 يغير خدمات الترحيل وAPI/عرض الحملات الإدارية ومكونات Web واختباراتها ووثائق الحملات.
- لم يُعدل التطبيق الأصلي React Native أو منطق الإعلانات المدفوعة أو باقاتها وبياناتها.
- استُخدمت قاعدة MongoDB محلية معزولة فقط؛ لم يحدث اتصال أو نشر إلى staging/production ولم يحدث دمج.
- فرع مستقل `feature/admin-campaign-manager`.

## CAM-005-FIX

- أُعيد تصميم شريط التنبيه ليكون صفًا أفقيًا مدمجًا عند عرض المستخدم.
- أُعيد تصميم المنبثق ليكون حوارًا تسويقيًا متوازنًا يدعم الصورة أو النص فقط ويحترم الإغلاق ولوحة المفاتيح.
- أُزيلت العلامات التقنية الموجهة للمطور من البانرات والتنبيهات والبطاقات.
- أُنشئ تنسيق مركزي لحجز النوافذ الترويجية؛ الإعلانات المدفوعة لها الأولوية الأعلى، ثم PWA، ثم الحملات الإدارية.
- أُستخدمت معاينة المحرر لنفس مكوّن العرض المشترك المستخدم في الويب دون تسجيل أحداث أو فتح روابط.
- يعالج فشل الصورة عدم عرض الحملة ويسجل خطأً فقط عند الإظهار؛ لا يسجل impression قبل اكتمال تحميل الصورة.
- نُفذت اختبارات محلية فعلية عند المقاسات 320 و390 و768 و1024 و1280 و1440 و1920، في الواجهة الحية، ولم يُرصد overflow أفقي للمستند.

## CAM-006 — حالة التنفيذ

- كتالوج ثابت من 13 قطعة Web: 10 بطاقات خدمة، بطاقة شركاء، وبطاقتا موجز. لكل حملة مفتاح مستقر، مصدر، مساحة، نصوص، CTA وتصميم منظم؛ يستخدم الشريك شعاري أمانة وتمام باي الأصليين.
- `migrate:campaigns:legacy` يعمل بوضع Dry Run افتراضي. شروط الكتابة تحصر الهدف في MongoDB loopback وقاعدة review/test وreplica set محلية؛ لا اتصال إنتاجي أو خارجي.
- Dry Run على `souqak_cam004_review`: 13 مخططة، 0 تعارض، 0 فشل. Apply/Publish: 13 منشأة، 0 تعارض، 0 فشل؛ إعادة التشغيل: 13 متجاوزة بلا إنشاء مكرر.
- سجل migration والبصمات يحميان تعديلات الإدارة. استئناف النشر يتطلب `--publish`، ويُرفض إن تغيرت النسخة الحالية أو بصمتها أو كان عنصرها قد تراجع.
- التراجع التجريبي في قاعدة الاختبار أوقف فقط النسخ المرحّلة الحالية المطابقة، وتجاوز النسخة المعدلة؛ لا يحذف حملة أو وسائط.
- أزيل تعريف البطاقات الثابتة المؤهلة من Web بعد ربط العرض بالمكوّن المشترك للحملات. صفحات الخدمات والتنقل والرفوف الديناميكية بقيت. بانر الترويج المدفوع منفصل.
- اختبار eligibility وجد قصورًا في تحديد المرشحين قبل حد النتائج؛ عُدّل الاستعلام ليفلتر النسخ الحالية بحسب المساحة قبل اختيار النتائج. Mongo integration يثبت 10 نتائج للخدمات و1 للشركاء و2 للموجز.
- البناء الكامل يتولى prerender الترويجي ذريًا من طبقة واحدة؛ أُزيلت ترقية المجلدات المتداخلة، وعُزل مجلد خرج اختبار البناء في مجلد النظام المؤقت لتفادي قفل Vite في جذر المشروع.
- نتائج الاختبارات المستهدفة: Backend ‏30/30 ناجحًا (core/API/migration/paid-ad)، Frontend ‏38/38، واختبار بناء/prerender ‏2/2. لا تثبيت تبعيات.
- معاينة متصفح فعلية على `http://localhost:5174/`: API أعاد 10 خدمات و1 شريك و2 موجز؛ صورة الشريكين حُمّلت. عند 1920/1280/768/390/320 كان `documentWidth == clientWidth`، ولم تتجاوز بطاقات الحملات حاوياتها؛ لم تسجل الجولة النظيفة استثناءات أو أخطاء Console أو طلبات/صور فاشلة.
- جُرّب المظهران الفاتح والداكن والشرائح؛ بانر الترويج المدفوع بقي شريحة مستقلة. أدلة الصور المرئية مرفقة في سجل هذه المراجعة؛ لا تمثل اعتماد المالك النهائي.
- التطبيق الأصلي React Native لم يتغير؛ بقاؤه على محتوى قديم موثق ضمن حدود CAM-012.
- الإنتاج/staging غير منفذين وغير متحقق منهما؛ الـCLI لا يسمح بهما. لا تُعد المراجعة البصرية أو موافقة المالك مكتملة، وهما مؤجلتان إلى CAM-013.

## التحقق المنجز

- تم فحص حالة Git والعمل المحلي وحفظه دون تعديل.
- تم إنشاء worktree مستقل من `origin/main`.
- تم فحص فرع Native في detached worktree دون تعديل.
- تم تتبع مسارات الإعلانات المدفوعة من الموديلات إلى APIs والواجهات والتطبيق.
- أعيد حصر 10 بانرات خدمة إدارية وبطاقة شركاء وبطاقتي موجز؛ الترويج المدفوع مستثنى.
- تم فحص صلاحيات الأدمن، audit، uploads، push، notifications، scheduler، المستخدم، الفئات، المدن والمحافظات.
- تم توثيق البنية المقترحة، الترحيل، المراحل، والقبول.
- تم تنفيذ النماذج والخدمات الأساسية للحملات الإدارية.
- تم تشغيل اختبارات schema، lifecycle، revisions، eligibility، وMongoDB معزول.
- تم تنفيذ واجهات الإدارة والعامة، الصلاحيات، التدقيق، الرموز الموقعة، الأحداث، والإيقاف الطارئ.
- تم بناء مركز الحملات، محررها، المعاينة، صفحة التفاصيل، إدارة المساحات، وربط الصلاحيات.

## ما تم التحقق منه

- بيانات الإعلانات المدفوعة موجودة فعليًا في `PurchaseRequest`, `Plan`, `AdCampaignImpression`.
- placement/interstitial ونافذة التفعيل والتدوير والتكرار للمسجلين موجودة.
- الويب والتطبيق يستهلكان placement API.
- التطبيق Native يدعم RTL/dark ويستخدم SecureStore، لكنه لا يدعم Native Push.
- يوجد Web Push وتفضيلات إدارية عامة، لكنه ليس نظام حملة.
- موجودة صلاحيات ومراجعة إدارية، مع عدم وجود permission مستقل للحملات.
- النماذج الجديدة مستقلة تمامًا ولا تستورد أو تشير إلى `PurchaseRequest` أو `Plan` أو `AdCampaignImpression`.
- الفهارس الفريدة والمركبة تطابقت مع المخطط في index plan واختبار replica.
- النشر والاستعادة والنسخ المتزامنة تعمل داخل transactions.
- الإيقاف الطارئ والاستئناف والانتهاء والأرشفة تمنع الانتقالات غير الصالحة.
- الأهلية تحترم النافذة والنسخة والمساحة والمنصة والجمهور والفئة والأولوية.
- لا يستخدم `AdminCampaignDeliveryState` TTL؛ يمنع حذف حالة التكرار أثناء صلاحية الحملة.
- واجهات الإدارة تعمل عبر auth وpermissions مستقلة ومحددة حسب العملية.
- `eligible` لا يسجل مشاهدة ويعيد حقول العرض المطلوبة فقط.
- أحداث الحملات تُعاد مراجعتها وتُمنع تكرارها عبر dedupe.
- الإيقاف العام محفوظ في MongoDB ولا يؤثر في الإعلانات المدفوعة.
- واجهة CAM-003 تستخدم API الفعلية وتعرض حالات تحميل/فراغ/خطأ دون بيانات وهمية.
- المعاينة غير منشورة ولا تسجل أحداثًا؛ رفع الصور ومكتبة الوسائط مؤجلان إلى CAM-004.

## المراحل اللاحقة والحدود

- الاستهداف المتقدم والتكرار والجدولة: CAM-007.
- القياس والتقارير وCTR: CAM-008؛ A/B والتسلسل: CAM-009؛ Push: CAM-010.
- تطبيق React Native غير معدل؛ أي استهلاك للحملات فيه مؤجل إلى CAM-012.
- مراجعة المالك النهائية والبصرية مؤجلة إلى CAM-013؛ هذا التأجيل ليس اعتمادًا للتصميم.
- ترحيل Web نفذ في CAM-006؛ تشغيل بيانات staging/production لم يحدث. الـCLI الحالي محصور في loopback، ويتطلب أي runner نشر مستقبلي مراجعة واعتمادًا منفصلين.

## ما تعذر التحقق منه

- إعدادات الإنتاج وبيانات Mongo الحقيقية.
- مفاتيح VAPID وحالة Native Push في الإنتاج.
- سلوك المستخدمين الحقيقي أو حجم الحركة.
- بيانات مشاهدة حملات تاريخية؛ لا توجد.
- توافق إصدار تطبيق منشور خارج الفرع المطروح.

## المخرجات

- [CAMPAIGNS_SPECIFICATION.md](CAMPAIGNS_SPECIFICATION.md)
- [CAMPAIGNS_EXISTING_SYSTEM_AUDIT.md](CAMPAIGNS_EXISTING_SYSTEM_AUDIT.md)
- [CAMPAIGNS_ARCHITECTURE.md](CAMPAIGNS_ARCHITECTURE.md)
- [CAMPAIGNS_MIGRATION_PLAN.md](CAMPAIGNS_MIGRATION_PLAN.md)
- [CAMPAIGNS_IMPLEMENTATION_ROADMAP.md](CAMPAIGNS_IMPLEMENTATION_ROADMAP.md)
- [CAMPAIGNS_ACCEPTANCE_CRITERIA.md](CAMPAIGNS_ACCEPTANCE_CRITERIA.md)
- [CAMPAIGNS_IMPLEMENTATION_STATUS.md](CAMPAIGNS_IMPLEMENTATION_STATUS.md)
- [CAMPAIGNS_API_CONTRACT.md](CAMPAIGNS_API_CONTRACT.md)

## ملفات CAM-001 وCAM-002 البرمجية

- `backend/src/config/adminCampaigns.js`
- `backend/src/utils/adminCampaignValidation.js`
- `backend/src/models/AdminCampaign.js`
- `backend/src/models/AdminCampaignRevision.js`
- `backend/src/models/AdminCampaignPlacement.js`
- `backend/src/models/AdminCampaignDeliveryState.js`
- `backend/src/models/AdminCampaignEvent.js`
- `backend/src/models/AdminCampaignExperiment.js`
- `backend/src/models/AdminCampaignSequence.js`
- `backend/src/models/AdminCampaignMedia.js`
- `backend/src/services/adminCampaignLifecycle.js`
- `backend/src/services/adminCampaignRevisions.js`
- `backend/src/services/adminCampaignPlacements.js`
- `backend/src/services/adminCampaignEligibility.js`
- `backend/test/adminCampaignCore.test.js`
- `backend/test/adminCampaignCore.integration.test.js`
- `backend/src/models/AdminCampaignEmergencyState.js`
- `backend/src/middleware/adminCampaignPermissions.js`
- `backend/src/services/adminCampaignAdmin.js`
- `backend/src/services/adminCampaignEmergency.js`
- `backend/src/services/adminCampaignTokens.js`
- `backend/src/routes/adminCampaigns.js`
- `backend/src/routes/campaigns.js`
- `backend/test/adminCampaignApi.integration.test.js`
- `frontend/src/pages/AdminCampaigns.jsx`
- `frontend/src/pages/AdminCampaignEditor.jsx`
- `frontend/src/pages/AdminCampaignDetails.jsx`
- `frontend/src/pages/AdminCampaignPlacements.jsx`
- `frontend/src/components/CampaignPreview.jsx`
- `frontend/src/components/AdminCampaignStatus.jsx`
- `frontend/src/lib/adminCampaigns.js`
- `frontend/test/adminCampaigns.test.js`

## اختبارات CAM-001 وCAM-002

- وحدة: 9 ناجح، 0 فاشل.
- MongoDB معزول: 1 ناجح، 0 فاشل.
- API integration معزول: 1 ناجح، 0 فاشل.
- CAM-003 frontend unit: 6 ناجح، 0 فاشل.
- اختبارات الإعلانات المدفوعة المرتبطة: 15 ناجح، 0 فاشل.
- index plan: 9 نماذج حملات إدارية، 28 فهرسًا؛ لا تعارضات في تعريفات الفهارس.
- production build في المراحل السابقة: نجح باستخدام snapshot محلي وقتها؛ ليس دليلًا على نجاح بناء CAM-004-FIX الحالي.
- تحقق بصري: 1440/768/390، light/dark، دون تمرير أفقي؛ الصور محفوظة في session evidence.
- تصحيحات CAM-003-FIX: استغلال كامل لعرض لوحة الإدارة، مرونة الفلاتر والقوائم، مؤشرات الخطوات، مفتاح تلقائي، بطاقات مساحات عربية، وأيقونات أنواع الحملات.
- CAM-004: مكتبة وسائط، قوالب دائمة وأساسية، خريطة مساحات تفاعلية، ومعاينة desktop/tablet/mobile مدمجة.
- CAM-004: اختبارات backend المستهدفة 3/3 واختبارات frontend السابقة 9/9 نجحت.
- تحقق CAM-004-FIX في المتصفح: إنشاء/تعديل المسودة، حفظ قالب مخصص وإنشاء مسودة منه، رفع صور JPG/PNG/WebP ومعاينتها، والانتقال من الخريطة إلى محرر بمساحة محددة.
- تحقق تخطيط المتصفح للمحرر ومكتبة الوسائط والقوالب والخريطة في 1920 و1440 و1280 و1024 و768 و390 و320 بكسل، في الوضعين الفاتح والداكن: 56 تركيبة صفحة/عرض/مظهر، دون تجاوز لعناصر حاوية المحتوى أو عرض المستند أو اقتطاع نصوص المعاينة.
- بعد إصلاح تنقل CAM-004-FIX، أظهر المتصفح رابطًا نشطًا واحدًا فقط في صفحات الخريطة والمحرر والوسائط والقوالب.
- اختبارات `frontend/test/adminCampaigns.test.js`: 13 ناجحًا، 0 فاشل؛ وتشمل regression للمحرر والصور والتنقل وخريطة التطبيق.
- `npm run build` الكامل: 2438 وحدة محولة، اكتمل Vite خلال 28.39 ثانية، ثم prerender 13 صفحة ثابتة وصفحة فئة وصفحة إعلان، وsitemap من 15 رابطًا.
- `npm run build` الكامل: ناجح باستخدام fixture snapshot محلي معزول ومجلد إخراج مؤقت؛ أنتج 13 صفحة ثابتة وصفحة فئة وصفحة إعلان، وsitemap من 15 رابطًا. لم يتصل بالإنتاج.
- فحص Console لم يسجل uncaught page errors أو request failures، لكنه سجل أخطاء API 404 متكررة لوسائط اصطناعية قديمة تشير إلى ملفات مفقودة؛ عُرض فشل الصورة بدل إخفائه، ولم تُحذف السجلات المرتبطة بتاريخ الحملات.
- بعد إعادة تشغيل backend المحلي ثم فتح مكتبة الوسائط وإعادة تحميلها، بقيت 6 ملفات فعلية تعيد 200؛ 3 سجلات اصطناعية قديمة تعيد 404.
- تمت مراجعة ترتيب Home/Category/Search في مصدر الويب، وترتيب Home/Category/Search في مصدر React Native في `Souqak-Native` قراءة فقط؛ التغييرات الموجودة هناك لم تُمس، ولم يُعدل التطبيق أو يربط بالحملات.
- الأدلة البصرية محفوظة في `C:\Users\home\.copilot\session-state\4cd17fa0-b127-4f19-8654-51ef21058f8c\files\cam004-evidence`.
- صور التحقق: `C:\Users\home\.copilot\session-state\4cd17fa0-b127-4f19-8654-51ef21058f8c\files\cam003-evidence`.
- التحقق العملي: تسجيل دخول مدير اصطناعي إلى قاعدة Mongo معزولة، إنشاء حملة، حفظ نسخة، ومعاينة التفاصيل.

لم تتغير ملفات backend أو mobile في CAM-004-FIX؛ اختبارات CAM-001/002 والإعلانات المدفوعة غير متأثرة ولم تُعد تشغيلها.

## ما هو مؤجل أو غير متحقق

- السجلات الاصطناعية الثلاثة ذات الملفات المفقودة باقية في قاعدة المراجعة؛ لم تُحذف لتجنب الإضرار بمراجع تاريخية، ويعرض التطبيق فشل التحميل بوضوح.
- معاينة التطبيق مبنية على ترتيب المصدر، لكن لم يُشغّل تطبيق Native على جهاز/محاكي ولم يُعدل أو يربط.
- اعتماد المالك النهائي والمراجعة اليدوية/البصرية؛ أجّلهما المالك إلى CAM-013.
- تشغيل migration على staging/production؛ الـCLI يرفض عمدًا أي اتصال غير loopback، ولا يوجد ادعاء بأن بيانات الإنتاج رُحّلت.
- ترحيل المحتوى الثابت في التطبيق الأصلي؛ لم يُعدل التطبيق ضمن CAM-006.

## ملفات CAM-004-FIX

- `frontend/src/components/CampaignMediaImage.jsx`
- `frontend/src/components/CampaignMediaPicker.jsx`
- `frontend/src/components/CampaignPreview.jsx`
- `frontend/src/components/CampaignVisualMap.jsx`
- `frontend/src/lib/adminCampaigns.js`
- `frontend/src/pages/AdminCampaignDetails.jsx`
- `frontend/src/pages/AdminCampaignEditor.jsx`
- `frontend/src/pages/AdminCampaignMedia.jsx`
- `frontend/src/pages/AdminCampaignPlacementMap.jsx`
- `frontend/src/pages/AdminCampaignTemplates.jsx`
- `frontend/src/pages/AdminLayout.jsx`
- `frontend/test/adminCampaigns.test.js`
- `docs/campaigns/CAMPAIGNS_IMPLEMENTATION_STATUS.md`
- `docs/campaigns/CAMPAIGNS_ACCEPTANCE_CRITERIA.md`

## CAM-007 — نتائج التنفيذ

- محرك شروط استهداف موثق ويمنع حقولًا ومراجعًا غير موجودة؛ حساب العمر والدور والتوثيق والمتجر والنشاط والمدينة والمحافظة والفئة والمنصة والإصدار ومشاهدة الحملة تعتمد بيانات الخادم.
- آخر ثبات قبل إعادة التحقق: الالتزام المرجعي `f79a31dc63e6fd9f96ca312b0ff4259c7a568bd7`.
- أُصلح فحص الجذر لعدم اعتبار `version` مفتاحًا داخليًا في مجموعة القواعد، وأُصلح حساب بداية أسبوع Monday.
- أُضيفت واجهات التقويم والجماهير وحدود الانتباه إلى محرر الحملة ولوحة الإدارة.
- التكرار والجماهير والحجوزات والنوافذ المنبثقة لها نماذج Mongo وفهارس TTL وحذف ذاتي محدود، والحجوزات تُستخدم لمنع العد المسبق قبل تحقق حدث الظهور.
- تعديل نسخ حملة غير منشورة يمر عبر تحديث Joi بلا defaults؛ هذا يمنع استبدال Frequency أو Schedule بقيم افتراضية عند تعديل Targeting فقط.
- الاختبارات المحلية نجحت: محرك القواعد والجدولة 5/5، واجهات الحملات الامتحانية 18/18، تكامل CAM-007 Mongo replica 1/1، وبناء Vite الكامل نجح.
- لم يجرِ أي فحص بصري نهائي أو اعتماد مالك في هذه المرحلة؛ التصميم البصري والاختبارات اليدوية المؤجلة موثقة إلى CAM-013.
- لم تبدأ CAM-008 ولم يتغير التطبيق Native ولم تتغير الإعلانات المدفوعة أو مساراتها المالية.

## جاهزية الانتقال

تُسلّم CAM-006 بعد اجتياز التحقق البرمجي المحلي فقط. وبقرار المالك، تستمر المراحل دون انتظار اعتماد بصري شامل؛ تبقى المراجعة اليدوية/البصرية مؤجلة إلى CAM-013. هذا التسليم لا يبدأ CAM-007 تلقائيًا ولا يمثل نشرًا أو اعتمادًا إنتاجيًا.

## التحقق من Git

- الفرع: `feature/admin-campaign-manager`.
- الالتزام الأساسي: `b3fe126` بالرسالة `docs(campaigns): complete CAM-000 audit and implementation specification`.
- الالتزام البرمجي: `8070a15` بالرسالة `feat(campaigns): implement CAM-001 database and core engine`.
- الالتزام البرمجي CAM-002: `27bbcc1` بالرسالة `feat(campaigns): implement CAM-002 APIs permissions and security`.
- الالتزام البرمجي CAM-003: `3b65479` بالرسالة `feat(campaigns): implement CAM-003 admin dashboard and campaign editor`.
- تصحيحات CAM-003-FIX: `9739af8` بالرسالة `fix(campaigns): improve CAM-003 admin UI layout and editor`.
- الفرع مرفوع إلى `origin/feature/admin-campaign-manager`.
- نقطة البداية التي تم التحقق منها بعد `git fetch`: `a91959eabcf6a0e0a04d37a9243682dc3544415e`، والفرع المحلي مطابق للفرع البعيد قبل تغييرات CAM-006.
- تشمل تغييرات CAM-006 backend migration وواجهة/خدمات Web واختبارات ووثائق؛ التطبيق الأصلي React Native والإعلانات المدفوعة لم يتغيرا.
- بعد اجتياز التحقق، سُلّم CAM-006 على الفرع المستقل ودُفع إلى `origin`; لا merge إلى `main`.
- لا merge إلى `main`.

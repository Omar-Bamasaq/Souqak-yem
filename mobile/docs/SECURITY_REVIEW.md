# NAT-SEC-001 — مراجعة الأمان والاعتماديات

خط الأساس هو `13544e0505c9746fc9d27e1fc745ae0a214709bd` على `feature/native-android`. أُجري التدقيق باستخدام npm 11.8.0 وNode.js 24.13.1. تمثل الأعداد سجلات الحزم في npm، بما يشمل التنبيه المرحّل إلى حزمة تعتمد على مكوّن متأثر. يفصل جدول الجرد كل تنبيه أصلي عن السجلات المتفرعة منه.

| المشروع | جميع الاعتماديات قبل ← بعد | شجرة الإنتاج قبل ← بعد |
| --- | --- | --- |
| backend | 29 → 4 | 26 → 3 |
| frontend | 45 → 0 | 36 → 0 |
| mobile | 0 → 0 | 0 → 0 |

أصبح عدد التنبيهات الحرجة والعالية صفرًا في الأشجار المدققة. تبقى نتائج الخادم المتوسطة مرتبطة بـ `swagger-jsdoc → glob → minimatch` و`nodemon → minimatch`. يبني Swagger المواصفات عند بدء الخادم من مسارات مصدر يحددها التطبيق، ويعرض مستندًا جاهزًا عبر `/api-docs`. تستخدم nodemon شجرة التطوير. يصبح أثر مطابقة الملفات أكثر أهمية إذا أمكن إدخال أنماط glob أو أسماء أدلة غير موثوقة إلى هذه الأدوات. يتطلب تبديل السلسلة القديمة ترقية رئيسية لمكوّنات المسح، أو إصدارًا من المستهلك يعتمد على النسخة المصححة. يحتفظ التقرير بهذه التنبيهات في التدقيق.

## التصحيحات

- انتقل Mongoose من 8.23.0 إلى 9.13.5 وبرنامج MongoDB من 6.20.0 إلى 7.9.1 عبر الاعتمادية الأصلية. يصلح Mongoose تجاوز `sanitizeFilter` في `countDocuments` في خط 8 ابتداء من 8.24.3، لكن أحدث خط 8 المختبر يعتمد MongoDB 6.20.x. يحتاج تنبيه مشغل SRV الحرج إلى 7.8.0، وتحتاج نتيجة المشغّل الأخرى إلى 7.9.0. يتطلب تنبيه SRV أن يستعمل التطبيق اكتشاف DNS عبر `mongodb+srv` وأن تتأثر استجابة DNS. يتأثر التطبيق من تنبيه Mongoose عند الاعتماد على `sanitizeFilter` مع مرشحات تعداد من إدخال غير موثوق. [Mongoose](https://github.com/advisories/GHSA-pcrw-h46h-c93h) · [MongoDB](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c) · [توافق الخادم](https://mongoosejs.com/docs/compatibility.html)
- تحوّلت وسائط Mongoose المخصصة إلى دوال متزامنة أو Promise وفق عقد Mongoose 9. اختُبرت وسائط حماية سجل التدقيق والحذف الناعم وحقول slug، وإبطال الجلسات بإصدار المصادقة. يتطلب Mongoose 9 إصدار Node.js ‏20.19.0 أو أحدث. [دليل الترقية](https://mongoosejs.com/docs/migrating_to_9.html)
- حدّثنا Multer ‏2.1.1 → 2.5.0، وSharp ‏0.33.5 → 0.35.6، وNodemailer ‏8.0.2 → 10.6.7 لمعالجة المخاطر في استقبال الملفات ومعالجة الصور والبريد. يحافظ مسار المزاد على HTTP 413 للصور المتجاوزة للحد. يعالج معالج الصور الملف المرفوع من الذاكرة بعد حد الرفع لتجنب احتفاظ برنامج الصور بمقبض الملف أثناء الحذف على Windows.
- حدّثنا Joi ‏17.13.3 → 17.13.9، وZod ‏4.4.3 → 4.6.7، وcompression ‏1.8.1 → 1.8.2، وmorgan ‏1.10.1 → 1.12.1، وnanoid ‏5.1.12 → 5.1.16. ثبّتنا qs ‏6.17.2 لفرع Express، وراجعنا تحديثات الشجرة الفرعية لـ Socket.IO مع بقاء إصدار الحزمة الأساسية 4.8.3. أزلنا استيراد useragent الذي لم يكن يُستخدم، واستبدلنا express-request-id بوظيفة Node مع قبول معرفات ارتباط محدودة الصيغة.
- حدّثنا Axios ‏1.13.5 → 1.22.0، وReact Router DOM ‏6.30.3 → 7.18.7، وVite ‏5.4.21 → 7.3.8، وPostCSS ‏8.5.6 → 8.5.35. أزلنا service-worker-loader غير المستخدم وشجرته المرتبطة بـ Webpack 4. يظل توليد ملفات PWA من مسار Vite القائم. تستخدم خطوة البناء نشرًا ذريًا واحدًا للمجلد النهائي مع إعادة محاولة عمليات إعادة التسمية المحجوزة مؤقتًا على Windows.

## مصادقة Native

تحققنا من عزل سياقات الرموز، وصلاحيات Bearer، وCSRF للويب، وتفرد التسجيل، والاستعادة بإجابة عامة، والاستهلاك الأحادي، وإبطال الجلسات وحدود حذف الحساب. عند استهلاك رمز البريد ثم تعثر تأكيد كتابة كلمة المرور، يبقى الرمز مستهلكًا. تشير الاستجابة إلى تجربة الدخول بالكلمة الجديدة عند عدم اليقين أو طلب رمز جديد، وتوفر الشاشة هذا الإجراء مباشرةً. يحاكي اختبار الانحدار عطل الكتابة ويتأكد من أن إعادة إرسال الرمز لا تصل إلى كتابة كلمة المرور مرة أخرى. لا يحتوي الرد أو سجل الخطأ على الرمز أو كلمة المرور. تغطي اختبارات الجوال فشل SecureStore وعلامة منع الاستعادة، والاستجابات المتأخرة، وحد إبطال الجلسات المؤجل.

يُراجع سجل Mongoose الحرج باسم CVE-2026-125120، وسجل برنامج MongoDB الحرج باسم CVE-2026-126837. يظهر سجل برنامج التشغيل مستقلًا، كما ينتقل أثره إلى سجل Mongoose في شجرة npm.

## متطلبات النشر المستقبلية

- تحقّق في بيئة تماثل الإنتاج من إصدار Node.js ومشغل MongoDB والإصدار الفعلي للخادم وميزات المعاملات. شغّل فهارس التحقق المعتمدة بخطة مراجعة قبل أي تطبيق. لم نشغّل أي فحص على قاعدة الإنتاج.
- يحتاج التسجيل إلى فهارس الهواتف والبريد الفريدة وفهرس الاسم الفريد مع collation بقوة 2. افحص البيانات الموجودة مسبقًا لاكتشاف تكرار الاسم أو الرقم بعد التطبيع قبل إنشاء الفهارس. يحتاج التوثيق إلى فهرس الطلب النشط الفريد وإلى مجموعة نسخ أو عنقود يدعم المعاملات. تحقّق أيضًا من فهرس انتهاء رموز البريد وفهارس هوية الجلسات وتدويرها. يعمل المشغّل المحلي على MongoDB 8.2 مع فهارس اصطناعية. [معاملات MongoDB](https://www.mongodb.com/docs/manual/core/transactions/)
- افصل الإعدادات والأسرار والبريد بين الاختبار والإنتاج. راجع استخدام DSN عبر SRV، وصلاحيات قاعدة البيانات، وHTTPS وإعدادات الوكيل، وفعالية CSRF وتحديد المعدل بعد النشر.

## توصية منفصلة للموقع المنشور

تخضع ترقية الموقع المنشور لاختبار مرحلي مستقل قبل النشر، مع إعادة بناء الحزم الثابتة وتحقق التنقل وPWA والطلبات على المتصفحات المدعومة وخطة رجوع لنسخة البناء السابقة. لا يغيّر الالتزام على فرع Native حالة الاعتماديات المنشورة.

## الاختبارات الفعلية

| الاختبار | النتيجة |
| --- | --- |
| مجموعة الخادم الكاملة | 739 نجح و0 فشل. تخطى المشغّل ملف تصدير الإنتاج الغائب عمدًا، وتخطى اختبار التسوية قبل إضافة دعم عنوان MongoDB التجريبي الصريح. |
| التسوية المالية على MongoDB 8.2.5 | نجحت المجموعة وحالاتها الست بعد تشغيلها منفصلة. شملت تأكيد الدفع المتزامن، والتراجع الذري للدفعة عند فشل سجل الشحن، وتحرير رصيد المحفظة، والنزاعات، والتحرير التلقائي. |
| المزادات والإحالات ومتاجر المالك وتوثيق الهاتف | نجحت في المجموعة الكاملة، بما فيها اختبارات MongoDB ومعاملات المزايدة وتسويات الإحالات. |
| الويب وPWA | نجحت 368 حالة Node. نجح بناء Vite والتصيير المسبق من لقطة اصطناعية. |
| Expo | نجحت 22 حالة وTypeScript وفحص الاعتماديات وExpo Doctor ‏20/20. |
| Native Authentication وAccount Lifecycle | نجحت مجموعتا التكامل، ست حالات محسوبة لكل مجموعة، عبر Express وMongoDB المحليين. |
| Galaxy M31 | نجح التسجيل والدخول وإصدار رمز توثيق من الإدارة الاصطناعية وتوثيق الهاتف وتغيير كلمة المرور وإعادة الدخول، باستخدام Development Build محلي عبر USB. لقطات `nat-sec-001-*.png` محفوظة في `mobile/.expo/security/`. |

شُغّل اختبار المتصفح الإنتاجي محليًا باستخدام Microsoft Edge وخادم API اصطناعي. نجحت 8 حالات، وتعثر 6 سيناريوهات إضافة إلى اختبار المجموعة الذي يجمع نتائجها. تتعلق السيناريوهات بعرض منتج المتجر، وشارة الأسرة المنتجة، والوصف المطوّل والمختصر، وانتظار جلب السلة، ونص قالب الأثاث. نجح اختبار بقاء حركة API على loopback. أعادت نسخة الالتزام المعتمد، باعتمادياتها الأصلية ومشغّل الاختبار نفسه، إنتاج السيناريوهات الستة ذاتها والنتيجة الإجمالية نفسها. تُسجّل هذه الحالات كقيود موروثة في تحقق المتصفح قبل اعتماد نشر الويب.

## جرد تنبيهات npm قبل التحديث وبعده

يُقرأ حد الإصلاح مع نطاق الفرع المعني في التنبيه الرسمي. يحدد عمود المسار إصدار الحزمة المثبّت ومثالًا على سلسلة وصولها من المشروع.

### backend — قبل

إجمالي سجلات npm هو 29، منها 26 في شجرة الإنتاج.

| الحزمة والنطاق | التنبيه أو المصدر | الخطورة | الإصدار المثبّت والمسار | النطاق المتأثر وحد الإصلاح | سياق سوقك |
| --- | --- | --- | --- | --- | --- |
| body-parser / إنتاج | مستقل [GHSA-v422-hmwv-36x6](https://github.com/advisories/GHSA-v422-hmwv-36x6) | low | express → body-parser @ 1.20.4 | <1.20.6؛ 1.20.6 | خادم، تحليل الطلبات |
| body-parser / إنتاج | مستقل [GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828) | high | express → body-parser @ 1.20.4 | <1.20.9؛ 1.20.9 | خادم، تحليل الطلبات |
| brace-expansion / إنتاج | مستقل [GHSA-f886-m6hf-6m8v](https://github.com/advisories/GHSA-f886-m6hf-6m8v) | moderate | nodemon → minimatch → brace-expansion @ 5.0.3<br>swagger-jsdoc → glob → minimatch → brace-expansion @ 1.1.14 | >=4.0.0 <5.0.5؛ 5.0.5 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-jxxr-4gwj-5jf2](https://github.com/advisories/GHSA-jxxr-4gwj-5jf2) | moderate | nodemon → minimatch → brace-expansion @ 5.0.3<br>swagger-jsdoc → glob → minimatch → brace-expansion @ 1.1.14 | >=5.0.0 <5.0.6؛ 5.0.6 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-3jxr-9vmj-r5cp](https://github.com/advisories/GHSA-3jxr-9vmj-r5cp) | high | nodemon → minimatch → brace-expansion @ 5.0.3<br>swagger-jsdoc → glob → minimatch → brace-expansion @ 1.1.14 | <1.1.16؛ 1.1.16 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-3jxr-9vmj-r5cp](https://github.com/advisories/GHSA-3jxr-9vmj-r5cp) | high | nodemon → minimatch → brace-expansion @ 5.0.3<br>swagger-jsdoc → glob → minimatch → brace-expansion @ 1.1.14 | >=3.0.0 <5.0.7؛ 5.0.7 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-mh99-v99m-4gvg](https://github.com/advisories/GHSA-mh99-v99m-4gvg) | high | nodemon → minimatch → brace-expansion @ 5.0.3<br>swagger-jsdoc → glob → minimatch → brace-expansion @ 1.1.14 | <1.1.17؛ 1.1.17 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-mh99-v99m-4gvg](https://github.com/advisories/GHSA-mh99-v99m-4gvg) | high | nodemon → minimatch → brace-expansion @ 5.0.3<br>swagger-jsdoc → glob → minimatch → brace-expansion @ 1.1.14 | >=4.0.0 <5.0.8؛ 5.0.8 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-rgw5-rvv9-x895](https://github.com/advisories/GHSA-rgw5-rvv9-x895) | high | nodemon → minimatch → brace-expansion @ 5.0.3<br>swagger-jsdoc → glob → minimatch → brace-expansion @ 1.1.14 | >=4.0.0 <5.0.9؛ 5.0.9 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-rgw5-rvv9-x895](https://github.com/advisories/GHSA-rgw5-rvv9-x895) | high | nodemon → minimatch → brace-expansion @ 5.0.3<br>swagger-jsdoc → glob → minimatch → brace-expansion @ 1.1.14 | <1.1.18؛ 1.1.18 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-q2hr-2g5m-vwhr](https://github.com/advisories/GHSA-q2hr-2g5m-vwhr) | moderate | nodemon → minimatch → brace-expansion @ 5.0.3<br>swagger-jsdoc → glob → minimatch → brace-expansion @ 1.1.14 | <1.1.21؛ 1.1.21 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-q2hr-2g5m-vwhr](https://github.com/advisories/GHSA-q2hr-2g5m-vwhr) | moderate | nodemon → minimatch → brace-expansion @ 5.0.3<br>swagger-jsdoc → glob → minimatch → brace-expansion @ 1.1.14 | >=4.0.0 <5.0.12؛ 5.0.12 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-qhr7-859c-m2p7](https://github.com/advisories/GHSA-qhr7-859c-m2p7) | high | nodemon → minimatch → brace-expansion @ 5.0.3<br>swagger-jsdoc → glob → minimatch → brace-expansion @ 1.1.14 | <1.1.20؛ 1.1.20 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-qhr7-859c-m2p7](https://github.com/advisories/GHSA-qhr7-859c-m2p7) | high | nodemon → minimatch → brace-expansion @ 5.0.3<br>swagger-jsdoc → glob → minimatch → brace-expansion @ 1.1.14 | >=4.0.0 <5.0.11؛ 5.0.11 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-6j4f-fj2g-mc7p](https://github.com/advisories/GHSA-6j4f-fj2g-mc7p) | high | nodemon → minimatch → brace-expansion @ 5.0.3<br>swagger-jsdoc → glob → minimatch → brace-expansion @ 1.1.14 | <1.1.19؛ 1.1.19 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-6j4f-fj2g-mc7p](https://github.com/advisories/GHSA-6j4f-fj2g-mc7p) | high | nodemon → minimatch → brace-expansion @ 5.0.3<br>swagger-jsdoc → glob → minimatch → brace-expansion @ 1.1.14 | >=4.0.0 <5.0.10؛ 5.0.10 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| compression / إنتاج | مستقل [GHSA-vc2v-76pw-4v95](https://github.com/advisories/GHSA-vc2v-76pw-4v95) | high | compression @ 1.8.1 | <1.8.2؛ 1.8.2 | خادم، ضغط الاستجابات |
| engine.io / إنتاج | مستقل [GHSA-r635-g3xr-vw7x](https://github.com/advisories/GHSA-r635-g3xr-vw7x) | high | socket.io → engine.io @ 6.6.5 | >=4.1.0 <6.6.7؛ 6.6.7 | خادم، نقل Socket.IO |
| engine.io / إنتاج | مستقل [GHSA-gr94-w7qr-f4j3](https://github.com/advisories/GHSA-gr94-w7qr-f4j3) | high | socket.io → engine.io @ 6.6.5 | >=6.5.0 <6.6.7؛ 6.6.7 | خادم، نقل Socket.IO |
| engine.io / إنتاج | مستقل [GHSA-2gc4-cqfq-p2gv](https://github.com/advisories/GHSA-2gc4-cqfq-p2gv) | high | socket.io → engine.io @ 6.6.5 | >=6.6.0 <6.6.10؛ 6.6.10 | خادم، نقل Socket.IO |
| engine.io / إنتاج | مستقل [GHSA-v775-f652-7rv6](https://github.com/advisories/GHSA-v775-f652-7rv6) | high | socket.io → engine.io @ 6.6.5 | <6.6.12؛ 6.6.12 | خادم، نقل Socket.IO |
| engine.io / إنتاج | مستقل [GHSA-c8pq-854x-25q2](https://github.com/advisories/GHSA-c8pq-854x-25q2) | high | socket.io → engine.io @ 6.6.5 | <6.6.13؛ 6.6.13 | خادم، نقل Socket.IO |
| engine.io / إنتاج | متفرع من ws | high | socket.io → engine.io @ 6.6.5 | يُراجع التنبيه الأصلي لـ ws | يرث أثر ws |
| express-request-id / إنتاج | متفرع من uuid | moderate | express-request-id @ 3.0.0 | يُراجع التنبيه الأصلي لـ uuid | يرث أثر uuid |
| glob / إنتاج | مستقل [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) | moderate | swagger-jsdoc → glob @ 7.1.6 | <=14.0.5؛ swagger-jsdoc@1.2.1 | قراءة ملفات البناء أو توثيق Swagger |
| ip-address / إنتاج | مستقل [GHSA-mwp4-54f8-5fhr](https://github.com/advisories/GHSA-mwp4-54f8-5fhr) | high | express-rate-limit → ip-address @ 10.2.0 | <=10.3.0؛ > 10.3.0 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| ip-address / إنتاج | مستقل [GHSA-4xrf-jv44-h6hh](https://github.com/advisories/GHSA-4xrf-jv44-h6hh) | moderate | express-rate-limit → ip-address @ 10.2.0 | >=10.1.1 <=10.2.1؛ > 10.2.1 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| ip-address / إنتاج | مستقل [GHSA-22jq-vg5j-6vgg](https://github.com/advisories/GHSA-22jq-vg5j-6vgg) | moderate | express-rate-limit → ip-address @ 10.2.0 | >=10.1.1 <=10.2.0؛ > 10.2.0 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| ip-address / إنتاج | مستقل [GHSA-rpw4-54j3-4h4q](https://github.com/advisories/GHSA-rpw4-54j3-4h4q) | moderate | express-rate-limit → ip-address @ 10.2.0 | <=10.5.0؛ > 10.5.0 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| ip-address / إنتاج | مستقل [GHSA-2vr4-cq9g-pvrc](https://github.com/advisories/GHSA-2vr4-cq9g-pvrc) | moderate | express-rate-limit → ip-address @ 10.2.0 | >=10.2.0 <=10.5.0؛ > 10.5.0 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| ip-address / إنتاج | مستقل [GHSA-j6r3-76f7-8jcv](https://github.com/advisories/GHSA-j6r3-76f7-8jcv) | moderate | express-rate-limit → ip-address @ 10.2.0 | <=10.7.0؛ > 10.7.0 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| ip-address / إنتاج | مستقل [GHSA-h3mg-xc3c-68pw](https://github.com/advisories/GHSA-h3mg-xc3c-68pw) | moderate | express-rate-limit → ip-address @ 10.2.0 | <=10.7.0؛ > 10.7.0 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| ip-address / إنتاج | مستقل [GHSA-rxp7-6hxx-x8q5](https://github.com/advisories/GHSA-rxp7-6hxx-x8q5) | moderate | express-rate-limit → ip-address @ 10.2.0 | <=10.7.3؛ > 10.7.3 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| joi / إنتاج | مستقل [GHSA-q7cg-457f-vx79](https://github.com/advisories/GHSA-q7cg-457f-vx79) | moderate | joi @ 17.13.3 | <17.13.4؛ 17.13.4 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| joi / إنتاج | مستقل [GHSA-6w3j-5fw6-r9vr](https://github.com/advisories/GHSA-6w3j-5fw6-r9vr) | low | joi @ 17.13.3 | >=17.2.0 <17.13.6؛ 17.13.6 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| joi / إنتاج | مستقل [GHSA-gg4h-3hg2-grpc](https://github.com/advisories/GHSA-gg4h-3hg2-grpc) | low | joi @ 17.13.3 | >=16.0.0 <17.13.5؛ 17.13.5 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| joi / إنتاج | مستقل [GHSA-wr44-6hxh-3jwq](https://github.com/advisories/GHSA-wr44-6hxh-3jwq) | moderate | joi @ 17.13.3 | <17.13.8؛ 17.13.8 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| joi / إنتاج | مستقل [GHSA-6h2x-m376-mqjq](https://github.com/advisories/GHSA-6h2x-m376-mqjq) | high | joi @ 17.13.3 | >=17.2.0 <17.13.7؛ 17.13.7 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| joi / إنتاج | مستقل [GHSA-4528-x5fx-h6hg](https://github.com/advisories/GHSA-4528-x5fx-h6hg) | high | joi @ 17.13.3 | >=17.1.1 <17.13.9؛ 17.13.9 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| js-yaml / إنتاج | مستقل [GHSA-h67p-54hq-rp68](https://github.com/advisories/GHSA-h67p-54hq-rp68) | moderate | swagger-jsdoc → swagger-parser → @apidevtools/swagger-parser → @apidevtools/json-schema-ref-parser → js-yaml @ 4.1.1 | >=4.0.0 <=4.1.1؛ > 4.1.1 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| js-yaml / إنتاج | مستقل [GHSA-52cp-r559-cp3m](https://github.com/advisories/GHSA-52cp-r559-cp3m) | high | swagger-jsdoc → swagger-parser → @apidevtools/swagger-parser → @apidevtools/json-schema-ref-parser → js-yaml @ 4.1.1 | >=4.0.0 <4.3.0؛ 4.3.0 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| js-yaml / إنتاج | مستقل [GHSA-5p4m-2wfm-xmqj](https://github.com/advisories/GHSA-5p4m-2wfm-xmqj) | high | swagger-jsdoc → swagger-parser → @apidevtools/swagger-parser → @apidevtools/json-schema-ref-parser → js-yaml @ 4.1.1 | >=4.0.0 <4.3.1؛ 4.3.1 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| js-yaml / إنتاج | مستقل [GHSA-2883-xcg3-v3hh](https://github.com/advisories/GHSA-2883-xcg3-v3hh) | high | swagger-jsdoc → swagger-parser → @apidevtools/swagger-parser → @apidevtools/json-schema-ref-parser → js-yaml @ 4.1.1 | >=4.0.0 <4.3.2؛ 4.3.2 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| minimatch / تطوير | مستقل [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | moderate | nodemon → minimatch @ 10.2.4 | >=7.0.0 <11.0.1؛ 11.0.1 | مطابقة ملفات البناء أو أدوات التطوير |
| minimatch / تطوير | مستقل [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | moderate | nodemon → minimatch @ 10.2.4 | >=7.4.0 <=11.0.7؛ > 11.0.7 | مطابقة ملفات البناء أو أدوات التطوير |
| mongodb / إنتاج | مستقل [GHSA-qmhq-mh7j-xr7c](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c) | critical | mongoose → mongodb @ 6.20.0 | >=3.3.3 <7.8.0؛ 7.8.0 | خادم، اتصال قاعدة البيانات وعمليات المشغل |
| mongodb / إنتاج | مستقل [GHSA-77w5-j825-v4qm](https://github.com/advisories/GHSA-77w5-j825-v4qm) | high | mongoose → mongodb @ 6.20.0 | >=6.11.0 <6.22.0؛ 6.22.0 | خادم، اتصال قاعدة البيانات وعمليات المشغل |
| mongodb / إنتاج | مستقل [GHSA-c5cf-gf4q-92vj](https://github.com/advisories/GHSA-c5cf-gf4q-92vj) | moderate | mongoose → mongodb @ 6.20.0 | >=6.7.0 <7.9.0؛ 7.9.0 | خادم، اتصال قاعدة البيانات وعمليات المشغل |
| mongoose / إنتاج | مستقل [GHSA-664h-wqgq-64gw](https://github.com/advisories/GHSA-664h-wqgq-64gw) | moderate | mongoose @ 8.23.0 | >=8.0.0 <8.24.1؛ 8.24.1 | خادم، بناء الاستعلامات والتحقق من المدخلات |
| mongoose / إنتاج | مستقل [GHSA-gg4r-jv3p-qx3c](https://github.com/advisories/GHSA-gg4r-jv3p-qx3c) | high | mongoose @ 8.23.0 | >=8.0.0 <8.24.7؛ 8.24.7 | خادم، بناء الاستعلامات والتحقق من المدخلات |
| mongoose / إنتاج | مستقل [GHSA-pcrw-h46h-c93h](https://github.com/advisories/GHSA-pcrw-h46h-c93h) | critical | mongoose @ 8.23.0 | >=8.0.0 <8.24.3؛ 8.24.3 | خادم، بناء الاستعلامات والتحقق من المدخلات |
| mongoose / إنتاج | مستقل [GHSA-wr5m-5jph-8m96](https://github.com/advisories/GHSA-wr5m-5jph-8m96) | moderate | mongoose @ 8.23.0 | >=8.0.0 <8.24.7؛ 8.24.7 | خادم، بناء الاستعلامات والتحقق من المدخلات |
| mongoose / إنتاج | مستقل [GHSA-8332-j7wj-wjw4](https://github.com/advisories/GHSA-8332-j7wj-wjw4) | high | mongoose @ 8.23.0 | >=8.0.0 <8.24.7؛ 8.24.7 | خادم، بناء الاستعلامات والتحقق من المدخلات |
| mongoose / إنتاج | مستقل [GHSA-6972-9mcm-vhwj](https://github.com/advisories/GHSA-6972-9mcm-vhwj) | moderate | mongoose @ 8.23.0 | >=8.0.0 <8.24.7؛ 8.24.7 | خادم، بناء الاستعلامات والتحقق من المدخلات |
| mongoose / إنتاج | مستقل [GHSA-25v4-hrwm-qj9f](https://github.com/advisories/GHSA-25v4-hrwm-qj9f) | moderate | mongoose @ 8.23.0 | >=8.0.0 <8.24.10؛ 8.24.10 | خادم، بناء الاستعلامات والتحقق من المدخلات |
| mongoose / إنتاج | مستقل [GHSA-xfcm-rmv3-crmq](https://github.com/advisories/GHSA-xfcm-rmv3-crmq) | high | mongoose @ 8.23.0 | >=8.5.0 <8.24.10؛ 8.24.10 | خادم، بناء الاستعلامات والتحقق من المدخلات |
| mongoose / إنتاج | مستقل [GHSA-5554-xpxf-j3jr](https://github.com/advisories/GHSA-5554-xpxf-j3jr) | moderate | mongoose @ 8.23.0 | >=8.0.0-rc0 <8.24.10؛ 8.24.10 | خادم، بناء الاستعلامات والتحقق من المدخلات |
| mongoose / إنتاج | متفرع من mongodb | critical | mongoose @ 8.23.0 | يُراجع التنبيه الأصلي لـ mongodb | يرث أثر mongodb |
| morgan / إنتاج | مستقل [GHSA-4vj7-5mj6-jm8m](https://github.com/advisories/GHSA-4vj7-5mj6-jm8m) | moderate | morgan @ 1.10.1 | >=1.2.0 <=1.10.1؛ > 1.10.1 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| morgan / إنتاج | مستقل [GHSA-jxfw-x594-9x9m](https://github.com/advisories/GHSA-jxfw-x594-9x9m) | moderate | morgan @ 1.10.1 | <1.12.0؛ 1.12.0 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| morgan / إنتاج | مستقل [GHSA-9f6g-j8ch-79g4](https://github.com/advisories/GHSA-9f6g-j8ch-79g4) | moderate | morgan @ 1.10.1 | <1.12.1؛ 1.12.1 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| multer / إنتاج | مستقل [GHSA-72gw-mp4g-v24j](https://github.com/advisories/GHSA-72gw-mp4g-v24j) | high | multer @ 2.1.1 | >=1.0.0 <2.2.0؛ multer@2.5.0 | خادم، استقبال المرفقات |
| multer / إنتاج | مستقل [GHSA-3p4h-7m6x-2hcm](https://github.com/advisories/GHSA-3p4h-7m6x-2hcm) | moderate | multer @ 2.1.1 | >=2.0.0-alpha.1 <2.2.0؛ multer@2.5.0 | خادم، استقبال المرفقات |
| multer / إنتاج | مستقل [GHSA-wc9g-mqfw-jrwm](https://github.com/advisories/GHSA-wc9g-mqfw-jrwm) | high | multer @ 2.1.1 | <2.3.0؛ multer@2.5.0 | خادم، استقبال المرفقات |
| multer / إنتاج | مستقل [GHSA-qvfw-j98x-7q72](https://github.com/advisories/GHSA-qvfw-j98x-7q72) | low | multer @ 2.1.1 | <2.3.0؛ multer@2.5.0 | خادم، استقبال المرفقات |
| multer / إنتاج | مستقل [GHSA-535w-7cp7-47q4](https://github.com/advisories/GHSA-535w-7cp7-47q4) | high | multer @ 2.1.1 | <2.3.0؛ multer@2.5.0 | خادم، استقبال المرفقات |
| multer / إنتاج | مستقل [GHSA-q7qp-rjg7-q26m](https://github.com/advisories/GHSA-q7qp-rjg7-q26m) | high | multer @ 2.1.1 | >=2.0.0 <2.5.0؛ multer@2.5.0 | خادم، استقبال المرفقات |
| nanoid / إنتاج | مستقل [GHSA-28wg-ghj8-5hjv](https://github.com/advisories/GHSA-28wg-ghj8-5hjv) | high | nanoid @ 5.1.12 | >=4.0.0 <5.1.16؛ 5.1.16 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| nodemailer / إنتاج | مستقل [GHSA-c7w3-x93f-qmm8](https://github.com/advisories/GHSA-c7w3-x93f-qmm8) | low | nodemailer @ 8.0.2 | <8.0.4؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-vvjj-xcjg-gr5g](https://github.com/advisories/GHSA-vvjj-xcjg-gr5g) | moderate | nodemailer @ 8.0.2 | <=8.0.4؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-268h-hp4c-crq3](https://github.com/advisories/GHSA-268h-hp4c-crq3) | moderate | nodemailer @ 8.0.2 | <=8.0.8؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-wqvq-jvpq-h66f](https://github.com/advisories/GHSA-wqvq-jvpq-h66f) | moderate | nodemailer @ 8.0.2 | <=8.0.8؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-p6gq-j5cr-w38f](https://github.com/advisories/GHSA-p6gq-j5cr-w38f) | high | nodemailer @ 8.0.2 | <=9.0.0؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-8m3c-c648-2xjj](https://github.com/advisories/GHSA-8m3c-c648-2xjj) | moderate | nodemailer @ 8.0.2 | <=9.1.0؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-wmmp-3585-3rmp](https://github.com/advisories/GHSA-wmmp-3585-3rmp) | moderate | nodemailer @ 8.0.2 | <9.1.0؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-2x7j-588g-ccc2](https://github.com/advisories/GHSA-2x7j-588g-ccc2) | high | nodemailer @ 8.0.2 | <9.1.0؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-cc9r-2j5m-2m83](https://github.com/advisories/GHSA-cc9r-2j5m-2m83) | moderate | nodemailer @ 8.0.2 | >=6.9.16 <9.1.0؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-6vj9-mwq6-2f5v](https://github.com/advisories/GHSA-6vj9-mwq6-2f5v) | moderate | nodemailer @ 8.0.2 | >=5.0.0 <10.0.2؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-8vvx-rff5-p5rq](https://github.com/advisories/GHSA-8vvx-rff5-p5rq) | moderate | nodemailer @ 8.0.2 | <10.0.2؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-v53p-9fqp-m79j](https://github.com/advisories/GHSA-v53p-9fqp-m79j) | high | nodemailer @ 8.0.2 | <=10.0.5؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-r7g4-qg5f-qqm2](https://github.com/advisories/GHSA-r7g4-qg5f-qqm2) | high | nodemailer @ 8.0.2 | <=8.0.7؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-39m8-27wv-hr27](https://github.com/advisories/GHSA-39m8-27wv-hr27) | moderate | nodemailer @ 8.0.2 | >=3.0.0 <=10.0.9؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-8c8m-p3m8-cjg8](https://github.com/advisories/GHSA-8c8m-p3m8-cjg8) | moderate | nodemailer @ 8.0.2 | >=3.0.0 <10.1.4؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-m943-m63m-w62w](https://github.com/advisories/GHSA-m943-m63m-w62w) | moderate | nodemailer @ 8.0.2 | >=3.0.0 <10.1.4؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-85x2-q946-cp5h](https://github.com/advisories/GHSA-85x2-q946-cp5h) | moderate | nodemailer @ 8.0.2 | >=3.0.0 <10.1.4؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-4ffr-jq9g-5ffx](https://github.com/advisories/GHSA-4ffr-jq9g-5ffx) | moderate | nodemailer @ 8.0.2 | >=3.0.0 <=10.0.12؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-g73g-hqqh-jr95](https://github.com/advisories/GHSA-g73g-hqqh-jr95) | moderate | nodemailer @ 8.0.2 | >=3.0.0 <=10.0.12؛ nodemailer@10.6.7 | خادم، البريد |
| nodemailer / إنتاج | مستقل [GHSA-4g23-2xm8-66gc](https://github.com/advisories/GHSA-4g23-2xm8-66gc) | moderate | nodemailer @ 8.0.2 | >=3.0.0 <=10.0.9؛ nodemailer@10.6.7 | خادم، البريد |
| nodemon / تطوير | متفرع من minimatch | moderate | nodemon @ 3.1.14 | يُراجع التنبيه الأصلي لـ minimatch | يرث أثر minimatch |
| path-to-regexp / إنتاج | مستقل [GHSA-37ch-88jc-xwx2](https://github.com/advisories/GHSA-37ch-88jc-xwx2) | high | express → path-to-regexp @ 0.1.12 | <0.1.13؛ 0.1.13 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| picomatch / تطوير | مستقل [GHSA-3v7f-55p6-f55p](https://github.com/advisories/GHSA-3v7f-55p6-f55p) | moderate | nodemon → chokidar → anymatch → picomatch @ 2.3.1 | <2.3.2؛ 2.3.2 | أداة تطوير أو بناء |
| picomatch / تطوير | مستقل [GHSA-c2c7-rcm5-vvqj](https://github.com/advisories/GHSA-c2c7-rcm5-vvqj) | high | nodemon → chokidar → anymatch → picomatch @ 2.3.1 | <2.3.2؛ 2.3.2 | أداة تطوير أو بناء |
| qs / إنتاج | مستقل [GHSA-q8mj-m7cp-5q26](https://github.com/advisories/GHSA-q8mj-m7cp-5q26) | moderate | express → qs @ 6.14.2 | >=6.11.1 <=6.15.1؛ > 6.15.1 | تحليل أو ترميز معاملات الطلب حسب المستهلك |
| qs / إنتاج | مستقل [GHSA-x5fp-wj9c-mxmx](https://github.com/advisories/GHSA-x5fp-wj9c-mxmx) | moderate | express → qs @ 6.14.2 | >=6.14.2 <=6.15.3؛ > 6.15.3 | تحليل أو ترميز معاملات الطلب حسب المستهلك |
| qs / إنتاج | مستقل [GHSA-4mjr-xmp4-gh2g](https://github.com/advisories/GHSA-4mjr-xmp4-gh2g) | moderate | express → qs @ 6.14.2 | >=2.2.5 <6.16.0؛ 6.16.0 | تحليل أو ترميز معاملات الطلب حسب المستهلك |
| qs / إنتاج | مستقل [GHSA-6pq8-jhm2-2vcw](https://github.com/advisories/GHSA-6pq8-jhm2-2vcw) | moderate | express → qs @ 6.14.2 | >=6.7.0 <=6.16.0؛ > 6.16.0 | تحليل أو ترميز معاملات الطلب حسب المستهلك |
| sharp / إنتاج | مستقل [GHSA-f88m-g3jw-g9cj](https://github.com/advisories/GHSA-f88m-g3jw-g9cj) | high | sharp @ 0.33.5 | <0.35.0؛ sharp@0.35.6 | خادم، الصور المرفوعة |
| sharp / إنتاج | مستقل [GHSA-rgj7-g3m4-5g8c](https://github.com/advisories/GHSA-rgj7-g3m4-5g8c) | high | sharp @ 0.33.5 | <0.35.4؛ sharp@0.35.6 | خادم، الصور المرفوعة |
| sharp / إنتاج | مستقل [GHSA-wq5f-xc86-pv6w](https://github.com/advisories/GHSA-wq5f-xc86-pv6w) | high | sharp @ 0.33.5 | <0.35.5؛ sharp@0.35.6 | خادم، الصور المرفوعة |
| socket.io-adapter / إنتاج | متفرع من ws | moderate | socket.io → socket.io-adapter @ 2.5.6 | يُراجع التنبيه الأصلي لـ ws | يرث أثر ws |
| socket.io-parser / إنتاج | مستقل [GHSA-677m-j7p3-52f9](https://github.com/advisories/GHSA-677m-j7p3-52f9) | high | socket.io → socket.io-parser @ 4.2.5 | >=4.0.0 <4.2.6؛ 4.2.6 | تفكيك رسائل Socket.IO |
| socket.io-parser / إنتاج | مستقل [GHSA-2m8v-j782-fhvr](https://github.com/advisories/GHSA-2m8v-j782-fhvr) | high | socket.io → socket.io-parser @ 4.2.5 | >=4.0.0 <4.2.7؛ 4.2.7 | تفكيك رسائل Socket.IO |
| swagger-jsdoc / إنتاج | متفرع من glob | moderate | swagger-jsdoc @ 6.2.8 | يُراجع التنبيه الأصلي لـ glob | يرث أثر glob |
| tmp / إنتاج | مستقل [GHSA-52f5-9888-hmc6](https://github.com/advisories/GHSA-52f5-9888-hmc6) | low | useragent → tmp @ 0.0.33 | <=0.2.3؛ > 0.2.3 | فرع من محلل وكيل المستخدم غير المستخدم |
| tmp / إنتاج | مستقل [GHSA-ph9p-34f9-6g65](https://github.com/advisories/GHSA-ph9p-34f9-6g65) | high | useragent → tmp @ 0.0.33 | <0.2.6؛ 0.2.6 | فرع من محلل وكيل المستخدم غير المستخدم |
| useragent / إنتاج | مستقل [GHSA-mgfv-m47x-4wqp](https://github.com/advisories/GHSA-mgfv-m47x-4wqp) | moderate | useragent @ 2.3.0 | <=2.3.0؛ > 2.3.0 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| useragent / إنتاج | متفرع من tmp | moderate | useragent @ 2.3.0 | يُراجع التنبيه الأصلي لـ tmp | يرث أثر tmp |
| uuid / إنتاج | مستقل [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq) | moderate | express-request-id → uuid @ 9.0.1 | <11.1.1؛ express-request-id@1.1.0 | معرّفات الطلب في الشجرة السابقة |
| ws / إنتاج | مستقل [GHSA-58qx-3vcg-4xpx](https://github.com/advisories/GHSA-58qx-3vcg-4xpx) | moderate | socket.io → engine.io → ws @ 8.18.3 | >=8.0.0 <8.20.1؛ 8.20.1 | نقل WebSocket |
| ws / إنتاج | مستقل [GHSA-96hv-2xvq-fx4p](https://github.com/advisories/GHSA-96hv-2xvq-fx4p) | high | socket.io → engine.io → ws @ 8.18.3 | >=8.0.0 <8.21.0؛ 8.21.0 | نقل WebSocket |
| ws / إنتاج | مستقل [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) | high | socket.io → engine.io → ws @ 8.18.3 | >=8.0.0 <8.23.0؛ 8.23.0 | نقل WebSocket |
| zod / إنتاج | مستقل [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) | high | zod @ 4.4.3 | <4.6.6؛ 4.6.6 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |

### backend — بعد

إجمالي سجلات npm هو 4، منها 3 في شجرة الإنتاج.

| الحزمة والنطاق | التنبيه أو المصدر | الخطورة | الإصدار المثبّت والمسار | النطاق المتأثر وحد الإصلاح | سياق سوقك |
| --- | --- | --- | --- | --- | --- |
| glob / إنتاج | مستقل [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) | moderate | swagger-jsdoc → glob @ 11.1.0 | >=9.0.0 <13.0.7؛ 13.0.7 | قراءة ملفات البناء أو توثيق Swagger |
| glob / إنتاج | مستقل [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) | moderate | swagger-jsdoc → glob @ 11.1.0 | <=14.0.5؛ > 14.0.5 | قراءة ملفات البناء أو توثيق Swagger |
| glob / إنتاج | متفرع من minimatch | moderate | swagger-jsdoc → glob @ 11.1.0 | يُراجع التنبيه الأصلي لـ minimatch | يرث أثر minimatch |
| minimatch / إنتاج | مستقل [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | moderate | swagger-jsdoc → glob → minimatch @ 10.2.6 | >=7.0.0 <11.0.1؛ 11.0.1 | مطابقة ملفات البناء أو أدوات التطوير |
| minimatch / إنتاج | مستقل [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | moderate | swagger-jsdoc → glob → minimatch @ 10.2.6 | >=7.4.0 <=11.0.7؛ > 11.0.7 | مطابقة ملفات البناء أو أدوات التطوير |
| nodemon / تطوير | متفرع من minimatch | moderate | nodemon @ 3.1.14 | يُراجع التنبيه الأصلي لـ minimatch | يرث أثر minimatch |
| swagger-jsdoc / إنتاج | متفرع من glob | moderate | swagger-jsdoc @ 6.3.0 | يُراجع التنبيه الأصلي لـ glob | يرث أثر glob |

### frontend — قبل

إجمالي سجلات npm هو 45، منها 36 في شجرة الإنتاج.

| الحزمة والنطاق | التنبيه أو المصدر | الخطورة | الإصدار المثبّت والمسار | النطاق المتأثر وحد الإصلاح | سياق سوقك |
| --- | --- | --- | --- | --- | --- |
| @babel/core / تطوير | مستقل [GHSA-4x5r-pxfx-6jf8](https://github.com/advisories/GHSA-4x5r-pxfx-6jf8) | low | @vitejs/plugin-react → @babel/core @ 7.29.0 | <=7.29.0؛ > 7.29.0 | أداة تطوير أو بناء |
| @remix-run/router / إنتاج | مستقل [GHSA-2j2x-hqr9-3h42](https://github.com/advisories/GHSA-2j2x-hqr9-3h42) | moderate | react-router-dom → @remix-run/router @ 1.23.2 | >=1.3.0 <1.23.3؛ 1.23.3 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| anymatch / إنتاج | متفرع من micromatch | moderate | service-worker-loader → webpack → watchpack → watchpack-chokidar2 → chokidar → anymatch @ 2.0.0 | يُراجع التنبيه الأصلي لـ micromatch | يرث أثر micromatch |
| axios / إنتاج | مستقل [GHSA-3p68-rc4w-qgx5](https://github.com/advisories/GHSA-3p68-rc4w-qgx5) | moderate | axios @ 1.13.5 | >=1.0.0 <1.15.0؛ 1.15.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-w9j2-pvgh-6h63](https://github.com/advisories/GHSA-w9j2-pvgh-6h63) | moderate | axios @ 1.13.5 | >=1.0.0 <1.15.1؛ 1.15.1 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-pmwg-cvhr-8vh7](https://github.com/advisories/GHSA-pmwg-cvhr-8vh7) | high | axios @ 1.13.5 | >=1.0.0 <1.15.1؛ 1.15.1 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-3w6x-2g7m-8v23](https://github.com/advisories/GHSA-3w6x-2g7m-8v23) | moderate | axios @ 1.13.5 | >=1.0.0 <1.15.2؛ 1.15.2 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-xhjh-pmcv-23jw](https://github.com/advisories/GHSA-xhjh-pmcv-23jw) | low | axios @ 1.13.5 | >=1.0.0 <1.15.1؛ 1.15.1 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-445q-vr5w-6q77](https://github.com/advisories/GHSA-445q-vr5w-6q77) | moderate | axios @ 1.13.5 | >=1.0.0 <1.15.1؛ 1.15.1 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-m7pr-hjqh-92cm](https://github.com/advisories/GHSA-m7pr-hjqh-92cm) | moderate | axios @ 1.13.5 | >=1.0.0 <1.15.1؛ 1.15.1 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-5c9x-8gcm-mpgx](https://github.com/advisories/GHSA-5c9x-8gcm-mpgx) | moderate | axios @ 1.13.5 | >=1.0.0 <1.15.1؛ 1.15.1 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-vf2m-468p-8v99](https://github.com/advisories/GHSA-vf2m-468p-8v99) | moderate | axios @ 1.13.5 | >=1.0.0 <1.15.1؛ 1.15.1 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-pf86-5x62-jrwf](https://github.com/advisories/GHSA-pf86-5x62-jrwf) | high | axios @ 1.13.5 | >=1.0.0 <1.15.1؛ 1.15.1 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-6chq-wfr3-2hj9](https://github.com/advisories/GHSA-6chq-wfr3-2hj9) | high | axios @ 1.13.5 | >=1.0.0 <1.15.1؛ 1.15.1 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-xx6v-rp6x-q39c](https://github.com/advisories/GHSA-xx6v-rp6x-q39c) | moderate | axios @ 1.13.5 | >=1.0.0 <1.15.1؛ 1.15.1 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-q8qp-cvcw-x6jj](https://github.com/advisories/GHSA-q8qp-cvcw-x6jj) | high | axios @ 1.13.5 | >=1.0.0 <1.15.2؛ 1.15.2 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-fvcv-3m26-pcqx](https://github.com/advisories/GHSA-fvcv-3m26-pcqx) | moderate | axios @ 1.13.5 | >=1.0.0 <1.15.0؛ 1.15.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-62hf-57xw-28j9](https://github.com/advisories/GHSA-62hf-57xw-28j9) | moderate | axios @ 1.13.5 | >=1.0.0 <1.15.1؛ 1.15.1 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-hfxv-24rg-xrqf](https://github.com/advisories/GHSA-hfxv-24rg-xrqf) | high | axios @ 1.13.5 | >=1.0.0 <1.16.0؛ 1.16.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-777c-7fjr-54vf](https://github.com/advisories/GHSA-777c-7fjr-54vf) | high | axios @ 1.13.5 | >=1.7.0 <1.16.0؛ 1.16.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-p92q-9vqr-4j8v](https://github.com/advisories/GHSA-p92q-9vqr-4j8v) | high | axios @ 1.13.5 | >=1.0.0 <1.16.0؛ 1.16.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-j5f8-grm9-p9fc](https://github.com/advisories/GHSA-j5f8-grm9-p9fc) | high | axios @ 1.13.5 | >=1.0.0 <1.16.0؛ 1.16.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-3g43-6gmg-66jw](https://github.com/advisories/GHSA-3g43-6gmg-66jw) | high | axios @ 1.13.5 | >=1.0.0 <1.15.2؛ 1.15.2 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-35jp-ww65-95wh](https://github.com/advisories/GHSA-35jp-ww65-95wh) | high | axios @ 1.13.5 | >=1.0.0 <1.16.0؛ 1.16.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-898c-q2cr-xwhg](https://github.com/advisories/GHSA-898c-q2cr-xwhg) | moderate | axios @ 1.13.5 | >=1.0.0 <1.16.0؛ 1.16.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-mmx7-hfxf-jppx](https://github.com/advisories/GHSA-mmx7-hfxf-jppx) | moderate | axios @ 1.13.5 | >=1.0.0 <1.18.0؛ 1.18.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-pmv8-rq9r-6j72](https://github.com/advisories/GHSA-pmv8-rq9r-6j72) | moderate | axios @ 1.13.5 | >=1.0.0 <1.18.0؛ 1.18.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-mwf2-3pr3-8698](https://github.com/advisories/GHSA-mwf2-3pr3-8698) | moderate | axios @ 1.13.5 | >=1.13.0 <1.18.0؛ 1.18.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-7q8q-rj6j-mhjq](https://github.com/advisories/GHSA-7q8q-rj6j-mhjq) | moderate | axios @ 1.13.5 | >=1.0.0 <1.18.0؛ 1.18.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-jqh4-m9w3-8hp9](https://github.com/advisories/GHSA-jqh4-m9w3-8hp9) | moderate | axios @ 1.13.5 | >=1.7.0 <1.18.0؛ 1.18.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-42h9-826w-cgv3](https://github.com/advisories/GHSA-42h9-826w-cgv3) | moderate | axios @ 1.13.5 | >=1.0.0 <1.18.0؛ 1.18.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-vh66-26gq-q6x8](https://github.com/advisories/GHSA-vh66-26gq-q6x8) | moderate | axios @ 1.13.5 | >=1.7.0 <1.20.0؛ 1.20.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-9fr6-4gfg-395g](https://github.com/advisories/GHSA-9fr6-4gfg-395g) | moderate | axios @ 1.13.5 | >=1.0.0 <1.20.0؛ 1.20.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-3pq3-5fj3-cg6v](https://github.com/advisories/GHSA-3pq3-5fj3-cg6v) | high | axios @ 1.13.5 | >=1.13.0 <1.20.0؛ 1.20.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-542g-h47m-68v8](https://github.com/advisories/GHSA-542g-h47m-68v8) | high | axios @ 1.13.5 | >=1.13.0 <1.20.0؛ 1.20.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-j8rh-479h-cp32](https://github.com/advisories/GHSA-j8rh-479h-cp32) | moderate | axios @ 1.13.5 | >=1.0.0 <1.20.0؛ 1.20.0 | متصفح، طلبات API |
| axios / إنتاج | مستقل [GHSA-4hqw-qxg8-jxx2](https://github.com/advisories/GHSA-4hqw-qxg8-jxx2) | moderate | axios @ 1.13.5 | >=1.12.0 <1.20.0؛ 1.20.0 | متصفح، طلبات API |
| baseline-browser-mapping / تطوير | مستقل [GHSA-w5vr-8v7q-w6rv](https://github.com/advisories/GHSA-w5vr-8v7q-w6rv) | moderate | autoprefixer → browserslist → baseline-browser-mapping @ 2.10.0 | >=2.0.0 <2.11.0؛ 2.11.0 | أداة تطوير أو بناء |
| brace-expansion / إنتاج | مستقل [GHSA-3jxr-9vmj-r5cp](https://github.com/advisories/GHSA-3jxr-9vmj-r5cp) | high | service-worker-loader → webpack → terser-webpack-plugin → cacache → glob → minimatch → brace-expansion @ 1.1.13 | <1.1.16؛ 1.1.16 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-mh99-v99m-4gvg](https://github.com/advisories/GHSA-mh99-v99m-4gvg) | high | service-worker-loader → webpack → terser-webpack-plugin → cacache → glob → minimatch → brace-expansion @ 1.1.13 | <1.1.17؛ 1.1.17 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-rgw5-rvv9-x895](https://github.com/advisories/GHSA-rgw5-rvv9-x895) | high | service-worker-loader → webpack → terser-webpack-plugin → cacache → glob → minimatch → brace-expansion @ 1.1.13 | <1.1.18؛ 1.1.18 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-q2hr-2g5m-vwhr](https://github.com/advisories/GHSA-q2hr-2g5m-vwhr) | moderate | service-worker-loader → webpack → terser-webpack-plugin → cacache → glob → minimatch → brace-expansion @ 1.1.13 | <1.1.21؛ 1.1.21 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-qhr7-859c-m2p7](https://github.com/advisories/GHSA-qhr7-859c-m2p7) | high | service-worker-loader → webpack → terser-webpack-plugin → cacache → glob → minimatch → brace-expansion @ 1.1.13 | <1.1.20؛ 1.1.20 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| brace-expansion / إنتاج | مستقل [GHSA-6j4f-fj2g-mc7p](https://github.com/advisories/GHSA-6j4f-fj2g-mc7p) | high | service-worker-loader → webpack → terser-webpack-plugin → cacache → glob → minimatch → brace-expansion @ 1.1.13 | <1.1.19؛ 1.1.19 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| braces / إنتاج | مستقل [GHSA-grv7-fg5c-xmjg](https://github.com/advisories/GHSA-grv7-fg5c-xmjg) | high | service-worker-loader → webpack → watchpack → watchpack-chokidar2 → chokidar → braces @ 2.3.2<br>service-worker-loader → webpack → micromatch → braces @ 2.3.2 | <3.0.3؛ 3.0.3 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| browserify-sign / إنتاج | متفرع من elliptic | low | service-worker-loader → webpack → node-libs-browser → crypto-browserify → browserify-sign @ 4.2.5 | يُراجع التنبيه الأصلي لـ elliptic | يرث أثر elliptic |
| browserslist / تطوير | مستقل [GHSA-c83g-rgw3-j3cx](https://github.com/advisories/GHSA-c83g-rgw3-j3cx) | high | autoprefixer → browserslist @ 4.28.1 | <=4.28.6؛ > 4.28.6 | أداة تطوير أو بناء |
| browserslist / تطوير | مستقل [GHSA-73wf-gq98-2v4g](https://github.com/advisories/GHSA-73wf-gq98-2v4g) | high | autoprefixer → browserslist @ 4.28.1 | <=4.28.6؛ > 4.28.6 | أداة تطوير أو بناء |
| cacache / إنتاج | متفرع من glob | moderate | service-worker-loader → webpack → terser-webpack-plugin → cacache @ 12.0.4 | يُراجع التنبيه الأصلي لـ glob | يرث أثر glob |
| cacache / إنتاج | متفرع من move-concurrently | moderate | service-worker-loader → webpack → terser-webpack-plugin → cacache @ 12.0.4 | يُراجع التنبيه الأصلي لـ move-concurrently | يرث أثر move-concurrently |
| cacache / إنتاج | متفرع من rimraf | moderate | service-worker-loader → webpack → terser-webpack-plugin → cacache @ 12.0.4 | يُراجع التنبيه الأصلي لـ rimraf | يرث أثر rimraf |
| chokidar / إنتاج | متفرع من anymatch | high | service-worker-loader → webpack → watchpack → watchpack-chokidar2 → chokidar @ 2.1.8 | يُراجع التنبيه الأصلي لـ anymatch | يرث أثر anymatch |
| chokidar / إنتاج | متفرع من braces | high | service-worker-loader → webpack → watchpack → watchpack-chokidar2 → chokidar @ 2.1.8 | يُراجع التنبيه الأصلي لـ braces | يرث أثر braces |
| chokidar / إنتاج | متفرع من readdirp | high | service-worker-loader → webpack → watchpack → watchpack-chokidar2 → chokidar @ 2.1.8 | يُراجع التنبيه الأصلي لـ readdirp | يرث أثر readdirp |
| copy-concurrently / إنتاج | متفرع من rimraf | moderate | service-worker-loader → webpack → terser-webpack-plugin → cacache → move-concurrently → copy-concurrently @ 1.0.5 | يُراجع التنبيه الأصلي لـ rimraf | يرث أثر rimraf |
| create-ecdh / إنتاج | متفرع من elliptic | low | service-worker-loader → webpack → node-libs-browser → crypto-browserify → create-ecdh @ 4.0.4 | يُراجع التنبيه الأصلي لـ elliptic | يرث أثر elliptic |
| crypto-browserify / إنتاج | متفرع من browserify-sign | low | service-worker-loader → webpack → node-libs-browser → crypto-browserify @ 3.12.1 | يُراجع التنبيه الأصلي لـ browserify-sign | يرث أثر browserify-sign |
| crypto-browserify / إنتاج | متفرع من create-ecdh | low | service-worker-loader → webpack → node-libs-browser → crypto-browserify @ 3.12.1 | يُراجع التنبيه الأصلي لـ create-ecdh | يرث أثر create-ecdh |
| decode-uri-component / إنتاج | مستقل [GHSA-vcc3-ghjq-m6fr](https://github.com/advisories/GHSA-vcc3-ghjq-m6fr) | moderate | service-worker-loader → webpack → micromatch → snapdragon → source-map-resolve → decode-uri-component @ 0.2.2 | <=0.4.2؛ > 0.4.2 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| decode-uri-component / إنتاج | مستقل [GHSA-qr28-fpjm-wq7f](https://github.com/advisories/GHSA-qr28-fpjm-wq7f) | high | service-worker-loader → webpack → micromatch → snapdragon → source-map-resolve → decode-uri-component @ 0.2.2 | <=0.5.0؛ > 0.5.0 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| elliptic / إنتاج | مستقل [GHSA-848j-6mx2-7j84](https://github.com/advisories/GHSA-848j-6mx2-7j84) | low | service-worker-loader → webpack → node-libs-browser → crypto-browserify → browserify-sign → elliptic @ 6.6.1 | <=6.6.1؛ > 6.6.1 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| engine.io-client / إنتاج | متفرع من ws | moderate | socket.io-client → engine.io-client @ 6.6.4 | يُراجع التنبيه الأصلي لـ ws | يرث أثر ws |
| esbuild / تطوير | مستقل [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99) | moderate | vite → esbuild @ 0.21.5 | <=0.24.2؛ vite@8.4.3 | بناء وخادم تطوير |
| follow-redirects / إنتاج | مستقل [GHSA-r4q5-vmmm-2653](https://github.com/advisories/GHSA-r4q5-vmmm-2653) | moderate | axios → follow-redirects @ 1.15.11 | <=1.15.11؛ > 1.15.11 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| form-data / إنتاج | مستقل [GHSA-hmw2-7cc7-3qxx](https://github.com/advisories/GHSA-hmw2-7cc7-3qxx) | high | axios → form-data @ 4.0.5 | >=4.0.0 <4.0.6؛ 4.0.6 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| glob / إنتاج | مستقل [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) | moderate | service-worker-loader → webpack → terser-webpack-plugin → cacache → glob @ 7.2.3 | <=14.0.5؛ > 14.0.5 | قراءة ملفات البناء أو توثيق Swagger |
| micromatch / إنتاج | مستقل [GHSA-952p-6rrq-rcjv](https://github.com/advisories/GHSA-952p-6rrq-rcjv) | moderate | service-worker-loader → webpack → watchpack → watchpack-chokidar2 → chokidar → anymatch → micromatch @ 3.1.10<br>service-worker-loader → webpack → micromatch @ 3.1.10 | <4.0.8؛ 4.0.8 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| micromatch / إنتاج | متفرع من braces | high | service-worker-loader → webpack → watchpack → watchpack-chokidar2 → chokidar → anymatch → micromatch @ 3.1.10<br>service-worker-loader → webpack → micromatch @ 3.1.10 | يُراجع التنبيه الأصلي لـ braces | يرث أثر braces |
| move-concurrently / إنتاج | متفرع من copy-concurrently | moderate | service-worker-loader → webpack → terser-webpack-plugin → cacache → move-concurrently @ 1.0.1 | يُراجع التنبيه الأصلي لـ copy-concurrently | يرث أثر copy-concurrently |
| move-concurrently / إنتاج | متفرع من rimraf | moderate | service-worker-loader → webpack → terser-webpack-plugin → cacache → move-concurrently @ 1.0.1 | يُراجع التنبيه الأصلي لـ rimraf | يرث أثر rimraf |
| nanoid / تطوير | مستقل [GHSA-28wg-ghj8-5hjv](https://github.com/advisories/GHSA-28wg-ghj8-5hjv) | high | postcss → nanoid @ 3.3.11 | <3.3.16؛ 3.3.16 | أداة تطوير أو بناء |
| nanoid / تطوير | مستقل [GHSA-2v37-7h3g-55p8](https://github.com/advisories/GHSA-2v37-7h3g-55p8) | high | postcss → nanoid @ 3.3.11 | <3.3.18؛ 3.3.18 | أداة تطوير أو بناء |
| nanoid / تطوير | مستقل [GHSA-xwg4-73v4-xw9w](https://github.com/advisories/GHSA-xwg4-73v4-xw9w) | high | postcss → nanoid @ 3.3.11 | <3.3.12؛ 3.3.12 | أداة تطوير أو بناء |
| node-libs-browser / إنتاج | متفرع من crypto-browserify | low | service-worker-loader → webpack → node-libs-browser @ 2.2.1 | يُراجع التنبيه الأصلي لـ crypto-browserify | يرث أثر crypto-browserify |
| pbkdf2 / إنتاج | مستقل [GHSA-477h-4r7f-fvrx](https://github.com/advisories/GHSA-477h-4r7f-fvrx) | moderate | service-worker-loader → webpack → node-libs-browser → crypto-browserify → pbkdf2 @ 3.1.5 | <=3.1.6؛ > 3.1.6 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| picomatch / إنتاج | مستقل [GHSA-3v7f-55p6-f55p](https://github.com/advisories/GHSA-3v7f-55p6-f55p) | moderate | service-worker-loader → webpack → watchpack → chokidar → anymatch → picomatch @ 2.3.1<br>tailwindcss → sucrase → tinyglobby → picomatch @ 4.0.3 | <2.3.2؛ 2.3.2 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| picomatch / إنتاج | مستقل [GHSA-3v7f-55p6-f55p](https://github.com/advisories/GHSA-3v7f-55p6-f55p) | moderate | service-worker-loader → webpack → watchpack → chokidar → anymatch → picomatch @ 2.3.1<br>tailwindcss → sucrase → tinyglobby → picomatch @ 4.0.3 | >=4.0.0 <4.0.4؛ 4.0.4 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| picomatch / إنتاج | مستقل [GHSA-c2c7-rcm5-vvqj](https://github.com/advisories/GHSA-c2c7-rcm5-vvqj) | high | service-worker-loader → webpack → watchpack → chokidar → anymatch → picomatch @ 2.3.1<br>tailwindcss → sucrase → tinyglobby → picomatch @ 4.0.3 | <2.3.2؛ 2.3.2 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| picomatch / إنتاج | مستقل [GHSA-c2c7-rcm5-vvqj](https://github.com/advisories/GHSA-c2c7-rcm5-vvqj) | high | service-worker-loader → webpack → watchpack → chokidar → anymatch → picomatch @ 2.3.1<br>tailwindcss → sucrase → tinyglobby → picomatch @ 4.0.3 | >=4.0.0 <4.0.4؛ 4.0.4 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| postcss / تطوير | مستقل [GHSA-qx2v-qp2m-jg93](https://github.com/advisories/GHSA-qx2v-qp2m-jg93) | moderate | postcss @ 8.5.6 | <8.5.10؛ 8.5.10 | بناء CSS |
| postcss / تطوير | مستقل [GHSA-6g55-p6wh-862q](https://github.com/advisories/GHSA-6g55-p6wh-862q) | high | postcss @ 8.5.6 | <=8.5.11؛ > 8.5.11 | بناء CSS |
| postcss / تطوير | مستقل [GHSA-fxqj-rqcc-2cmp](https://github.com/advisories/GHSA-fxqj-rqcc-2cmp) | moderate | postcss @ 8.5.6 | <=8.5.22؛ > 8.5.22 | بناء CSS |
| postcss / تطوير | مستقل [GHSA-r28c-9q8g-f849](https://github.com/advisories/GHSA-r28c-9q8g-f849) | high | postcss @ 8.5.6 | <=8.5.17؛ > 8.5.17 | بناء CSS |
| postcss-selector-parser / تطوير | مستقل [GHSA-w9m9-85wc-3x92](https://github.com/advisories/GHSA-w9m9-85wc-3x92) | low | tailwindcss → postcss-selector-parser @ 6.1.2 | >=6.1.0 <6.1.3؛ 6.1.3 | أداة تطوير أو بناء |
| postcss-selector-parser / تطوير | مستقل [GHSA-rj75-hqrm-r3gf](https://github.com/advisories/GHSA-rj75-hqrm-r3gf) | moderate | tailwindcss → postcss-selector-parser @ 6.1.2 | <6.1.5؛ 6.1.5 | أداة تطوير أو بناء |
| qs / إنتاج | مستقل [GHSA-q8mj-m7cp-5q26](https://github.com/advisories/GHSA-q8mj-m7cp-5q26) | moderate | service-worker-loader → webpack → node-libs-browser → url → qs @ 6.15.0 | >=6.11.1 <=6.15.1؛ > 6.15.1 | تحليل أو ترميز معاملات الطلب حسب المستهلك |
| qs / إنتاج | مستقل [GHSA-x5fp-wj9c-mxmx](https://github.com/advisories/GHSA-x5fp-wj9c-mxmx) | moderate | service-worker-loader → webpack → node-libs-browser → url → qs @ 6.15.0 | >=6.14.2 <=6.15.3؛ > 6.15.3 | تحليل أو ترميز معاملات الطلب حسب المستهلك |
| qs / إنتاج | مستقل [GHSA-4mjr-xmp4-gh2g](https://github.com/advisories/GHSA-4mjr-xmp4-gh2g) | moderate | service-worker-loader → webpack → node-libs-browser → url → qs @ 6.15.0 | >=2.2.5 <6.16.0؛ 6.16.0 | تحليل أو ترميز معاملات الطلب حسب المستهلك |
| qs / إنتاج | مستقل [GHSA-6pq8-jhm2-2vcw](https://github.com/advisories/GHSA-6pq8-jhm2-2vcw) | moderate | service-worker-loader → webpack → node-libs-browser → url → qs @ 6.15.0 | >=6.7.0 <=6.16.0؛ > 6.16.0 | تحليل أو ترميز معاملات الطلب حسب المستهلك |
| react-router / إنتاج | متفرع من @remix-run/router | high | react-router-dom → react-router @ 6.30.3 | يُراجع التنبيه الأصلي لـ @remix-run/router | يرث أثر @remix-run/router |
| react-router / إنتاج | مستقل [GHSA-wrjc-x8rr-h8h6](https://github.com/advisories/GHSA-wrjc-x8rr-h8h6) | moderate | react-router-dom → react-router @ 6.30.3 | >=6.0.0 <7.18.0؛ 7.18.0 | متصفح، التنقل ومطابقة المسارات |
| react-router / إنتاج | مستقل [GHSA-337j-9hxr-rhxg](https://github.com/advisories/GHSA-337j-9hxr-rhxg) | moderate | react-router-dom → react-router @ 6.30.3 | >=6.4.0 <7.18.0؛ 7.18.0 | متصفح، التنقل ومطابقة المسارات |
| react-router / إنتاج | مستقل [GHSA-2j2x-hqr9-3h42](https://github.com/advisories/GHSA-2j2x-hqr9-3h42) | moderate | react-router-dom → react-router @ 6.30.3 | >=6.7.0 <6.30.4؛ 6.30.4 | متصفح، التنقل ومطابقة المسارات |
| react-router / إنتاج | مستقل [GHSA-7m2v-44vx-v55w](https://github.com/advisories/GHSA-7m2v-44vx-v55w) | moderate | react-router-dom → react-router @ 6.30.3 | >=6.4.0 <7.18.3؛ 7.18.3 | متصفح، التنقل ومطابقة المسارات |
| react-router / إنتاج | مستقل [GHSA-x8j4-g9rr-8j87](https://github.com/advisories/GHSA-x8j4-g9rr-8j87) | high | react-router-dom → react-router @ 6.30.3 | >=6.0.0 <7.18.3؛ 7.18.3 | متصفح، التنقل ومطابقة المسارات |
| react-router-dom / إنتاج | متفرع من @remix-run/router | moderate | react-router-dom @ 6.30.3 | يُراجع التنبيه الأصلي لـ @remix-run/router | يرث أثر @remix-run/router |
| react-router-dom / إنتاج | مستقل [GHSA-jjmj-jmhj-qwj2](https://github.com/advisories/GHSA-jjmj-jmhj-qwj2) | moderate | react-router-dom @ 6.30.3 | >=6.30.2 <=6.30.5؛ > 6.30.5 | متصفح، التنقل وتصيير المسارات |
| react-router-dom / إنتاج | متفرع من react-router | moderate | react-router-dom @ 6.30.3 | يُراجع التنبيه الأصلي لـ react-router | يرث أثر react-router |
| readdirp / إنتاج | متفرع من micromatch | moderate | service-worker-loader → webpack → watchpack → watchpack-chokidar2 → chokidar → readdirp @ 2.2.1 | يُراجع التنبيه الأصلي لـ micromatch | يرث أثر micromatch |
| rimraf / إنتاج | متفرع من glob | moderate | service-worker-loader → webpack → terser-webpack-plugin → cacache → rimraf @ 2.7.1 | يُراجع التنبيه الأصلي لـ glob | يرث أثر glob |
| serialize-javascript / إنتاج | مستقل [GHSA-5c6j-r48x-rmvq](https://github.com/advisories/GHSA-5c6j-r48x-rmvq) | high | service-worker-loader → webpack → terser-webpack-plugin → serialize-javascript @ 4.0.0 | <=7.0.2؛ > 7.0.2 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| serialize-javascript / إنتاج | مستقل [GHSA-m5mm-p8h7-m29v](https://github.com/advisories/GHSA-m5mm-p8h7-m29v) | low | service-worker-loader → webpack → terser-webpack-plugin → serialize-javascript @ 4.0.0 | <7.1.3؛ 7.1.3 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| socket.io-parser / إنتاج | مستقل [GHSA-677m-j7p3-52f9](https://github.com/advisories/GHSA-677m-j7p3-52f9) | high | socket.io-client → socket.io-parser @ 4.2.5 | >=4.0.0 <4.2.6؛ 4.2.6 | تفكيك رسائل Socket.IO |
| socket.io-parser / إنتاج | مستقل [GHSA-2m8v-j782-fhvr](https://github.com/advisories/GHSA-2m8v-j782-fhvr) | high | socket.io-client → socket.io-parser @ 4.2.5 | >=4.0.0 <4.2.7؛ 4.2.7 | تفكيك رسائل Socket.IO |
| source-map-js / تطوير | مستقل [GHSA-68fv-2mgg-jv7q](https://github.com/advisories/GHSA-68fv-2mgg-jv7q) | high | postcss → source-map-js @ 1.2.1 | >=1.0.0 <1.2.2؛ 1.2.2 | أداة تطوير أو بناء |
| source-map-resolve / إنتاج | متفرع من decode-uri-component | high | service-worker-loader → webpack → micromatch → snapdragon → source-map-resolve @ 0.5.3 | يُراجع التنبيه الأصلي لـ decode-uri-component | يرث أثر decode-uri-component |
| terser / إنتاج | مستقل [GHSA-6jpm-p5cq-9q44](https://github.com/advisories/GHSA-6jpm-p5cq-9q44) | moderate | service-worker-loader → webpack → terser-webpack-plugin → terser @ 4.8.1 | <4.8.2؛ 4.8.2 | تبعيات المشروع؛ الوصول يتوقف على مسار الاستخدام المذكور |
| terser-webpack-plugin / إنتاج | متفرع من cacache | high | service-worker-loader → webpack → terser-webpack-plugin @ 1.4.6 | يُراجع التنبيه الأصلي لـ cacache | يرث أثر cacache |
| terser-webpack-plugin / إنتاج | متفرع من serialize-javascript | high | service-worker-loader → webpack → terser-webpack-plugin @ 1.4.6 | يُراجع التنبيه الأصلي لـ serialize-javascript | يرث أثر serialize-javascript |
| terser-webpack-plugin / إنتاج | متفرع من webpack | high | service-worker-loader → webpack → terser-webpack-plugin @ 1.4.6 | يُراجع التنبيه الأصلي لـ webpack | يرث أثر webpack |
| vite / تطوير | مستقل [GHSA-4w7w-66w2-5vf9](https://github.com/advisories/GHSA-4w7w-66w2-5vf9) | moderate | vite @ 5.4.21 | <=6.4.1؛ vite@8.4.3 | بناء وخادم تطوير |
| vite / تطوير | مستقل [GHSA-v6wh-96g9-6wx3](https://github.com/advisories/GHSA-v6wh-96g9-6wx3) | moderate | vite @ 5.4.21 | <=6.4.2؛ vite@8.4.3 | بناء وخادم تطوير |
| vite / تطوير | مستقل [GHSA-698v-4r3x-3vcv](https://github.com/advisories/GHSA-698v-4r3x-3vcv) | moderate | vite @ 5.4.21 | <=6.4.3؛ vite@8.4.3 | بناء وخادم تطوير |
| vite / تطوير | مستقل [GHSA-r825-w8mm-5pxw](https://github.com/advisories/GHSA-r825-w8mm-5pxw) | moderate | vite @ 5.4.21 | <=6.4.3؛ vite@8.4.3 | بناء وخادم تطوير |
| vite / تطوير | مستقل [GHSA-587h-7wmj-h5pm](https://github.com/advisories/GHSA-587h-7wmj-h5pm) | high | vite @ 5.4.21 | <=6.4.3؛ vite@8.4.3 | بناء وخادم تطوير |
| vite / تطوير | مستقل [GHSA-9jrq-w75r-8gcw](https://github.com/advisories/GHSA-9jrq-w75r-8gcw) | low | vite @ 5.4.21 | <=6.4.3؛ vite@8.4.3 | بناء وخادم تطوير |
| vite / تطوير | مستقل [GHSA-rq7h-c2jc-7f22](https://github.com/advisories/GHSA-rq7h-c2jc-7f22) | moderate | vite @ 5.4.21 | <=6.4.3؛ vite@8.4.3 | بناء وخادم تطوير |
| vite / تطوير | مستقل [GHSA-fx2h-pf6j-xcff](https://github.com/advisories/GHSA-fx2h-pf6j-xcff) | moderate | vite @ 5.4.21 | <=6.4.2؛ vite@8.4.3 | بناء وخادم تطوير |
| vite / تطوير | متفرع من esbuild | high | vite @ 5.4.21 | يُراجع التنبيه الأصلي لـ esbuild | يرث أثر esbuild |
| watchpack / إنتاج | متفرع من watchpack-chokidar2 | high | service-worker-loader → webpack → watchpack @ 1.7.5 | يُراجع التنبيه الأصلي لـ watchpack-chokidar2 | يرث أثر watchpack-chokidar2 |
| watchpack-chokidar2 / إنتاج | متفرع من chokidar | high | service-worker-loader → webpack → watchpack → watchpack-chokidar2 @ 2.0.1 | يُراجع التنبيه الأصلي لـ chokidar | يرث أثر chokidar |
| webpack / إنتاج | متفرع من micromatch | high | service-worker-loader → webpack @ 4.47.0 | يُراجع التنبيه الأصلي لـ micromatch | يرث أثر micromatch |
| webpack / إنتاج | متفرع من node-libs-browser | high | service-worker-loader → webpack @ 4.47.0 | يُراجع التنبيه الأصلي لـ node-libs-browser | يرث أثر node-libs-browser |
| webpack / إنتاج | متفرع من terser-webpack-plugin | high | service-worker-loader → webpack @ 4.47.0 | يُراجع التنبيه الأصلي لـ terser-webpack-plugin | يرث أثر terser-webpack-plugin |
| webpack / إنتاج | متفرع من watchpack | high | service-worker-loader → webpack @ 4.47.0 | يُراجع التنبيه الأصلي لـ watchpack | يرث أثر watchpack |
| ws / إنتاج | مستقل [GHSA-58qx-3vcg-4xpx](https://github.com/advisories/GHSA-58qx-3vcg-4xpx) | moderate | socket.io-client → engine.io-client → ws @ 8.18.3 | >=8.0.0 <8.20.1؛ 8.20.1 | نقل WebSocket |
| ws / إنتاج | مستقل [GHSA-96hv-2xvq-fx4p](https://github.com/advisories/GHSA-96hv-2xvq-fx4p) | high | socket.io-client → engine.io-client → ws @ 8.18.3 | >=8.0.0 <8.21.0؛ 8.21.0 | نقل WebSocket |
| ws / إنتاج | مستقل [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) | high | socket.io-client → engine.io-client → ws @ 8.18.3 | >=8.0.0 <8.23.0؛ 8.23.0 | نقل WebSocket |

### frontend — بعد

إجمالي سجلات npm هو 0، منها 0 في شجرة الإنتاج.

| الحزمة والنطاق | التنبيه أو المصدر | الخطورة | الإصدار المثبّت والمسار | النطاق المتأثر وحد الإصلاح | سياق سوقك |
| --- | --- | --- | --- | --- | --- |
| — | لا تنبيهات | — | — | — | — |

### mobile — قبل

إجمالي سجلات npm هو 0، منها 0 في شجرة الإنتاج.

| الحزمة والنطاق | التنبيه أو المصدر | الخطورة | الإصدار المثبّت والمسار | النطاق المتأثر وحد الإصلاح | سياق سوقك |
| --- | --- | --- | --- | --- | --- |
| — | لا تنبيهات | — | — | — | — |

### mobile — بعد

إجمالي سجلات npm هو 0، منها 0 في شجرة الإنتاج.

| الحزمة والنطاق | التنبيه أو المصدر | الخطورة | الإصدار المثبّت والمسار | النطاق المتأثر وحد الإصلاح | سياق سوقك |
| --- | --- | --- | --- | --- | --- |
| — | لا تنبيهات | — | — | — | — |

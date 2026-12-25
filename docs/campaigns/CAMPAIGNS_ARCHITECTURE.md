# البنية المعمارية المقترحة — CAM-000

> المقترحات التالية للتنفيذ المستقبلي؛ لا تُنشئ نماذج أو واجهات أو migrations الآن.

## 1. المبادئ

- فصل مادي ومنطقي عن الإعلانات المدفوعة.
- مصدر حقيقة واحد للحملات، والمحتوى، والجدولة، والاستهداف، والقياس.
- جميع القرارات مصدرة من الخادم؛ العميل يطلب الحملة المؤهلة ولا يقرر صلاحيتها.
- تصميم متوافق مع الإصدارات القديمة: API versioned، حقول اختيارية، وfallback آمن.
- أمان افتراضي، خصوصية محدودة، قابلية للتدقيق والاستعادة.

## 2. النماذج المقترحة

### Campaign

حقول: `key`, `name`, `type`, `status`, `priority`, `startAt`, `endAt`, `timezone`, `ownerId`, `createdBy`, `updatedBy`, `currentRevisionId`, `emergencyStopped`, `deletedAt`.

الفهارس: `{status:1,startAt:1,endAt:1}`, `{type:1,status:1,priority:-1}`, `{key:1}` فريد جزئي، `{ownerId:1,updatedAt:-1}`.

### CampaignRevision

حقول: `campaignId`, `version`, `content`, `design`, `cta`, `links`, `mediaIds`, `placements`, `targeting`, `frequency`, `schedule`, `experimentId`, `sequenceId`, `createdBy`, `changeSummary`, `publishedAt`.

فهرس فريد `{campaignId:1,version:1}`؛ `{publishedAt:-1}`.

### CampaignPlacement

حقول: `key`, `channel`, `surface`, `client`, `layout`, `allowedTypes`, `maxPerPage`, `popupPolicy`, `priorityRule`, `enabled`, `version`.

فهرس فريد `{key:1}`, `{channel:1,surface:1,enabled:1}`.

### CampaignTargeting

يُفضل تضمينه في النسخة أو نموذج مستقل إذا احتاج الاستعلامات المعقدة. حقول: `audience`, `roles`, `authState`, `verification`, `seller`, `store`, `governorateIds`, `cityIds`, `categoryIds`, `accountAge`, `activity`, `platform`, `appVersion`, `seenCampaignIds`, `rules`.

فهرس مركب حسب الحقول ذات الانتقائية العالية، مع عدم إنشاء فهارس لكل مجموعة ديناميكية.

### CampaignDeliveryState

حقول: `campaignId`, `revisionId`, `subjectType`, `subjectKey`, `sessionKey`, `lastShownAt`, `shownCount`, `lastDismissedAt`, `appVersion`, `expiresAt`.

فهرس فريد `{campaignId:1,subjectType:1,subjectKey:1}`, `{expiresAt:1}` TTL، `{subjectType:1,subjectKey:1,lastShownAt:-1}`.

### CampaignEvent

حقول: `eventId`, `campaignId`, `revisionId`, `placementKey`, `eventType`, `subjectHash`, `sessionHash`, `platform`, `appVersion`, `categoryId`, `cityId`, `experimentVariant`, `occurredAt`, `requestId`, `dedupeKey`.

فهرس فريد `{eventId:1}`, فريد جزئي `{dedupeKey:1}`, `{campaignId:1,eventType:1,occurredAt:-1}`, `{placementKey:1,occurredAt:-1}`.

### CampaignExperiment

حقول: `campaignId`, `name`, `variants`, `allocation`, `status`, `decisionRule`, `winnerVariantId`, `startedAt`, `endedAt`.

فهرس `{campaignId:1,status:1}`, `{status:1,startedAt:1}`.

### CampaignSequence

حقول: `key`, `steps`, `entryRules`, `exitRules`, `cooldown`, `status`.

فهرس `{key:1}` فريد، `{status:1}`.

### CampaignMedia

حقول: `storageKey`, `variants`, `mimeType`, `bytes`, `width`, `height`, `checksum`, `ownerId`, `status`, `usage`.

فهرس `{checksum:1}`, `{ownerId:1,createdAt:-1}`, `{status:1}`.

## 3. فصل الإعلانات المدفوعة

- لا استخدام `PurchaseRequest`, `Plan`, `AdCampaignImpression` كجداول حملات إدارية.
- تنسيق العرض فقط: محرك حملة إداري يطلب المساحة، ومحرك الإعلانات المدفوعة يطلب المساحة نفسها، ثم يطبق ترتيبًا/حظرًا واضحًا.
- لا مشاركة مفاتيح إحصاء أو قيود تكرار أو دورة حياة.
- يبقى مسار `/api/purchase-requests/campaigns` للإعلانات المدفوعة؛ يُضاف مسار `/api/campaigns` للحملات الإدارية.

## 4. محرك الاختيار

1. التحقق من صحة الطلب والعميل والإصدار.
2. جلب المساحة ومجموعتها النشطة.
3. فحص حالة الحملة والنافذة وإيقاف الطوارئ.
4. فحص الاستهداف.
5. فحص التكرار والميزانية.
6. تطبيق الأولوية والتجربة والتسلسل.
7. منع التعارض مع Popup أو شاشة كاملة.
8. إنشاء token مؤهل وقائمة حملة/نسخة.
9. تسجيل `impression` فقط بعد تأكيد عرض العميل، وليس عند تحميل البيانات.

## 5. الجدولة والمهام الخلفية

- scheduler دوري يدعم الحقول `startAt/endAt` ويقفل المهام بـlease/lock.
- queue للعمليات الثقيلة: إنشاء متغيرات الصور، إرسال Push، التصدير، الاعتماد، وإغلاق الحملات.
- idempotency key لكل مهمة؛ retry مع backoff؛ dead-letter؛ سجل حالة.
- لا الاعتماد على `setInterval` داخل عملية HTTP وحدها.

## 6. واجهات API

### إدارية

- `GET/POST /api/admin/campaigns`
- `GET/PATCH/DELETE /api/admin/campaigns/:id`
- `POST /api/admin/campaigns/:id/revisions`
- `POST /api/admin/campaigns/:id/publish|pause|resume|archive|duplicate`
- `GET /api/admin/campaigns/:id/revisions`
- `POST /api/admin/campaigns/:id/emergency-stop`
- `GET /api/admin/campaigns/:id/analytics`
- `GET/POST /api/admin/campaign-placements`
- `GET/POST /api/admin/campaign-media`
- `GET/POST /api/admin/campaign-experiments`
- `GET/POST /api/admin/campaign-sequences`

### عامة

- `POST /api/campaigns/eligible` بمساحة وسياق عميل.
- `POST /api/campaigns/:id/events` بحدث وdedupe.
- `GET /api/campaigns/config` للـschema/version فقط، وليس بيانات غير لازمة.

كل مسار إداري محمي بـ`auth`, `requireRole`, permission `campaigns`, و`adminAudit`. المسارات العامة تتطلب validation، rate limit، وCache-Control مناسبًا.

## 7. الأحداث والقياس

- `impression` بعد rendering؛ `unique_view` محسوب على الخادم؛ `click` بمفتاح dedupe؛ `close/dismiss`; `conversion` داخلي فقط.
- لا نقر خارجي كتحويل دون callback أو معرّف شريك.
- توحيد الموضوع: حساب مسجل أو hashed device/session؛ لا تخزين بيانات تعريفية خامة.
- تجميع MongoDB عند طلب التقرير (لا توجد مهمة تجميع يومي). سجلات الأحداث append-only، ولا توجد سياسة إتلاف آلية أو TTL لها حاليًا؛ اعتماد مدة الاحتفاظ مطلوب قبل النشر.

## 8. منع التكرار والتلاعب

- token قصير العمر مرتبط بالمساحة والنسخة والموضوع.
- دالة eventId/idempotency، وunique index.
- تحقق أن الإظهار جاء من نسخة مؤهلة ونُسجّل مرة واحدة.
- حدود طلبات، anomaly detection، وتحقق من appVersion/platform.
- لا اعتماد حصري على localStorage أو headers قابلة للتزوير.

## 9. الأمان والخصوصية

- allowlist للروابط؛ منع `javascript:` و`data:` وredirect غير صالح.
- تنظيف محتوى النصوص، لا HTML خام؛ SVG يعالج كأصل غير نشط.
- تشفير الأسرار، لا مفاتيح في Git؛ VAPID وNative Push منفصلة.
- أقل قدر من البيانات، retention واضح، وحق حذف/تعطيل القياس.
- audit log غير قابل للتعديل من واجهة عامة، وسجل نسخ واستعادة.

## 10. التوافق مع العملاء

- Web وNative يرسلان `client`, `platform`, `appVersion`, و`placement`.
- استجابة API تحافظ على schema صغير؛ العملاء الأقدم يتجاهلون حقولًا غير معروفة.
- فشل endpoint لا يمنع المحتوى الأساسي؛ fallback لا شيء أو محتوى محلي مؤقت موثق.
- Native يضيف Push SDK لاحقًا، مع المحافظة على الواجهة الحالية حتى اكتمال التكامل.

## 11. تنفيذ CAM-001 الفعلي

التطبيق الحالي يترجم الأسماء المفاهيمية في هذه الوثيقة إلى نماذج مستقلة واضحة:

- `AdminCampaign`
- `AdminCampaignRevision`
- `AdminCampaignPlacement`
- `AdminCampaignDeliveryState`
- `AdminCampaignEvent`
- `AdminCampaignExperiment`
- `AdminCampaignSequence`
- `AdminCampaignMedia`

المجموعات الناتجة هي `admincampaigns`, `admincampaignrevisions`, `admincampaignplacements`, `admincampaigndeliverystates`, `admincampaignevents`, `admincampaignexperiments`, `admincampaignsequences`, و`admincampaignmedias`.

الملفات البرمجية:

- إعدادات الأنواع والمساحات: [adminCampaigns.js](../../backend/src/config/adminCampaigns.js)
- التحقق الآمن: [adminCampaignValidation.js](../../backend/src/utils/adminCampaignValidation.js)
- النماذج: [models](../../backend/src/models/)
- دورة الحياة: [adminCampaignLifecycle.js](../../backend/src/services/adminCampaignLifecycle.js)
- النسخ والنشر والاستعادة: [adminCampaignRevisions.js](../../backend/src/services/adminCampaignRevisions.js)
- سجل المساحات: [adminCampaignPlacements.js](../../backend/src/services/adminCampaignPlacements.js)
- الأهلية: [adminCampaignEligibility.js](../../backend/src/services/adminCampaignEligibility.js)

### قرارات CAM-001

- لا يربط أي نموذج أو خدمة حملات إدارية بـ`PurchaseRequest` أو `Plan` أو `AdCampaignImpression`.
- يُنشأ كل نموذج بحالة `draft` فقط؛ الحالة المنشورة لا تُكتب مباشرةً.
- `revisionCounter` على الحملة يضمن أرقام نسخ متسلسلة تحت التزامن؛ النسخة الوحيدة يتم إنشاؤها داخل transaction.
- نشر نسخة وتحديث مؤشر الحملة يحدثان في transaction واحدة، ويمنعان مؤشرًا إلى نسخة غير منشورة.
- النسخة المنشورة غير قابلة للتعديل؛ الاستعادة تُنشئ نسخة جديدة.
- حالة المشاهدة لا تستخدم TTL، لأن حذفها قد يمنع تكرار «مرة واحدة» قبل انتهاء الحملة. التنظيف المجدول مؤجل إلى مرحلة لاحقة.
- مساحات الإدارة معرفة في registry ثابت، ولا تُزرع في قاعدة البيانات أثناء CAM-001.
- محرك الأهلية يتحقق من النافذة، الحالة، الإيقاف الطارئ، النسخة، المساحة، النوع، المنصة، الجمهور، والفئة. الترتيب حتمي: الأولوية ثم تاريخ الإنشاء ثم `_id`.
- A/B، التسلسل، التكرار المتقدم، الميزانية، وPush ممثلة في المخططات فقط؛ لا يوجد منطق تنفيذ لها في CAM-001.
- أحداث الحملات append-only، وتستخدم hashes فقط للهوية، ولا تخزن بيانات حساسة.

### حدود CAM-001

لا توجد APIs أو لوحة إدارة أو ربط Web/Native أو scheduler إنتاجي أو إرسال Push في هذه المرحلة. لا تُضاف حملات أو محتوى تسويقي فعلي إلى قاعدة البيانات.

## 12. تنفيذ CAM-002 الفعلي

تستخدم الواجهات خدمات CAM-001 مباشرة ولا تعيد منطق lifecycle أو revision أو eligibility داخل routes.

### المسارات

- الإدارة: `/api/admin/campaigns` مع CRUD للمسودات، النسخ، النشر، الإيقاف، الاستئناف، الأرشفة، النسخ، المعاينة، المساحات، والإيقاف الطارئ.
- العامة: `POST /api/campaigns/eligible`, `GET /api/campaigns/config`, و`POST /api/campaigns/:id/events`.
- عقد كامل: [CAMPAIGNS_API_CONTRACT.md](CAMPAIGNS_API_CONTRACT.md).

### الصلاحيات والتدقيق

- `campaigns_read`, `campaigns_write`, `campaigns_publish`, و`campaigns_placements` صلاحيات مستقلة.
- المشرفون لا يحصلون عليها تلقائيًا؛ المسؤول الرئيسي يتجاوز التحقق.
- كل عملية إدارية حساسة تسجل في `AdminAuditLog` مع resourceId/revisionId/result/changes.
- فشل العمليات الإدارية يسجل أيضًا، بينما لا تُعرض تفاصيل داخلية للعميل.

### رمز الأهلية والأحداث

- `eligible` ينتج HMAC token قصير العمر مرتبط بالحملة والنسخة والمساحة والمنصة والإصدار والهوية والسياق.
- العميل لا يرسل دورًا أو حالة توثيق أو هوية حسابية؛ المصادقة والهوية الموثوقة تُستخرج من الخادم.
- الحدث يعيد التحقق من الأهلية الحالية، ويمنع تكرار event/dedupe، ويعمل append-only.
- طلب eligible لا يسجل مشاهدة.

### الإيقاف الطارئ العام

- `AdminCampaignEmergencyState` singleton محفوظ في MongoDB.
- تفعيل الإيقاف يمنع eligible للحملات الإدارية فقط ولا يغير الإعلانات المدفوعة.
- التحديثات المصادق عليها مسجلة، وتبقى الحالة بعد إعادة تشغيل العملية.

### حدود CAM-002

لا توجد واجهات React أو محرر مرئي أو ربط تطبيق أو ترحيل؛ لا قياس تحليلي أو A/B أو sequences أو Push أو scheduler إنتاجي.

## 13. تنفيذ CAM-005 الفعلي

- الويب يستخدم `POST /api/campaigns/eligible` كمصدر أهلية وحيد؛ لا تصفية UI تمنع حملة غير مؤهلة.
- `useCampaignPlacement` يحدّد الطلبات المتكررة ويعيد الجلب كل دقيقة عند ظهور الصفحة، ويتعامل مع فشل API كغياب حملات آمن.
- `CampaignDeliveryCard` مكوّن مشترك للبانر والتنبيه والبطاقة والFeed والمنبثق.
- صور الحملات تُخدم عبر `/api/campaigns/media/:id/:variant` فقط للوسائط الجاهزة، مع variants صغيرة ومتوسطة وكبيرة وأصلية.
- يربط الويب المساحات `home.hero` و`home.feed` و`category.top` و`category.subcategory` و`category.feed` و`search.feed` و`global.notice` و`service.detail` وpopups الخاصة بها.
- الإحداثيات والروابط تستخدم allowlist داخلي أو https خارجي؛ لا HTML أو CSS أو JS خام.
- التنسيق مع المنبثق المدفوع يمرّ عبر حدث صفحة محدود يعطل المنبثق الإداري أثناء ظهور المنبثق المدفوع، دون تغيير دورة حياة الإعلانات المدفوعة أو بياناتها.
- طلب البيانات لا يسجل مشاهدة؛ تَسجّل بطاقات الظهور حدث `impression` بعد وجود المكوّن، والنقر حدث `click` فعليًا.
- التخزين المؤقت للصور ثلاثمئة ثانية مع stale-while-revalidate؛ الإيقاف العام والنافذة الزمنية يتحققان من الخادم عند eligible.

### تحسينات CAM-005-FIX

- `CampaignDeliveryCard` يختار عرضًا مستقلًا للتنبيه والبانر والمنبثق والـFeed والبطاقات، ويشارك التصميم نفسه مع `CampaignPreview`.
- لا تعرض الواجهة العامة أسماء الأنواع الداخلية أو مفاتيح المساحات؛ تبقى هذه التفاصيل في لوحة الإدارة فقط.
- `promotionOverlay` يحدد مالك النافذة الترويجية بأولوية؛ الإعلانات المدفوعة لا تتأثر بآليات النظام الإداري.
- المنبثق الإداري يقفل تمرير الخلفية، يدير التركيز ويستعيده عند الإغلاق، ويحرر الملكية عند التنقل أو إزالة المكوّن.

## 14. تنفيذ CAM-004 الفعلي

- `AdminCampaignMedia` وسّع ببيانات الاسم والوصف والنص البديل والوسوم.
- المعالجة تستخدم pipeline الفعلية وSharp وvariants، وتخزن الملفات في `private_uploads/campaign-media`.
- الوصول للملفات محمي بمسار إداري مصادق عليه وليس مسار ملف عام.
- `AdminCampaignTemplate` مخزن دائم للقوالب المخصصة؛ القوالب الأساسية ثابتة في config.
- محرر الحملات يدمج مكتبة الوسائط وخريطة المساحات ومعاينة desktop/tablet/mobile.
- خريطة المساحات تستخدم AdminCampaignPlacement ولا تعرض المساحات المدفوعة.
- المعاينة لا تسجل مشاهدات أو نقرات ولا تنفذ روابط خارجية.

### وسائط وقوالب CAM-004

- الوسائط تستخدم `AdminCampaignMedia` وملفات private_uploads، مع variants ومراجع استخدام.
- الحذف محمي بمراجع النسخ والحملات؛ الأرشفة لا تحذف سجلات تاريخية.
- القوالب الأساسية ثابتة في config، والقوالب المخصصة في `AdminCampaignTemplate`.
- خريطة المساحات تعتمد placements المسجلة ولا تشتمل مساحات الإعلانات المدفوعة.
- واجهات CAM-004 منفصلة تمامًا عن الإعلانات المدفوعة ولا تنشئ سجلات تسويقية في مجموعاتها.
- الصور تحفظ في private_uploads، والوسوم والبحث والvariants تستخدم حقول AdminCampaignMedia الموثقة.

## 15. تنفيذ CAM-007 الفعلي

- قواعد الاستهداف تُتحقق وتُeval على الخادم؛ لا يعتمد قرار الأهلية على حقول يرسلها العميل.
- بيانات المستخدم تأتي من `User`، والمتاجر النشطة من `StoreProfile`، والمدن والمحافظات والفئات من نماذجها الموثقة.
- الهوية الموثوقة للحساب تستخدم معرف الحساب مجزأ؛ الزوار يستخدمون cookie عشوائياً يُهشّ بمفتاح سر؛ الجلسة native تمرر sessionId ولا تستخدمه كشهادة مفردة.
- `AdminCampaignAudience` ونسخه تحفظ الجمهور ثابتًا؛ الحملة تحفظ لقطة قواعده عند ربط نسخة الجمهور، ولا تتأثر بتحديثه أو أرشفته اللاحقين.
- الجدولة الأسبوعية تستخدم timezone محليًا وتحسب Monday-to-Sunday للـperiod week ونوافذ ليلية عبر منتصف الليل.
- التكرار مخزن في `AdminCampaignFrequencyState` وحجوزات الانتباه في `AdminCampaignAttentionState`؛ العملية المنطقية تستخدم Mongo transactions للحجز والإلغاء.
- الحجز ينتهي خلال خمس دقائق، ويصبح العرض ثابتًا فقط عند تسجيل `impression`؛ الأحداث التالية لا تعمل بعد انتهاء الحجز أو الإيقاف.
- التقويم يستخدم نطاقًا محدودًا حتى 93 يومًا ويعرض تعارضات الحقول المشتركة والمساحة والجمهور دون تعديل أولويات الإعلانات المدفوعة.
- العامل الدوري في backend ينفذ تفعيل الحملات المجدولة وانتهاءها في الدورة الحالية، ويحمي انتقالات lifecycle الحالية.
- الفشل في الإيقاف أو الحجوزات لا يغير دفع الإعلانات المدفوعة؛ مسارات Paid Ads منفصلة والمجالات المحجوزة غير مشمولة في placement registry الإداري.

## 16. تنفيذ CAM-009 الفعلي: التجارب والرحلات

### النماذج والمراجعات

- التجربة ذات سجل تشغيل وحالة وقرار إداري في `AdminCampaignExperiment`، ومراجعات إعداد غير قابلة للتعديل في `AdminCampaignExperimentRevision`، وإسناد دائم فريد لكل تجربة/مراجعة/هوية في `AdminCampaignExperimentAssignment`.
- الرحلة في `AdminCampaignSequence`، ومراجعاتها الثابتة في `AdminCampaignSequenceRevision`، والتحاق الحسابات في `AdminCampaignSequenceEnrollment`، وسجل دخول قابل لإعادة المعالجة في `AdminCampaignSequenceTrigger`.
- سجلات الإسناد والالتحاق والمراجعات منفصلة عن نماذج وبيانات الإعلانات المدفوعة. لا تعتمد التجارب على `localStorage` كمرجع للإسناد ولا تنقل هوية بين زائر وحساب تلقائيًا.

### اختيار المتغير وقياسه

- التجربة لها متغيران فقط، وتوزيع صحيح مجموعه 100%. يُحسب bucket حتميًا من التجربة ومراجعتها وبصمة الهوية، ثم يُحفظ بقيد فريد في MongoDB لإبقاء الإسناد بعد إعادة التشغيل.
- لا تقبل النسخة إلا مراجعتين منشورتين للحملة نفسها ومتطابقتين في نوع الحملة والمساحات والجمهور والجدولة والتكرار، على أن تكون النسخة الحالية إحدى النسختين. لا تُستخدم مراجعات مربوطة بتسلسل.
- reservation وحدث الانطباع يحملان إسناد المتغير الموثوق الذي اشتقه الخادم؛ بيانات المتغير القادمة من العميل لا تحدد الذراع. تُربط النقرات والتحويلات بالمتغير من سجل الأحداث الموثوق.
- المقياس الأساسي يُثبت في المراجعة: CTR فريد أو معدل تحويل فريد. مقارنة Fisher exact ثنائية الطرف عند α=0.05، مع حد 20–10,000 مشاهد فريد لكل ذراع ومدة 7–90 يومًا. لا فائز آلي؛ يتطلب قرار الفائز إكمال المدة والحد الأدنى والدلالة، ويسجل القرار ولقطة التقرير والفاعل والسبب.

### تقدم الرحلة

- نقطة الدخول الوحيدة الحالية هي `user_registered` بعد نجاح إنشاء الحساب؛ trigger فريد قابل لإعادة المعالجة يمنع فقد الدخول بسبب إعادة معالجة الطلب.
- الأولوية تحسم التنافس، ويلتحق الحساب برحلة نشطة واحدة فقط. شروط الخطوة المتاحة هي «الحساب غير موثق» و«لا يوجد متجر نشط»، مع سياسات الانتظار أو التخطي أو الخروج.
- يحسب تأخير الخطوة التالية من مشاهدة موثقة للخطوة السابقة، لا من الحجز أو طلب الأهلية أو فشل الصورة. لا توجد Push notifications ولا إرسال متراكم للخطوات عند عودة المستخدم.
- APIs الإدارة موضحة في [عقد الواجهات](CAMPAIGNS_API_CONTRACT.md)، وصفحتا الإدارة ضمن لوحة الحملات. المعاينة والقراءة لا تسجلان أحداث عرض.

### حدود التنفيذ

CAM-009 لا يربط Native، ولا يضيف Push، ولا يغير الحملات السابقة أو الإعلانات المدفوعة. قد يعاد إسناد الزائر بعد انتقاله لحساب بسبب عدم ربط الهويتين عمدًا. استمرار تسجيل trigger أثناء تعطل MongoDB يخضع لإعادة المعالجة، ولا توجد معاملة ذرية مشتركة بين إنشاء الحساب وخدمة الحملات. الاختبار البصري الشامل ومراجعة المالك مؤجلان إلى CAM-013.

## 17. تنفيذ CAM-010 الفعلي: Web Push

- `AdminCampaignPushJob` و`AdminCampaignPushRecipient` و`AdminCampaignPushFrequencyState` مستقلة عن نماذج الإشعارات التشغيلية والإعلانات المدفوعة.
- كل مهمة مربوطة بمعرف النسخة المنشورة الحالية ومفتاح idempotency فريد؛ العامل يستخدم lease قابلة للاستعادة، ودفعات صغيرة، وإعادة محاولة محدودة للأخطاء المؤكدة فقط. النتيجة غير المؤكدة تصبح `unknown` ولا يعاد إرسالها عشوائيًا.
- قبل الإرسال يعيد العامل فحص الإيقاف الطارئ، حالة الحملة والنسخة والجدول، شروط الاستهداف، تعطيل الحساب، الموافقة التسويقية والاشتراك. تغيّر أي شرط يمنع الإرسال أو يوقف المهمة.
- الموافقة `User.campaignPushConsent` مستقلة عن `notificationPrefs` واشتراكات Push التشغيلية. لا يطلب الموقع إذن المتصفح تلقائيًا؛ طلب الإذن يحدث عند فعل المستخدم، ولا يكفي الإذن وحده للموافقة التسويقية.
- صفحة الإدارة لا تعرض هوية المستلمين؛ اختبار Push يرسل إلى اشتراك المدير نفسه. حالة النقل المحلية mock غير متاحة في `NODE_ENV=production`.
- إشعار Push يحمل وجهة داخلية فقط. عامل الخدمة يجلب CSRF token من نفس الأصل، ثم يسجل `push_click` خادميًا دون إنشاء `impression`؛ تعذر القياس لا يمنع فتح الرابط ويصدر تحذيرًا.
- سجلات المستلمين TTL بعد 90 يومًا، وحالة التكرار بعد انتهاء الحملة بـ31 يومًا على الأقل. مهام الإرسال مستمرة للتدقيق ولا تستخدم TTL. خطة الفهارس تجمع نماذج الحملات آليًا؛ لا تُنشأ الفهارس يدويًا على قاعدة إنتاج ضمن CAM-010.
- اختبارات MongoDB ومتصفح CAM-010 تستخدم قاعدة/نقلًا محليين معزولين. لا يوجد Native Push أو نشر أو اتصال بمزود حقيقي ضمن هذه المرحلة.
- المراجعة البصرية/اليدوية الشاملة مؤجلة إلى CAM-013 بقرار المالك، وليست اعتمادًا تصميميًا.

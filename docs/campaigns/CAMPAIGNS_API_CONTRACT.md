# عقد واجهات حملات سوقك — CAM-002

> هذا العقد يصف واجهات حملات سوقك الفعلية. يجري توسيعه بربط Web في CAM-005 دون إسقاط واجهات CAM-002 أو الإعلانات المدفوعة.

## 1. القواعد العامة

- جميع مسارات الإدارة تحت `/api/admin/campaigns`.
- جميع مسارات الإدارة تتطلب bearer/cookie session صالحًا، دور `admin` أو `supervisor`، وصلاحية صريحة.
- المسؤولون الرئيسيون يتجاوزون صلاحيات المشرف؛ لا يحصل المشرف على أي صلاحية حملات تلقائيًا.
- المسارات العامة تحت `/api/campaigns` تستخدم `optionalAuth`، ولا تكشف مسودات أو نسخًا غير منشورة.
- جميع الطلبات خاضعة لـCORS وCSRF وMongo sanitization وXSS protection وrate limiting الموجودة في المشروع.
- حقول غير معروفة تُحذف بواسطة `validateBody`/`validateQuery`; لا يوجد mass assignment.
- المواعيد بصيغة ISO-8601. جميع المعرفات MongoDB من 24 hex.
- الردود ذات الخطأ:
  - `400` مدخل غير صالح أو انتقال غير مسموح.
  - `401` جلسة مفقودة/غير صالحة.
  - `403` صلاحية غير كافية أو رمز حدث غير صالح.
  - `404` مورد غير موجود.
  - `409` تعارض مفتاح أو تزامن.
  - `429` تجاوز rate limit.
  - `500` خطأ داخلي أو فشل تدقيق.

## 2. صلاحيات الإدارة

| الصلاحية | الاستخدام |
|---|---|
| `campaigns_read` | القائمة، التفاصيل، النسخ، المعاينة، حالة الإيقاف العام |
| `campaigns_write` | إنشاء/تعديل الحملة، إنشاء/تعديل/استعادة النسخ، النسخ |
| `campaigns_publish` | نشر، إيقاف، استئناف، أرشفة، إيقاف طارئ فردي/عام |
| `campaigns_placements` | عرض وتعديل سجل المساحات الإدارية |

`campaigns_read` لا يمنح الكتابة، و`campaigns_write` لا يمنح النشر.

## 3. واجهات الإدارة

### `GET /api/admin/campaigns`

- الصلاحية: `campaigns_read`.
- Query:
  - `page` 1..10000، افتراضي 1.
  - `limit` 1..100، افتراضي 20.
  - `q` حتى 120 حرفًا.
  - `status`: `draft|scheduled|published|paused|ended|archived`.
  - `type`: نوع حملة مدعوم.
  - `sort`: `updatedAt|createdAt|priority|startAt`.
- Response:

```json
{
  "items": [],
  "pagination": { "page": 1, "limit": 20, "total": 0, "pages": 0 }
}
```

### `GET /api/admin/campaigns/summary`

- الصلاحية: `campaigns_read`.
- Response: إجماليات الحملات لكل حالة وإجماليها، محسوبة من MongoDB وليس من صفحة النتائج.

### `POST /api/admin/campaigns`

- الصلاحية: `campaigns_write`.
- Request:

```json
{
  "key": "summer-launch",
  "name": "إطلاق الصيف",
  "type": "banner",
  "priority": 100,
  "startAt": "2026-06-01T00:00:00.000Z",
  "endAt": "2026-06-30T00:00:00.000Z",
  "timezone": "Asia/Aden",
  "ownerId": "507f1f77bcf86cd799439012"
}
```

- Response: `201` مع مستند الحملة في حالة `draft`.
- لا يقبل العميل `status` أو `currentRevisionId` أو `emergencyStopped`.

### `GET /api/admin/campaigns/editor[/:id]`

- الصلاحية: `campaigns_write`.
- يعيد حقول المساحات اللازمة للمحرر فقط. مع معرّف الحملة يعيد بياناتها وآخر مسودة، أو النسخة المنشورة الحالية عند غياب المسودة.
- لا يمنح صلاحيات القائمة أو سجل المراجعات أو إدارة المساحات أو النشر.

### `GET /api/admin/campaigns/:id`

- الصلاحية: `campaigns_read`.
- Response: الحملة الكاملة الإدارية.

### `PATCH /api/admin/campaigns/:id`

- الصلاحية: `campaigns_write`.
- يسمح فقط في `draft` وبحقول:
  `name`, `priority`, `startAt`, `endAt`, `timezone`, `ownerId`.
- لا يسمح بتغيير `key`, `type`, `status`, `currentRevisionId`, أو حقول النظام.

### `GET /api/admin/campaigns/:id/preview?revisionId=:revisionId`

- الصلاحية: `campaigns_read`.
- يعرض حملة ونسخة محددة دون نشر أو تسجيل حدث.
- إذا لم يُرسل `revisionId` يُستخدم `currentRevisionId`.

### `GET /api/admin/campaigns/:id/revisions`

- الصلاحية: `campaigns_read`.
- Response: النسخ مرتبة تنازليًا حسب الإصدار.

### `GET /api/admin/campaigns/:id/audit`

- الصلاحية: `campaigns_read`.
- Query: `page`, `limit`.
- Response: سجل التدقيق المخصص للحملة، مع اسم البريد للمشرف، والنتيجة والتغييرات.
- لا يعرض body الخام أو أسرار الطلب.

## 8. واجهات الوسائط والقوالب (CAM-004)

### الوسائط

- `GET /api/admin/campaign-media` — قائمة الوسائط.
- `POST /api/admin/campaign-media` — رفع متعدد، حتى 5 صور.
- `GET /api/admin/campaign-media/:id` — تفاصيل الوسائط والاستخدام.
- `GET /api/admin/campaign-media/:id/file/:variant` — ملف أصلي أو مصغر، للمخول فقط.
- `PATCH /api/admin/campaign-media/:id` — الاسم والوصف والنص البديل والوسوم.
- `POST /api/admin/campaign-media/:id/archive` — أرشفة.
- `DELETE /api/admin/campaign-media/:id` — حذف إذا لم تستخدم في أي حملة أو نسخة.

الصيغ: JPEG، PNG، WebP. الحد: 10MB و5 ملفات وقيود الأبعاد المعتمدة في image pipeline. الصور تُعالج إلى variants صغيرة ومتوسطة وكبيرة ولا تُحفظ Base64.

### القوالب

- `GET /api/admin/campaign-templates`
- `GET /api/admin/campaign-templates/:id`
- `POST /api/admin/campaign-templates`
- `PATCH /api/admin/campaign-templates/:id`
- `POST /api/admin/campaign-templates/:id/duplicate`
- `POST /api/admin/campaign-templates/:id/archive`
- `POST /api/admin/campaign-templates/:id/create-campaign`

القوالب الأساسية ثابتة، والقوالب المخصصة محفوظة في MongoDB مستقلة. إنشاء حملة من قالب ينشئ مسودة فقط ولا ينشرها.

### `POST /api/admin/campaigns/:id/revisions`

- الصلاحية: `campaigns_write`.
- Request:

```json
{
  "content": {
    "title": "عنوان آمن",
    "description": "وصف آمن",
    "icon": null,
    "eyebrow": "خدمة من سوقك",
    "detailHeading": "تفاصيل الخدمة",
    "detailPoints": ["نقطة توضيحية"],
    "illustration": "store",
    "imageMediaId": null
  },
  "design": {
    "theme": "adaptive",
    "layout": "service_promo",
    "backgroundColor": "#0f172a",
    "textColor": "#ffffff",
    "accentColor": "#2563eb",
    "gradient": {
      "start": "#047857",
      "middle": "#0f766e",
      "end": "#155e75"
    }
  },
  "cta": {
    "label": "اكتشف",
    "url": "/wallet",
    "kind": "internal"
  },
  "links": [],
  "mediaIds": [],
  "placements": ["home.hero"],
  "targeting": {
    "audience": "all",
    "categoryIds": [],
    "platforms": ["web", "native"]
  },
  "frequency": { "mode": "always" },
  "schedule": { "mode": "campaign_window", "timezone": "Asia/Aden" },
  "changeSummary": "النسخة الأولى"
}
```

- Response: `201`.
- ينشئ رقم نسخة جديدًا داخل transaction، ويمنع استخدام مساحة غير مسجلة أو نوع غير متوافق.
- `campaignType` يُشتق من الحملة؛ إن أُرسل يجب أن يطابقها.
- حقول `eyebrow`, `detailHeading`, `detailPoints`, `illustration` و`design.gradient` تدعم بطاقات الخدمة والمحتوى المرحّل. قيم الرسوم والتدرج مقيدة بمخطط allowlist؛ لا يقبل HTML أو JavaScript أو CSS خامًا.

### `PATCH /api/admin/campaigns/:id/revisions/:revisionId`

- الصلاحية: `campaigns_write`.
- يغير النسخ غير المنشورة فقط.
- حقول النسخة نفسها قابلة للتعديل؛ لا يمكن تغيير `campaignId` أو `version`.

### `POST /api/admin/campaigns/:id/revisions/:revisionId/restore`

- الصلاحية: `campaigns_write`.
- Request اختياري:

```json
{ "changeSummary": "استعادة النسخة السابقة" }
```

- ينشئ نسخة جديدة من محتوى المصدر ولا يعدل المصدر.

### `POST /api/admin/campaigns/:id/publish`

- الصلاحية: `campaigns_publish`.
- Request:

```json
{ "revisionId": "507f1f77bcf86cd799439012" }
```

- ينشر النسخة ويحدث مؤشر الحملة داخل transaction.
- لا ينشر حملة موقوفة طارئًا أو منتهية أو بدون نسخة صالحة.

### `POST /api/admin/campaigns/:id/pause`

- الصلاحية: `campaigns_publish`.
- يسمح للحملات المنشورة فقط.

### `POST /api/admin/campaigns/:id/resume`

- الصلاحية: `campaigns_publish`.
- يستأنف حملة متوقفة، ويعيدها إلى `scheduled` إذا بدأ موعدها مستقبلًا، وإلى `published` إذا بدأ، وإلى `ended` إذا انتهت.

### `POST /api/admin/campaigns/:id/archive`

- الصلاحية: `campaigns_publish`.
- يسمح للحملات المنتهية فقط.

### `POST /api/admin/campaigns/:id/duplicate`

- الصلاحية: `campaigns_write`.
- Request:

```json
{
  "key": "summer-launch-copy",
  "name": "نسخة من إطلاق الصيف"
}
```

- ينشئ مسودة جديدة ويستنسخ النسخة المنشورة الحالية. عند غياب نسخة منشورة يستنسخ آخر مسودة إن وجدت.

### `POST /api/admin/campaigns/:id/emergency-stop`

- الصلاحية: `campaigns_publish`.
- يوقف الحملة الفردية ويضع `emergencyStopped=true`.

### `GET /api/admin/campaigns/emergency-stop`

- الصلاحية: `campaigns_read`.
- يعيد الحالة الدائمة للإيقاف العام.

### `PUT /api/admin/campaigns/emergency-stop`

- الصلاحية: `campaigns_publish`.
- Request لتفعيل:

```json
{
  "enabled": true,
  "reason": "إيقاف مؤقت بسبب تحقق أمني"
}
```

- Request لإلغاء التفعيل:

```json
{ "enabled": false }
```

- الحالة محفوظة في MongoDB وليس في ذاكرة العملية؛ تمنع تقديم الحملات الإدارية فقط.

### `GET /api/admin/campaigns/placements`

- الصلاحية: `campaigns_placements`.
- ينشئ تعريفات المساحات المعتمدة عند الحاجة ويعيدها.

### `PUT /api/admin/campaigns/placements/:key`

- الصلاحية: `campaigns_placements`.
- يسمح بتعديل `channel`, `surface`, `client`, `layout`, `allowedTypes`, `maxPerPage`, `popupPolicy`, `priorityRule`, `enabled`, و`version`.
- لا يسمح بتغيير المفتاح أو استخدام مفتاح غير مسجل.
- التحديث جزئي ويحافظ على الحقول التي لم تُرسل؛ قراءة المساحات تهيئ المفقود فقط ولا تعيد ضبط إعدادات الإدارة المحفوظة.

## واجهات CAM-004 الإضافية

### الوسائط

- `GET /api/admin/campaign-media`
- `POST /api/admin/campaign-media`
- `GET /api/admin/campaign-media/:id`
- `GET /api/admin/campaign-media/:id/file/:variant`
- `PATCH /api/admin/campaign-media/:id`
- `POST /api/admin/campaign-media/:id/archive`
- `DELETE /api/admin/campaign-media/:id`

رفع الوسائط يدعم حتى 5 ملفات، وكل ملف بحد 10MB. الأنواع المقيدة JPEG/PNG/WebP، ويتم إنشاء variants وتخزينها خارج MongoDB. حذف الوسائط يرفض إذا كانت مضافة إلى أي نسخة حملة أو مرجعًا إلى محتوى تاريخي.

### القوالب

- `GET /api/admin/campaign-templates`
- `GET /api/admin/campaign-templates/:id`
- `POST /api/admin/campaign-templates`
- `PATCH /api/admin/campaign-templates/:id`
- `POST /api/admin/campaign-templates/:id/duplicate`
- `POST /api/admin/campaign-templates/:id/archive`
- `POST /api/admin/campaign-templates/:id/create-campaign`

القوالب الأساسية تُعرّف ثابتة من إعدادات الخادم، والقوالب المخصصة محفوظة في MongoDB. إنشاء حملة من قالب ينشئ مسودة ولا ينشر الحملة.

## 4. واجهات CAM-007 الإدارية

| المسار | الصلاحية | الاستخدام |
|---|---|---|
| `GET /api/admin/campaigns/calendar` | `campaigns_read` | تقويم الحملات ضمن نطاق حتى 93 يومًا مع تعارضات المساحة والجمهور. |
| `GET /api/admin/campaigns/audiences` | `campaigns_read` | جماهير محفوظة مع عدد النسخ والحملات المرتبط بها. |
| `POST /api/admin/campaigns/audiences` | `campaigns_write` | إنشاء جمهور ونسخة أولى تتحقق من مراجع الاستهداف. |
| `PATCH /api/admin/campaigns/audiences/:audienceId` | `campaigns_write` | إنشاء نسخة جديدة دون تعديل النسخ السابقة للحملات. |
| `POST /api/admin/campaigns/audiences/:audienceId/duplicate` | `campaigns_write` | نسخ الجمهور إلى معرف جمهور مستقل. |
| `POST /api/admin/campaigns/audiences/:audienceId/archive` | `campaigns_write` | أرشفة الجمهور عند عدم وجود نسخ حملة مرتبطة به. |
| `GET/PUT /api/admin/campaigns/attention-settings` | قراءة/كتابة بحسب الصلاحية | حدود الحملات لكل صفحة، النوافذ المنبثقة واليومية والجلسة والفاصل الزمني. |

- قواعد الاستهداف نسخة ثابتة داخل `revision.targeting.rules`؛ ربط جمهور محفوظ ينقل لقطة قاعدة نسخته ويحفظ معرفه وإصداره في النسخة.
- الجدولة تدعم نافذة الحملة أو جدولًا أسبوعيًا بأيام وأزمنة وتحديد timezone صالح.
- التكرار يدعم سياسات `always`, `once`, `once_per_revision`, `once_per_app_version`, `per_session`, `daily`, `weekly`, `custom_window`, و`cooldown`.
- الحجوزات قصيرة العمر تستخدم MongoDB transactions وTTL، وتتحول إلى مشاهدة فقط عند حدث `impression` المؤكد.

## 5. واجهات عامة

### `GET /api/campaigns/config`

- متاحة للزوار.
- Cache: `private, no-store`.
- Response مصطنع:

```json
{
  "apiVersion": 1,
  "placements": [],
  "supportedPlatforms": ["web", "native"],
  "supportedEventTypes": ["impression", "click", "close", "dismiss", "error", "suppressed"],
  "serverRecordedEventTypes": ["unique_view", "conversion", "push_click"],
  "supportedFeatures": ["experiments", "sequences", "web_push"],
  "emergencyStopped": false,
  "deferred": ["native_push"]
}
```

### `POST /api/campaigns/eligible`

- متاح للزوار والمستخدمين المصادق عليهم.
- Request:

```json
{
  "placementKey": "home.hero",
  "platform": "web",
  "appVersion": "0.1.0",
  "categoryId": null
}
```

- لا يقبل `role`, `verificationStatus`, `isVerifiedSeller`, أو هوية حسابية من العميل.
- الهوية الموثوقة تُستخرج من auth؛ الزوار يُربطون بصورة حد أدنى بـIP+User-Agent ثم يُهشّون.
- Response:

```json
{
  "campaigns": [
    {
      "id": "507f1f77bcf86cd799439012",
      "revisionId": "507f1f77bcf86cd799439013",
      "placementKey": "home.hero",
      "type": "banner",
      "priority": 100,
      "content": {
        "title": "عنوان",
        "description": "وصف",
        "icon": null,
        "altText": "عنوان"
      },
      "media": {
        "id": "507f1f77bcf86cd799439014",
        "width": 1200,
        "height": 600,
        "urls": {
          "small": "/api/campaigns/media/507f1f77bcf86cd799439014/small",
          "medium": "/api/campaigns/media/507f1f77bcf86cd799439014/medium",
          "large": "/api/campaigns/media/507f1f77bcf86cd799439014/large",
          "original": "/api/campaigns/media/507f1f77bcf86cd799439014/original"
        }
      },
      "design": {},
      "cta": {},
      "links": [],
      "endsAt": "2026-06-30T00:00:00.000Z",
      "eligibilityToken": "<signed-token>",
      "eligibilityExpiresAt": "2026-06-01T00:05:00.000Z"
    }
  ],
  "emergencyStopped": false
}
```

- الطلب لا يسجل مشاهدة.
- لا تُعاد حقول الحالة الداخلية أو الاستهداف أو معرفات المالك أو نسخ غير منشورة.
- رمز الأهلية صالح خمس دقائق، مرتبط بالحملة والنسخة والمساحة والمنصة والإصدار والهوية والسياق.

### `GET /api/campaigns/media/:id/:variant`

- متاح للزوار، ويخدم فقط الوسائط الجاهزة المرتبطة بمكتبة حملات سوقك.
- المتغيرات المسموحة: `original`, `small`, `medium`, `large`.
- Cache: `public, max-age=300, stale-while-revalidate=3600`.
- لا يسجل تحميل الصورة مشاهدة أو نقرة.

### `POST /api/campaigns/:id/events`

- متاح للزوار والمستخدمين المصادق عليهم.
- Request:

```json
{
  "eligibilityToken": "<signed-token>",
  "eventId": "client-event-123",
  "eventType": "impression",
  "categoryId": null,
  "requestId": "request-123"
}
```

- أحداث العميل: `impression`, `click`, `close`, `dismiss`, `error`, `suppressed`. لا يقبل العميل إرسال `unique_view` أو `conversion`.
- يسجل الخادم `unique_view` ذريًا مع أول `impression` مؤهل لكل مستخدم/حملة/نسخة/مساحة، ويستنتج التحويلات من إجراءات داخلية موثوقة فقط.
- `eventId` وdedupe key تمنعان تكرار الحدث.
- الاستجابة عند الحدث الجديد: `201` `{ "ok": true, "eventId": "...", "duplicate": false }`.
- الاستجابة عند تكرار نفسه: `200` `{ "ok": true, "eventId": "...", "duplicate": true }`.
- رمز مزور/منتهي/مربوط بحملة أو هوية أو سياق آخر: `403`.
- لا تُسجل مشاهدة عند `/eligible`.

### واجهات CAM-008 للتحليلات الإدارية

| المسار | الصلاحية | الاستجابة |
|---|---|---|
| `GET /api/admin/campaigns/analytics/summary` | `campaigns_read` | مؤشرات الفترة والفترة السابقة المطابقة |
| `GET /api/admin/campaigns/analytics/timeseries` | `campaigns_read` | تجميع يومي أو أسبوعي بتوقيت `Asia/Aden` |
| `GET /api/admin/campaigns/analytics/campaigns` | `campaigns_read` | ترتيب وصفحات أداء الحملات |
| `GET /api/admin/campaigns/analytics/campaigns/:id` | `campaigns_read` | مؤشرات الحملة وتفصيل النسخ |
| `GET /api/admin/campaigns/analytics/breakdown` | `campaigns_read` | تجميع حسب المساحة أو المنصة أو الفئة أو المحافظة أو المدينة |
| `GET /api/admin/campaigns/analytics/export` | `campaigns_read` | CSV للملخص أو أداء الحملات؛ التصدير محدود بـ5,000 حملة ويعلن إذا بلغ السقف |

- الفلاتر الزمنية تقبل `today`, `day`, `7`, `30`, `90` أو `from/to`؛ الحد الأعلى للنطاق 366 يومًا، والنطاق نصف مفتوح `[from,to)` لمنع تكرار أحداث الحد الفاصل في المقارنة. `today` يبدأ عند منتصف الليل المحلي في `Asia/Aden`.
- `CTR = clicks / impressions`; `closeRate = (close + dismiss) / impressions`; `conversionRate = conversions / clicks`. عند مقام صفر تكون النسبة صفرًا.
- أحداث القياس append-only حاليًا ولا توجد سياسة إتلاف آلية؛ يجب اعتماد مدة الاحتفاظ قبل النشر. هذا قيد تشغيلي موثق وليس ضمانًا للاحتفاظ غير المحدود.

## 5. التزامن وIdempotency

- إنشاء النسخ وترقيمها مع transaction وشرط `revisionCounter`.
- نشر النسخة وتحديث الحملة في transaction واحدة.
- تحديث الحالة يستخدم شرط الحالة الحالية؛ التغيير المتزامن يعيد خطأ قابلًا لإعادة المحاولة.
- الأحداث append-only؛ فهرس فريد لـ`eventId` وdedupe key.
- الإيقاف العام محفوظ في `AdminCampaignEmergencyState`.
- `/config` لا يُخزن مؤقتًا ويعرض حالة الإيقاف العام؛ العملاء المستقبلية يجب أن تعيد التحقق من هذه الحالة قبل عرض payload مخزن.
- رموز الأهلية الحالية تنتهي خلال خمس دقائق، و`/events` يرفضها فورًا عند الإيقاف العام؛ لا يضمن هذا إخفاء حملة مرسومة مسبقًا من شاشة عميل دون إعادة تحقق.

## 6. الأمان والخصوصية

- النصوص تمنع `<>{}` وأحرف التحكم.
- الروابط الداخلية تبدأ `/` وليس `//`; الخارجية `http/https` فقط.
- لا يسمح بـ`javascript:` أو `data:` أو redirect غير آمن.
- لا يُخزن في الأحداث إلا hash هوية وبيانات سياق محدودة.
- رمز الأهلية موقّع بـHMAC؛ في الإنتاج يتطلب `ADMIN_CAMPAIGN_ELIGIBILITY_SECRET` ولا يستخدم سرًا ثابتًا في المصدر.
- عدم كشف تفاصيل الخطأ الداخلي للعامة.

## 7. حدود CAM-002 التاريخية

- تصف النقاط التالية حالة CAM-002 وقت تنفيذها، وليست وصفًا للحالة الحالية؛ أضيفت الواجهات الإدارية والتحليلات في مراحل لاحقة كما هو موضح في الأقسام أعلاه.
- التكرار المتقدم والميزانية نفذا في CAM-007 عبر الجماهير والجدولة وحجوزات الانتباه؛ هذه القائمة التاريخية لا تمثل الحالة الحالية.
- الاستهداف المتقدم نفذ في CAM-007؛ المعاملات غير المعروفة أو الحقول غير المدعومة تُرفض على الخادم.
- إصدارات التطبيق القديمة تتعامل مع حقول غير معروفة بصورة آمنة، لكن لا يطلب التطبيق الحملات في هذه المرحلة.

## واجهات CAM-009 للتجارب والرحلات

جميع المسارات التالية تحت `/api/admin/campaigns`، وتتطلب جلسة إدارة وصلاحية الحملات المحددة. تنشئ الكتابة سجلات تدقيق؛ ولا تعرض الواجهات العامة إعدادات التجارب أو الرحلات الداخلية.

| المسار | الصلاحية | الاستخدام |
|---|---|---|
| `GET /experiments` | `campaigns_read` | قائمة التجارب مع pagination والحالة |
| `POST /experiments` | `campaigns_write` | إنشاء تجربة مسودة مرتبطة بحملة |
| `GET /experiments/:id/revisions` | `campaigns_read` | مراجعات إعداد التجربة غير القابلة للتعديل |
| `POST /experiments/:id/revisions` | `campaigns_write` | إنشاء مراجعة بذراعين وتوزيع 100% ومقياس وحدود محددة |
| `GET /experiments/:id/report` | `campaigns_read` | تقرير الأذرع ونتيجة Fisher exact؛ يقبل `revisionId` اختياريًا |
| `POST /experiments/:id/activate` | `campaigns_publish` | بدء تشغيل مراجعة صالحة |
| `POST /experiments/:id/pause` | `campaigns_publish` | إيقاف التشغيل |
| `POST /experiments/:id/complete` | `campaigns_publish` | إنهاء التشغيل |
| `POST /experiments/:id/decision` | `campaigns_publish` | حفظ قرار يدوي وسبب؛ لا يوجد فائز تلقائي |
| `POST /experiments/:id/archive` | `campaigns_publish` | أرشفة التجربة |
| `GET /sequences` | `campaigns_read` | قائمة الرحلات |
| `POST /sequences` | `campaigns_write` | إنشاء رحلة مسودة بمفتاح ثابت وأولوية |
| `GET /sequences/:id/revisions` | `campaigns_read` | مراجعات الرحلة |
| `POST /sequences/:id/revisions` | `campaigns_write` | إنشاء نسخة ثابتة للمدخل والشروط والخطوات |
| `GET /sequences/:id/stats` | `campaigns_read` | أعداد الملتحقين وحالات الرحلة |
| `GET /sequences/:id/campaign-options` | `campaigns_read` | خيارات الحملات المؤهلة لخطوات الرحلة |
| `POST /sequences/:id/activate` | `campaigns_publish` | تفعيل مراجعة صالحة |
| `POST /sequences/:id/pause` | `campaigns_publish` | إيقاف الرحلة |
| `POST /sequences/:id/archive` | `campaigns_publish` | أرشفة الرحلة |

- المراجعة التجريبية تقبل متغيرين بالضبط بمفاتيح ومراجعات مختلفة، نسبًا صحيحة من 1–99 مجموعها 100، ومراجعتين منشورتين للحملة نفسها تتطابقان في الأهلية. المقياس `unique_ctr` أو `unique_conversion_rate`، الحد 20–10,000، والمدة 7–90 يومًا.
- تقرير القرار يستخدم Fisher exact ثنائي الطرف، α=0.05، ويمنع اعتماد متغير فائز قبل إكمال المدة والحد الأدنى وبلوغ الدلالة الإحصائية. القرار اليدوي «لا فائز» يحتاج سببًا أيضًا.
- مراجعة الرحلة تقبل `entryEvent=user_registered`، وهدف خروج موثقًا، ومدة انتهاء 1–365 يومًا، و0–365 يومًا للتهدئة، و1–20 خطوة فريدة. شروط الخطوة: `always`, `account_unverified`, `no_active_store`؛ وسياسة الشرط غير المتحقق `wait`, `skip`, أو `exit`.
- حدث الدخول لا يُقبل من العميل العام؛ ينشأ خادميًا بعد التسجيل، ويعاد فحص triggers المعلقة. لا تنتقل الخطوة إلا بعد حدث `impression` مؤهل. لا يتيح CAM-009 إرسال Push أو تسجيل مشاهدة من المعاينة.

## CAM-010 — واجهات Web Push

### موافقة المستخدم

- `GET /api/auth/campaign-push-consent` — يتطلب جلسة مستخدم، ويعيد `{ "enabled": false, "updatedAt": null }` افتراضيًا.
- `PUT /api/auth/campaign-push-consent` — يتطلب `{ "enabled": boolean }`؛ التفعيل مرفوض ما لم يوجد اشتراك Web Push مسجل.
- الموافقة التسويقية مستقلة عن تفضيلات الإشعارات التشغيلية. إيقافها لا يحذف اشتراك Web Push ولا يوقف إشعارات الطلبات أو الرسائل.

### إدارة الإرسال

| المسار | الصلاحية | الاستخدام |
|---|---|---|
| `GET /api/admin/campaign-push/status` | `campaigns_read` | حالة النقل، دون كشف أسرار VAPID. |
| `GET /api/admin/campaign-push/jobs` | `campaigns_read` | سجل مهام الإرسال وصفحات حتى 50؛ لا يعيد مفاتيح idempotency أو معرفات المستخدمين. |
| `GET /api/admin/campaign-push/estimate` | `campaigns_read` | حد أعلى تقريبي للمستخدمين الموافقين ذوي الاشتراك. |
| `POST /api/admin/campaign-push/test` | `campaigns_publish` | اختبار إلى حساب المدير نفسه فقط. |
| `POST /api/admin/campaign-push/jobs` | `campaigns_publish` | جدولة نسخة Push المنشورة الحالية بمفتاح idempotency، ضمن نافذة الحملة وبحد أقصى 90 يومًا. |
| `POST /api/admin/campaign-push/jobs/:id/cancel` | `campaigns_publish` | إلغاء مهمة مجدولة أو جارية؛ قد يكتمل طلب مزود بدأ بالفعل. |

- العامل الدائم يعيد التحقق من النسخة المنشورة والحملة والإيقاف الطارئ وموافقة المستخدم والاشتراك والأهلية قبل الإرسال.
- الحالة `unknown` لا يعاد إرسالها تلقائيًا. تعاد فقط الأخطاء المؤكدة القابلة لإعادة المحاولة مع backoff محدود.
- لا ينتج عن الإرسال حدث `impression`. نقرة Push تسجل كحدث خادمي `push_click` منفصل عن CTR الويب.
- `POST /api/campaigns/push-click` يتطلب مصادقة ومفتاح CSRF؛ عامل الخدمة يجلب الرمز من `/api/csrf-token` قبل تسجيل النقرة.
- وجهة الإشعار مسار داخلي من الأصل نفسه فقط. Native Push مؤجل إلى CAM-012.
- النقل المحلي `ADMIN_CAMPAIGN_PUSH_TRANSPORT=mock` يقبل الرسائل الوهمية في `NODE_ENV` غير الإنتاج فقط؛ لا يسمح باستخدامه في الإنتاج.
- سجلات المستلمين تحذف بعد 90 يومًا، وحالة التكرار بعد انتهاء الحملة بـ31 يومًا على الأقل. مهام الإرسال لا تحمل TTL. فهارس النماذج الجديدة تدخل خطة `prelaunchIndexes.js` الآلية، ويجب تطبيقها ضمن مسار الفهارس المعتمد قبل التفعيل.

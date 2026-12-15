# حالة تنفيذ حملات سوقك — CAM-000

## الحالة الحالية

**CAM-000: مكتمل توثيقًا ومرفوع على الفرع المستقل.**

لا يبدأ CAM-001 تلقائيًا.

## نطاق هذه المرحلة

- فحص source فقط؛ لم تُعدل أي ملفات برمجية أو قاعدة بيانات أو إعدادات إنتاج.
- إنشاء ملفات توثيق Markdown فقط.
- فرع مستقل `feature/admin-campaign-manager`.
- أحدث `main` بعد fetch: `92ffe17`.
- فرع Native بعد fetch: `65d45ff`.

## التحقق المنجز

- تم فحص حالة Git والعمل المحلي وحفظه دون تعديل.
- تم إنشاء worktree مستقل من `origin/main`.
- تم فحص فرع Native في detached worktree دون تعديل.
- تم تتبع مسارات الإعلانات المدفوعة من الموديلات إلى APIs والواجهات والتطبيق.
- تم حصر 11 بانرًا ثابتًا ومحتوى شركاء وin-feed ومحتوى وظيفي.
- تم فحص صلاحيات الأدمن، audit، uploads، push، notifications، scheduler، المستخدم، الفئات، المدن والمحافظات.
- تم توثيق البنية المقترحة، الترحيل، المراحل، والقبول.

## ما تم التحقق منه

- بيانات الإعلانات المدفوعة موجودة فعليًا في `PurchaseRequest`, `Plan`, `AdCampaignImpression`.
- placement/interstitial ونافذة التفعيل والتدوير والتكرار للمسجلين موجودة.
- الويب والتطبيق يستهلكان placement API.
- التطبيق Native يدعم RTL/dark ويستخدم SecureStore، لكنه لا يدعم Native Push.
- يوجد Web Push وتفضيلات إدارية عامة، لكنه ليس نظام حملة.
- موجودة صلاحيات ومراجعة إدارية، مع عدم وجود permission مستقل للحملات.

## ما هو مقترح

- نماذج حملات إدارية مستقلة، placement registry، target engine، scheduler، event pipeline، A/B، sequences، emergency stop، وواجهات جديدة.
- فصل كامل بين مجموعات الإعلانات المدفوعة والحملات الإدارية.
- ترحيل تدريجي بمسارات feature flags وrollback.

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

## جاهزية الانتقال

جاهز للانتقال إلى CAM-001 بعد مراجعة المالك للوثائق واعتماد ترتيب التنفيذ والفصل المعماري. لا يبدأ التنفيذ تلقائيًا.

## التحقق من Git

- الفرع: `feature/admin-campaign-manager`.
- الالتزام الأساسي: `b3fe126` بالرسالة `docs(campaigns): complete CAM-000 audit and implementation specification`.
- الفرع مرفوع إلى `origin/feature/admin-campaign-manager`.
- الملفات المعدلة في الالتزام الأساسي: Markdown داخل `docs/campaigns` فقط.
- لا تعديل في frontend/backend/mobile.
- لا merge إلى `main`.

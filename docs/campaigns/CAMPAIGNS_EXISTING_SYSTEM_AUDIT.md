# مراجعة النظام الحالي — CAM-000

> أقسام CAM-000 أدناه لقطة تاريخية قبل التنفيذ. إعادة التحقق ونتيجة الترحيل الحالية موثقتان في §11.

> التحقق أدناه من الفرع `main` عند الالتزام `92ffe17` ومن فرع `feature/native-android` عند `65d45ff`. ما لا يوجد في الكود مُسمى صراحةً «غير متحقق».

## 1. ملخص تنفيذي

- يوجد نظام إعلانات مدفوعة فعلي مبني على `PurchaseRequest`, `Plan`, `Ad`, `AdCampaignImpression` ومسارات `/api/purchase-requests/campaigns`.
- النظام الحالي يدعم فقط placement/interstitial ضمن باقات featured، وله نافذة، مواضع، تدوير، تأخير، تكرار مقيد للمستخدمين، وعمليات إدارية محدودة.
- لا يوجد حاليًا نموذج مستقل للحملات الإدارية، ولا محرر حملات، ولا مساحة عامة أو استهداف شامل أو تحليلات حملة أو A/B أو حملات متسلسلة.
- تطبيق React Native يستهلك نفس مسار placement، ويعرض بانرات وخدمات ثابتة داخل الكود، لكنه لا يطبق interstitial أو Push أو حملات إدارية مستقلة.
- الفصل المطلوب يحتاج نموذجًا ومساراتًا جديدة؛ لا يمكن إعادة استخدام `PurchaseRequest` كحامل للحملات الإدارية دون فصل منطقي ومادي.

## 2. الإعلانات المدفوعة الحالية

| العنصر | الدليل | النتيجة |
|---|---|---|
| الطلب والباقة | [PurchaseRequest.js](../../backend/src/models/PurchaseRequest.js), [Plan.js](../../backend/src/models/Plan.js) | طلب شراء ترويج مرتبط بمستخدم وإعلان وباقة |
| أنواع الخدمة | [adCampaigns.js](../../backend/src/utils/adCampaigns.js) | `featured`, `placement`, `interstitial` |
| المساحات | [purchaseRequests.js](../../backend/src/routes/purchaseRequests.js) | `home`, `between_ads`, `category` |
| التكرار | [AdCampaignImpression.js](../../backend/src/models/AdCampaignImpression.js) | مفتاح فريد `(campaignId,userId)` ونافذة `nextEligibleAt` |
| العرض العام | [SponsoredAdSlot.jsx](../../frontend/src/components/SponsoredAdSlot.jsx), [InterstitialCampaign.jsx](../../frontend/src/components/InterstitialCampaign.jsx) | طلبات عامة؛ تدوير؛ تأخير؛ تكرار محلي |
| التطبيق الأصلي | `feature/native-android:mobile/src/api/marketplace.ts`, `feature/native-android:mobile/src/features/marketplace/SponsoredSlot.tsx` | placement فقط |
| الاختبارات | [adCampaigns.test.js](../../backend/test/adCampaigns.test.js), [sponsoredAds.test.js](../../frontend/src/lib/__tests__/sponsoredAds.test.js) | يغطيان صلاحيات الإدارة، المؤهلية، التدوير، والتكرار الجزئي |

المخاطر: `AdCampaignImpression` ينشئ المستخدمون فقط؛ الزوار لا يحصلون على سجل خادم، ومعدل التكرار المحلي قابل للمسح. لا توجد مشاهدات فريدة أو نقرات أو CTR أو تحويلات.

## 3. حصر المحتوى التسويقي الحالي

الجدول التالي يحصر عناصر الواجهة الفعلية؛ جميع النصوص والتحركات مذكورة بحسب الكود، وليس حسب بيانات الإنتاج.

| العنصر | النص/الإجراء | الملف والمسار | الموضع | التصنيف |
|---|---|---|---|---|
| الترويج المدفوع | «خلّ إعلانك يلفت الانتباه» / «استكشف الترويج» | [serviceFeatureBanners.js](../../frontend/src/lib/serviceFeatureBanners.js), [ServiceFeatureCarousel.jsx](../../frontend/src/components/ServiceFeatureCarousel.jsx) | الصفحة الرئيسية؛ صفحة `/seller/featured-ad` | مدفوع محمي؛ لا يُرحّل كنظام حملة إدارية |
| الشراء الآمن | «تعرّف على الشراء الآمن» | [serviceFeatureBanners.js](../../frontend/src/lib/serviceFeatureBanners.js), [Home.jsx](../../frontend/src/pages/Home.jsx), [Partners.jsx](../../frontend/src/pages/Partners.jsx) | الرئيسية، صفحة الخدمة، الشركاء، تذييل | مختلط: هوية شريك ووظيفة أساسية |
| إنشاء المتاجر | «أنشئ مساحة خاصة لمتجرك» | [serviceFeatureBanners.js](../../frontend/src/lib/serviceFeatureBanners.js) | الرئيسية؛ `/seller/store/create` | تسويقي إداري قابل للترحيل مع الحفاظ على مسار الإنشاء |
| صناعات سوقك | «منتجاتك المنزلية تستحق الظهور» | [serviceFeatureBanners.js](../../frontend/src/lib/serviceFeatureBanners.js) | الرئيسية؛ `/family-production/register` | تسويقي إداري قابل للترحيل |
| الخدمات الرقمية/تمام باي | «خدمات الدفع الإلكتروني وتمام باي» | [serviceFeatureBanners.js](../../frontend/src/lib/serviceFeatureBanners.js), [Partners.jsx](../../frontend/src/pages/Partners.jsx) | الرئيسية؛ `/wallet-services`؛ الشركاء | مختلط؛ الشريك مستقل ويجب الحفاظ على النص والحدود |
| توثيق الحساب | «وثّق حسابك في سوقك» | [serviceFeatureBanners.js](../../frontend/src/lib/serviceFeatureBanners.js) | الرئيسية؛ `/seller/verification` | تسويقي إداري قابل للترحيل؛ الوظيفة الأساسية تبقى |
| خدمات البائع | «خدمات البائع في سوقك» | [serviceFeatureBanners.js](../../frontend/src/lib/serviceFeatureBanners.js) | الرئيسية؛ `/seller/subscriptions` | تسويقي إداري قابل للترحيل |
| المحفظة | «تابع محفظتك ومعاملاتك» | [serviceFeatureBanners.js](../../frontend/src/lib/serviceFeatureBanners.js) | الرئيسية؛ `/wallet` | تسويقي إداري؛ لا يغير الحسابات |
| السفراء والإحالات | «شارك سوقك واكسب من الإحالات» | [serviceFeatureBanners.js](../../frontend/src/lib/serviceFeatureBanners.js), [Home.jsx](../../frontend/src/pages/Home.jsx) | الرئيسية؛ `/referrals`؛ في-feed | تسويقي إداري قابل للترحيل |
| المزادات | «شارك في مزادات سوقك» | [serviceFeatureBanners.js](../../frontend/src/lib/serviceFeatureBanners.js), [Home.jsx](../../frontend/src/pages/Home.jsx) | الرئيسية؛ `/auctions` | مختلط؛ المحتوى قابل للترحيل والوظيفة مستقلة |
| تسعيرة سوقك | «تسعيرة سوقك للتجار والموردين» | [serviceFeatureBanners.js](../../frontend/src/lib/serviceFeatureBanners.js) | الرئيسية؛ `/quote-requests` | تسويقي إداري قابل للترحيل |
| وجدت منتجًا خارج سوقك؟ | «اطلب من البائع إضافته إلى سوقك وأكمل الصفقة...» | [Home.jsx](../../frontend/src/pages/Home.jsx), `feature/native-android:mobile/src/features/marketplace/HomePromotions.tsx` | في-feed في الويب والتطبيق | تسويقي إداري قابل للترحيل |
| بانر الشركاء | أمانة + تمام باي | [Home.jsx](../../frontend/src/pages/Home.jsx), [Partners.jsx](../../frontend/src/pages/Partners.jsx), `feature/native-android:mobile/src/features/marketplace/HomePromotions.tsx` | الرئيسية | مختلط؛ الهوية والحدود يجب الحفاظ عليها |
| بطاقات في-feed | الإحالات والشراء الآمن | [Home.jsx](../../frontend/src/pages/Home.jsx), `feature/native-android:mobile/src/features/marketplace/HomePromotions.tsx` | بين نتائج الرئيسية | تسويقي إداري قابل للترحيل |
| مزادات تنتهي قريبًا | «مزادات تنتهي خلال 24 ساعة» | [Home.jsx](../../frontend/src/pages/Home.jsx), `feature/native-android:mobile/src/features/marketplace/HomeScreen.tsx` | أعلى/feed الرئيسي | محتوى ديناميكي وظيفي؛ لا يُرحّل كحملة دعائية |
| المتاجر الموثقة | عرض المتاجر الموثقة | [Home.jsx](../../frontend/src/pages/Home.jsx), `feature/native-android:mobile/src/features/marketplace/HomeScreen.tsx` | الرئيسية | وظيفة اكتشاف؛ يجب الاحتفاظ بها |
| الإعلانات الممولة | «إعلان ممول» | [SponsoredAdSlot.jsx](../../frontend/src/components/SponsoredAdSlot.jsx), [InterstitialCampaign.jsx](../../frontend/src/components/InterstitialCampaign.jsx), `feature/native-android:mobile/src/features/marketplace/SponsoredSlot.tsx` | الرئيسية، البحث، الفئات، Popup | إعلانات مدفوعة محمية |

### عناصر إضافية مكتشفة

- `WelcomePromotionSummary` و`AdminWelcomePromotion` يمثلان تمييزًا ترحيبيًا مرتبطًا بالإعلانات، وليس حملة إدارية مستقلة.
- `ExpiringAuctions`, `VerifiedStores`, `PlatformReviews`, و`IncompleteActions` عناصر وظيفية/معلوماتية وليست حملات إدارية، ويجب عدم حذفها عند ترحيل البانرات.
- التذييل يحتوي روابط ثابتة للشراء الآمن؛ هذه روابط تنقل أساسية وليست موضعًا دعائيًا مستقلًا.

## 4. المسارات والواجهات

- الويب: `Home`، `CategoryPage`، `SearchResults`، `MainLayout`، `ServiceFeatureCarousel`، `SponsoredAdSlot`، `InterstitialCampaign`.
- التطبيق: `HomeScreen`, `HomePromotions`, `SponsoredSlot`, `marketplace.ts`, `api/client.ts`.
- الخادم: `purchaseRequests`، `adCampaigns`، `AdCampaignImpression`، `AdminPushNotification`، `pushService`، `notificationService`.
- الإدارة: `AdminMessaging` و`adminMessages` يديران رسائل عامة وPush فوريًا، لكنهما ليسا محرر حملات ولا يدعمان الجدولة أو الاستهداف أو الإحصاءات.

## 5. المكونات القابلة لإعادة الاستخدام

| المكون | الاستخدام المباشر | المطلوب توسيعه/فصلّه |
|---|---|---|
| `adminAudit` + `AdminAuditLog` | سجل عمليات إداري | إضافة موارد/أفعال/نتائج وتغييرات متغيرة للحملات |
| `adminPermissions` + `requireRole` | صلاحيات الأدمن والمشرف | إضافة permission مستقل مثل `campaigns`؛ لا استخدام `ads` |
| `AdminLayout` | هيكل لوحة الإدارة والروابط | إضافة قسم حملات وتوجيهات صفحات |
| `imageUploadService`/upload pipeline | التحقق والضغط والمتغيرات | مساحة مخصصة للوسائط وإدارة أصول وتدقيق حذف |
| `pushService`/`notificationService` | Web Push وتفضيلات المستخدم | جدولة، دفعات، إلغاء، تقارير، Native Push |
| `untrustedExternalLink` | تأكيد رابط خارجي | تحقق خادم وتسمية نطاقات وسياسة redirect |
| `Category`, `City`, `Governorate`, `User`, `StoreProfile` | بيانات الاستهداف | علاقات ومؤشرات وحدود؛ لا نسخ البيانات |
| `SystemSettings` | إعدادات عامة | مفاتيح حملات بعد اعتمادها |
| `AdminPushNotification` | سجل Push سريع | لا يُستخدم كحملة؛ يُستبدل/يربط فقط بعد تصميم مستقل |

## 6. التطبيق React Native

تم التحقق من بنية Expo Router، الشاشات في `mobile/app`, API محمي بتوكنات، جلسة مشفرة في SecureStore، RTL قسري، dark mode، وواجهة قائمة على FlatList.

- الشاشات المنفذة: الرئيسية، البحث، الإضافة، الرسائل، الحساب، المتاجر، الفئات، النتائج، تفاصيل الإعلان، المزادات، تفاصيل المزاد، المتجر.
- التنقل: Expo Router، tabs، ومسارات ديناميكية.
- الترويج: carousel ثابت، بطاقات إحالات/شراء آمن، شركاء، مزادات تنتهي، متاجر موثقة.
- الإعلانات المدفوعة: placement عبر `/api/purchase-requests/campaigns?position=...`.
- الاتصال: timeout، retry، تقليل الطلبات، تحقق بيانات، وBearer للعمليات المصادقة.
- الجلسة: refresh token مشفر، استعادة، rotation، logout، وحذف بيانات خاصة.
- الروابط: تنقل داخلي؛ لا توجد روابط خارجية عامة ضمن سطح الحملات المدروسة.
- Push: لا يوجد expo-notifications ولا تسجيل Native Push في الحزمة؛ الواجهة تعرض إشعارات غير متاحة.
- إصدار التطبيق: `app.json` يحدد `0.1.0`، لكن لا توجد قناة API موثقة لإصدار التطبيق في طلبات الحملات.
- الأداء: يتجنب التحديث عند عدم التركيز، يحدّ من render، ويحسب ظهور العروض؛ يظل مناسبًا للربط التدريجي.

## 7. البيانات المتاحة للاستهداف

متاحة: `role`, `createdAt`, `lastSeen`, `isOnline`, `isVerifiedSeller`, `verificationStatus`, `phoneVerifiedAt`, `isDisabled`, `isDeleted`, `notificationPrefs`, `pushSubscriptions`, `storeProfile`; فئات، مدن ومحافظات.

غير متاحة أو غير موثقة: عمر الحساب كحقل مقاس، مستوى نشاط حساب مُوحد، إصدار/منصة التطبيق في API، مشاهدة حملات سابقة، متجر مؤكد كعلاقة موحدة، وسجل أداة/زائر موثق.

## 8. الجدولة والتخزين المؤقت

الخادم يستخدم `setInterval` لأعمال الإعلانات المجدولة، التنظيف، العمولات، المزادات، وأعمال أخرى. لا توجد مكتبة جدولة مركزية أو queue. الحملات الإدارية الجديدة يجب أن تستخدم scheduler مدققًا مع idempotency، ولا تعتمد على توقيت عملية Node الوحيدة.

## 9. المخاطر والتعارضات

- خطر دمج البيانات المالية/الترويجية: `PurchaseRequest` يربط الدفع والإعلان.
- خطر إظهار حملتين منبثقتين: الويب يملك `InterstitialCampaign` واحدًا، لكن لا توجد سياسة عامة مركزية.
- خطر تكرار القياس: لا يوجد حدث نقر أو مشاهدة فريدة.
- خطر اعتماد الزوار على localStorage: قابل للمسح والتلاعب.
- خطر روابط خارجية غير موثقة: تحقق الواجهة فقط لا يضمن سلامة الخادم.
- خطر Push: يوجد Web Push، ولا Native Push؛ الإعدادات الحالية لا تغطي حملة مقسمة.
- خطر إيقاف النظام: الفشل في endpoint الحالي يُسجل ولا يوقف الواجهة، لكن لا توجد سياسة fallback موحدة.

## 10. عوائق التحقق

- لا توجد بيانات إنتاج أو بيئة متصلة في الفحص؛ لذلك لم يُتحقق من بيانات فعلية أو إعدادات VAPID أو حجم الحملات.
- لم تُنفذ اختبارات شاملة؛ تم الرجوع إلى اختبارات مخصصة موجودة ومراجعة مصدرية.
- الفرع الأصلي فحص في worktree منفصل دون تعديل.

## 11. إعادة التحقق والتصنيف — CAM-006

المصادر أدناه هي المواضع القديمة قبل الترحيل. التصنيف يخص المحتوى الترويجي، ولا يعني نقل الوظيفة الأساسية أو تعديل بياناتها.

| المحتوى | المصدر/المكوّن والصفحة | التصنيف | مفتاح CAM-006 | المساحة |
|---|---|---|---|---|
| الشراء الآمن في بطاقة الخدمة | `frontend/src/lib/serviceFeatureBanners.js`, `ServiceFeatureCarousel.jsx`, `/secure-deal-explanation` | مختلط: البطاقة تسويقية؛ مسار الشرح والوساطة وظيفة باقية | `legacy-service-secure-deal` | `home.services`, `service.secure-deal` |
| إنشاء متجر | `serviceFeatureBanners.js`, `ServiceFeatureCarousel.jsx`, `/seller/store/create` | تسويقي قابل للترحيل؛ نموذج الإنشاء محفوظ | `legacy-service-store` | `home.services`, `service.store` |
| صناعات سوقك | `serviceFeatureBanners.js`, `ServiceFeatureCarousel.jsx`, `/family-production/register` | تسويقي قابل للترحيل؛ التسجيل محفوظ | `legacy-service-family-production` | `home.services`, `service.family-production` |
| الخدمات الرقمية وتمام باي | `serviceFeatureBanners.js`, `ServiceFeatureCarousel.jsx`, `/wallet-services`, `Partners.jsx` | مختلط: تعريف الشريك/الخدمات تسويقي؛ مسارات الطلب ومعلومة الدفع الحالية محفوظة | `legacy-service-wallet-services` | `home.services`, `service.wallet-services` |
| توثيق الحساب | `serviceFeatureBanners.js`, `ServiceFeatureCarousel.jsx`, `/seller/verification` | تسويقي قابل للترحيل؛ إجراء التوثيق محفوظ | `legacy-service-verification` | `home.services`, `service.verification` |
| خدمات البائع | `serviceFeatureBanners.js`, `ServiceFeatureCarousel.jsx`, `/seller/subscriptions` | تسويقي قابل للترحيل؛ وظائف البائع محفوظة | `legacy-service-seller-services` | `home.services`, `service.seller-services` |
| المحفظة | `serviceFeatureBanners.js`, `ServiceFeatureCarousel.jsx`, `/wallet` | مختلط: البطاقة تسويقية؛ الأرصدة والمعاملات ليست حملة | `legacy-service-wallet` | `home.services`, `service.wallet` |
| السفراء والإحالات | `serviceFeatureBanners.js`, `ServiceFeatureCarousel.jsx`, `/referrals` | مختلط: الدعوة تسويقية؛ الأهلية والعمولات محمية | `legacy-service-referrals` | `home.services`, `service.referrals` |
| المزادات | `serviceFeatureBanners.js`, `ServiceFeatureCarousel.jsx`, `/auctions` | مختلط: البطاقة تسويقية؛ المزادات والعروض ديناميكية وظيفية | `legacy-service-auctions` | `home.services`, `service.auctions` |
| تسعيرة سوقك | `serviceFeatureBanners.js`, `ServiceFeatureCarousel.jsx`, `/quote-requests` | مختلط: البطاقة تسويقية؛ الطلبات والعروض الأساسية محفوظة | `legacy-service-quote-requests` | `home.services`, `service.quote-requests` |
| تعريف الشركاء | `frontend/src/pages/Home.jsx`, `Amana-Logo.svg`, `tmam-full-logo.png`, `/partners` | مختلط: عرض الشركاء قابل للإدارة؛ الأسماء والهوية والصفحة محفوظة | `legacy-home-partners` | `home.partner` |
| بطاقة الإحالات في الموجز | `Home.jsx`, صفحة الرئيسية `/` | تسويقي قابل للترحيل؛ الرابط والنظام محفوظان | `legacy-home-referrals-feed` | `home.feed` |
| بطاقة الشراء الآمن في الموجز | `Home.jsx`, صفحة الرئيسية `/` | مختلط: البطاقة تسويقية؛ وظيفة الوساطة محفوظة | `legacy-home-secure-deal-feed` | `home.feed` |
| الترويج المدفوع | `serviceFeatureBanners.js`, `ServiceFeatureCarousel.jsx`, `SponsoredAdSlot.jsx`, `/seller/featured-ad` | خدمة مدفوعة محمية؛ لا تُرحّل ولا تتغير | — | مساحة مدفوعة مستقلة |
| مزادات تنتهي، المتاجر الموثقة، تقييم المنصة والتنقل | `Home.jsx` ومكونات البيانات/الروابط | وظيفة أو معلومات أساسية؛ تبقى خارج الحملات | — | لا تُرحّل |
| عروض React Native الثابتة | `HomePromotions.tsx`, `HomeScreen.tsx` في التطبيق الأصلي | محتوى قديم خارج نطاق CAM-006 بسبب منع تعديل التطبيق؛ يتطلب مرحلة Native مخصصة | — | لم تُرحّل في Web CAM-006 |

### نتيجة إعادة التحقق

- كتالوج Web الفعلي يضم 13 مفتاحًا ثابتًا وفريدًا. قاعدة review محلية معزولة تحتوي 13 حملة منشأة ومنشورة؛ لم يُستخدم اتصال أو بيانات إنتاج.
- الإزالة تخص التعريفات/البطاقات التسويقية التي استُبدلت في Web فقط. صفحات الخدمة والروابط والرفوف الديناميكية والإعلانات المدفوعة لم تُحذف.
- اختبار eligibility المعزول يثبت 10 نتائج لمساحة الخدمات، ونتيجة للشركاء، ونتيجتين للموجز بعد تصفية المرشحين حسب النسخة الحالية ومساحة العرض.
- مراجع المصدر القديمة تبقى هنا للتدقيق؛ لا يعني ذلك أن ملف `serviceFeatureBanners.js` ما زال موجودًا في الشجرة الحالية.
- اعتماد بصري شامل ومراجعة المالك مؤجلان إلى CAM-013؛ هذا الجرد ليس اعتمادًا نهائيًا.

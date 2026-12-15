# مراجعة النظام الحالي — CAM-000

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

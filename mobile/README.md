# سوقك لأندرويد

تطبيق React Native عربي باستخدام Expo SDK 58 وTypeScript وExpo Router. معرف نسخة التطوير هو `com.souqak.yem.dev`. يعتمد التطبيق على حزم `mobile/package-lock.json` ويستخدم شعار سوقك الموجود في `frontend/public/pwa/icon-512x512.png` عبر نسخة محلية ضمن `assets/`.

## بنية التطبيق

مرجع الواجهة لجميع المراحل هو موقع سوقك على الهاتف. راجع [قواعد تطوير التطبيق](AGENTS.md) قبل تغيير الواجهات.

تعتمد واجهة السوق على `FlatList` وطبقة API الحالية. تستخدم الصفحة الأقسام من `/api/categories/main`، والإعلانات والبحث الأساسي من `/api/ads`، والمتاجر من `/api/stores/discovery/verified` بمؤشر، والمزادات من `/api/auctions`، والحملات من `/api/purchase-requests/campaigns`. يعيد العميل البدء من الصفحة الأولى عند تغير مراجعة الأولوية، ويستبعد التكرار بين الصفحات. موضعا الحملات في قائمة الرئيسية بعد الإعلان الرابع والثاني عشر.

تستخدم الرئيسية تقييم المنصة من `/api/platform-reviews/stats`، وتعرض الإحالات بعد الإعلان العاشر والشراء الآمن بعد الإعلان العشرين عند توفر إعلان تالٍ. يمكن إعادة توليد رسومات الموقع المستخدمة في التطبيق عبر `node mobile/scripts/generate-marketplace-art.mjs` بعد تثبيت اعتماديات الويب والخادم محليًا. تفاصيل المقارنة والقياس في [مراجعة NAT-005-FIX](docs/NAT-005-FIX.md).

يحفظ التطبيق معاينة عامة لصفحة الإعلانات الأولى لمدة ست ساعات دون السعر أو المخزون، ويخفي بيانات البيع الحساسة للعمر عندما تتجاوز نتيجة القراءة 90 ثانية. تأتي الصور المصغرة من نطاق API المعتمد ومسار الرفع العام، دون ترويسات مصادقة. مسارات البحث والأقسام والإعلان والمتجر والمزاد للقراءة فقط. تبقى الخدمات التي تؤجلها المرحلة ظاهرة دون روابط تنفيذية.

للتجربة المعزولة شغّل `node mobile/scripts/local-api.mjs --auth-fixtures --market-fixtures` من جذر المستودع، ثم `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test mobile/scripts/test-marketplace.mjs` مع استمرار الخادم المحلي.

لقياس نسخة Android محلية مستقلة، شغّل `node mobile/scripts/build-performance.mjs local` ثم `node mobile/scripts/measure-performance.mjs local 5` من جذر المستودع. اترك خادم البيانات الاصطناعية قيد التشغيل ووصل Galaxy M31 عبر USB. يستخدم البناء معرف `com.souqak.yem.perf` وحزمة Hermes مضمّنة وتوقيع التطوير المحلي. يحفظ البناء والتقارير في `mobile/.perf-build/` و`mobile/.expo/nat005-perf/`. عند نقص اعتماديات Gradle المثبتة استخدم الخيار `--download` لأمر البناء مرة واحدة.

- `app/` لمسارات Expo Router، مع Native Stack في الجذر وTabs في `app/(tabs)/`.
- `src/design/` لألوان المظهر ودلالات الحالات والمسافات والخطوط والحواف والظلال. يحمّل Expo Font وزني IBM Plex Sans Arabic المحليين من `assets/fonts/` مع ترخيص SIL OFL. [مصدر أصول الخط](https://github.com/google/fonts/tree/702964cf46bd1bf33d0745d24bbaac33edf8b8af/ofl/ibmplexsansarabic)
- `src/components/` للمكونات المشتركة وحالات التحميل والفراغ والخطأ، و`src/features/foundation/` لمحتوى الشاشات التأسيسية.
- `src/navigation/` لعقد حالة الزائر والمستخدم وأهلية المتجر، ونموذج تبويبات التنقل. تُحفظ حالة التبويب خلال تغير الوجهة، ويتبع زر الرجوع سجل التبويبات.
- `src/api/` لعميل القراءة وعقود API وفئات الأخطاء. `src/data/` لدورة حياة TanStack Query ومفاتيح الاستعلامات. `src/storage/` للبيانات العامة وتفضيلات المظهر فقط.
- `tests/` لاختبارات نموذج التنقل وحالات المظهر والأزرار وعقود API وسياسة المحاولات والتخزين المؤقت باستخدام مشغل Node.

يتبع المظهر إعداد النظام افتراضيًا. يتيح زر المظهر في قائمة الرئيسية أو رأس الشاشات المشتركة اختيار فاتح أو داكن ويحفظ الاختيار للجلسة التالية. يبدأ التطبيق بالتحقق من الجلسة المحفوظة ويستمد الهوية وأهلية المتجر من الخادم.

## API محلي على الهاتف عبر USB

تجد نتائج تدقيق الاعتماديات ومتطلبات الفهارس والمعاملات في [تقرير الأمان](docs/SECURITY_REVIEW.md).

من جذر المستودع في PowerShell، ثبّت حزم الخادم من ملف القفل وشغّل المشغّل المحلي.

```powershell
npm.cmd ci --prefix backend --omit=dev
node mobile/scripts/local-api.mjs
```

يستخدم المشغّل `mongod` المتاح في `PATH` أو المسار المحدد في `SOUQAK_LOCAL_MONGOD`. يشغّل MongoDB كمجموعة نسخ أحادية العقدة على `127.0.0.1:27103` لدعم معاملة توثيق الهاتف. يستخدم قاعدة `souqak_nat_004b` وملفات محلية داخل `mobile/.expo/nat-003/`. يشغّل Express على `127.0.0.1:5000` ويمنع اتصالاته الصادرة خارج قاعدة الاختبار. يرفض التشغيل عند وجود ملفات بيئة يمكن أن يحمّلها الخادم. استخدم Ctrl+C لإيقاف المشغّل.

### اختبار مصادقة Native

شغّل `node mobile/scripts/local-api.mjs --auth-fixtures` من جذر المستودع لتوليد الحسابات الاصطناعية. تُحفظ مفاتيح JWT وكلمة مرور الاختبار العشوائية في `mobile/.expo/nat-003/auth-local.json` المستبعد من Git كي تستمر الجلسات عند إعادة تشغيل Express. يشمل الاختبار الأسماء `Nat-Member` و`Nat-Owner` و`Nat-Family` و`Nat-Blocked` و`Nat-Deleted` و`Nat-Reset` و`Nat-Locked`. حساب البريد التجريبي هو `nat004a-owner@example.invalid` وتطبق عليه سياسة الحسابات المُدارة الحالية. شغّل `node --test mobile/scripts/test-native-auth.mjs` مع بقاء البيئة المحلية قيد التشغيل. أعد بناء Development Build مرة واحدة بعد إضافة SecureStore.

| العملية | المسار تحت `/api/auth/native` | العقد |
| --- | --- | --- |
| الدخول | `POST /login` | JSON يحتوي `mode` بقيمة `email` أو `identifier` و`identifier` و`password`. الاستجابة تحتوي `accessToken` و`refreshToken`. |
| التجديد | `POST /refresh` | JSON يحتوي `refreshToken` ويعيد زوجًا جديدًا. |
| الهوية | `GET /me` | Bearer Native صالح. يرجع `user` مع `id` و`name` و`email` و`phone` و`phoneVerifiedAt`. يكون البريد `null` للحساب ذي العنوان الداخلي. |
| الخروج | `POST /logout` | JSON يحتوي `refreshToken`. يرجع 204 بعد معالجة الإبطال. |

يحفظ SecureStore رمز التجديد في تخزين مشفر مرتبط بالبيئة. يبقى Bearer في الذاكرة، وصلاحيته 15 دقيقة. يجدد العميل الجلسة بطلب واحد مشترك، ويتحقق من الهوية قبل إتاحة الحساب. يمكن إعادة قراءة بيانات المتجر بعد انتهاء Bearer وتجديده مرة واحدة. لا تعاد عمليات الكتابة تلقائيًا. تتبع أهلية المتجر نتيجة `GET /api/stores/me?storeType=…&view=summary` لكل نوع على حدة.

تُرفض Cookies وأصول المتصفح في المسارات الجديدة، وتُفرَض HTTPS في الإنتاج، وتبقى CSRF في عقد الويب وPWA. يقيّد التطبيق التطويري عنوانه بـloopback. لا يثبت غياب ترويسات المتصفح هوية التطبيق؛ يعتمد التفويض على رمز صحيح، وسياق Native والجلسة والحساب. إذا فُقدت استجابة التدوير ثم أكد الخادم أن الرمز دُوّر، ينهي التطبيق الجلسة محليًا ويطلب الدخول مجددًا. لا يمدد ذلك نافذة التدوير ولا يسلم الرمز الجديد لمن يحمل رمزًا سابقًا. عند الخروج بلا شبكة، يبقى رمز الإبطال فقط في سجل SecureStore إلى أن يستطيع العميل إرسال الإبطال. يظل الإبطال البعيد غير مؤكد حتى تؤكده استجابة الخادم.

### دورة حياة الحساب

جميع المسارات التالية تحت `/api/auth/native`. تتطلب الطلبات المعدّلة JSON. تبقى استجاباتها خارج ذاكرة HTTP المؤقتة، وترفض ملفات الارتباط وترويسات المتصفح. يحتاج تعديل الحساب والتوثيق وتغيير كلمة المرور والحذف إلى Bearer أصلي صالح. ينفّذ التطبيق هذه العمليات مرة واحدة لكل إرسال صريح.

| المسار | العقد |
| --- | --- |
| `POST /register` | `name, phone, password, confirmation, acceptedPolicies`، مع `referralCode` اختياري. يعيد 201 بعد الإنشاء، ثم يسجّل المستخدم الدخول. الرقم يبدأ غير موثّق. |
| `POST /personal-recovery` | `username, phone`. يعيد 202 عامًا ولا يكشف وجود الحساب أو رقم الطلب أو قرار الإدارة. تستمر المراجعة والتواصل اليدوي عبر إجراء الإدارة الحالي. |
| `POST /email-recovery` | `email`. يعيد 202 عامًا، ويُرسل رمزًا للحساب المؤهل وفق سياسة الخادم. |
| `POST /email-recovery/reset` | `email, code, newPassword`. انتهاء الرمز بعد عشر دقائق. يصدر الخادم بحد أقصى ثلاثة رموز لكل بريد خلال خمس دقائق، ويطبق حدود التخمين المتراكمة. |
| `POST /required-password` | `mode, identifier, password, newPassword`. يتحقق من البيانات مباشرةً، ويرفض الكلمة المؤقتة المنتهية وإعادة استخدامها ككلمة جديدة. يحتاج المستخدم إلى تسجيل الدخول بعد التغيير. |
| `POST /profile` | `name, phone`. تغيير الرقم يزيل توثيقه ويُنهي طلبات الرقم السابق. |
| `GET /phone-verification` | حالة الرقم وآخر طلب للحساب الحالي. |
| `POST /phone-verification/request` | كائن JSON فارغ. يرسل الطلب إلى المراجعة الإدارية. |
| `POST /phone-verification/verify` | `code`. تستهلك معاملة MongoDB الرمز وتوثّق الرقم معًا. |
| `POST /change-password` | `currentPassword, newPassword`. إبطال الجلسات عبر Auth Version. |
| `POST /delete-account` | `password, confirmation`. يلزم تقديم كلمة المرور الحالية وكتابة «حذف». يستخدم الحذف الناعم وفحوص المحفظة والطلبات والنزاعات الحالية. |

يُحفظ رمز استعادة البريد مجزّأً. يستهلكه تحديث مشروط مرة واحدة قبل تغيير كلمة المرور، ويتطلب تغير الحساب أو فشل كتابة كلمة المرور بعد الاستهلاك طلب رمز جديد. تمنع مقارنة إصدار المصادقة والبيانات السابقة إعادة تنفيذ تغييرات كلمة المرور المتزامنة. لا يملك مسار التغيير الإجباري رمزًا يمكن استخدامه في خدمات أخرى. الأرقام الموثّقة تعتمد على الرمز الصادر من الإدارة.

ينشئ المشغّل مع `--auth-fixtures` فهارس نماذج المصادقة والتوثيق في قاعدة الاختبار فقط. يتطلب تفعيل التسجيل الأصلي وجود فهارس التفرد المعتمدة للهاتف والبريد والاسم. يلتقط ناقل Nodemailer الاصطناعي رسالة الحسابات المنتهية بـ `@example.invalid` في `.expo/nat-003/test-mail.json` دون اتصال SMTP. يشغل `node --test scripts/test-native-account.mjs` دورة الحساب على Express وMongoDB، ويشغّل `node --test scripts/test-native-auth.mjs` انحدار الجلسات. أعد تشغيل الخادم بين الجولات التي تستنفد حصة IP الوحيدة للبيئة المحلية.

عند الخروج يسجل التطبيق علامة محلية خالية من أي رمز لمنع استعادة الجلسة إذا تعذّر تحديث SecureStore. يحتفظ بثماني محاولات إبطال مؤجلة كحد أقصى، وتظل الرموز في التخزين المشفّر. إذا تعذر تسجيل العلامة وتحديث SecureStore معًا يبقى الخروج الفوري في الذاكرة وتُحاول عملية الإبطال عن بعد. فشل استعلام المتجر مؤقتًا يبقي الأهلية غير مؤكدة إذا لم توجد نتيجة سابقة للحساب نفسه.

```powershell
curl.exe -fsS http://127.0.0.1:5000/api/health/liveness
curl.exe -fsS http://127.0.0.1:5000/api/health/readiness
curl.exe -fsS http://127.0.0.1:5000/api/categories/main
adb reverse tcp:5000 tcp:5000
adb reverse tcp:8081 tcp:8081
```

بعد إضافة NetInfo يلزم تثبيت Development Build مرة واحدة من `mobile/` باستخدام `npm.cmd run android`. بعد ذلك استخدم `npm.cmd start` للتغييرات في JavaScript وTypeScript.

يتخذ عميل API عنوان `EXPO_PUBLIC_API_ORIGIN` من Expo عند تعيينه. عنوان التطوير الافتراضي هو `http://127.0.0.1:5000`، وعنوان الإصدار هو `https://api.souqak-yem.com`. يقبل التطبيق أصل الخادم المحدد مسبقًا، ويقبل loopback في وضع التطوير. المتغير عام ولا يحتوي بيانات مصادقة.

يرجع مسار الحيوية `{ok:true,ts}`، ومسار الجاهزية `{ok:true}` أو `503 {ok:false}`. يرجع مسار الأقسام مصفوفة؛ ويقرأ التطبيق الحقول `id` و`slug` و`name` و`adCount`. يستخدم العميل `expo/fetch` لقراءات GET مع مهلة 8 ثوانٍ وإلغاء الطلبات وإيقاف إعادة التوجيه والكوكيز.

يبقى استعلام الأقسام حديثًا لدقيقتين، ويعاد جلبه بعد عودة الشبكة. تستخدم أخطاء القراءة العابرة إعادة محاولة واحدة، وتحترم `Retry-After` وتوقف الإعادة التلقائية إذا تجاوز الانتظار 30 ثانية. تعرض الواجهة حالة اتصال الجهاز مستقلة عن فشل الوصول للخادم. يُحفظ آخر عرض ناجح حتى 12 قسمًا لمدة سبعة أيام، مع علامة توضّح أنه قد لا يكون محدّثًا. لا تُخزن بيانات جلسات.

## بيئة التطوير

- Windows وNode.js 24.13.1 وnpm 11.8.0 وMicrosoft OpenJDK 17.0.21.1.
- Android Studio وAndroid SDK وPlatform-Tools. يستخدم SDK 58 مستوى API 37 للترجمة و36 للاستهداف، ويدعم Android 7 فأحدث. [مرجع Expo SDK](https://docs.expo.dev/versions/v58.0.0/)
- يستخدم قالب SDK 58 ‏Gradle Wrapper 9.4.1. يحدد React Native 0.88.2 ‏Android Gradle Plugin 9.2.1 وBuild-Tools 37.0.0 وNDK 27.1.12297006. يثبّت Gradle ‏CMake 3.22.1 عند الحاجة لبناء المكتبات الأصلية. [Gradle Wrapper](https://github.com/expo/expo/blob/sdk-58/templates/expo-template-bare-minimum/android/gradle/wrapper/gradle-wrapper.properties) · [إصدارات أدوات Android](https://github.com/facebook/react-native/blob/v0.88.2/packages/react-native/gradle/libs.versions.toml) · [بيئة React Native](https://reactnative.dev/docs/set-up-your-environment)

تأكد من أن `JAVA_HOME` يشير إلى JDK 17 وأن `ANDROID_HOME` يشير إلى SDK وأن `adb` متاح في `PATH`. صِل هاتف Android عبر USB ووافق من الهاتف على طلب التصحيح. تابع عندما يعرض `adb devices -l` الهاتف بالحالة `device`.

## البناء الأول والفحوص

من جذر المستودع في PowerShell:

```powershell
Set-Location mobile
npm.cmd ci
npx.cmd expo install --check
npx.cmd expo-doctor
npm.cmd run typecheck
npm.cmd test
adb devices -l
adb reverse tcp:8081 tcp:8081
npm.cmd run android
```

اختر الهاتف الحقيقي عند مطالبة Expo باختيار الجهاز. ينتج بناء التصحيح الافتراضي الملف `android/app/build/outputs/apk/debug/app-debug.apk` ويثبّت Expo نسخة التطوير على الهاتف.

إذا تعذر اتصال Gradle بعملية Kotlin المستقلة على Windows، عيّن خيار الترجمة داخل عملية Gradle في جلسة PowerShell الحالية ثم أعد محاولة البناء.

```powershell
[Environment]::SetEnvironmentVariable('ORG_GRADLE_PROJECT_kotlin.compiler.execution.strategy', 'in-process', 'Process')
$env:GRADLE_OPTS = '-Dorg.gradle.jvmargs="-Xmx3g -XX:MaxMetaspaceSize=768m" -Dorg.gradle.workers.max=4'
npm.cmd run android
```

## إعادة التشغيل والتحديث

مع النسخة مثبتة، نفّذ الأمرين التاليين من `mobile/` ثم اضغط `a` في نافذة Metro أو افتح سوقك واختر خادم التطوير على `http://localhost:8081`.

```powershell
adb reverse tcp:8081 tcp:8081
npm.cmd start
```

إذا فتح Expo على عنوان الشبكة المحلية بدل USB، شغّل الرابط التالي من نافذة PowerShell ثانية مع استمرار Metro.

```powershell
adb shell am start -a android.intent.action.VIEW -d 'exp+souqak-native://?__expo_url=http%3A%2F%2F127.0.0.1%3A8081' -p com.souqak.yem.dev
```

جرّب Fast Refresh بتعديل نص في `app/index.tsx` وحفظه ومراقبة التغيير على الهاتف، ثم أعد النص الأصلي. أعد بناء APK عند تغيير التبعيات الأصلية أو إعداد Expo المؤثر في المشروع الأصلي.

## توليد المشروع الأصلي

إعداد `app.json` وملف القفل هما أساس Continuous Native Generation. يولد Expo مجلد `android/` محليًا ويستبعد Git مجلدي `android/` و`ios/`. ضع إعدادات البناء القابلة لإعادة التوليد في إعداد Expo وإضافاته. عند الحاجة إلى إعادة توليد Android بعد تغيير الإعداد، نفّذ `npx.cmd expo prebuild --clean --platform android` من `mobile/`. يستبدل هذا الأمر المجلد المولّد.

تضيف `plugins/with-android-object-path-limit.js` حدًا لمسارات ملفات C++ المولّدة على Windows، وتضع ملفات C++ الوسيطة لوحدة التطبيق في `mobile/.cxx/` المستبعد من Git. يدفع الحد CMake إلى اختصار أسماء المسارات لتجنب فشل Ninja عند إنشاء المجلدات الطويلة.

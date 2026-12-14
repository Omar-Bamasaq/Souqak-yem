# سوقك لأندرويد

تطبيق React Native عربي باستخدام Expo SDK 58 وTypeScript وExpo Router. معرف نسخة التطوير هو `com.souqak.yem.dev`. يعتمد التطبيق على حزم `mobile/package-lock.json` ويستخدم شعار سوقك الموجود في `frontend/public/pwa/icon-512x512.png` عبر نسخة محلية ضمن `assets/`.

## بنية التطبيق

- `app/` لمسارات Expo Router، مع Native Stack في الجذر وTabs في `app/(tabs)/`.
- `src/design/` لألوان المظهر ودلالات الحالات والمسافات والخطوط والحواف والظلال. يحمّل Expo Font وزني IBM Plex Sans Arabic المحليين من `assets/fonts/` مع ترخيص SIL OFL. [مصدر أصول الخط](https://github.com/google/fonts/tree/702964cf46bd1bf33d0745d24bbaac33edf8b8af/ofl/ibmplexsansarabic)
- `src/components/` للمكونات المشتركة وحالات التحميل والفراغ والخطأ، و`src/features/foundation/` لمحتوى الشاشات التأسيسية.
- `src/navigation/` لعقد حالة الزائر والمستخدم وأهلية المتجر، ونموذج تبويبات التنقل. تُحفظ حالة التبويب خلال تغير الوجهة، ويتبع زر الرجوع سجل التبويبات.
- `tests/` لاختبارات نموذج التنقل وحالات المظهر والأزرار باستخدام مشغل Node. ستضاف عقود الشبكة وخدماتها ضمن NAT-003.

يتبع المظهر إعداد النظام افتراضيًا. يتيح زر المظهر في رأس الشاشة اختيار فاتح أو داكن خلال جلسة التطبيق الحالية. الأهلية الممثلة محليًا تخص إظهار الواجهة، ويبدأ التطبيق كزائر إلى أن يتوفر مصدر معتمد للهوية والأهلية.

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

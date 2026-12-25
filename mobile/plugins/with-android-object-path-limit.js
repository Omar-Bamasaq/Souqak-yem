const { withProjectBuildGradle } = require('expo/config-plugins');

module.exports = function withAndroidObjectPathLimit(config, {
  applicationObjectPathMax = 254, localPerformance = false,
} = {}) {
  return withProjectBuildGradle(config, (config) => {
    const objectPathLimit = '-DCMAKE_OBJECT_PATH_MAX=245';
    if (config.modResults.contents.includes(objectPathLimit)) {
      return config;
    }

    // Android's bundled Ninja can still hit Win32 path limits when Gradle
    // allows CMake object paths of up to 1024 characters.
    const rootPlugin = /^apply plugin: ["']expo-root-project["']/m;
    if (!rootPlugin.test(config.modResults.contents)) {
      throw new Error('Could not locate the Expo root Gradle plugin.');
    }
    const defaultStaging = "new File(rootProject.projectDir.parentFile, '.cxx')";
    const staging = localPerformance
      ? `(System.getenv('SOUQAK_CMAKE_TEST_STAGE') ? new File(System.getenv('SOUQAK_CMAKE_TEST_STAGE')) : ${defaultStaging})`
      : defaultStaging;
    const configuration = `
if (System.getProperty('os.name').startsWith('Windows')) {
    subprojects { project ->
        ['com.android.application', 'com.android.library'].each { pluginId ->
            project.pluginManager.withPlugin(pluginId) {
                project.androidComponents.finalizeDsl { android ->
                    if (pluginId == 'com.android.application') {
                        android.externalNativeBuild.cmake.buildStagingDirectory = ${staging}
                        android.defaultConfig.externalNativeBuild.cmake.arguments '-DCMAKE_OBJECT_PATH_MAX=${applicationObjectPathMax}'
                    } else if (android.externalNativeBuild.cmake.path != null) {
                        android.defaultConfig.externalNativeBuild.cmake.arguments '${objectPathLimit}'
                    }
                }
            }
        }
    }
}
`;
    config.modResults.contents = config.modResults.contents.replace(
      rootPlugin,
      (line) => configuration + line,
    );
    return config;
  });
};

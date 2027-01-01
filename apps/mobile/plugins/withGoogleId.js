const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { withProjectBuildGradle } = require('expo/config-plugins');

const MODULE = join(
  __dirname,
  '../../../packages/mobile-login/android-google/android/build.gradle',
);

/**
 * 공용 로그인 모듈이 쓰는 googleid 1.2.1은 Kotlin 2.4로 만들어져 이 Expo의 Kotlin 2.2로 읽을 수 없다.
 * Expo의 Kotlin이 올라가거나 공용 모듈이 버전을 맞추면 이 파일을 지운다.
 */
module.exports = (config) =>
  withProjectBuildGradle(config, (project) => {
    // 공용 모듈의 버전이 바뀌었는데 조용히 옛 버전으로 내리지 않게 한다.
    if (!readFileSync(MODULE, 'utf8').includes('googleid:googleid:1.2.1'))
      throw new Error('공용 로그인 모듈의 googleid 버전이 바뀌었습니다. withGoogleId가 아직 필요한지 확인하세요.');
    const force = `allprojects {
  configurations.configureEach {
    resolutionStrategy.force "com.google.android.libraries.identity.googleid:googleid:1.1.1"
  }
}
`;
    if (!project.modResults.contents.includes(force))
      project.modResults.contents += '\n' + force;
    return project;
  });

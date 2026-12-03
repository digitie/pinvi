# 모바일 설치용 APK 빌드 (EAS Build)

`apps/mobile`에서 휴대폰에 바로 설치할 수 있는 Android APK를 EAS 클라우드로 만드는 절차다.
스토어 제출(`eas submit`)은 이 문서 범위가 아니다. 모바일 런타임 기준은 [`apps/mobile/README.md`](../../apps/mobile/README.md)를 따른다.

EAS CLI는 `eas.json` `cli.version`(`>= 27.11.0`)을 만족하는 버전으로 고정해 쓴다. 이 문서의 명령은 `npx eas-cli@27.11.0`이다.
`cli.version`을 올리면 이 문서의 버전도 같이 올린다.

## 1. 어떤 profile을 쓰나

| profile       | EAS environment | 산출물 | JS 번들           | 용도                                                   |
| ------------- | --------------- | ------ | ----------------- | ------------------------------------------------------ |
| `development` | `development`   | APK    | Metro에서 받음    | Dev Client. `expo start --dev-client`와 함께 개발할 때 |
| `preview`     | `preview`       | APK    | APK 안에 묶임     | **설치용 APK.** 내부 배포(`distribution: internal`)    |
| `production`  | `production`    | AAB    | 앱 번들 안에 묶임 | 스토어용. 휴대폰에 직접 설치하는 파일이 아니다         |

- 설치용 APK는 `preview`로 만든다. 서명은 Expo 서버에 저장된 Android keystore(원격 credentials)를 쓴다.
- 각 profile은 `environment`를 명시해 EAS 환경 변수 묶음을 고르고, `env.EXPO_PUBLIC_PINVI_BUILD_PROFILE`로 profile 이름을
  번들에 넣는다(운영 빌드에서 오류 스택을 숨기는 데 쓴다).
- 버전: `cli.appVersionSource: "remote"` — versionCode는 EAS 서버가 관리하고 `preview`·`production`은 `autoIncrement`로 빌드마다
  올린다. versionName은 `app.json` `version`이다.

## 2. 처음 한 번: API 주소를 EAS 환경 변수로

`preview`·`production`은 JS를 빌드할 때 `EXPO_PUBLIC_PINVI_API_URL`을 번들에 박는다. 값이 없으면
`apps/mobile/lib/config.ts` 기본값 `http://localhost:12801`이 들어가 기기에서 쓸 수 없는 APK가 된다.
운영 도메인은 커밋하지 않으므로(AGENTS.md "remote 푸시 전 보안 감사") `eas.json`이 아니라 **EAS 프로젝트 환경 변수**에 둔다.
값은 운영 웹의 `NEXT_PUBLIC_PINVI_API_URL`과 같다(`infra/.env.prod`, 템플릿 `infra/.env.prod.example`).

```bash
cd apps/mobile
npx eas-cli@27.11.0 env:create --environment preview \
  --name EXPO_PUBLIC_PINVI_API_URL --value https://pinvi-api.example.com --visibility plaintext
# production도 같은 값으로 (--environment production)
npx eas-cli@27.11.0 env:list preview   # 확인
```

`eas-build-pre-install` 훅(`scripts/mobile-eas-pre-install.sh`)은 `development` 밖의 profile에서 값이 비었거나, `https://`가
아니거나, `localhost`·`127.0.0.1`·`0.0.0.0`·`10.0.2.2`를 담고 있으면 의존성 설치 전에 빌드를 멈춘다. release 빌드는 평문
http를 막으므로, http나 LAN 주소로 빌드하면 앱은 뜨지만 모든 API 호출이 실패하고 오류 화면에도 걸리지 않는다.

## 3. 빌드

Linux(WSL) worktree에서, root `npm ci`를 마친 상태로 실행한다(EAS CLI가 app config plugin을 풀려면 `node_modules`가 필요하다).

```bash
cd apps/mobile
npx eas-cli@27.11.0 whoami          # Expo 계정 로그인 확인(안 돼 있으면 소유자가 `eas login`)
npx eas-cli@27.11.0 build --platform android --profile preview --non-interactive --no-wait
npx eas-cli@27.11.0 build:view <build-id> --json   # status FINISHED → artifacts.buildUrl이 APK
```

빌드는 대기열 포함 20~30분쯤 걸린다. 결과 APK 주소는 `artifacts.buildUrl`이고, 빌드 페이지
(`https://expo.dev/accounts/<owner>/projects/pinvi/builds/<build-id>`)에서도 받는다.

## 4. EAS가 저장소 고정 npm을 쓰게 하는 훅

root `.npmrc`가 `engine-strict=true`이고 `package.json` `engines`가 node 26.13.1 / npm 12.0.1을 고정한다.
EAS 이미지의 node 26.13.1에는 npm 11.20.0이 딸려 와서 그대로면 `npm ci`가 `EBADENGINE`으로 실패한다.
`apps/mobile/package.json`의 `eas-build-pre-install`이 `scripts/mobile-eas-pre-install.sh`를 불러 `engines.npm` 버전을
먼저 설치한다. node 버전은 `eas.json` 각 profile의 `node`가 정한다. 두 고정값을 올릴 때 이 훅은 따로 고칠 필요가 없다.
훅은 EAS에서만 돌므로 CI(`mobile.yml` mobile-typecheck)는 `bash -n`으로 문법만 본다.

## 5. 서명·설치할 때 알아둘 것

- **keystore 첫 생성은 대화형이다.** 프로젝트에 Android keystore가 아직 없으면 `--non-interactive` 빌드는 만들지 못하고 실패한다.
  소유자가 한 번 `npx eas-cli@27.11.0 credentials --platform android`(대화형)로 만들고, 같은 메뉴에서 keystore를 내려받아 안전한
  곳에 백업한다. 잃어버리면 같은 package id로 덮어 설치할 수 없다.
- **preview와 Dev Client는 같은 package id(`app.json` `android.package`)·같은 keystore다.** preview APK를 설치하면 기기의
  Dev Client가 대체되고, 반대도 같다. 둘을 한 기기에 함께 둘 수 없다.
- 같은 package id에 서명이 다른 빌드(로컬 debug 빌드 등)가 깔려 있으면 설치가 실패한다 — 먼저 지운다.
- versionCode가 같으면 덮어 설치(재설치)된다. 기기에 있는 것보다 **낮은** versionCode를 설치하면
  `INSTALL_FAILED_VERSION_DOWNGRADE`로 실패한다 — 지우고 설치하거나(`adb install -r -d`는 debuggable 빌드에서만 통함) 새로 빌드한다.
- 스토어 밖 설치라 휴대폰에서 "출처를 알 수 없는 앱 설치"를 허용해야 한다.
- 지도는 로그인 뒤에 뜬다. VWorld 키를 서버가 발급하는 `/mobile/vworld/token`이 인증을 요구하기 때문이다.
- Android 최소 버전은 7.0(minSdk 24)이다.

## 6. 시작 화면이 하얗게 멈출 때

루트 `apps/mobile/app/_layout.tsx`는 글꼴을 최대 4초 기다리는 동안 부팅 스피너를 그리고, 그 아래 렌더 오류는 `ErrorBoundary`가
오류 화면(메시지·API 주소·다시 시도, preview·개발 빌드는 스택도)으로 보여 준다. 화면으로 원인을 먼저 가른다.

| 보이는 것                                   | 뜻                                                                                                   |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 스피너가 계속 돈다                           | 글꼴 대기(4초 뒤에는 넘어가야 한다) 또는 인증 부팅(`/auth/me`) 지연                                   |
| 오류 없이 빈 로그인 화면·하얀 화면           | release에서 NativeWind·react-native-css 스타일이 안 붙음(`flex-1`이 안 먹으면 ScrollView가 접힌다)    |
| "앱을 여는 중 오류가 났습니다" 화면          | 렌더 오류 — 화면의 메시지·스택이 원인                                                                |
| 앱이 바로 닫힌다 / 아무 화면 없이 하얗다     | 오류 경계 밖의 오류(아래) — logcat이 필요하다                                                        |

**오류 경계가 못 잡는 것**: `ErrorBoundary`는 렌더 오류만 잡는다. `_layout.tsx`가 import할 때 실행되는 모듈 평가 오류(stores·
AsyncStorage·react-native-css 초기화 등), Expo Router 설정 오류, 처리되지 않은 Promise 거부는 여전히 앱을 닫거나 로그에만 남는다.

```bash
adb logcat -c   # 비우고
adb logcat ReactNativeJS:V ReactNative:V AndroidRuntime:E *:S   # 앱을 실행하며 본다
```

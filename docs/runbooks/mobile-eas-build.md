# 모바일 설치용 APK 빌드 (EAS Build)

`apps/mobile`에서 휴대폰에 바로 설치할 수 있는 Android APK를 EAS 클라우드로 만드는 절차다.
스토어 제출(`eas submit`)은 이 문서 범위가 아니다. 모바일 런타임 기준은 [`apps/mobile/README.md`](../../apps/mobile/README.md)를 따른다.

## 1. 어떤 profile을 쓰나

| profile       | 산출물 | JS 번들           | 용도                                                         |
| ------------- | ------ | ----------------- | ------------------------------------------------------------ |
| `development` | APK    | Metro에서 받음    | Dev Client. `expo start --dev-client`와 함께 개발할 때       |
| `preview`     | APK    | APK 안에 묶임     | **설치용 APK.** 내부 배포(`distribution: internal`)          |
| `production`  | AAB    | 앱 번들 안에 묶임 | 스토어용. 휴대폰에 직접 설치하는 파일이 아니다               |

설치용 APK는 `preview`로 만든다. 서명은 Expo 서버에 저장된 Android keystore(원격 credentials)를 쓴다.

## 2. 처음 한 번: API 주소를 EAS 환경 변수로

`preview`·`production`은 JS를 빌드할 때 `EXPO_PUBLIC_PINVI_API_URL`을 번들에 박는다. 값이 없으면
`apps/mobile/lib/config.ts` 기본값 `http://localhost:12801`이 들어가 기기에서 쓸 수 없는 APK가 된다.
운영 도메인은 커밋하지 않으므로(AGENTS.md "remote 푸시 전 보안 감사") `eas.json`이 아니라 **EAS 프로젝트 환경 변수**에 둔다.
값은 운영 웹의 `NEXT_PUBLIC_PINVI_API_URL`과 같다(`infra/.env.prod`, 템플릿 `infra/.env.prod.example`).

```bash
cd apps/mobile
npx eas-cli@latest env:create --environment preview \
  --name EXPO_PUBLIC_PINVI_API_URL --value https://pinvi-api.example.com --visibility plaintext
# production도 같은 값으로 (--environment production)
npx eas-cli@latest env:list preview   # 확인
```

빠졌으면 `eas-build-pre-install` 훅(`scripts/mobile-eas-pre-install.sh`)이 `development` 밖의 profile 빌드를
의존성 설치 전에 멈춘다(값이 비었거나 `localhost`/`127.0.0.1`일 때).

## 3. 빌드

Linux(WSL) worktree에서, root `npm ci`를 마친 상태로 실행한다(EAS CLI가 app config plugin을 풀려면 `node_modules`가 필요하다).

```bash
cd apps/mobile
npx eas-cli@latest whoami          # Expo 계정 로그인 확인(안 돼 있으면 소유자가 `eas login`)
npx eas-cli@latest build --platform android --profile preview --non-interactive --no-wait
npx eas-cli@latest build:view <build-id> --json   # status FINISHED → artifacts.buildUrl이 APK
```

빌드는 대기열 포함 20~30분쯤 걸린다. 결과 APK 주소는 `artifacts.buildUrl`이고, 빌드 페이지
(`https://expo.dev/accounts/<owner>/projects/pinvi/builds/<build-id>`)에서도 받는다.

## 4. EAS가 저장소 고정 npm을 쓰게 하는 훅

root `.npmrc`가 `engine-strict=true`이고 `package.json` `engines`가 node 26.13.1 / npm 12.0.1을 고정한다.
EAS 이미지의 node 26.13.1에는 npm 11.20.0이 딸려 와서 그대로면 `npm ci`가 `EBADENGINE`으로 실패한다.
`apps/mobile/package.json`의 `eas-build-pre-install`이 `scripts/mobile-eas-pre-install.sh`를 불러 `engines.npm` 버전을
먼저 설치한다. node 버전은 `eas.json` 각 profile의 `node`가 정한다. 두 고정값을 올릴 때 이 훅은 따로 고칠 필요가 없다.

## 5. 설치할 때 알아둘 것

- 스토어 밖 설치라 휴대폰에서 "출처를 알 수 없는 앱 설치"를 허용해야 한다.
- 같은 package id(`app.json` `android.package`)에 서명이 다른 빌드(로컬 debug 빌드 등)가 깔려 있으면 설치가 실패한다 —
  먼저 지운다. 같은 EAS keystore로 만든 빌드끼리는 덮어 설치된다.
- 지도는 로그인 뒤에 뜬다. VWorld 키를 서버가 발급하는 `/mobile/vworld/token`이 인증을 요구하기 때문이다.
- Android 최소 버전은 7.0(minSdk 24)이다.

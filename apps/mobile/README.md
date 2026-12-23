# apps/mobile — Pinvi Expo Dev Client 모바일 앱 (활성, Sprint M-1)

Next.js 웹(`apps/web`)과 `@pinvi/*` 공용 패키지를 공유하는 Expo Dev Client 기반
React Native 앱이다.
구조·스택·코드 공유 전략은 [`docs/architecture/frontend.md`](../../docs/architecture/frontend.md),
**앱 제작 추가구현 계획**은
[`docs/architecture/expo-implementation-plan.md`](../../docs/architecture/expo-implementation-plan.md),
결정은 [ADR-011](../../docs/decisions.md) / [ADR-041](../../docs/decisions.md) /
[ADR-043](../../docs/decisions.md) / [ADR-044](../../docs/decisions.md) /
[ADR-045](../../docs/decisions.md)를 본다.

## 현재 의존성 기준 (SDK58)

현재 manifest/root Expo는58.0.25, RN0.88.1이다. NativeWind5.0.0-rc.1/react-native-css3.1.0-rc.1과 Tailwind/PostCSS4.3.5, 원본 수정 Lightning CSS1.33.0+nativecss.fix.4을 exact 사용한다. root/web/mobile이 apps/web/vendor의 동일 tgz를 공유하며 원장·lock SHA512를 검사한다. 지도 core1.0.1/web1.0.3/RN1.0.1은 같은 GitHub source9a 산출물이다. .native는 RN public adapter, .web은 SSR 이후 web public adapter를 선택한다.

저장소 지정 Node26.15.1/npm12.2.3에서 root npm ci --no-audit --no-fund로 설치한다. Babel7.29.7은 SDK58 공식 preset의 Babel7 peer 때문에 유지한다. 상세 peer 근거와 실제 검증은 [이관 보고서](../../docs/reports/mobile-nativewind5-20261111.md)를 따른다.

## 활성화와 현재 검증

이 디렉터리는 **활성화된 Expo SDK58 앱**이다. 최초 활성화는2026-06-16 SDK56에서 진행했으며 현재 설치 버전은 위 기준과 manifest/lock이 정본이다:

1. **root `package.json`의 `workspaces`에 `apps/mobile` 등록.**
2. **Expo SDK58 의존성 설치 + `package-lock.json` 갱신** (`expo install --check` 정합 — 네이티브
   모듈 전부 SDK58 정렬).
3. **`tsc --noEmit` 통과** — 루트 `npm run typecheck`(전 workspace)에 `apps/mobile`이 포함된다.

> CI(`web.yml`)의 `npm ci`가 이제 Expo 트리를 설치하고 typecheck에 `apps/mobile`을 포함한다
> (ADR-041 활성화 — 의도적 CI-safe 유예 종료, web CI가 다소 무거워짐). `apps/mobile`은
> `lint`(`eslint . --max-warnings 0`, ESLint10 지원 typescript-eslint/react-hooks flat config)와
> `typecheck` 스크립트를 갖고, 전용 `mobile.yml`에서 `mobile-typecheck` + `mobile-lint`가 Aggregate
> gate 필수 check다. React Doctor의 full/warning gate는 mobile-typecheck에서 실행하고, mobile-export와 mobile-wasm-macos도 필수다(`mobile-doctor`는 별도의 `expo-doctor` 정보성). `build` 스크립트는 없어 루트
> `npm run build --if-present`에서는 건너뛴다.

### 네이티브 모듈 추가 → dev client 재빌드 (2026-11-17)

- 지도 마커·날씨 아이콘(lucide 그림, 목록 밖 maki SVG)을 그리려고 **`react-native-svg` 15.16.0**(Expo SDK58 번들
  버전)과 **`lucide-react-native` 1.72.0**(웹 `lucide-react`와 같은 버전)을 넣었다. `react-native-svg`는 네이티브
  모듈이라 **기존 EAS development build로는 그림이 그려지지 않는다 — `npm run build:development:android`/`ios`로
  dev client를 다시 만들어 설치해야 한다.** Expo Web export·vitest는 영향 없다.
- 두 패키지는 공통 의존성 정책 `versions`에 없어 검사기가 막지 않는다. 다음 kor-travel-common 릴리스 때 중앙
  기록 후보다(지금 중앙을 바꾸면 모든 소비자 guard가 재vendor 전까지 깨진다).

### 단위·컴포넌트 시험 (`npm --workspace @pinvi/mobile run test`)

- 러너는 웹·공용 패키지와 같은 **vitest 5.1.0 + jsdom 31.0.0 + @testing-library/react 16.3.3**(공통 의존성
  정책 `versions`에 고정된 값 그대로 — common 릴리스 불필요). 설정은 `vitest.config.mts`, 시험은 `tests/`.
- `react-native` 본체는 Flow 소스라 vite가 읽지 못하므로 시험에서는 `react-native-web`(Expo Web이 이미
  쓰는 의존성)으로 바꿔 jsdom에 그린다. 네이티브 지도(`vworld-map-rn`)·expo 모듈은 각 시험이 `vi.mock`으로
  대신한다 — 실기기 렌더링 검증이 아니라 화면 로직·hook 규칙 검증이다.
- `typecheck`는 앱(`tsconfig.json`)과 시험(`tests/tsconfig.json`, DOM lib 추가)을 모두 본다.
- CI: `mobile.yml`의 `mobile-typecheck` job(Aggregate 필수 check)이 typecheck 다음에 `test`를 실행한다.

남은 작업: development build 생성(아래) + 화면 구현(`docs/architecture/expo-implementation-plan.md`).

## v1.0 scope gate (T-284)

`apps/mobile`은 활성 Sprint M-1 track으로 계속 관리하지만, `v1.0.0` release blocker는 아니다.
`v1.0.0`은 Web/API/Admin 운영 출시를 기준으로 하며, 아래 항목은 모바일 Sprint M-1 또는 별도
모바일 release train의 gate로 남긴다.

- EAS development/preview/production build 생성과 Expo project 연결.
- 실기기/에뮬레이터 지도 smoke, store 제출, mobile live e2e.
- push notification, offline mode, 모바일 전용 성능/배터리 검증.

모바일이 다시 `v1.0.0` 필수 범위에 들어오려면 사용자 승인과 Sprint 6 release checklist 갱신이
먼저 필요하다. 단, `apps/mobile/**` 또는 공용 `packages/**`를 변경하는 PR은 기존처럼
`mobile-typecheck` CI gate를 통과해야 한다.

## 모바일 런타임 기준선

- **Expo Dev Client 사용**: `expo-dev-client`를 포함한 development build를 설치한 뒤
  `expo start --dev-client`로 JS bundle을 붙인다.
- **Expo Go 미사용**: `expo start` 기본 QR로 Expo Go를 여는 흐름을 지원하지 않는다.
  native plugin, VWorld 키 발급, New Architecture 기준 검증을 모두 development build에서 한다.
- **EAS Build 사용**: `eas.json`의 `development` / `preview` / `production` profile을 정본으로
  둔다. 로컬 native build는 디버깅 예외 경로일 뿐이다. 휴대폰에 설치할 APK는 `preview` profile로 만든다 —
  절차·API 주소 환경 변수·npm 고정 훅은 [`docs/runbooks/mobile-eas-build.md`](../../docs/runbooks/mobile-eas-build.md).
- **React Native New Architecture 기준**: SDK 56(RN 0.85)에서 기본 활성이며, app.json
  `newArchEnabled` flag는 SDK 56에서 제거됐다(별도 설정 불필요).
- **Android `minSdkVersion` 24 이상**: `expo-build-properties` config plugin에서
  `android.minSdkVersion = 24`를 박는다(ADR-043 — SDK 56 요구).
- **VWorld API key 비번들링**: 모바일 앱에는 `EXPO_PUBLIC_VWORLD_API_KEY`를 두지 않는다.
  앱 설정(`extra.pinvi.vworld`)에는 서버 발급 endpoint만 두고, 실제 VWorld key/token은
  Pinvi API가 발급한다.

## 들어 있는 것

```
apps/mobile/
├── app/                     # Expo Router (웹 App Router와 동일 라우트 트리 — frontend.md §8)
│   ├── _layout.tsx          # 루트 레이아웃 + TanStack Query + AuthProvider
│   ├── (auth)/              # 비인증 group — login / signup / verify-email
│   ├── (app)/              # 인증 필요 group — 홈·지도·trips·settings·profile·notice-plans
│   └── shared/[tripId]/[token].tsx   # 익명 공유 뷰
├── lib/                     # 플랫폼 어댑터 (frontend.md §2.1 — 앱 전용)
│   ├── api.ts               # ApiClient + SecureStore 토큰 + refresh 회전 (웹은 cookie)
│   ├── auth.tsx             # AuthProvider — 부팅 복구(네트워크/인증 실패 분리, ADR #202)
│   ├── oauth.ts             # Google OAuth 딥링크(expo-web-browser) 1회용 code 교환
│   ├── tokens.ts            # SecureStore access/refresh 토큰
│   ├── user-cache.ts        # AsyncStorage 캐시 AuthUser(오프라인 부팅 복구)
│   ├── config.ts            # Expo extra + EXPO_PUBLIC_* 앱 설정
│   ├── location.ts          # expo-location → @pinvi/hooks LocationAdapter
│   ├── storage.ts           # AsyncStorage → zustand StateStorage
│   ├── stores.ts            # createAuthStore(AsyncStorage 주입)
│   ├── vworldToken.ts       # server-issued VWorld 키 query(탐색·여행 지도 공용)
│   ├── poiWeather.ts        # 장소별 현재 날씨 공유 캐시(@pinvi/hooks createPoiWeatherStore, 동시 2건)
│   ├── tripMapCamera.ts     # 여행 지도 첫 시점(장소를 모두 담는 중심·줌, 여백 반영 — 뜬 뒤는 fitBounds)
│   └── useTripTransport.ts  # 여행 장소 반경 교통 레이어(markers-near, 웹 반경 모드와 같은 규칙)
├── components/VWorldMap.*    # .native RN / .web lazy web public adapter (공유 tarball은 ../web/vendor)
├── components/MapPin.tsx    # 원(+ maki 아이콘) + 이름 라벨 + 현재 날씨 / 작은 원 마커(자리는 mapPinLayout.ts)
├── components/Glyph.tsx     # 공용 그림 이름(@pinvi/domain) → lucide-react-native
├── components/MarkerIcon.tsx · WeatherIcon.tsx · PoiWeatherBadge.tsx
├── components/PlaceSheet.tsx # 읽기 전용 장소 정보 아래 시트(웹 PlaceInfoPanel 대응)
├── components/TripMap.tsx   # 여행 상세 지도 패널(장소 마커·교통 칩·상태 줄·접기)
├── tests/                   # vitest + jsdom + RTL(react-native → react-native-web)
├── app.json                 # Expo Dev Client / New Architecture / minSdk 24 / VWorld 설정
├── eas.json                 # EAS Build profile (developmentClient=true)
├── babel.config.js          # babel-preset-expo (NativeWind5는 Metro 통합)
├── metro.config.js          # monorepo watchFolders + NativeWind5
├── postcss.config.mjs       # @tailwindcss/postcss4.3.5
├── global.css               # Tailwind4 layer + 생성된 Pinvi CSS 테마
├── tsconfig.json            # ../../tsconfig.base.json 확장
└── package.json             # Expo SDK58 + @pinvi/* (설치 완료)
```

공용 로직·데이터(스키마/ API 클라이언트/ 상태/ 디자인 토큰/ hook/ i18n)는 새로 쓰지 않고
`packages/*`에서 그대로 가져온다. 이 디렉터리는 **플랫폼 어댑터 + RN 화면**만 갖는다
(frontend.md §2.1 공용 vs 전용 룰, §6.3 RN 호환 룰).

## 활성화 (Sprint M-1)

1. ~~root `workspaces`에 `apps/mobile` 추가~~ — ✅ 완료(2026-06-16).
2. ~~의존성 설치 + 버전 정합~~ — ✅ 완료(2026-06-16 기준 `expo-doctor` 21/21). `package-lock.json`
   갱신(web CI `npm ci`에 포함). **당시 SDK56 `expo-doctor`의 3건 실패**(patch 드리프트 · Hermes V1 회귀 · react 중복)는 과거 기록이다. 현재 SDK58 설치와 검사 결과는 위 이관 보고서를 따른다.
3. **Development build 생성 (EAS) — Expo 계정 로그인 필요(인터랙티브, 사용자 수행).**
   ```bash
   cd apps/mobile
   eas login                  # Expo 계정 로그인 (또는 EXPO_TOKEN 환경변수)
   eas init                   # EAS 프로젝트 생성/연결 → app.json에 projectId 기록
   npm run build:development:android   # = eas build --platform android --profile development
   # iOS: npm run build:development:ios
   ```
   빌드는 Expo 클라우드에서 수행되며 설치 가능한 dev client(APK/IPA)를 산출한다.
4. 실행/검증 (Expo Dev Client + Metro):
   ```bash
   npm --workspace @pinvi/mobile run start       # expo start --dev-client
   npm --workspace @pinvi/mobile run typecheck   # tsc --noEmit
   ```
5. 화면 구현 — 라우트 파일명은 웹과 같게 유지(frontend.md §8). 배포 빌드는 EAS Build.

> ADR-051: 설치·실행·테스트·git·commit·push는 Linux worktree에서 수행한다. RN
> 메트로/시뮬레이터 실행은 플랫폼 제약을 따르되, Windows git/CodeGraph shim은 사용하지 않는다.

## 휴게소 추천 메뉴 확인

여행 장소 시트는 상세 카드의 조회 허용 값과 `transport_ref.state_feature_id`를 확인한다.
탐색·여행 지도는 선택한 주유소 마커의 `feature_id`로 상세 정보를 읽는다.
두 화면 모두 `data.food`를 공용 함수 `getRecommendedMenuNames`와 `getUnmatchedMenuNames`에
넘긴다. 공식 메뉴와 일치하는 이름은 기존 응답의 `recommended_menus`도 지원한다.
`menu_recommendations`에 미확인 추천만 있어도 별도 목록과 판매 여부 안내를 표시한다.
주유소에는 연결된 휴게소 이름도 표시한다.

로그인이나 지도 없이 화면을 캡처하려면 `dist/` 아래 임시 Expo 프로젝트를 만든다.
앱과 같은 Babel·PostCSS·Metro 설정을 쓰되 Metro의 `workspaceRoot`는 Pinvi 루트를 가리키고,
임시 프로젝트에 별도 `tsconfig.json`을 둔다. 웹 출력은 `single`로 지정한다.
진입점에서 앱의 `global.css`와 `app/_layout.tsx`의 Pretendard 글꼴을 불러온 뒤
`registerRootComponent`로 다음 두 예시를 렌더링한다. 앱 라우트는 추가하지 않는다.

```tsx
// components/RecommendedMenus의 실제 컴포넌트와 tests/fixtures/restAreaFood의 예시 데이터
<View>
  <RecommendedMenus food={mixedFood} />
  <RecommendedMenus food={unmatchedFood} paired />
</View>
```

임시 프로젝트에서 `expo export --platform web`을 실행하고 Playwright로 로컬 산출물만 연다.
폭 320px와 375px에서 글꼴 로딩 후 캡처한다. 두 목록이 모두 비면 제목과 출처까지
숨겨져야 한다. 네이티브 화면 검증에는 Dev Client를, 내부 설치용에는
`preview`를, 스토어 제출용에는 `production`을 쓴다.

## Android 에뮬레이터 smoke 실행 (WSL Metro + Windows 에뮬레이터)

ADR-051대로 설치·git은 Linux(WSL)에서 하되, Android 에뮬레이터는 Windows 호스트에서 돈다.
이 조합에는 함정이 셋 있어 절차를 고정한다 (T-310 smoke, 2026-08-19).

1. **Metro는 WSL에서** 띄운다. 단, WSL의 Metro는 IPv6(`*:8081`)로 바인딩돼 Windows의 **IPv4**
   루프백(= 에뮬레이터의 `10.0.2.2`)으로 포워딩되지 않는다. IPv4 릴레이를 하나 세운다.
   ```bash
   socat TCP4-LISTEN:8085,bind=127.0.0.1,reuseaddr,fork TCP4:127.0.0.1:8081 &
   ```
2. **manifest의 launchAsset URL은 Metro 자신의 host/port로 생성**되므로 그대로 두면 기기가
   `127.0.0.1:8081`(기기 자신)을 때린다. `EXPO_PACKAGER_PROXY_URL`로 기기가 볼 주소를 준다.
   ```bash
   cd apps/mobile
   EXPO_PUBLIC_PINVI_API_URL=http://10.0.2.2:12801 \
   EXPO_PACKAGER_PROXY_URL=http://10.0.2.2:8085 \
   npx expo start --dev-client --port 8081
   ```
3. **dev client 실행**은 deep link로 붙인다(개발자 메뉴 입력 없이).
   ```bash
   adb shell am start -a android.intent.action.VIEW \
     -d "pinvi://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8085"
   ```

API(`12801`)는 WSL에서 `127.0.0.1`(IPv4)로 바인딩되므로 `10.0.2.2:12801`로 그대로 닿는다.
`adb shell input text`는 ASCII만 보낸다 — 한글 입력이 필요한 검증은 UI 조작 대신 API 시드로 만든다.

> **T-318 이력과 현재 설치**: 당시에는 nested `expo-router`를 root의 `@expo/router-server`가
> 찾지 못해 `Cannot find module 'expo-router/_ctx-shared'`가 발생했다. SDK57 패치 lockfile의
> clean npm ci에서는 실제 CLI → router-server → `expo-router/_ctx-shared` 해석과 Android Metro export를
> 수동 symlink 없이 확인했다. 예전 symlink 우회는 추가하지 않는다. 이 확인은 native Dev Client의
> 기기 실행 성공을 뜻하지 않는다. 지도 표면 확인에는 서버의 `PINVI_VWORLD_API_KEY`가 필요하다.

## NativeWind5 RC 이관

NativeWind5.0.0-rc.1/react-native-css3.1.0-rc.1, Tailwind/PostCSS4.3.5 exact를 사용한다. [이관·검증 기록](../../docs/reports/mobile-nativewind5-20261111.md)을 참고한다. `npm run check:styling`·`npm run doctor`·`npm run export:web`·`npm run export:android`·`npm run export:ios`로 검사한다. c8/fix.4로 Android/iOS/Web SSR 및 별도 빈 cache의 Linux 강제WASM iOS export가 통과했다. N150 SDK58 웹375/1280px 스모크PASS이며 macOS/EAS/네이티브 실기기는 미실행이다.

## SDK patch 진단 gate — 2026-11-12

Expo58.0.24·Constants58.0.16·Linking58.0.17·Router58.0.31 exact를 사용하고 C11은 유지한다.
React Doctor는 doctor script의 React 코드 검사다. 별도 SDK 진단은 apps/mobile에서
npx --yes expo-doctor@1.20.2 "$PWD"를 실행한다. 실제20/20 확인 후 mobile-doctor를 aggregate 필수 검사로 승격했다.
새 SDK export·font·375/1280px smoke·macOS 강제WASM과 새 main web 전체는 hosted CI 증거로 확인한다.
[현재 SDK 기록](../../docs/reports/pinvi-expo-sdk-patches-20261112.json)을 따른다.

## SDK patch 진단 후속 — 2026-11-13

9fdb의 mobile CI에서 Expo Doctor는19/20, SDK patch 일치1건 FAIL이었다. 공식 npm latest와 Expo58.0.25의 bundledNativeModules를 대조하여 Expo58.0.25·Dev Client58.0.20·Location58.0.22를 root/mobile에 exact 적용한다. Dev Client가 요구하는 Dev Launcher58.0.20만 추가 전이 변경이며 나머지 lock 항목은 동일하다. 앞선2026-11-12의20/20은 당시 결과로 보존하고 새 정확 CI는 별도 확인한다. 제외 목록·doctor 명령은 변경하지 않는다.

[공식 업그레이드 절차](https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/)의 SDK 호환 진단을 유지한다. Common36과 C11 tgz·원장·NativeWind5RC/Tailwind4는 그대로이며 실제 native/EAS/스토어·운영 적용은 NOT_RUN이다.

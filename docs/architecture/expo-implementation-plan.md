# Expo 모바일 앱 추가구현 계획 (`apps/mobile`)

본 문서는 `apps/mobile`(Expo Dev Client) **앱을 실제로 제작**하기 위해 남은 추가구현
항목을 정리한다. 구조·스택은 [`frontend.md`](frontend.md), 기준선은
[ADR-011](../decisions.md)(공용 패키지) / [ADR-041](expo-mobile-scaffold-activation.md)(구조 스캐폴드) /
[ADR-043](../decisions.md)(Expo Dev Client + New Architecture)를 본다.

## 0. 현재 상태 (2026-06-16)

- `apps/mobile`은 **활성화된 Expo SDK 56 앱**이다(2026-06-16 Sprint M-1 활성화): Expo Router
  진입(`app/_layout.tsx`, `index.tsx`, `(auth)/login.tsx`), 플랫폼 어댑터
  (`lib/{api,location,storage,stores,config}.ts`), 설정(`app.json`/`eas.json`/`babel`/`metro`/
  `tailwind`/`tsconfig`)을 갖는다.
- root `workspaces` 등록 + Expo SDK 56 의존성 설치 완료(`package-lock.json` 갱신). 루트
  `npm run typecheck`에 포함되며 통과. 남은 것은 development build + 화면 구현(§7).
- **2026-06-16 갱신**: 공용 순수 로직이 `@pinvi/domain`으로 모였다(이 저장소 refactor).
  모바일은 이제 웹과 동일하게 `@pinvi/domain`을 import해 거리/정렬/검증/공유/업로드/마커
  스타일을 재사용한다.
- **2026-06-16 추가**: Step 2(인증 흐름) + Step 5(핵심 화면)을 구현했다. RN 기반
  (`lib/{tokens,auth}.tsx`·`components/ui.tsx`·프로바이더·네비 가드)과 화면
  (login/signup/verify-email/profile, home/trips 목록·상세·생성·편집·삭제/notice-plans
  복사/settings 세부/shared 뷰)이 모두 동작하며 mobile typecheck·web lint/build 통과.
- **2026-06-16 추가**: 지도(§4)도 통합 완료 — `vworld-map-rn`을 vendored tarball로 핀하고
  `(app)/map.tsx`에 실제 VWorld 지도를 탑재(ADR-044). 소비 중 발견한 라이브러리 gap은 #21로 수정.
  실기기 동작은 `@maplibre/maplibre-react-native` 네이티브 모듈 포함 EAS Dev Client 재빌드 필요.
- **2026-06-29 T-284 scope gate**: 모바일은 활성 Sprint M-1 track으로 유지하지만,
  `v1.0.0` Web/API/Admin 운영 출시의 필수 release blocker에서는 제외한다. EAS build,
  실기기 smoke, store 제출, mobile live e2e는 모바일 release train에서 검증한다.

## 1. 공용 패키지 소비 (모바일이 그대로 가져가는 것)

| 패키지                 | 모바일에서                                             | 비고                                 |
| ---------------------- | ------------------------------------------------------ | ------------------------------------ |
| `@pinvi/schemas`       | API I/O Zod + 폼 validator                             | 웹과 동일                            |
| `@pinvi/api-client`    | `ApiClient`(fetch wrapper) + TanStack Query key        | 어댑터 주입(토큰/baseUrl)            |
| `@pinvi/state`         | `createAuthStore` 등 store factory                     | AsyncStorage 주입(`lib/stores.ts` ✓) |
| `@pinvi/domain`        | 거리/정렬(LexoRank)/폼검증/공유링크/업로드/마커 스타일 | **신규 — 화면 로직 재사용 핵심**     |
| `@pinvi/design-tokens` | 색/타이포/간격 + `MARKER_PALETTE` + NativeWind preset  | `tailwind.config.js` ✓               |
| `@pinvi/hooks`         | `useUserLocation(LocationAdapter)` 등                  | `lib/location.ts` 어댑터 ✓           |
| `@pinvi/i18n`          | 메시지 카탈로그                                        |                                      |

→ **추가구현 없음**(이미 공유 가능). 화면에서 위 패키지를 import해 조립만 하면 된다.

## 2. 화면별 RN 구현 (웹 라우트 대응)

웹은 shadcn/ui(DOM), 모바일은 NativeWind RN view로 **각자 구현**한다(`frontend.md` §2.1).
라우트 파일명은 웹과 같게 유지한다(`frontend.md` §8). admin은 웹 전용 — 모바일 제외.

| 모바일 라우트                                                       | 웹 대응                                         | 상태    | 핵심 재사용                                                                                                                                                                                               |
| ------------------------------------------------------------------- | ----------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/(auth)/login.tsx`                                              | `(auth)/login`                                  | ✅ 구현 | `LoginRequestSchema` + `validateForm` + **Google 로그인**(`expo-web-browser` 딥링크 → `/mobile/auth/oauth/exchange`)                                                                                      |
| `app/(auth)/signup.tsx`                                             | `(auth)/signup`                                 | ✅ 구현 | 약관 4종 동의 + `RegisterRequestSchema`                                                                                                                                                                   |
| `app/(auth)/verify-email.tsx`                                       | `(auth)/verify-email`                           | ✅ 구현 | deep link 토큰 검증(`pinvi://verify-email?token=`)                                                                                                                                                        |
| `app/(app)/profile.tsx`                                             | `(auth)/profile` `profile-complete`             | ✅ 구현 | 계정 표시 + Google 연결 해제(연결 시작은 후속)                                                                                                                                                            |
| `app/(app)/index.tsx`(home) + `map.tsx`                             | `(app)/map`                                     | ✅ 구현 | home=네비 타일, map=`VWorldMapView`(`vworld-map-rn`) + server-issued 키(ADR-044) + 내 위치 마커/`flyTo`                                                                                                   |
| `app/(app)/trips/index.tsx` + `new.tsx`                             | `(app)/trips`                                   | ✅ 구현 | 목록 `tripApi.listPage` + 검색(`useDebounce`) + 생성(`tripApi.create`)                                                                                                                                    |
| `app/(app)/trips/[tripId]/{index,edit,poi/[poiId]}.tsx`             | `(app)/trips/[tripId]`                          | ✅ 구현 | 상세(읽기, **공유 링크 생성/해제**) + 편집(메타 `buildTripUpdate`/If-Match, POI 재정렬 `reorderMoves`·삭제, 일자 추가/삭제, **여행 삭제**) + POI 필드 편집(메모/예산). 지도·POI 추가(feature 검색)는 후속 |
| `app/(app)/notice-plans/index.tsx`                                  | `(app)/notice-plans`                            | ✅ 구현 | `noticePlanApi` + copy(`buildCopyRequest`)                                                                                                                                                                |
| `app/(app)/settings/index.tsx` + `telegram`·`consents`·`mcp-tokens` | `(app)/settings/{telegram,consents,mcp-tokens}` | ✅ 구현 | `telegramApi`/`userApi`(consents·mcp-tokens) — 목록·발급/연결·철회/회수                                                                                                                                   |
| `app/shared/[tripId]/[token].tsx`                                   | `shared/[tripId]/[token]`                       | ✅ 구현 | 익명 공유 뷰(가드 밖, `buildShareUrl` deep link)                                                                                                                                                          |

> **라우트 그룹 주의**: 모바일은 클라이언트 가드를 위해 `(app)`=인증 필요,
> `(auth)`=비인증, `shared/`=공개로 나눈다. 프로필/계정은 인증이 필요하므로 웹의
> `(auth)/profile`과 달리 모바일에서는 `(app)/profile`에 둔다(가드 경계). 가드는
> `app/(app)/_layout.tsx`(비인증 → `/login`) / `app/(auth)/_layout.tsx`(인증 → `/`).

각 화면 공통 구현: RN 폼 필드/체크박스/버튼/카드/빈상태(`components/ui.tsx`, 웹
`FormField` 등 대응), 리스트/로딩/오류 뷰, 공용 schema + `validateForm` 한국어 오류 결선.
미구현(후속): trip 편집/POI 재정렬, settings 세부 폼, OAuth 연결 시작(딥링크 redirect),
push/offline.

## 3. 플랫폼 어댑터 (`apps/mobile/lib`)

| 어댑터                                          | 상태 | 추가구현                                                                                                        |
| ----------------------------------------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| `api.ts` (ApiClient + SecureStore 토큰)         | ✅   | refresh 토큰 회전/401 자동 재시도 구현(`lib/tokens.ts` + `refreshingFetcher`). 동시 401은 single-flight refresh |
| `auth.tsx` (AuthProvider/useAuth)               | ✅   | 부팅 복구(me→refresh) + login/adoptSession/logout, `createAuthStore` 연동                                       |
| `location.ts` (expo-location → LocationAdapter) | ✓    | 권한 거부 fallback UI, 백그라운드 위치(보류)                                                                    |
| `storage.ts` (AsyncStorage → StateStorage)      | ✓    | —                                                                                                               |
| `stores.ts` (`createAuthStore` 주입)            | ✓    | UI store 등 추가 store 주입                                                                                     |
| `config.ts` (Expo extra + VWorld token URL)     | ✓    | §4 백엔드 endpoint 의존                                                                                         |
| 푸시 알림                                       | 없음 | `expo-notifications` + 토큰 등록 endpoint(후속)                                                                 |

## 4. 지도 연동 — `maplibre-vworld-react` (✅ 통합 완료, ADR-044)

모바일 지도는 `digitie/maplibre-vworld-react`(RN 패키지 `vworld-map-rn` + `vworld-map-core`)를
쓴다. **2026-06-16 통합 완료**: 아래 선결 이슈(#2~#10)가 모두 해소됐고, Pinvi는
`apps/mobile/vendor/vworld-map-{core,rn}-1.0.0.tgz`를 `file:`로 핀해 소비한다(ADR-044, npm 미발행
방침이라 vendored tarball). 지도 화면 `(app)/map.tsx`는 server-issued 키(ADR-043)를
`VWorldMapView.apiKey`로 주입하고 내 위치 마커 + `flyTo`를 쓴다. `@maplibre/maplibre-react-native`
config plugin이 필요해 **EAS Dev Client 빌드에서만** 동작한다.

소비 중 발견한 잔여 gap(`markers` 편의 prop이 color/zIndex/ariaLabel를 드롭)을 라이브러리에
이슈→PR→머지(#21)로 고쳐 16색 마커 parity를 확보했다. 아래는 해소된 선결 이슈 이력이다
(`digitie/maplibre-vworld-react` #2~#10, 모두 closed).

| 차단/필요                                                                   | 이슈             | 영향                                                                               |
| --------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------- |
| **VWorld 키 번들링** — RN 어댑터가 평문 키를 타일 URL에 embed               | **#3 (blocker)** | **ADR-043 위반**. 키 proxy/token 주입 훅 필요                                      |
| 키 로그 redaction 부재                                                      | #4               | 에러 로그에 키 노출                                                                |
| git-URL/tarball 설치 경로 미확정 (`vworld-map-core` `*` 의존 + `dist` 번들) | #2               | npm 발행은 **의도적 미실시**(§4.2). 단 git-URL 한 줄 설치가 깨짐                   |
| Popup/Place/Price/Weather 프리미티브 누락                                   | #5               | 도메인 마커 재현 불가                                                              |
| `ClusterLayer` 아이콘 미등록(`pin-red`)                                     | #6               | unclustered 포인트 미렌더                                                          |
| Expo SDK 타깃 정합                                                          | #7 ✅ closed     | Pinvi가 **SDK 56로 정합**(example과 일치). maintainer가 지원 SDK range도 명시(#17) |
| controlled camera/flyTo/fitBounds 부재                                      | #8               | "선택 장소로 이동"/한국 경계 clamp 불가                                            |
| root README 부재                                                            | #9               | 소비 방법 미문서                                                                   |
| `Marker` prop parity(color/selected/zIndex)                                 | #10              | 16색 팔레트/상태 재현 제약                                                         |

### 4.1 VWorld 키 = server-issued (ADR-043)

- 모바일 앱에 `EXPO_PUBLIC_VWORLD_API_KEY`를 두지 않는다(`bundledApiKey:false`).
- `apps/mobile/lib/config.ts`가 `getVWorldTokenUrl()`로 Pinvi API의
  `GET /mobile/vworld/token`(기본 path)을 가리킨다 — 이 백엔드 endpoint는 **구현됨**(§5).
- `maplibre-vworld-react`에 키/토큰 주입 훅(이슈 #3)이 생기면, 이 토큰을 타일 요청에 붙인다.

### 4.2 소비 모델 — vendored tarball (npm 미발행은 의도)

`maplibre-vworld-react`를 **npm에 발행하지 않는 것은 의도된 방침**이다. Pinvi는
Web은 `apps/web/vendor/vworld-map-web-1.0.0.tgz`, Mobile은
`apps/mobile/vendor/vworld-map-rn-1.0.0.tgz`를 `file:` 의존으로 소비한다. 공통
`vworld-map-core`는 `apps/mobile/vendor/vworld-map-core-1.0.0.tgz` file spec을
Web/Mobile이 공유한다(ADR-044/046). CI가 외부 git archive나 release asset에 의존하지
않도록 tarball과 lockfile을 함께 커밋한다.

따라서 이슈 #2의 목표는 "npm publish"가 아니라 **tarball 소비가 실제로 동작하게** 하는
것이다 — `vworld-map-rn`/`vworld-map-web`의 `vworld-map-core` 의존 해소 + 빌드 산출물(`dist`)
포함. 패키지 갱신 시 source commit/checksum provenance를 작업 일지나 통합 문서에 남긴다.

## 5. 백엔드(`apps/api`) 추가 필요

모바일 활성화 전 Pinvi API에 다음이 필요하다.

1. **`GET /mobile/vworld/token`** — ✅ **구현됨**. 인증된 모바일 클라이언트에 server-issued
   VWorld 키 발급(`api_key`/`key_source`/`ttl_seconds`, 키 미설정 시 503). ADR-043 키 비번들
   정책의 서버 측 짝. 설정: `PINVI_VWORLD_API_KEY`. 향후 더 엄격히는 타일 프록시로 격상 가능.
   - **공유 화면(로그인 없음)**: `GET /mobile/shared/{trip_id}/{token}/vworld/token` — 그 여행의 유효한 공유
     토큰(해제·만료·삭제 여행은 404, `GET /trips/{id}/shared/{token}`과 같은 검증)일 때만 같은 키를 준다
     (2026-11-17). 웹 공유 화면은 빌드타임 공개 설정 `NEXT_PUBLIC_VWORLD_API_KEY`로 그린다. `/transport/*`
     등 다른 endpoint의 로그인 요구는 그대로다(공유 화면에는 교통 칩이 없다, NEAR-027).
2. **모바일 인증 토큰 흐름** — ✅ **구현됨**. `get_current_user_id`가 cookie + Bearer 둘 다 수용하고,
   `POST /mobile/auth/{login,verify-email,refresh,logout}`가 access/refresh 토큰을 **본문으로** 반환·
   회전·폐기한다(웹 `/auth/*` cookie 경로는 그대로, 같은 인증 서비스 재사용). 앱은 SecureStore에 보관.
3. **푸시 토큰 등록**(후속) — `expo-notifications` 토큰 저장 endpoint.
4. **모바일 OAuth(Google)** — ✅ **구현됨**. `POST /mobile/auth/oauth/google/start`(딥링크 return_to) +
   공통 callback이 `pinvi://oauth?code=`로 1회용 code 리다이렉트 + `POST /mobile/auth/oauth/exchange`로
   토큰 교환. 앱은 `expo-web-browser`의 `openAuthSessionAsync`로 받는다. naver/kakao는 후속.

## 6. 빌드 · 실행 (EAS / Dev Client)

- **Expo Go 미사용**(native plugin + config plugin) — `eas build --profile development`로 dev-client
  설치 후 `expo start --dev-client`. `eas.json`에 development/preview/production 프로파일 ✓.
- Android `minSdkVersion 24`(`expo-build-properties`), New Architecture(SDK 56 기본, RN 0.85) ✓.
- 실행/검증, git/commit/push는 Linux worktree 기준이다(ADR-051). RN
  메트로/시뮬레이터 실행은 플랫폼 제약을 따르되 Windows git/CodeGraph shim은 사용하지 않는다.

## 7. 권장 구현 순서 (Sprint M-1)

1. **활성화** — ✅ **완료(2026-06-16)**: root `workspaces`에 `apps/mobile` 등록 + Expo SDK 56
   `npm install`(`package-lock.json` 갱신) + `expo install --check` 정합. 루트 `npm run typecheck`에
   포함되며 전 workspace typecheck/lint/web build/Vitest 통과. `@pinvi/domain` 등 공용 패키지가
   RN에서 정상 해석됨.
2. **인증 흐름** — ✅ **완료(2026-06-16)**: `(auth)/login`·`signup`·`verify-email` +
   `(app)/profile` + SecureStore 토큰(`lib/tokens.ts`) + 401 자동 refresh(`lib/api.ts`) +
   `AuthProvider`(`lib/auth.tsx`) + 네비 가드.
3. **백엔드 선결**: `/mobile/vworld/token` + 모바일 토큰 흐름(§5) — ✅ 완료.
4. **지도 연동** — ✅ **완료(2026-06-16, ADR-044)**: `vworld-map-rn` + `vworld-map-core`를
   vendored tarball(`apps/mobile/vendor/`)로 핀, `@maplibre/maplibre-react-native` config plugin
   추가, `(app)/map.tsx`에 `VWorldMapView`(server-issued 키 + 내 위치 마커 + `flyTo`) 구현.
   소비 중 발견한 markers color parity gap은 라이브러리 #21로 수정. 실기기 동작은 EAS Dev Client 재빌드 필요.
5. **핵심 화면** — ✅ **완료(2026-06-16, 지도 제외)**: home → trips 목록/상세/**편집(메타+POI 재정렬·삭제)** →
   notice-plans(복사) → settings(허브 + telegram/consents/mcp-tokens 세부 화면) → shared view.
   POI 필드(메모/비용) 편집·일자 CRUD는 후속.

> **CI**: 모바일 전용 변경도 게이트되도록 `.github/workflows/mobile.yml`(루트 `npm --workspace @pinvi/mobile run typecheck`)을
> 추가하고 `aggregate-ci.yml`이 `apps/mobile/**`·`packages/**` 변경 시 `mobile-typecheck`를 요구하게 했다(2026-06-16). 6. **푸시/오프라인** 등 부가 기능은 후속.

## 8. 관련 문서

- `apps/mobile/README.md` — 스캐폴드 내용 + 활성화 절차
- `docs/architecture/frontend.md` §2(공용/전용), §6(Expo 전환), §8(라우트 트리)
- `docs/architecture/user-location.md` — 위치 hook/어댑터
- `digitie/maplibre-vworld-react` 이슈 #2~#10 — 지도 라이브러리 선결 항목

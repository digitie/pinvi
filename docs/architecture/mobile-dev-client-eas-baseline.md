# 모바일 앱 런타임 기준선(Expo Dev Client + EAS Build) — 설계 문서

> 이 문서는 **ADR-043**의 세부 설계다. 결정과 상태는 [ADR-043](../decisions.md#adr-043-모바일-앱은-expo-dev-client와-eas-build를-기준으로-하고-expo-go를-사용하지-않는다)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-043과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-043 결정 N`·`ADR-043 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: 모바일 앱은 Expo Dev Client와 EAS Build를 기준으로 하고 Expo Go를 사용하지 않는다

- **상태**: accepted
- **날짜**: 2026-06-15
- **결정자**: 사용자 + Codex
- **2026-06-16 갱신**: 기준 Expo SDK를 **53 → 56**으로 상향한다(사용자 결정). RN 0.85 / React
  19.2 기준이며 `apps/mobile/package.json`·README·`frontend.md`·`expo-implementation-plan.md`와
  maplibre-vworld-react example(SDK 56)에 정합한다. Dev Client / EAS / New Architecture /
  Android minSdk 24 / VWorld 비번들 정책은 동일하게 유지한다.

### 컨텍스트

ADR-041로 `apps/mobile` Expo SDK 53 스캐폴드는 추가됐지만, 실제 모바일 실행 경로가
Expo Go인지, Expo Dev Client인지, EAS Build인지가 명시적으로 고정되지 않았다. Pinvi
모바일은 위치, SecureStore, 향후 VWorld 지도/토큰 발급, native map 계층, React Native
New Architecture 검증을 포함하므로 Expo Go의 고정 native runtime에 기대면 실제 운영
바이너리와 개발 검증이 갈라진다. 또한 Android 최소 SDK와 VWorld API key 처리 방식은
초기 스캐폴드 단계에서 기준선을 박아야 후속 Sprint M-1 구현이 흔들리지 않는다.

### 결정

- `apps/mobile`은 **Expo Dev Client**를 사용한다. development build에는
  `expo-dev-client`를 포함하고, Metro 실행은 `expo start --dev-client`를 기준으로 한다.
- **Expo Go는 사용하지 않는다.** README, npm script, 활성화 절차에서 Expo Go QR 실행 경로를
  안내하지 않는다.
- **EAS Build를 모바일 빌드 정본으로 둔다.** `apps/mobile/eas.json`에
  `development` / `preview` / `production` profile을 두며, `development` profile은
  `developmentClient: true`와 internal distribution을 사용한다.
- React Native는 **New Architecture 기준**이다. SDK 56(RN 0.85)에서 New Architecture가
  기본이며, `app.json`의 `newArchEnabled` flag는 SDK 56 app config 스키마에서 제거됐다(별도 설정
  불필요 — `expo-doctor`가 추가 property로 거부).
- Android는 **`minSdkVersion` 24 이상**을 기준으로 한다(Expo SDK 56의 `expo.modules.ui`가
  minSdk 24를 요구 — 2026-06-16 EAS 빌드 manifest merge 실패로 확인). Expo managed/CNG 흐름에서
  `expo-build-properties` config plugin으로 `android.minSdkVersion = 24`을 설정한다.
- 모바일 앱에는 `EXPO_PUBLIC_VWORLD_API_KEY`를 두지 않는다. 앱 설정에는 Pinvi API base와
  VWorld server-issued token endpoint 같은 public 설정만 둔다. 실제 VWorld API key/token은
  Pinvi API가 발급하고, 모바일 클라이언트는 그 endpoint를 호출해 단기 token 또는 proxy 세션을
  받아 사용한다.

### 근거

- Expo 공식 문서에서 development build는 `expo-dev-client`를 포함한 debug build이며,
  production-grade 앱은 Expo Go보다 development build가 적합하다고 설명한다.
- EAS Build의 기본 development profile은 `developmentClient: true` + internal distribution을
  기준으로 하므로 Pinvi의 장치 테스트/팀 배포 흐름과 맞다.
- Expo Go는 앱 native library set이 고정되어 있어 native config, custom plugin, key 발급형
  지도 구조를 검증하기 어렵다.
- native 앱에 VWorld key를 직접 번들하면 웹의 origin whitelist와 같은 보호가 불가능하다.
  모바일은 서버 발급/프록시 세션 방식으로 분리하는 편이 보안·폐기·rate-limit에 유리하다.

### 결과

- `apps/mobile/package.json`의 기본 start/android/ios script는 Dev Client 경로를 사용한다.
- `apps/mobile/eas.json`이 추가되어 EAS Build profile이 코드로 고정된다.
- `apps/mobile/app.json`은 `expo-dev-client`, `expo-build-properties`(minSdk 24),
  VWorld server-issued 설정을 갖는다(New Architecture는 SDK 56 기본).
- Sprint M-1에서 workspace 등록과 lockfile 갱신을 하더라도 Expo Go로 후퇴하지 않는다.

### 후속

- Sprint M-1 활성화 시 WSL ext4 미러에서 `npm install`과
  `npm --workspace @pinvi/mobile exec -- expo install --check`를 실행해 Expo SDK 56 호환
  버전을 lockfile에 반영한다.
- 모바일 지도 구현 전 Pinvi API에 VWorld 단기 token/proxy session 발급 endpoint를 추가하고,
  rate-limit/audit/redaction 정책을 문서화한다.
- 모바일 지도 엔진(`maplibre-react-native` 또는 WebView 임베드)은 별도 ADR로 확정한다.

### 참조

- ADR-011, ADR-041
- `apps/mobile/README.md`
- `docs/architecture/frontend.md`
- `docs/integrations/maplibre-vworld.md`

# Expo `apps/mobile` 구조 스캐폴드를 추가하고 활성화는 Sprint M-1로 분리한다

> 이 문서는 종전 **ADR-041**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-041 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/architecture/expo-implementation-plan.md`](expo-implementation-plan.md)·[`docs/architecture/frontend.md`](frontend.md)이고 변경도 거기에 쓴다.

- **상태**: accepted (2026-06-16 **활성화 완료**)
- **날짜**: 2026-06-13
- **결정자**: 사용자 + Claude
- **2026-06-16 활성화**: Sprint M-1 활성화 완료 — `apps/mobile`을 root `workspaces`에 등록하고
  Expo SDK 56 의존성을 설치(`package-lock.json` 갱신, `expo install --check`로 네이티브 모듈
  정합). 루트 `npm run typecheck`에 `apps/mobile`이 포함되며 전 workspace typecheck/lint/web
  build/Vitest(68) 통과. **의도적 CI-safe 유예는 종료** — web CI `npm ci`가 Expo 트리를 설치하고
  typecheck에 `apps/mobile`을 포함한다(web CI가 다소 무거워짐). 후속(2026-06-16): `expo-doctor`
  **21/21 통과**(빌드 준비) — `newArchEnabled` flag 제거(SDK 56 기본), metro hierarchical lookup
  복원, react 19.2.6 단일화. EAS 클라우드 빌드는 Expo 계정 로그인이 필요해 사용자가
  `eas login` / `eas init` / `eas build`를 수행한다.
- **컨텍스트**: ADR-011이 Next.js 웹 + Expo 모바일 공용 패키지 구조를 박았고,
  `packages/*`(schemas/api-client/state/design-tokens/hooks/i18n)는 처음부터 플랫폼
  무관 + 어댑터 주입형으로 작성됐다(frontend.md §2, §6). 남은 것은 `apps/mobile` Expo
  앱을 실제로 박는 일이다. 다만 CI(`.github/workflows/web.yml`)가 `npm ci`로 설치하므로,
  `apps/mobile`을 root `workspaces`에 넣으면 Expo/RN 의존성을 `package-lock.json`에
  커밋해야 하고(안 하면 `npm ci` 실패), 커밋하면 매 web CI가 무거운 Expo 트리를 설치하게
  된다.
- **결정**:
  - `apps/mobile`에 **Expo SDK 53 구조 스캐폴드**를 추가한다: `app/`(Expo Router 진입 +
    `(auth)` group), `lib/`(api/location/storage/stores 플랫폼 어댑터),
    app.json/babel/metro/tailwind(NativeWind)/tsconfig, 공용 패키지 import 검증. 공용
    로직·데이터는 `@pinvi/*`에서 그대로 가져오고 `apps/mobile`은 어댑터 + RN 화면만
    갖는다(frontend.md §2.1).
  - **CI-safe를 위해 스캐폴드는 install 그래프 밖에 둔다**: root `workspaces`에 등록하지
    않고 의존성도 설치하지 않는다(`package-lock.json` 미변경). 따라서 스캐폴드 추가 PR은
    web/api/etl CI를 트리거하지 않고 머지된다.
  - **활성화(workspaces 등록 + `npm install` + `expo install` 버전 정합 + development
    build 생성 + 화면 구현 + EAS)는 별도 Sprint M-1**에서 수행한다. 절차는
    `apps/mobile/README.md`이며, 런타임 기준선은 ADR-043을 따른다.
- **결과**: ADR-011의 모바일 구조가 코드로 박혔고, 활성화 비용(설치/화면)만 남았다. 공용
  패키지가 RN에서 import되는 wiring을 코드로 증명한다. 본 스캐폴드의 CI footprint는 0이다.
- **참조**: `apps/mobile/README.md`, `docs/architecture/frontend.md` (§2, §6, §8, §10),
  ADR-011, `.github/workflows/web.yml`, `.github/workflows/aggregate-ci.yml`.

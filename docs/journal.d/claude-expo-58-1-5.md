## 2026-12-23 (claude) — Expo SDK 58 패치 정렬로 mobile-doctor 복구

- `expo-doctor@1.20.2`가 설치된 SDK의 권장 버전을 실행할 때마다 조회하므로, Expo가 새 패치를 내면 코드가 그대로여도
  필수 검사인 `mobile-doctor`가 실패한다. 이번에 요구한 것은 `expo` 58.1.4 → 58.1.5,
  `expo-linking` 58.0.17 → 58.0.18, `expo-router` 58.1.1 → 58.1.2 세 개뿐이다.
- 루트·모바일 `package.json`의 정확 핀, `scripts/check-mobile-styling.mjs`의 고정값, `package-lock.json`을 같이 옮겼다.
  검사는 끄거나 예외를 두지 않았다.
- 다음: 같은 실패가 다시 나면 `mobile-doctor` 로그의 `expected`/`found` 표에 나온 패키지만 옮긴다.

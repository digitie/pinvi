## 2026-12-18 (claude) — [향후] 컨테이너 베이스 이미지 common T-510 권장안 통일 task 등록(문서만)

- common PR #271이 컨테이너 베이스 이미지 권장안([`container-base-images.md`](https://github.com/digitie/kor-travel-common/blob/main/docs/standards/container-base-images.md),
  T-510 — 권장안, 강제 아님)을 더했다. `tasks.md`에 `T-BASE-IMAGES`([향후], 크기 S~M)를 열었다. Dockerfile은 바꾸지 않았다.
- 요지: api·etl `python:3.12-slim`(root) → `python:3.12-slim-trixie@<index digest>`·non-root 검토, web `node:26.13.1-bookworm-slim` →
  `trixie-slim`, nginx는 `libnginx-mod-http-geoip2` 때문에 Debian 유지(common §10 예외 기록, 권장 안정 줄로), uv는 이미 digest.
  이미지 provenance 검증 스크립트·release export 절차도 함께 고친다.
- 다음: 다음에 Dockerfile을 손볼 때 `T-BASE-IMAGES` 착수.

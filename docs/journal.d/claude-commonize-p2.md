## 2026-12-17 (claude) — 공용화 2단계: common 통합 브랜치 임시 pin과 로컬 구현 이관(draft #915)

- common `claude/commonize-integration`(`8b0797fe`, #228·#229·#231·#232·#235·#236·#239·#243·#249)에 Python(API `http,ops,web`·ETL `dagster`)과 npm ui·tokens·toast tgz를 임시 pin했다. 릴리스가 나오면 다시 pin하고 ready로 바꾼다. 통합 tgz integrity가 공용 카탈로그에 없어 공통 프런트 정책 검사는 그때까지 실패한다.
- 가림: `app/core/redaction.py`의 자체 규칙을 common `ops.redaction.Redactor`(+ 공유 링크·저장소 토큰 경로 `extra_value_patterns`, query `sig`)로 바꿨다. common이 아직 덮지 못하는 꼴(맨 `key=`, percent-encoding된 중첩 URL 이름, `password=p)…` 꼬리)은 PinVi 잔여 규칙 한 줄로 남겼고, JSON 한 줄은 값 단위로 가려 다시 써 줄이 깨지지 않게 했다(common 정규식이 `\"`를 값으로 먹어 JSON을 깨는 경우가 있다 — common 후속). 치환 문자열 `***`→`[REDACTED]`, query `code`·이메일·전화·공인 IP도 가린다.
- `hash_chain`·`pii_masking`을 common으로 옮기고 감사 검증을 `verify_chain`·`verify_window`로 바꿨다. 공용화 전 구현으로 계산한 기대 hash를 시험에 고정해 저장된 사슬과 바이트 동일함을 확인했다(응답 `rows_checked`는 전체 행 수 유지).
- `TransportCircuit`를 `kortravelcommon.circuit`으로(bulkhead counter는 앱), ETL `provider_errors`를 `dagster_retry.fail_fast_on_terminal`로(한도 소진도 재시도 끔, kasi 429는 그대로 재시도 — 시험 추가), 보안 헤더 미들웨어를 common 순수 ASGI로, 요청 수 제한의 고정 창·bucket HMAC·메모리 저장소·만료 청소를 common 프리미티브로 바꿨다(override·fail-closed는 앱).
- 문서 조각 도구를 common `tools/fragments.py` 재사용 workflow(`docs/fragments.toml`)로 바꾸고 옛 스크립트·시험을 지웠다.
- 다음: outbox·백업·옛 운영 화면 이관 병합, common 릴리스 뒤 최종 pin.

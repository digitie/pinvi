# production causal receipt는 frozen local evidence와 bracketing remote attestation을 결합한다

> 이 문서는 종전 **ADR-060**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-060 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/runbooks/cache-target-causal-canary.md`](../runbooks/cache-target-causal-canary.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-08-02
- **결정자**: 사용자 + Codex
- **참조**: ADR-058, ADR-059, `T-VN-41-P`

### 컨텍스트

성공 직전의 local count/Merkle가 remote snapshot과 같아도 remote stream에 미소비 event가 더 있으면 causal
수렴을 증명하지 못한다. 특히 추가 event의 net target identity가 원래 상태로 돌아오면 count/Merkle만으로
진행도 차이를 발견할 수 없다. observation 뒤 command/event/claim material이 바뀌는 경합도 resume 때만
재검증하면 최초 성공 receipt가 생성된 순간의 provenance를 보장하지 못한다.

### 결정

- canary 성공과 성공 run replay는 consumer/command/head/event/claim/claim-item writer를 bounded PostgreSQL
  `SHARE` table lock으로 고정한 하나의 transaction에서 local evidence를 fresh 재검증한다.
- command fingerprint, event의 source command/generation/source·payload fingerprint, claim item의
  cursor/fingerprint/ACK 시각과 claim의 consumer/status/ACK cursor/완료 시각을 typed run column과 composite
  FK로 결박한다. phase/final nullable material은 `num_nonnulls`와 explicit `IS NOT NULL` 조건으로
  all-or-none을 강제한다.
- local evidence가 고정된 동안 consumer-role HTTP transport로 `get_stream → get_snapshot → get_stream`을
  읽는다. 두 stream control tuple은 exact하게 같고 ready이며 blocked/active reconciliation이 없어야 한다.
  remote epoch/control version/ETag와 snapshot high-watermark를 local mirror와 분리해 저장한다.
- generic snapshot high-watermark의 일반 계약은 commit-safe replay lower-bound로 유지한다. 고립된 canary
  성공 순간에는 미소비 event가 없어야 하므로 local applied, local remote-ACK mirror, 실제 remote snapshot
  high-watermark 세 cursor의 exact equality를 더 강하게 요구한다.
- 이미 성공한 run도 fresh remote live call과 전체 local provenance 재검증 없이는 receipt를 반환하지 않는다.
- forward commit의 final boundary는 canary live call과 분리한다. Manager가 `csv5 → Map H35 gc → final
all-writer fence → stopped-Map DB typed evidence → Pin finalize` 순서를 소유하며, Pin finalize는 HTTP를
  호출하지 않는다. Map evidence object/SHA-256과 fresh Pin provenance를 한 transaction에서 대조한다.
- final audit는 outer transaction PK, cutover unique, canonical 13-field request SHA-256, initial/final writer
  fence, Map evidence, prior receipt와 전체 evidence SHA-256을 typed column에 저장하고 UPDATE/DELETE/TRUNCATE를
  거부한다. Manager는 receipt의 `audit_id`를 fresh 조회해 정확히 한 행임을 다시 증명한다.
- config·CLI·service timeout/poll은 finite 양수만 허용하고, 잘못된 CLI argv는 supplied value나 usage 없이
  typed JSON 한 줄로 종료한다.

### 근거

DB identity와 원격 stream 진행도는 서로 다른 trust source다. 각각 독립 관측한 뒤 동일 성공 transaction에
결박해야 net-zero 상태 변화, restore/control race, observation 이후 변조를 모두 fail-close할 수 있다.

### 결과

- **긍정**: receipt가 성공한 순간의 command→event→ACK와 remote stream 수렴을 재현 가능한 typed 증거로
  남긴다.
- **긍정**: 동일 성공 run의 재호출도 stale receipt cache로 동작하지 않는다.
- **긍정**: writer stop 뒤 final proof에는 네트워크 재진입이 없고, 응답 유실 replay도 동일 request/audit
  한 행으로만 수렴한다.
- **부정**: canary finalization의 세 remote read 동안 관련 local writer가 잠시 대기한다.
- **부정**: 일반 consumer보다 강한 cursor exact equality 때문에 실제 미소비 event가 있으면 canary가
  수렴할 때까지 성공하지 않는다.

### 후속

- migration `0048`, canary service/CLI, schema·race·remote drift 테스트와 운영 runbook을 같은 계약으로
  갱신한다.
- n150 paired live proof에서 remote control/cursor 독립 receipt를 확인한다.

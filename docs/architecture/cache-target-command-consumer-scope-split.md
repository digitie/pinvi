# cache target command와 consumer 권한을 generation 7에서 clean-cut 분리한다

> 이 문서는 종전 **ADR-059**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-059 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/kor-travel-map-integration.md` §2.1](../kor-travel-map-integration.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-08-02
- **결정자**: 사용자 + Codex
- **참조**: ADR-058, `T-VN-41-P`

### 컨텍스트

generation 6까지 Map의 `cache-target:consumer` scope는 event 소비뿐 아니라 target mutation과 refresh
command까지 허용하는 umbrella 권한이었다. PinVi는 command/consumer token과 transport를 이미 나눴지만,
서버 scope가 이를 강제하지 않으면 credential 오배치가 정상 동작하고 침해 반경도 역할 경계를 넘는다.
아직 서비스 전 단계이므로 기존 umbrella 계약을 호환 유지할 이유가 없다.

### 결정

- generation 7은 target PUT/DELETE와 refresh create를 exact `cache-target:command` scope에만 허용하고,
  target GET과 refresh status GET은 consumer의 `cache-target:read`로 분리한다.
- legacy `cache-target:consumer` scope 자체를 enum/auth에서 clean-cut 삭제한다. consumer는 PinVi 역할
  이름일 뿐 scope 문자열이 아니다.
- consumer 역할에는 `cache-target:read`, `cache-target:claim`, `cache-target:ack`,
  `cache-target:nack`, `cache-target:snapshot` exact 5개 scope 배열만 부여한다.
- PinVi ordinary runtime은 서로 다른 command/consumer token과 role-bound client를 유지한다. 두 token의
  상호 교환 성공을 negative live/config gate 실패로 취급한다.
- generation 6 manifest/source 조합은 호환 fallback 없이 fail-close한다. paired Map final release가
  확정될 때 Map exact release, OpenAPI SHA-256, generation 7을 하나의 pinset으로 exact 재핀한다.
  artifact owner/functional owner 이중 provenance는 control-plane 정본으로 두지 않는다.
- Map final provenance가 확정되기 전에는 placeholder나 임시 SHA를 runtime 상수에 넣지 않는다.

### 근거

클라이언트 구조뿐 아니라 서버 authorization까지 역할 경계를 강제해야 token 오배치와 탈취의 침해 반경을
실제로 줄일 수 있다. 호환 shim 없이 세대를 올리면 잘못된 manifest가 조용히 권한을 넓히는 상태를
방지하고 배포 pair를 단일한 검증 가능한 계약으로 유지한다.

### 결과

- **긍정**: command와 consumer 역할 credential의 최소 권한이 HTTP authorization에서 강제된다.
- **긍정**: generation/source/OpenAPI 불일치가 startup 전에 명확히 실패한다.
- **부정**: Map과 PinVi와 docker-manager manifest를 같은 cutover 단위로 갱신해야 한다.
- **부정**: generation 6 배포와 혼합 운영할 수 없다.

### 후속

- paired Map exact scope/OpenAPI 변경을 확정하고 PinVi provenance 상수와 vendored artifact를 재핀했다.
- config/contract/transport negative test와 n150 token swap live gate를 통과한다.

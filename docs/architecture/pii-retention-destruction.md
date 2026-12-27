# 개인정보 보존기한 파기 — 설계 문서

> 이 문서는 **ADR-083**의 세부 설계다. 결정과 상태는 [ADR-083](../decisions.md#adr-083-개인정보-보존기한-파기--승인-후-예약-실행)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-083과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-083 결정 N`·`ADR-083 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: 개인정보 보존기한 파기 — 탈퇴 회원 콘텐츠·기록별 기간·승인 후 예약 실행·로그 가림

- 상태: accepted (2026-11-30 소유자 결정 — "권장대로 진행". 네이버·카카오 로그인은 "지금은 쓰지 않는다". #720 실패
  초대 메일 7통은 재발송하지 않는다). 같은 날 적대 리뷰 2인 반영(안전장치 강화).
- 근거 문서: `docs/compliance/pipa.md` §9.2, 처리방침 draft-0.4, `docs/runbooks/retention-execution.md`

### 배경

처리방침 draft-0.2(#819)는 코드와 운영이 약속을 못 지키는 곳을 `[공개 전 확정]`으로 드러냈다. 파기는 dry-run 점검만 하고
실행은 관리자 수동이었고, 탈퇴 회원이 소유한 여행·첨부가 남았으며, 메일 발송 기록·위치 확인자료 아카이브·동의/권리 요청
기록에는 보존 기한이 없었다. API 로그에는 수신 이메일 원문, 접근 기록에는 클라이언트 IP 원문이 찍혔다.

### 결정

1. **파기는 운영자 승인 뒤 매일 자동**이다. 되돌릴 수 없는 삭제라 배포 기본값은 꺼짐이다.
   - `PINVI_RETENTION_EXECUTE_ENABLED`(관리자·예약 실행 공통 kill switch)·`PINVI_RETENTION_AUTO_EXECUTE_ENABLED`(예약 실행)
     둘 다 기본 false. Manager compose가 env로 배선한다.
   - 예약 worker(`retention_scheduler`, API lifespan)는 KST 04:45 뒤 하루 한 번 돈다. **승인 기록이 없으면 dry-run 영수증만**
     남긴다(후보 건수·처리 범위). 관리자가 가장 최근 예약 dry-run을 승인하면(`POST /admin/retention/runs/{id}/approve`,
     감사 `retention.schedule_approve`) 그 승인 **24시간 뒤부터** 실제로 지운다. 복원·복제 DB라도 승인 행이 없으면 지우지 않는다.
     예약 실행의 감사 행위자는 승인자다.
   - 하루 한 번: `retention_runs.trigger='schedule'` + `schedule_date` 부분 unique. 막힌 날도 실패 영수증을 남긴다.
     `executing`으로 6시간 넘게 굳은 영수증은 다음 실행이 `failed`(`STALE_EXECUTING`)로 정리한다. 파기 트랜잭션은
     `lock_timeout = 5s`.
   - Dagster `pinvi_pii_retention`(KST 05:30)이 마지막 예약 영수증을 감시한다: `failed`면 실패, 예약을 켠 배포에서 영수증이
     없거나 2일 넘게 멈추면 실패(run failure 알림).
   - Dagster에 실행을 두지 않은 이유: 파기 SQL·RustFS 삭제의 정본이 API에 있고, 내부 경계·공유 비밀이 비면 조용히 아무것도
     지우지 않는다.
2. **탈퇴 회원 여행**(유예 30일 뒤, PII 익명화와 같은 트랜잭션):
   - 링크 외의 방식으로 가입한 동반자가 한 명이라도 있으면 **지우지 않고 넘긴다**. 순위: 활성 계정 → 역할(`co_owner` > `editor` > `viewer`)
     → 먼저 합류. 다시 쓸 수 있는 `disabled`·`pending_profile`·`pending_verification` 계정도 후보(활성 후보가 없을 때만),
     탈퇴 신청 중인 계정은 아니다. 새 소유자의 동반자 행은 지우고, 탈퇴자가 만든 공유 링크는 폐기한다. 새 소유자에게 메일
     (활성·수신 가능일 때, 폐기한 링크·대기 초대 수 안내), 실시간 이벤트(`trip.member_changed`/`owner_transferred`), 이전마다
     감사 기록(`retention.trip_owner_transferred`).
   - 승계할 동반자가 없는 여행은(링크로만 동행한 여행 포함, ADR-090) 휴지통(`deleted_at = now`) — 휴지통 30일이 그대로 적용된다(30일 뒤 휴지통 정리가 지움).
   - 남의 여행 기여분: 동반자 행 삭제, 댓글 작성자 NULL, 공유 링크 폐기. 장소·첨부는 그 여행에 남는다.
   - 텔레그램 알림 대상은 **탈퇴 신청 즉시** 비활성·채팅 ID 삭제(표지 값), MCP 토큰은 유예 뒤 폐기.
3. **기간**: 메일 발송 기록은 마지막 발송·전달 시각 + 30일(`updated_at` 아님 — 토큰 제거 UPDATE가 밀지 않게). DSR 결과 통지
   메일은 그 DSR이 있는 동안 보존. 인증·재설정 메일의 토큰 링크는 발송 직후 지운다(그 메일은 재발송 불가 409 — 설정을 고친
   뒤 일괄 재발송할 수 없다). 동의·철회 이력은 그 동의가 다음 이벤트로 끝난 뒤 3년(탈퇴자는 탈퇴 신청 + 3년), DSR은 종결 + 3년.
   관리자 로그인 기록은 1년이다(소유자 결정 2026-12-24).
4. **위치 확인자료**: 6개월에 아카이브로 옮긴 뒤 같은 실행에서 `occurred_at`이 6개월 지난 행**만** 지운다. 체인이 끊기지 않게
   지운 행 중 바로 다음 행이 남는 행과 마지막 행의 `log_id`·`content_hash`만 `location_access_log_purge_anchor`에 남긴다.
   아카이브 DELETE는 GUC `app.retention_location_archive_purge_allowed`가 켜지고 그 행이 6개월 지났을 때만 트리거가 연다.
   GUC는 앱 역할이 켤 수 있어 보호 수준은 앱 역할 DELETE 권한과 같다(실수 방지). SECURITY DEFINER 함수로 좁히는 안은 M05
   봉인 토폴로지(definer 함수 열거)에 영향을 줘 보류했다. bridge precheck는 active head의 **체인상 직전 행**과 비교한다.
   현행 위치정보법 제16조 제2항(2025-10-01 시행본)은 기간 문구가 없다 — 6개월 근거는 시행령·고시 포함 변호사 검토.
5. **로그**: 수신 이메일 `a***@domain`, uvicorn 접근·WebSocket 연결 기록의 IP는 대역(IPv4 /24, IPv6 /48 — 주소로 읽히지 않으면
   고정 값). SQLAlchemy `hide_parameters=True`. 컨테이너 로그는 json-file 50 MB x 5 크기 순환이라 "90일"을 보장하지 못한다 —
   처리방침에 그대로 적고 시간 기준 삭제는 공개 전 과제로 남긴다.
6. **네이버·카카오 로그인은 쓰지 않는다**: `PINVI_{NAVER,KAKAO}_OAUTH_ENABLED`(기본 false)가 켜져야 열린다.
7. **0111 downgrade 금지**: 실제로 파기한 실행(`result.destroyed_total > 0`, 관리자·예약 모두)이나 위치 앵커 행이 생긴 DB에서는
   downgrade가 거부된다(forward-fix만).
8. **재리뷰(삭제 안전·운영 렌즈) 안전 게이트** (`app/services/retention_guard.py`):
   - 스냅샷 = 실제: dry-run 건수가 실제 파기 건수와 같다(위치는 원본+아카이브, 메일 토큰 링크 이중 계산 제거, 휴지통 자동 영구
     삭제 `trash_purge` 포함 — 이용자가 직접 버린 여행도). 스냅샷에 기간 파라미터(`params`)와 승인 지문(`app`)을 넣는다.
   - 기간 파라미터(`retention_params`): 각 기한 + 신고 증거 보존일(`pinvi_moderation_evidence_retention_days`, 휴지통 영구 삭제가
     이 기간 지난 신고 첨부만 지운다) + 토큰 링크 정리 지연(`EMAIL_TOKEN_LINK_GRACE`)(#826 운영 최종 재리뷰 후속).
   - 승인 지문(`app_fingerprint`): 이미지 revision이 아니라 **파기 코드 해시**(`logic_digest`) + **schema head**(이미지에 든
     Alembic head — 마이그레이션이 든 배포는 트리거·제약이 파기 동작을 바꿀 수 있어 승인을 푼다) + 수동 버전
     (`RETENTION_LOGIC_VERSION`) + 범주. 기동 때 한 번 미리 계산하고, 실패하면 로그만 남기고 기동은 계속한다(파기 경로는 다시
     계산하다 실패해 멈춘다). 해시 범위 `RETENTION_LOGIC_SOURCES`는 `record_retention`·`attachment_retention`(휴지통
     영구 삭제·RustFS 객체·신고 증거) 모듈 전체와 `execute_retention`(범위별 단계 순서)·`_collect_candidates`·PII/위치 SQL·
     `finalize_avatar_purge`, 예약 실행의 범위 목록·순서와 단계(`run_scheduled_retention`·`_execute`·첨부 정리), 파기 기준 시각
     계산(`build_pii_retention_summary`·`build_location_log_archive_summary`·요약 SQL·`_subtract_months`)과 그 상수
     (`PII_RETENTION_*_GRACE_DAYS`·`AUDIT_RETENTION_DAYS`·`LOCATION_LOG_ARCHIVE_RETENTION_MONTHS` — 대입문이라 값이 AST에 들어간다),
     `TOKEN_LINK_PAYLOAD_KEYS`·`TRASH_RETENTION_DAYS`다.
     - **방법**: 실행 중인 이미지가 그 소스를 `inspect.getsource`로 읽어 AST로 정규화(주석·docstring·서식·줄 위치·import 제거)한
       덤프를 SHA-256한다. 정규화 덕에 주석·문서만 고친 배포는 승인을 유지한다(오탐 줄이기). SQL 문자열 안의 `--` 주석은 SQL
       본문이라 남는다(보수적). 지울 대상·조건·순서를 바꾸는 코드 변경은 사람이 버전을 올리지 않아도 자동으로 승인을 푼다 —
       고정 해시 시험 + 수동 버전(이전 방식)은 "해시만 갱신"으로 동작 변경이 새는 길이 있었다.
     - **import와 같은 모듈 안 참조**: 모듈 전체 항목은 import를 정렬해 넣고, 이름 항목은 그 코드가 쓰는 import와 그 코드가 부르는
       같은 모듈의 최상위 함수·상수(전이 폐포)를 따라 넣는다 — import 출처·별칭 재지정, 범위에 적지 않은 도우미·상수(묶음 상한,
       유예일) 변경도 해시를 바꾼다(삭제 안전·운영 재리뷰, 실측 프로브로 확인). `rustfs_admin.delete_object`도 범위다.
     - 범위의 이름이 사라지면 `LookupError`, 소스를 읽지 못하면 예외 — dry-run·승인·실행이 멈춘다(fail-closed). Python 버전이
       바뀌면 AST 덤프가 달라질 수 있어 그 배포는 재승인이 필요하다(드물고 보수적).
     - `RETENTION_LOGIC_VERSION`은 범위 **밖**(모델 정의, 설정 기본값 등)에서 파기 동작이 바뀔 때 손으로 올린다.
   - 승인: KST 어제 이후의 가장 최근 예약 dry-run만, 기간·앱이 지금과 같고 두 스위치가 켜져 있을 때만. 무효화(`revoked`):
     스위치를 내린 채 기동, 예약 영수증 하루 넘게 공백, 기간·파기 코드·범주 변경, 범위 급증, 승인자 권한 상실, 관리자 해제
     (`POST /admin/retention/runs/{id}/revoke`, 감사 `retention.schedule_revoke`).
   - 범위 급증: 항목별 실행 시점 후보가 `max(2 x 승인 건수, 승인 건수 + 100)`을 넘으면 실행하지 않고 dry-run을 남겨 재승인을
     요구한다. 두 배는 승인한 백로그 대비 이상 증가를, +100은 하루 자연 유입(내부 테스트 규모 수십 건 이하)이 매일 재승인을
     부르지 않게 한다 — 둘 다 넘을 때만 급증이다.
   - 수동 실행: 24시간 안 같은 범위 관리자 dry-run `dry_run_id`와 `<확인 문구> <id 앞 8자리>`가 필요하고 같은 급증 비교를 한다.
   - 예약 실행은 `pii`·`location` 두 행으로 나눈다(위치 precheck가 막혀도 PII 법정 파기는 진행). unique는 `(schedule_date, scope)`.
   - 상속 후보가 탈퇴 유예 중이라 남은 동반자가 없는 여행은 보류(유예가 끝나 처리가 확정된 뒤 판단). 휴지통 이동은 status를
     바꾸지 않는다(runbook §4.4 복구 SQL).
   - stale `executing` 정리는 `pg_stat_activity`에 그 실행 세션이 없을 때만. 위치 앵커는 append-only 트리거.
   - Dagster(`pinvi.etl.retention_watch`)는 두 스위치가 켜져 있을 때만 판정한다. 승인이 유효하면 가장 최근 예약 날짜의 영수증을
     **범위마다** 보고(재리뷰 B1 — PII 실패가 같은 날 위치 성공에 가려지지 않게) 최근 `failed`에 그 뒤 같은 범위의 성공(관리자
     포함)이 없으면 실패. 승인과 상관없이 마지막 예약 영수증이 2일 넘게 없거나 하나도 없으면 실패(worker 멈춤 — 승인 전에도
     매일 dry-run을 남긴다). 승인이 없으면 dry-run만 3일 연속 쌓였을 때 실패(자동 무효화 뒤 방치). 최근 7일 자동
     무효화는 영수증마다 한 번 관리자 정보성 알림(system outbox). 실패는 `Failure(allow_retries=False)`로 재시도하지 않는다.
   - 접근 로그의 요청 경로·쿼리 이메일도 가린다. 접근 로그와 외부 호출 기록의 URL에서 위치와 검색어 매개변수도 가린다. 보존기간 env는 의도적으로 배선하지 않는다(코드 기본값이 정본).

### 재검토 조건

- 변호사 검토에서 동의·DSR 3년, 확인자료 6개월의 근거가 달라지면 기본값을 바꾼다(설정값).
- 컨테이너 로그를 시간 기준으로 잘라야 하면 Manager 쪽 수단(journald + `MaxRetentionSec` 등)을 따로 결정한다.
- 비회원 초대 이메일(`trip_companions.invited_email`) 보존기한, 서버 밖 백업 사본을 두게 될 때의 30일 정리(Manager), `email_suppressions` 보존기한·
  처리방침 서술은 후속.
- 탈퇴 회원 여행을 편집자·보기 동행이 넘겨받는 처리는 변호사 검토와 §15 30일 사전 고지 대상이다(처리방침 표시).

### 결과

- 0111: `retention_runs.trigger`·`schedule_date`·`approved_by_user_id`·`approved_at`·`approval_revoked_*`(status `revoked`,
  CHECK·`(schedule_date, scope)` 부분 unique), `location_access_log_purge_anchor`(log_id PK, append-only),
  `audit_log_append_only()` 아카이브 파기 예외(GUC + 6개월 하한).
- 처리방침 draft-0.3(백업 문구는 draft-0.4).

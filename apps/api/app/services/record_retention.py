"""보존기한 파기의 추가 범주 — 탈퇴 회원 콘텐츠·메일 발송 기록·동의/권리 요청 기록·관리자 로그인 기록·위치 아카이브(ADR-083).

`admin_retention`의 PII 익명화와 **같은 트랜잭션**에서 돈다. 후보 기준은 PII 익명화와 같다 — 탈퇴 신청
(`users.status IN ('pending_delete', 'deleted')`) 뒤 유예 30일이 지난 일반 회원(운영 권한 역할 제외).

탈퇴 회원이 소유한 여행(ADR-083, 적대 리뷰 반영):

1. **링크 외의 방식으로 가입한 동반자가 있으면 그중에서 승계한다.** 상속 순위: 활성 계정 먼저, 그다음 역할
   (`co_owner` > `editor` > `viewer`), 같은 등급은 먼저 합류한 사람. 상속 후보 상태: `active`, 그리고 다시 쓸 수 있는
   `disabled`·`pending_profile`·`pending_verification`(활성 후보가 없을 때만). 탈퇴 신청 중(`deleted_at` 있음)인 사람은
   후보가 아니다. 새 소유자의 동반자 행은 지우고 탈퇴자를 동반자로 남기지 않는다. 탈퇴자가 만든 공유 링크는 폐기한다.
   새 소유자에게 메일(활성·수신 가능일 때), 실시간 이벤트(`trip.member_changed`/`owner_transferred`), 감사 기록
   (`retention.trip_owner_transferred`)을 남긴다.
2. **승계 대상이 없는 여행은** 휴지통으로 옮긴다(`deleted_at = now`, status는 그대로). 동반자가 탈퇴 유예
   중이라 상속 후보가 없는 여행은 보류한다(그 동반자의 처리가 확정된 뒤 판단). 휴지통 30일이 그대로 적용돼 30일 뒤
   휴지통 정리가 첨부·여행을 지운다(메모·댓글·공유 링크는 cascade). 이미 휴지통에 있던 여행은 건드리지 않는다.
3. 다른 사람 여행에 남긴 기여분: 동반자 행 삭제, 댓글 작성자 NULL, 탈퇴자가 만든 공유 링크 폐기. 장소·첨부의
   `added_by`/`uploaded_by`(NOT NULL)는 같은 트랜잭션에서 익명화되는 회원 행을 가리킨다. 텔레그램 대상은 채팅 ID까지
   지운 표지 값으로 바꾸고, MCP 토큰은 폐기한다.

기록 보존기간(소유자 결정 2026-11-30): 메일 발송 기록 마지막 발송·전달 이벤트 뒤 30일(DSR 결과 통지로 참조되는 메일은
그 DSR이 남아 있는 동안 보존), 동의 이력 그 동의가 끝난 뒤 3년(탈퇴자는 탈퇴 신청 뒤 3년), DSR 종결 뒤 3년.
관리자 로그인 기록(`admin_auth_events`)은 1년(소유자 결정 2026-12-24). 한국 달력으로도 1년을 채우게 기준을 하루 늦춘다.
메일 기준 시각은 `updated_at`이 아니라 발송·전달 시각이다 — 토큰 링크 제거 UPDATE가 `updated_at`을 밀어 파기를 늦추지 않게.
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import RowMapping, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.schemas.admin import AdminRecordRetentionSummary
from app.services.admin_etl import _subtract_months
from app.services.email_service import (
    TOKEN_LINK_PAYLOAD_KEYS,
    TOKEN_LINK_REMOVED_MARKER,
    enqueue_trip_ownership_email,
)

#: 원문 토큰 payload가 발송 worker를 거치지 않고 남는 경우(재시도 끝 실패 등)의 정리 지연.
EMAIL_TOKEN_LINK_GRACE = timedelta(days=1)

#: 메일 행의 "마지막으로 무슨 일이 있었던 시각". GREATEST는 NULL을 건너뛴다.
_EMAIL_LAST_EVENT = (
    "GREATEST(email_queue.scheduled_at, email_queue.sent_at, email_queue.delivered_at, "
    "email_queue.bounced_at, email_queue.last_provider_event_at)"
)
_EMAIL_NOT_DSR_EVIDENCE = (
    "NOT EXISTS (SELECT 1 FROM app.dsr_requests dsr "
    "WHERE dsr.result_notice_email_id = email_queue.email_id)"
)

#: 앱이 준 기준 시각이 틀려도 1년이 안 된 기록은 고르지 않는다(DB 시계). 급증 규칙 대신 이 조건이 막는다.
_EXPIRED_ADMIN_AUTH_EVENT = (
    "occurred_at <= :admin_auth_event_cutoff AND occurred_at <= now() - interval '12 months'"
)

_WITHDRAWN_CTE = """
withdrawn AS (
  SELECT user_id, deleted_at
  FROM app.users
  WHERE status IN ('pending_delete', 'deleted')
    AND deleted_at IS NOT NULL
    AND deleted_at <= :user_pii_cutoff
    AND NOT (roles && ARRAY['admin', 'operator', 'cpo']::varchar[])
),
heirs AS (
  SELECT DISTINCT ON (trips.trip_id)
         trips.trip_id, trips.title, trips.owner_user_id AS previous_owner_user_id,
         companions.companion_id, companions.user_id AS heir_user_id, companions.role AS heir_role,
         heir.email AS heir_email, heir.status AS heir_status, heir.email_status AS heir_email_status
  FROM app.trips trips
  JOIN withdrawn ON withdrawn.user_id = trips.owner_user_id
  JOIN app.trip_companions companions
    ON companions.trip_id = trips.trip_id
   AND companions.user_id IS NOT NULL
   AND companions.joined_at IS NOT NULL
   AND NOT companions.joined_by_link
  JOIN app.users heir
    ON heir.user_id = companions.user_id
   AND heir.deleted_at IS NULL
   AND heir.status IN ('active', 'disabled', 'pending_profile', 'pending_verification')
  WHERE trips.deleted_at IS NULL
  ORDER BY trips.trip_id,
           (heir.status = 'active') DESC,
           CASE companions.role WHEN 'co_owner' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END,
           companions.joined_at,
           companions.companion_id
),
held AS (
  -- 상속 후보가 없고, 그 이유가 동반자의 탈퇴 유예(아직 복구 가능) 때문인 여행은 보류한다(재리뷰). 그 동반자가 복구하면
  -- 상속 후보가 되고, 유예가 끝나 탈퇴가 확정되면 그때 단독 여행으로 판단한다.
  SELECT DISTINCT trips.trip_id
  FROM app.trips trips
  JOIN withdrawn ON withdrawn.user_id = trips.owner_user_id
  JOIN app.trip_companions companions
    ON companions.trip_id = trips.trip_id
   AND companions.user_id IS NOT NULL
   AND companions.joined_at IS NOT NULL
   AND NOT companions.joined_by_link
  JOIN app.users member
    ON member.user_id = companions.user_id
   AND member.deleted_at IS NOT NULL
  WHERE trips.deleted_at IS NULL
    AND companions.user_id NOT IN (SELECT user_id FROM withdrawn)
    AND NOT EXISTS (SELECT 1 FROM heirs WHERE heirs.trip_id = trips.trip_id)
)
"""


def record_retention_params(*, now: datetime, user_pii_cutoff: datetime) -> dict[str, Any]:
    token_keys = sorted({key for keys in TOKEN_LINK_PAYLOAD_KEYS.values() for key in keys})
    return {
        "now": now,
        "user_pii_cutoff": user_pii_cutoff,
        "email_cutoff": now - timedelta(days=settings.pinvi_email_queue_retention_days),
        "email_token_cutoff": now - EMAIL_TOKEN_LINK_GRACE,
        "token_templates": sorted(TOKEN_LINK_PAYLOAD_KEYS),
        "token_keys": token_keys,
        "consent_cutoff": _subtract_months(now, settings.pinvi_consent_record_retention_months),
        "dsr_cutoff": _subtract_months(now, settings.pinvi_dsr_record_retention_months),
        # 하루를 더 둔다. UTC로 뺀 1년은 윤년 2월 29일(한국 시각)에 한국 달력의 1년보다 하루 짧을 수 있다.
        "admin_auth_event_cutoff": _subtract_months(
            now, settings.pinvi_admin_auth_event_retention_months
        )
        - timedelta(days=1),
        "location_purge_cutoff": _subtract_months(now, settings.pinvi_location_log_purge_months),
    }


_SUMMARY_SQL = text(
    f"""
    WITH {_WITHDRAWN_CTE},
    to_trash AS (
      SELECT trips.trip_id FROM app.trips trips JOIN withdrawn ON withdrawn.user_id = trips.owner_user_id
      WHERE trips.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM heirs WHERE heirs.trip_id = trips.trip_id)
        AND trips.trip_id NOT IN (SELECT trip_id FROM held)
    ),
    surviving_trips AS (
      SELECT trips.trip_id FROM app.trips trips
      WHERE trips.deleted_at IS NULL
        AND trips.trip_id NOT IN (SELECT trip_id FROM to_trash)
    )
    SELECT
      (SELECT count(*) FROM withdrawn)::int AS withdrawn_users,
      (
        SELECT count(*) FROM withdrawn
        WHERE NOT EXISTS (
          SELECT 1 FROM app.users users
          WHERE users.user_id = withdrawn.user_id AND users.status = 'deleted'
        )
      )::int AS withdrawn_users_not_yet_anonymized,
      (SELECT count(*) FROM heirs)::int AS withdrawn_trips_to_transfer,
      (SELECT count(*) FROM heirs WHERE heir_status <> 'active')::int
        AS withdrawn_trips_to_inactive_heir,
      (SELECT count(*) FROM to_trash)::int AS withdrawn_trips_to_trash,
      (SELECT count(*) FROM held)::int AS withdrawn_trips_held,
      (
        SELECT count(*) FROM app.curated_plan_attachments attachments
        WHERE attachments.purged_at IS NULL
          AND (
            attachments.trip_id IN (SELECT trip_id FROM to_trash)
            OR attachments.trip_poi_id IN (
              SELECT pois.attachment_id FROM app.trip_day_pois pois
              WHERE pois.trip_id IN (SELECT trip_id FROM to_trash)
            )
          )
      )::int AS withdrawn_trash_attachments,
      (
        SELECT count(*) FROM app.trip_companions companions
        JOIN withdrawn ON withdrawn.user_id = companions.user_id
      )::int AS withdrawn_memberships,
      (
        SELECT count(*) FROM app.trip_comments comments
        JOIN withdrawn ON withdrawn.user_id = comments.author_user_id
      )::int AS withdrawn_comments,
      (
        SELECT count(*) FROM app.trip_day_pois pois
        JOIN withdrawn ON withdrawn.user_id = pois.added_by_user_id
        WHERE pois.deleted_at IS NULL AND pois.trip_id IN (SELECT trip_id FROM surviving_trips)
      )::int AS withdrawn_shared_pois_kept,
      (
        SELECT count(*) FROM app.curated_plan_attachments attachments
        JOIN withdrawn ON withdrawn.user_id = attachments.uploaded_by_user_id
        WHERE attachments.purged_at IS NULL AND attachments.deleted_at IS NULL
          AND attachments.trip_id IN (SELECT trip_id FROM surviving_trips)
      )::int AS withdrawn_shared_attachments_kept,
      (
        SELECT count(*) FROM app.trip_share_links links
        JOIN withdrawn ON withdrawn.user_id = links.created_by_user_id
        WHERE links.revoked_at IS NULL
      )::int AS withdrawn_share_links,
      (
        SELECT count(*) FROM app.trip_join_invites
        WHERE created_by_user_id IN (SELECT user_id FROM withdrawn)
      )::int AS withdrawn_join_invites,
      (
        SELECT count(*) FROM app.trip_join_requests r
        JOIN app.trip_join_invites i ON i.invite_id = r.invite_id
        WHERE r.user_id IN (SELECT user_id FROM withdrawn)
           OR i.created_by_user_id IN (SELECT user_id FROM withdrawn)
      )::int AS withdrawn_join_requests,
      (
        SELECT count(*) FROM app.telegram_targets targets
        JOIN withdrawn ON withdrawn.user_id = targets.user_id
        WHERE targets.telegram_chat_id NOT LIKE 'deleted:%'
      )::int AS withdrawn_telegram_targets,
      (
        SELECT count(*) FROM app.mcp_tokens tokens
        JOIN withdrawn ON withdrawn.user_id = tokens.user_id
        WHERE tokens.revoked_at IS NULL
      )::int AS withdrawn_mcp_tokens,
      (
        SELECT count(*) FROM app.car_connections
        WHERE user_id IN (SELECT user_id FROM withdrawn)
      )::int AS withdrawn_car_connections,
      (
        SELECT count(*) FROM app.email_queue
        WHERE status <> 'pending' AND {_EMAIL_LAST_EVENT} <= :email_cutoff
          AND {_EMAIL_NOT_DSR_EVIDENCE}
      )::int AS expired_email_queue,
      (
        SELECT count(*) FROM app.email_queue
        WHERE status <> 'pending'
          AND template = ANY(:token_templates)
          AND payload ?| CAST(:token_keys AS text[])
          AND {_EMAIL_LAST_EVENT} <= :email_token_cutoff
          -- 같은 실행에서 지울 행은 링크 제거 건수에 넣지 않는다(실행 SQL과 같은 조건 — 이중 계산 방지).
          AND NOT ({_EMAIL_LAST_EVENT} <= :email_cutoff AND {_EMAIL_NOT_DSR_EVIDENCE})
      )::int AS email_token_payloads,
      (
        SELECT count(*) FROM app.user_consent_events events
        WHERE EXISTS (
            SELECT 1 FROM app.user_consent_events later
            WHERE later.user_id = events.user_id
              AND later.consent_type = events.consent_type
              AND later.occurred_at > events.occurred_at
              AND later.occurred_at <= :consent_cutoff
          )
          OR EXISTS (
            SELECT 1 FROM app.users users
            WHERE users.user_id = events.user_id
              AND users.status = 'deleted'
              AND users.deleted_at <= :consent_cutoff
          )
      )::int AS expired_consent_events,
      (
        SELECT count(*) FROM app.user_consents consents
        JOIN app.users users ON users.user_id = consents.user_id
        WHERE users.status = 'deleted' AND users.deleted_at <= :consent_cutoff
      )::int AS expired_user_consents,
      (
        SELECT count(*) FROM app.dsr_requests
        WHERE status IN ('completed', 'rejected', 'withdrawn')
          AND COALESCE(completed_at, rejected_at, withdrawn_at, updated_at) <= :dsr_cutoff
      )::int AS expired_dsr_requests,
      (
        SELECT count(*) FROM app.admin_auth_events WHERE {_EXPIRED_ADMIN_AUTH_EVENT}
      )::int AS expired_admin_auth_events,
      (
        -- 같은 실행이 먼저 6개월 지난 원본을 아카이브로 옮긴 뒤 파기하므로, 원본과 아카이브를 함께 센다.
        (SELECT count(*) FROM app.location_access_log WHERE occurred_at <= :location_purge_cutoff)
        + (
          SELECT count(*) FROM app.location_access_log_archive
          WHERE occurred_at <= :location_purge_cutoff
        )
      )::int AS expired_location_archive,
      (
        SELECT count(*) FROM app.location_audit_outbox
        WHERE processed_at IS NOT NULL AND occurred_at <= :location_purge_cutoff
      )::int AS expired_location_outbox
    """  # noqa: S608 - 고정 SQL 조각만 끼운다(사용자 입력 없음).
)

_COUNT_KEYS = (
    "withdrawn_users",
    "withdrawn_users_not_yet_anonymized",
    "withdrawn_trips_to_transfer",
    "withdrawn_trips_to_inactive_heir",
    "withdrawn_trips_to_trash",
    "withdrawn_trips_held",
    "withdrawn_trash_attachments",
    "withdrawn_memberships",
    "withdrawn_comments",
    "withdrawn_shared_pois_kept",
    "withdrawn_shared_attachments_kept",
    "withdrawn_share_links",
    "withdrawn_join_invites",
    "withdrawn_join_requests",
    "withdrawn_telegram_targets",
    "withdrawn_mcp_tokens",
    "withdrawn_car_connections",
    "expired_email_queue",
    "email_token_payloads",
    "expired_consent_events",
    "expired_user_consents",
    "expired_dsr_requests",
    "expired_admin_auth_events",
    "expired_location_archive",
    "expired_location_outbox",
)
#: 보존되는 것(지우지 않는 것)의 건수 — 승인 판단 근거로 보이되 파기 후보 합계에는 넣지 않는다.
_INFORMATIONAL_KEYS = frozenset(
    {
        "withdrawn_users",
        "withdrawn_users_not_yet_anonymized",
        "withdrawn_trips_to_inactive_heir",
        "withdrawn_trips_held",
        "withdrawn_trash_attachments",
        "withdrawn_shared_pois_kept",
        "withdrawn_shared_attachments_kept",
    }
)


async def build_record_retention_summary(
    db: AsyncSession, *, now: datetime, user_pii_cutoff: datetime
) -> AdminRecordRetentionSummary:
    params = record_retention_params(now=now, user_pii_cutoff=user_pii_cutoff)
    row = (await db.execute(_SUMMARY_SQL, params)).mappings().one()
    counts = {key: int(row[key] or 0) for key in _COUNT_KEYS}
    return AdminRecordRetentionSummary(
        dry_run=True,
        generated_at=now,
        email_cutoff=params["email_cutoff"],
        consent_cutoff=params["consent_cutoff"],
        dsr_cutoff=params["dsr_cutoff"],
        admin_auth_event_cutoff=params["admin_auth_event_cutoff"],
        location_purge_cutoff=params["location_purge_cutoff"],
        email_retention_days=settings.pinvi_email_queue_retention_days,
        consent_retention_months=settings.pinvi_consent_record_retention_months,
        dsr_retention_months=settings.pinvi_dsr_record_retention_months,
        admin_auth_event_retention_months=settings.pinvi_admin_auth_event_retention_months,
        location_purge_months=settings.pinvi_location_log_purge_months,
        total_candidates=sum(v for k, v in counts.items() if k not in _INFORMATIONAL_KEYS),
        **counts,
    )


# 순서가 결과를 바꾼다 — 소유권 이전이 휴지통 이동보다 먼저다(이전된 여행은 더 이상 탈퇴자 소유가 아니다).
# 데이터 변경 CTE는 서로의 결과를 보지 못하므로 문장을 나눈다.
# READ COMMITTED에서는 잠금을 기다린 문장도 시작 시점의 동행을 볼 수 있다.
# 변경 API와 같은 순서로 여행을 먼저 잠그고, 다음 문장에서 승계 후보를 다시 고른다.
_LOCK_WITHDRAWN_TRIPS_SQL = text(
    f"""
    WITH {_WITHDRAWN_CTE}
    SELECT t.trip_id FROM app.trips t
    JOIN withdrawn w ON w.user_id = t.owner_user_id
    WHERE t.deleted_at IS NULL
    ORDER BY t.trip_id FOR UPDATE OF t
    """  # noqa: S608 - 고정 CTE
)

_LOCK_INHERITANCE_USERS_SQL = text(
    """
    WITH members AS (
      SELECT user_id FROM app.trip_companions
      WHERE trip_id = ANY(CAST(:trip_ids AS uuid[])) AND joined_at IS NOT NULL AND NOT joined_by_link
      ORDER BY trip_id, companion_id FOR UPDATE
    )
    SELECT u.user_id FROM app.users u
    WHERE u.user_id IN (
      SELECT owner_user_id FROM app.trips WHERE trip_id = ANY(CAST(:trip_ids AS uuid[]))
      UNION ALL
      SELECT user_id FROM members
    )
    ORDER BY u.user_id FOR SHARE
    """
)

_TRANSFER_SQL = text(
    f"""
    WITH {_WITHDRAWN_CTE},
    transferred AS (
      UPDATE app.trips trips
      SET owner_user_id = heirs.heir_user_id,
          version = trips.version + 1
      FROM heirs
      WHERE trips.trip_id = heirs.trip_id
        AND trips.trip_id = ANY(CAST(:trip_ids AS uuid[]))
      RETURNING trips.trip_id
    ),
    promoted AS (
      DELETE FROM app.trip_companions companions
      USING heirs
      WHERE companions.companion_id = heirs.companion_id
        AND heirs.trip_id IN (SELECT trip_id FROM transferred)
      RETURNING companions.companion_id
    )
    SELECT heirs.trip_id, heirs.title, heirs.previous_owner_user_id, heirs.heir_user_id,
           heirs.heir_role, heirs.heir_email, heirs.heir_status, heirs.heir_email_status,
           (
             SELECT count(*) FROM app.trip_companions pending
             WHERE pending.trip_id = heirs.trip_id AND pending.joined_at IS NULL
           )::int AS pending_invites
    FROM heirs
    WHERE heirs.trip_id IN (SELECT trip_id FROM transferred)
    """  # noqa: S608 - 고정 CTE 조각만 끼운다(사용자 입력 없음).
)

_WITHDRAWN_CONTENT_SQL = text(
    f"""
    WITH {_WITHDRAWN_CTE},
    trashed AS (
      -- status는 바꾸지 않는다 — 운영자가 휴지통에서 되살릴 때 원래 상태 그대로 돌아온다(runbook 복구 SQL).
      UPDATE app.trips trips
      SET deleted_at = :now,
          version = trips.version + 1
      FROM withdrawn
      WHERE trips.owner_user_id = withdrawn.user_id
        AND trips.trip_id = ANY(CAST(:trip_ids AS uuid[]))
        AND trips.deleted_at IS NULL
        -- 이전 문장 뒤라 상속 후보가 있던 여행은 이미 남의 소유다. 여기 남은 것은 상속 후보가 없는 여행뿐이다.
        AND NOT EXISTS (SELECT 1 FROM heirs WHERE heirs.trip_id = trips.trip_id)
        AND trips.trip_id NOT IN (SELECT trip_id FROM held)
      RETURNING trips.trip_id
    ),
    join_requests AS (
      -- 발급자 탈퇴로 함께 사라질 요청도 한 번씩 집계한다.
      DELETE FROM app.trip_join_requests r
      USING app.trip_join_invites i
      WHERE r.invite_id = i.invite_id
        AND (r.user_id IN (SELECT user_id FROM withdrawn)
             OR i.created_by_user_id IN (SELECT user_id FROM withdrawn))
      RETURNING r.request_id
    ),
    join_invites AS (
      DELETE FROM app.trip_join_invites i
      USING withdrawn
      WHERE i.created_by_user_id = withdrawn.user_id
      RETURNING i.invite_id
    ),
    memberships AS (
      DELETE FROM app.trip_companions companions
      USING withdrawn
      WHERE companions.user_id = withdrawn.user_id
      RETURNING companions.companion_id
    ),
    comments AS (
      UPDATE app.trip_comments comments
      SET author_user_id = NULL
      FROM withdrawn
      WHERE comments.author_user_id = withdrawn.user_id
      RETURNING comments.comment_id
    ),
    share_links AS (
      UPDATE app.trip_share_links links
      SET revoked_at = :now
      FROM withdrawn
      WHERE links.created_by_user_id = withdrawn.user_id
        AND links.revoked_at IS NULL
      RETURNING links.share_id
    ),
    telegram_targets AS (
      UPDATE app.telegram_targets targets
      SET deleted_at = COALESCE(targets.deleted_at, :now),
          is_enabled = false,
          generation = gen_random_uuid(),
          telegram_chat_id = 'deleted:' || targets.id::text,
          telegram_message_thread_id = NULL,
          telegram_label = NULL,
          title_snapshot = NULL
      FROM withdrawn
      WHERE targets.user_id = withdrawn.user_id
        AND targets.telegram_chat_id NOT LIKE 'deleted:%'
      RETURNING targets.id
    ),
    mcp_tokens AS (
      UPDATE app.mcp_tokens tokens
      SET revoked_at = :now
      FROM withdrawn
      WHERE tokens.user_id = withdrawn.user_id
        AND tokens.revoked_at IS NULL
      RETURNING tokens.token_id
    ),
    car_connections AS (
      DELETE FROM app.car_connections
      WHERE user_id IN (SELECT user_id FROM withdrawn)
      RETURNING user_id
    ),
    car_link_states AS (
      DELETE FROM app.car_link_states
      WHERE user_id IN (SELECT user_id FROM withdrawn)
    ),
    verifications AS (
      DELETE FROM app.user_email_verifications verifications
      USING withdrawn
      WHERE verifications.user_id = withdrawn.user_id
      RETURNING verifications.verification_id
    )
    SELECT
      (SELECT count(*) FROM trashed)::int AS trips_trashed,
      (SELECT count(*) FROM memberships)::int AS memberships_removed,
      (SELECT count(*) FROM join_invites)::int AS join_invites_deleted,
      (SELECT count(*) FROM join_requests)::int AS join_requests_deleted,
      (SELECT count(*) FROM comments)::int AS comments_anonymized,
      (SELECT count(*) FROM share_links)::int AS share_links_revoked,
      (SELECT count(*) FROM telegram_targets)::int AS telegram_targets_removed,
      (SELECT count(*) FROM mcp_tokens)::int AS mcp_tokens_revoked,
      (SELECT count(*) FROM car_connections)::int AS car_connections_deleted,
      (SELECT count(*) FROM verifications)::int AS email_verifications_deleted
    """  # noqa: S608 - 고정 CTE 조각만 끼운다(사용자 입력 없음).
)

_RECORDS_SQL = text(
    f"""
    WITH minimized AS (
      UPDATE app.email_queue
      SET payload = (payload - CAST(:token_keys AS text[]))
                    || jsonb_build_object(CAST(:token_marker AS text), true)
      WHERE status <> 'pending'
        AND template = ANY(:token_templates)
        AND payload ?| CAST(:token_keys AS text[])
        AND {_EMAIL_LAST_EVENT} <= :email_token_cutoff
        -- 같은 문장의 DELETE(30일)와 겹치지 않게 한다 — 한 행을 두 CTE가 고치면 결과가 정해지지 않는다.
        AND NOT ({_EMAIL_LAST_EVENT} <= :email_cutoff AND {_EMAIL_NOT_DSR_EVIDENCE})
      RETURNING email_id
    ),
    emails AS (
      DELETE FROM app.email_queue
      WHERE status <> 'pending' AND {_EMAIL_LAST_EVENT} <= :email_cutoff
        AND {_EMAIL_NOT_DSR_EVIDENCE}
      RETURNING email_id
    ),
    consent_events AS (
      DELETE FROM app.user_consent_events events
      WHERE EXISTS (
          SELECT 1 FROM app.user_consent_events later
          WHERE later.user_id = events.user_id
            AND later.consent_type = events.consent_type
            AND later.occurred_at > events.occurred_at
            AND later.occurred_at <= :consent_cutoff
        )
        OR EXISTS (
          SELECT 1 FROM app.users users
          WHERE users.user_id = events.user_id
            AND users.status = 'deleted'
            AND users.deleted_at <= :consent_cutoff
        )
      RETURNING events.event_id
    ),
    consents AS (
      DELETE FROM app.user_consents consents
      USING app.users users
      WHERE users.user_id = consents.user_id
        AND users.status = 'deleted'
        AND users.deleted_at <= :consent_cutoff
      RETURNING consents.user_id
    ),
    dsr AS (
      DELETE FROM app.dsr_requests
      WHERE status IN ('completed', 'rejected', 'withdrawn')
        AND COALESCE(completed_at, rejected_at, withdrawn_at, updated_at) <= :dsr_cutoff
      RETURNING request_id
    ),
    admin_auth_events AS (
      DELETE FROM app.admin_auth_events
      WHERE {_EXPIRED_ADMIN_AUTH_EVENT}
      RETURNING event_id
    )
    SELECT
      (SELECT count(*) FROM minimized)::int AS email_token_links_removed,
      (SELECT count(*) FROM emails)::int AS email_queue_deleted,
      (SELECT count(*) FROM consent_events)::int AS consent_events_deleted,
      (SELECT count(*) FROM consents)::int AS user_consents_deleted,
      (SELECT count(*) FROM dsr)::int AS dsr_requests_deleted,
      (SELECT count(*) FROM admin_auth_events)::int AS admin_auth_events_deleted
    """  # noqa: S608 - 고정 SQL 조각만 끼운다(사용자 입력 없음).
)

#: 아카이브 파기는 `occurred_at`이 기준 시각 이전인 행**만** 지운다(log_id 순서와 무관). hash chain이 끊기지 않게,
#: 지우는 행 가운데 **바로 다음 행이 남는 행**과 마지막 행의 `log_id`·`content_hash`만 앵커로 남긴다 — 남은 행의
#: `prev_hash`는 늘 체인(active + archive + anchor)에서 자기 직전 log_id의 해시를 찾는다.
_LOCATION_ARCHIVE_PURGE_SQL = text(
    """
    WITH doomed AS (
      SELECT log_id, content_hash
      FROM app.location_access_log_archive
      WHERE occurred_at <= :location_purge_cutoff
    ),
    chain AS (
      SELECT log_id, content_hash, true AS doomed FROM doomed
      UNION ALL
      SELECT log_id, NULL, false FROM app.location_access_log
      UNION ALL
      SELECT log_id, NULL, false
      FROM app.location_access_log_archive
      WHERE occurred_at > :location_purge_cutoff
    ),
    ordered AS (
      SELECT log_id, content_hash, doomed,
             lead(doomed) OVER (ORDER BY log_id) AS next_doomed
      FROM chain
    ),
    anchored AS (
      INSERT INTO app.location_access_log_purge_anchor (
        log_id, content_hash, retention_run_id, purged_at
      )
      SELECT log_id, content_hash, :run_id, :now
      FROM ordered
      WHERE doomed AND (next_doomed IS NULL OR NOT next_doomed)
      ON CONFLICT (log_id) DO NOTHING
      RETURNING log_id
    ),
    purged AS (
      DELETE FROM app.location_access_log_archive archive
      USING doomed
      WHERE archive.log_id = doomed.log_id
      RETURNING archive.log_id
    )
    SELECT (SELECT count(*) FROM purged)::int AS archive_rows_purged,
           (SELECT count(*) FROM anchored)::int AS anchors_added
    """
)


#: 처리 끝난 위치 감사 대기열 행(`location_access_log`에 옮긴 사본)의 파기 묶음 크기와 한 실행의 묶음 상한. 남은 것은
#: 다음 실행이 이어 지운다.
LOCATION_OUTBOX_PURGE_BATCH_SIZE = 5_000
LOCATION_OUTBOX_PURGE_MAX_BATCHES = 200

#: 아직 처리하지 못한 행(`processed_at IS NULL`)은 확인자료의 유일한 원본이라 나이와 상관없이 남긴다. 대기열은 hash chain
#: 밖에 있어 지워도 검증값이 바뀌지 않는다. PK 순서로 훑고 지난 묶음 뒤부터 이어 본다.
_LOCATION_OUTBOX_PURGE_SQL = text(
    """
    WITH doomed AS (
      SELECT outbox_id
      FROM app.location_audit_outbox
      WHERE outbox_id > :after
        AND processed_at IS NOT NULL
        AND occurred_at <= :location_purge_cutoff
      ORDER BY outbox_id
      LIMIT :batch_size
      FOR UPDATE SKIP LOCKED
    ),
    purged AS (
      DELETE FROM app.location_audit_outbox queue
      USING doomed
      WHERE queue.outbox_id = doomed.outbox_id
      RETURNING queue.outbox_id
    )
    SELECT count(*)::int AS deleted, max(outbox_id) AS last_id FROM purged
    """
)


def _ints(row: RowMapping) -> dict[str, int]:
    return {key: int(value or 0) for key, value in row.items()}


async def execute_withdrawn_content(
    db: AsyncSession,
    *,
    now: datetime,
    user_pii_cutoff: datetime,
    audit_actor_user_id: uuid.UUID | None,
) -> dict[str, int]:
    """탈퇴 회원 콘텐츠 처리. PII 익명화 **전에** 같은 트랜잭션에서 부른다.

    `audit_actor_user_id`: 이전마다 남길 감사 기록의 행위자 — 관리자 실행은 그 관리자, 예약 실행은 그 실행을 무장한
    승인자다. None이면 감사 기록을 남기지 않는다(시험용).
    """
    from app.services.admin_audit import append_admin_audit
    from app.services.realtime_broker import realtime_broker

    params: dict[str, Any] = {"now": now, "user_pii_cutoff": user_pii_cutoff}
    params["trip_ids"] = list(await db.scalars(_LOCK_WITHDRAWN_TRIPS_SQL, params))
    if params["trip_ids"]:
        await db.execute(_LOCK_INHERITANCE_USERS_SQL, params)
    transfers = list((await db.execute(_TRANSFER_SQL, params)).mappings())
    notified = 0
    for row in transfers:
        revoked = int(
            await db.scalar(
                text(
                    "SELECT count(*) FROM app.trip_share_links "
                    "WHERE trip_id = :trip AND created_by_user_id = :prev AND revoked_at IS NULL"
                ),
                {"trip": row["trip_id"], "prev": row["previous_owner_user_id"]},
            )
            or 0
        )
        if audit_actor_user_id is not None:
            await append_admin_audit(
                db,
                actor_user_id=audit_actor_user_id,
                action="retention.trip_owner_transferred",
                resource_type="trip",
                resource_id=str(row["trip_id"]),
                before_state={"owner_user_id": str(row["previous_owner_user_id"])},
                after_state={
                    "owner_user_id": str(row["heir_user_id"]),
                    "heir_role": row["heir_role"],
                    "share_links_revoked": revoked,
                    "pending_invites": row["pending_invites"],
                },
                access_reason="탈퇴 회원 여행 소유권 이전(ADR-083)",
                target_pii_fields=None,
                ip_hash_input="",
                user_agent=None,
                request_id=uuid.uuid4(),
            )
        if row["heir_status"] == "active" and row["heir_email_status"] == "active":
            await enqueue_trip_ownership_email(
                db,
                user_id=row["heir_user_id"],
                to_email=str(row["heir_email"]),
                trip_id=row["trip_id"],
                trip_title=str(row["title"]),
                share_links_revoked=revoked,
                pending_invites=int(row["pending_invites"]),
            )
            notified += 1
        # 화면 갱신 신호일 뿐이다 — 트랜잭션이 되돌려지면 클라이언트가 다시 읽어 옛 소유자를 본다.
        realtime_broker.publish_event_nowait(
            trip_id=row["trip_id"],
            event_type="trip.member_changed",
            actor_user_id=None,
            payload={"action": "owner_transferred", "owner_user_id": str(row["heir_user_id"])},
        )
    content = _ints((await db.execute(_WITHDRAWN_CONTENT_SQL, params)).mappings().one())
    return {"trips_transferred": len(transfers), "new_owners_notified": notified, **content}


async def execute_record_retention(
    db: AsyncSession, *, now: datetime, user_pii_cutoff: datetime
) -> dict[str, int]:
    params = record_retention_params(now=now, user_pii_cutoff=user_pii_cutoff)
    params["token_marker"] = TOKEN_LINK_REMOVED_MARKER
    return _ints((await db.execute(_RECORDS_SQL, params)).mappings().one())


async def execute_location_archive_purge(
    db: AsyncSession, *, now: datetime, run_id: Any
) -> dict[str, int]:
    """아카이브 파기. 원본 아카이브 이동과 같은 트랜잭션에서, 그 뒤에 부른다.

    GUC는 이 트랜잭션에서만 켜지고(`is_local`) 문장 뒤 바로 끈다. DB 트리거는 GUC와 별도로 6개월이 지나지 않은 행의
    삭제를 거부한다(설정 실수로 기간이 짧아져도 법정 하한 아래로는 못 지운다).
    """
    cutoff = _subtract_months(now, settings.pinvi_location_log_purge_months)
    await db.execute(
        text("SELECT set_config('app.retention_location_archive_purge_allowed', 'on', true)")
    )
    # 실패하면 트랜잭션이 abort되고 `is_local` GUC도 함께 사라진다 — finally에서 끄려 들면 원래 오류를 가린다.
    row = (
        (
            await db.execute(
                _LOCATION_ARCHIVE_PURGE_SQL,
                {"location_purge_cutoff": cutoff, "run_id": run_id, "now": now},
            )
        )
        .mappings()
        .one()
    )
    await db.execute(
        text("SELECT set_config('app.retention_location_archive_purge_allowed', 'off', true)")
    )
    return _ints(row)


async def purge_processed_location_outbox(db: AsyncSession, *, now: datetime) -> AsyncIterator[int]:
    """처리 끝난 대기열 사본을 원본과 같은 기한(`location_purge_cutoff`)으로 나눠 지우고, 묶음마다 지운 수를 낸다.

    **호출자가 받을 때마다 commit한다** — 지운 수의 기록을 삭제와 같은 트랜잭션에 넣기 위해서다. 원본 파기 트랜잭션이 확정된
    뒤에 부른다. 도중에 멈춰도 commit한 묶음은 남고 다음 실행이 이어 한다.
    """
    cutoff = _subtract_months(now, settings.pinvi_location_log_purge_months)
    after = 0
    for _ in range(LOCATION_OUTBOX_PURGE_MAX_BATCHES):
        row = (
            await db.execute(
                _LOCATION_OUTBOX_PURGE_SQL,
                {
                    "after": after,
                    "location_purge_cutoff": cutoff,
                    "batch_size": LOCATION_OUTBOX_PURGE_BATCH_SIZE,
                },
            )
        ).one()
        if not row.deleted:
            return
        after = row.last_id
        yield row.deleted

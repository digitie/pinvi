"""감사·업무 기록에 쓰는 request ID — 응답 `X-Request-ID`와 같은 값 하나(common ops console §9.1).

요청 ID는 common `RequestIdMiddleware`가 정한다(수신 헤더는 `pinvi_ops_trust_incoming_request_id`일 때만 신뢰).
감사 행·upstream 호출·요청 로그가 서로 다른 값을 갖지 않도록, 핸들러는 `X-Request-Id` 헤더를 직접 읽지 않고
이 함수로 미들웨어가 정한 값을 쓴다 — 헤더를 직접 읽으면 신뢰 정책을 우회해 브라우저가 고른 값이 감사 행에 들어가고
응답 헤더·호출 로그와 어긋난다.
"""

from __future__ import annotations

import uuid

from fastapi import HTTPException, status
from kortravelcommon.ops.request_id import current_request_id


def audit_request_id() -> uuid.UUID:
    """현재 요청의 request ID(UUID). 요청 밖이면 새 UUID.

    신뢰한 수신 값이 ULID(M4.1 허용)라 UUID 열에 담을 수 없으면 422로 거절한다.
    """
    rid = current_request_id()
    if rid is None:
        return uuid.uuid4()
    try:
        return uuid.UUID(rid)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "code": "VALIDATION_ERROR",
                "message": "X-Request-Id 형식이 올바르지 않습니다.",
            },
        ) from exc

"""외부 호출 bulkhead 지표.

전송 회로(`TransportCircuit`)는 common `kortravelcommon.circuit`이 정본이다(공용화 2단계, 2026-12-17).
요청 의미(무엇을 실패로 셀지)는 client가 판단하며 회로 상태는 worker별 client가 소유한다.
"""

from __future__ import annotations

from prometheus_client import Counter

#: 동시 호출 상한(bulkhead)이 꽉 차 외부 호출 없이 바로 거부한 횟수(#621). 호출하지 않았으므로
#: ``ops_call_log``에는 행이 없다 — 거부는 이 counter로만 보인다.
BULKHEAD_REJECTIONS = Counter(
    "pinvi_api_outbound_bulkhead_rejections_total",
    "Outbound calls rejected locally because the per-dependency concurrency cap was full.",
    ("provider", "scope"),
)

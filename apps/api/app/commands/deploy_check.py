"""배포 확인 — 실행 중인 API의 설정으로 Map 조회와 관리자 로그인 설정을 확인한다. 읽기만 한다.

Manager가 API 컨테이너에서 `pinvi-deploy-check`로 부른다. 표준 출력에는 JSON 하나만 낸다(로그는 표준 오류).

- Map 조회 성공(0): `{"etl_summary": …, "provider_sync": …, "admin_login": …}`. 앞의 둘은 관리 화면이 받는 응답과 같다
- Map 조회 실패(3): `{"fault": "map_unreachable" | "map_denied" | "map_contract", "admin_login": …}`

`admin_login`은 정상이면 null, 아니면 `Settings.admin_proxy_problem()`의 값이다. 종료 코드는 Map 조회만 본다.
"""

from __future__ import annotations

import asyncio
import json
import sys
from contextlib import redirect_stdout
from typing import Any

from app.clients.kor_travel_map import (
    KorTravelMapError,
    KorTravelMapRateLimited,
    KorTravelMapUnavailable,
)
from app.clients.kor_travel_map_admin import (
    MAP_ADMIN_AUTH_UNAVAILABLE,
    create_kor_travel_map_admin_client,
)
from app.core.config import settings
from app.schemas.envelope import Envelope
from app.services.admin_etl import build_admin_etl_summary
from app.services.kor_travel_map_ops_projection import (
    KorTravelMapOpsContractError,
    project_provider_sync,
)

_TIMEOUT_SECONDS = 50.0
_MAP_FAILED = 3


async def _read_map() -> dict[str, Any]:
    async with asyncio.timeout(_TIMEOUT_SECONDS):
        client = create_kor_travel_map_admin_client(settings)
        try:
            # 요약은 Map이 멈춰도 `status=down`으로 답하므로 실패는 이 조회로 판단한다.
            provider_sync = project_provider_sync(await client.list_ops_datasets())
            etl_summary = await build_admin_etl_summary(client)
        finally:
            await client.aclose()
    return {
        "etl_summary": Envelope.of(etl_summary).model_dump(mode="json", by_alias=True),
        "provider_sync": Envelope.of(provider_sync).model_dump(mode="json", by_alias=True),
    }


def _fault(error: Exception) -> str:
    if isinstance(error, KorTravelMapUnavailable) and error.code == MAP_ADMIN_AUTH_UNAVAILABLE:
        return "map_denied"
    if isinstance(error, KorTravelMapUnavailable | KorTravelMapRateLimited | TimeoutError):
        return "map_unreachable"
    return "map_contract"


def main() -> int:
    code = 0
    with redirect_stdout(sys.stderr):
        try:
            result = asyncio.run(_read_map())
        # 응답이 JSON이 아니거나 모양이 다르면 ValueError다.
        except (KorTravelMapError, KorTravelMapOpsContractError, TimeoutError, ValueError) as error:
            result, code = {"fault": _fault(error)}, _MAP_FAILED
    print(json.dumps({**result, "admin_login": settings.admin_proxy_problem()}, ensure_ascii=False))
    return code


if __name__ == "__main__":
    raise SystemExit(main())

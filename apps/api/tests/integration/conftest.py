"""통합 테스트 harness — PostGIS testcontainer + 실제 Alembic 마이그레이션.

`docs/conventions/testing.md`. Sprint 2 DoD: `pytest tests/integration -q`.

전략:
- PostGIS 컨테이너 1개 (session scope) — 실제 `app` schema 를 alembic upgrade head
  로 구성. metadata.create_all 이 아니라 마이그레이션을 돌려야 COLLATE "C" UNIQUE
  인덱스 + num_nonnulls CHECK + 트리거까지 검증된다.
- **engine/sessionmaker 는 함수 스코프**. pytest-asyncio 가 테스트마다 새 이벤트
  루프를 쓰므로(loop_scope=function), 엔진을 세션 스코프로 공유하면
  "Future attached to a different loop" 가 난다. 매 테스트에서 엔진을 새로 만들고
  app 의 module-global(engine / 미들웨어 factory)을 그 엔진으로 패치한다.
- 테스트마다 app schema 테이블 TRUNCATE 로 격리.
"""

from __future__ import annotations

import os
import subprocess
import uuid
from collections.abc import AsyncIterator, Iterator
from datetime import UTC, datetime
from pathlib import Path

import pytest
import pytest_asyncio
from httpx import AsyncClient
from pydantic import SecretStr
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from tests.integration._admin_web import ADMIN_PROXY_SECRET, AdminWebTransport
from tests.integration._disposable_pg import make_nondurable

API_DIR = Path(__file__).resolve().parents[2]

# `ops_console` 스키마의 시험 사이 비울 표(단일 행 watermark·bridge_state 제외).
_OPS_CONSOLE_DATA_TABLES = (
    "ops_log",
    "ops_request_log",
    "ops_call_log",
    "ops_action",
    "ops_event",
    "ops_event_pending",
    "ops_event_txmark",
    "ops_live_ticket_claim",
    "ops_bridge_run",
    "ops_outbox",
)


def _require_docker() -> None:
    try:
        import docker  # noqa: F401
    except Exception:  # pragma: no cover
        pytest.skip("docker SDK 미설치 — 통합 테스트 skip")


@pytest.fixture(autouse=True)
def _clear_feature_cache() -> Iterator[None]:
    """프로세스 로컬 feature 캐시(T-146/D-26)를 테스트 간 격리."""
    from app.services.feature_cache import feature_cache

    feature_cache.clear()
    yield
    feature_cache.clear()


@pytest.fixture(autouse=True)
def _reset_rate_limit_buckets() -> Iterator[None]:
    """메모리 rate-limit 버킷(모듈 싱글톤)을 테스트 간 격리.

    테스트는 memory 백엔드를 쓰고 ASGITransport client IP가 고정(127.0.0.1)이라 oauth 등
    IP 기반 정책이 같은 60s window 버킷을 공유한다. 싱글톤이 리셋되지 않으면
    `oauth_per_minute`(10) 한도가 테스트 간 누적돼 후속 테스트가 429를 받는다(ADR-038).
    """
    from app.middleware.rate_limit import _MEMORY_BACKEND

    _MEMORY_BACKEND.reset()
    yield
    _MEMORY_BACKEND.reset()


@pytest.fixture(scope="session")
def _database_url() -> Iterator[str]:
    """PostGIS 컨테이너 기동 + alembic upgrade head (1회) → asyncpg URL 반환."""
    _require_docker()
    from testcontainers.postgres import PostgresContainer

    container = make_nondurable(
        PostgresContainer(
            "postgis/postgis:18-3.6-alpine",
            username="pinvi",
            password="pinvi_test",
            dbname="pinvi_test",
        )
    )
    container.start()
    try:
        host = container.get_container_host_ip()
        port = container.get_exposed_port(5432)
        url = f"postgresql+asyncpg://pinvi:pinvi_test@{host}:{port}/pinvi_test"

        # 마이그레이션은 subprocess 로 (자체 이벤트 루프, CI 쉘 스텝과 동일 경로).
        env = dict(os.environ)
        env["PINVI_DATABASE_URL"] = url
        result = subprocess.run(
            ["alembic", "upgrade", "head"],  # noqa: S607 — venv PATH 의 alembic (테스트 전용)
            cwd=str(API_DIR),
            env=env,
            capture_output=True,
            text=True,
        )
        if result.returncode != 0:
            raise RuntimeError(f"alembic upgrade 실패:\n{result.stdout}\n{result.stderr}")

        yield url
    finally:
        container.stop()


@pytest.fixture(scope="session")
def _legacy_pg16_database_url() -> Iterator[str]:
    """legacy rebaseline(0061→0100) 전용 PostgreSQL 16 서버.

    `scripts/alembic_rebaseline.py`의 target profile은 `fresh-postgresql-16`이고 그 catalog
    fingerprint는 PG16 catalog의 정본이다 — 공용 PG가 18로 올라간(2026-10-27) 뒤에도 legacy
    handoff는 PG16에서만 의미가 있으므로 이 테스트들만 16 서버를 따로 띄운다.
    """
    _require_docker()
    from testcontainers.postgres import PostgresContainer

    container = make_nondurable(
        PostgresContainer(
            "postgis/postgis:16-3.5-alpine",
            username="pinvi",
            password="pinvi_test",
            dbname="pinvi_test",
        )
    )
    container.start()
    try:
        host = container.get_container_host_ip()
        port = container.get_exposed_port(5432)
        yield f"postgresql+asyncpg://pinvi:pinvi_test@{host}:{port}/pinvi_test"
    finally:
        container.stop()


@pytest_asyncio.fixture
async def session_factory(_database_url: str):  # type: ignore[no-untyped-def]
    """테스트별 엔진/세션팩토리 — 현재 이벤트 루프에 바인딩 + app 글로벌 패치."""
    from app.core.config import settings

    settings.pinvi_database_url = _database_url
    settings.pinvi_admin_proxy_secret = SecretStr(ADMIN_PROXY_SECRET)

    # NullPool: 연결을 풀에 재사용하지 않는다. 테스트에서 미들웨어 세션 + 라우트
    # 세션이 같은 풀 커넥션을 공유하다 "another operation is in progress" 가 나는
    # 것을 방지(매 세션 새 커넥션).
    #
    # `SESSION_TIMEOUT_SERVER_SETTINGS`(T-341)를 앱과 동일하게 적용한다 — 값을 여기서 따로 두면
    # 운영과 다른 lock_timeout/statement_timeout으로 테스트를 돌리게 되어, 그 값이 만드는 회귀를
    # 테스트가 놓친다.
    from app.db.session import SESSION_TIMEOUT_SERVER_SETTINGS

    engine = create_async_engine(
        _database_url,
        poolclass=NullPool,
        future=True,
        connect_args={"server_settings": SESSION_TIMEOUT_SERVER_SETTINGS},
    )
    factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)

    # app 의 module-global 들을 이 엔진으로 교체 (deps.get_db + 미들웨어가 사용)
    import app.db.session as db_session
    import app.middleware.location_audit as loc_audit

    db_session.engine = engine
    db_session.async_session_factory = factory
    loc_audit.async_session_factory = factory

    # 테스트 시작 전 app schema 비우기 (alembic_version 제외)
    async with engine.begin() as conn:
        rows = await conn.execute(
            text(
                "SELECT tablename FROM pg_tables "
                "WHERE schemaname = 'app' AND tablename <> 'alembic_version'"
            )
        )
        tables = [r[0] for r in rows]
        if tables:
            joined = ", ".join(f'app."{t}"' for t in tables)
            # 일반 user trigger는 test fixture의 privileged cleanup에서만 replica mode로
            # 건너뛴다. M05 evidence trigger는 ENABLE ALWAYS라 별도로 disable/restore해야
            # 하며, 실제 runtime에 대한 우회 증거가 되지 않게 이 경로를 명시한다.
            await conn.execute(text("SET LOCAL session_replication_role = replica"))
            m05_evidence_tables = (
                "ktm_feature_reference_reconciliation_delivery_attempts",
                "ktm_feature_reference_reconciliation_applied_receipts",
                "ktm_feature_reference_reconciliation_impacts",
                "admin_audit_log",
                # 보존 아카이브도 `ENABLE ALWAYS`라 replica mode로 건너뛰지 못한다(T-336).
                "location_access_log_archive",
            )
            for table_name in m05_evidence_tables:
                if table_name in tables:
                    await conn.execute(text(f'ALTER TABLE app."{table_name}" DISABLE TRIGGER USER'))
            await conn.execute(text(f"TRUNCATE {joined} RESTART IDENTITY CASCADE"))
            for table_name in m05_evidence_tables:
                if table_name in tables:
                    await conn.execute(
                        text(
                            "ALTER TABLE app."
                            f'"{table_name}" ENABLE ALWAYS TRIGGER '
                            f'"trg_{table_name}_append_only"'
                        )
                    )
                    await conn.execute(
                        text(
                            "ALTER TABLE app."
                            f'"{table_name}" ENABLE ALWAYS TRIGGER '
                            f'"trg_{table_name}_truncate_append_only"'
                        )
                    )

        # 운영 콘솔 관측 표(`ops_console`, T-OPS-CONSOLE)도 비운다. watermark·bridge_state 단일 행은
        # migration이 심은 값이라 두고(지우면 원장 함수가 갱신할 행이 없다), 원장 sequence도 그대로 둔다.
        await conn.execute(
            text(
                "TRUNCATE "
                + ", ".join(f"ops_console.{t}" for t in _OPS_CONSOLE_DATA_TABLES)
                + " RESTART IDENTITY"
            )
        )

    try:
        yield factory
    finally:
        await engine.dispose()


@pytest_asyncio.fixture
async def client(session_factory) -> AsyncIterator[AsyncClient]:  # type: ignore[no-untyped-def]
    """session_factory 에 의존 → app 글로벌이 패치된 뒤 app import."""
    from app.main import app

    transport = AdminWebTransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac


@pytest_asyncio.fixture
async def verified_user(session_factory):  # type: ignore[no-untyped-def]
    """이메일 인증 완료된 사용자 생성 → (user_id, email) 반환."""
    from app.models.user import User

    email = f"user_{uuid.uuid4().hex[:8]}@pinvi.test"
    async with session_factory() as db:
        user = User(
            email=email,
            password_hash=None,
            nickname="테스트",
            status="active",
            email_verified_at=datetime.now(UTC),
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return str(user.user_id), email


@pytest_asyncio.fixture
async def grant_location_consent(session_factory):  # type: ignore[no-untyped-def]
    """user_id에 위치 동의 2종을 심는 helper (T-327).

    서버가 좌표 endpoint에서 `lbs_tos` + `location_collection`을 요구하므로, 좌표를 쓰는 테스트는
    실제 사용자처럼 동의를 갖춰야 한다. 게이트를 우회하지 않고 **정상 경로와 같은 상태**를 만든다.
    """
    from app.models.user_consent import UserConsent
    from app.models.user_consent_event import UserConsentEvent
    from app.schemas.consent import ACCEPTED_CONSENT_VERSIONS

    async def _grant(user_id: str) -> None:
        now = datetime.now(UTC)
        version = ACCEPTED_CONSENT_VERSIONS[0]
        async with session_factory() as db:
            for consent_type in ("lbs_tos", "location_collection"):
                db.add(
                    UserConsent(
                        user_id=uuid.UUID(user_id),
                        consent_type=consent_type,
                        version=version,
                        agreed_at=now,
                    )
                )
                db.add(
                    UserConsentEvent(
                        user_id=uuid.UUID(user_id),
                        consent_type=consent_type,
                        version=version,
                        event="agreed",
                        source="register",
                        occurred_at=now,
                    )
                )
            await db.commit()

    return _grant


@pytest.fixture
def auth_cookies():  # type: ignore[no-untyped-def]
    """user_id → access cookie dict 생성 helper. `/admin/*`에서는 관리자 계정 ID로 쓰인다(`_admin_web`)."""
    from app.core.security import create_access_token

    def _make(user_id: str) -> dict[str, str]:
        return {"pinvi_access": create_access_token(subject=user_id)}

    return _make

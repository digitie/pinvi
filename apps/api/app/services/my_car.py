"""내 차 연결과 마지막 값 읽기 — `docs/integrations/my-car.md`.

- 허용한 계정만 쓴다. 설정이 하나라도 비면 아무도 쓰지 못한다.
- 갱신 토큰은 연결 행을 잠근 채 한 번만 쓴다. 값을 읽는 동안에는 트랜잭션을 열어 두지 않는다.
- 늦게 끝난 읽기는 그 사이 끊기거나 새로 연결된 차에 쓰지 않는다(`connection_id`).
"""

from __future__ import annotations

import asyncio
import hashlib
import math
import secrets
import uuid
from collections.abc import Awaitable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any
from urllib.parse import urlencode

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients import bluelink
from app.clients.bluelink import (
    WARNING_PATHS,
    BluelinkClient,
    BluelinkConsentError,
    BluelinkError,
    BluelinkLoginError,
    BluelinkNoDataError,
    BluelinkUnsupportedError,
    Car,
    Measured,
)
from app.core.config import settings
from app.core.logging import get_logger
from app.core.time import utc_now
from app.models.my_car import CarConnection, CarLinkState, CarReading, CarVehicle
from app.models.user import User
from app.schemas.my_car import (
    CarBattery,
    CarCharging,
    CarDistance,
    CarVehicleResponse,
    CarVehicleUpdateRequest,
    CarWarnings,
    MyCarResponse,
)
from app.services.car_crypto import (
    CarSecretUnreadableError,
    car_id_fingerprint,
    decrypt_secret,
    encrypt_secret,
    key_ready,
)

logger = get_logger("pinvi.my_car")

#: 화면을 열 때 이 시간 안의 값은 다시 쓴다.
READ_TTL = timedelta(minutes=10)
#: "다시 읽기"의 가장 짧은 간격.
REFRESH_INTERVAL = timedelta(minutes=1)
#: 이만큼 남으면 access token을 미리 바꾼다.
TOKEN_MARGIN = timedelta(minutes=2)
#: 한 번 읽기의 전체 시간과 동시 호출 수.
READ_TIMEOUT_SECONDS = 25.0
READ_CONCURRENCY = 4


class CarLinkExpiredError(RuntimeError):
    """연결 시도가 없거나, 시간이 지났거나, 이미 썼거나, 다른 사용자의 것이다."""


class CarNotFoundError(RuntimeError):
    pass


class CarNotConnectedError(RuntimeError):
    pass


class CarRefreshTooSoonError(RuntimeError):
    def __init__(self, retry_after: int) -> None:
        super().__init__("too soon")
        self.retry_after = retry_after


def _allowed_emails() -> set[str]:
    return {
        email
        for part in settings.pinvi_bluelink_allowed_emails.split(",")
        if (email := part.strip().casefold())
    }


def _client_ready() -> bool:
    return bool(
        settings.pinvi_bluelink_client_id
        and settings.pinvi_bluelink_client_secret.get_secret_value()
    )


def feature_ready() -> bool:
    return _client_ready() and bool(_allowed_emails()) and key_ready()


def car_allowed(user: User) -> bool:
    """이메일을 인증한 허용 계정인가."""
    return (
        user.email_verified_at is not None
        and user.email.strip().casefold() in _allowed_emails()
        and feature_ready()
    )


def _redirect_uri() -> str:
    return f"{settings.pinvi_oauth_callback_base_url.rstrip('/')}/auth/bluelink/callback"


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


# ── 연결 ────────────────────────────────────────────────────────────────────


async def start_connect(db: AsyncSession, *, user_id: uuid.UUID, return_to: str) -> str:
    state = secrets.token_urlsafe(32)
    values = {
        "state_hash": _hash(state),
        "handoff_hash": None,
        "code_ciphertext": None,
        "return_to": return_to,
        "expires_at": utc_now() + timedelta(seconds=settings.pinvi_oauth_state_ttl_seconds),
    }
    await db.execute(
        insert(CarLinkState)
        .values(user_id=user_id, **values)
        .on_conflict_do_update(index_elements=[CarLinkState.user_id], set_=values)
    )
    await db.commit()
    return bluelink.authorize_url(state=state, redirect_uri=_redirect_uri())


def _return_url(return_to: str, **params: str) -> str:
    """돌아갈 곳은 이 둘뿐이다. 요청이 준 주소는 쓰지 않는다."""
    base = (
        settings.pinvi_mobile_car_redirect
        if return_to == "app"
        else f"{settings.pinvi_web_base_url.rstrip('/')}/settings/car"
    )
    return f"{base}?{urlencode(params)}"


async def receive_callback(db: AsyncSession, *, state: str | None, code: str | None) -> str | None:
    """인증 코드를 암호화해 두고 화면으로 돌려보낼 주소를 준다. 우리가 만든 state가 아니면 None."""
    if not state or not feature_ready():
        return None
    state_hash = _hash(state)
    row = await db.scalar(
        select(CarLinkState).where(CarLinkState.state_hash == state_hash).with_for_update()
    )
    if row is None:
        return None
    return_to = row.return_to
    if row.handoff_hash is not None or row.expires_at <= utc_now():
        await db.rollback()
        return _return_url(return_to, connect_error="expired")
    if not code:
        await db.delete(row)
        await db.commit()
        return _return_url(return_to, connect_error="denied")
    handoff = secrets.token_urlsafe(32)
    row.handoff_hash = _hash(handoff)
    row.code_ciphertext = encrypt_secret(code, user_id=row.user_id, kind="code")
    await db.commit()
    return _return_url(return_to, connect=handoff)


async def complete_connect(db: AsyncSession, *, user_id: uuid.UUID, handoff: str) -> MyCarResponse:
    """연결을 시작한 그 사용자가 돌아왔을 때만 토큰을 받는다."""
    code_ciphertext = await db.scalar(
        delete(CarLinkState)
        .where(
            CarLinkState.user_id == user_id,
            CarLinkState.handoff_hash == _hash(handoff),
            CarLinkState.expires_at > utc_now(),
        )
        .returning(CarLinkState.code_ciphertext)
    )
    await db.commit()
    if code_ciphertext is None:
        raise CarLinkExpiredError("link expired")
    try:
        code = decrypt_secret(code_ciphertext, user_id=user_id, kind="code")
    except CarSecretUnreadableError as exc:
        raise CarLinkExpiredError("link unreadable") from exc
    async with bluelink.http_client() as http:
        tokens = await BluelinkClient(http).exchange(code=code, redirect_uri=_redirect_uri())
    # 토큰을 받는 사이 탈퇴한 계정에 연결을 남기지 않는다.
    active = await db.scalar(
        select(User.user_id)
        .where(User.user_id == user_id, User.deleted_at.is_(None), User.is_active.is_(True))
        .with_for_update(read=True)
    )
    if active is None:
        await db.rollback()
        await revoke_tokens(CarTokens(access=tokens.access, refresh=tokens.refresh, stale=False))
        raise CarLinkExpiredError("user gone")
    now = utc_now()
    values: dict[str, Any] = {
        "connection_id": uuid.uuid4(),
        "access_ciphertext": encrypt_secret(tokens.access, user_id=user_id, kind="access"),
        "refresh_ciphertext": (
            encrypt_secret(tokens.refresh, user_id=user_id, kind="refresh")
            if tokens.refresh
            else None
        ),
        "access_expires_at": now + timedelta(seconds=tokens.expires_in),
        "status": "active",
        "problem": None,
        "connected_at": now,
        "read_started_at": None,
    }
    # 다시 연결한 차는 기름 종류와 대표 차 선택을 그대로 둔다. 목록에 없는 차는 다음 읽기가 지운다.
    await db.execute(
        insert(CarConnection)
        .values(user_id=user_id, **values)
        .on_conflict_do_update(index_elements=[CarConnection.user_id], set_=values)
    )
    await db.commit()
    return await my_car(db, user_id=user_id)


# ── 토큰 ────────────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class CarTokens:
    """지운 연결의 토큰. 현대자동차 쪽 삭제를 부를 때만 쓴다."""

    access: str = field(repr=False)
    refresh: str | None = field(repr=False)
    stale: bool


async def _forget_values(db: AsyncSession, *, user_id: uuid.UUID) -> None:
    """읽을 권한이 없어진 값을 지운다. 차 이름과 고른 기름 종류는 다시 연결할 때 쓴다."""
    await db.execute(
        update(CarConnection).where(CarConnection.user_id == user_id).values(read_at=None)
    )
    await db.execute(
        delete(CarReading).where(
            CarReading.vehicle_id.in_(
                select(CarVehicle.vehicle_id).where(CarVehicle.user_id == user_id)
            )
        )
    )


async def _access_token(
    db: AsyncSession, client: BluelinkClient, *, user_id: uuid.UUID, rejected: str | None = None
) -> tuple[uuid.UUID, str]:
    """쓸 수 있는 access token. 갱신은 연결 행을 잠근 채 한 번만 한다."""
    row = await db.scalar(
        select(CarConnection)
        .where(CarConnection.user_id == user_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if row is None:
        await db.rollback()
        raise CarNotConnectedError("not connected")
    try:
        if row.status != "active" or row.access_ciphertext is None:
            raise BluelinkLoginError("connection expired")
        access = decrypt_secret(row.access_ciphertext, user_id=user_id, kind="access")
        if access != rejected and row.access_expires_at > utc_now() + TOKEN_MARGIN:
            connection_id = row.connection_id
            await db.commit()
            return connection_id, access
        if row.refresh_ciphertext is None:
            raise BluelinkLoginError("no refresh token")
        tokens = await client.refresh(
            refresh_token=decrypt_secret(row.refresh_ciphertext, user_id=user_id, kind="refresh"),
            redirect_uri=_redirect_uri(),
        )
    except BluelinkLoginError, CarSecretUnreadableError:
        row.status = "expired"
        row.problem = None
        row.access_ciphertext = row.refresh_ciphertext = None
        await _forget_values(db, user_id=user_id)
        await db.commit()
        raise BluelinkLoginError("connection expired") from None
    except BaseException:
        await db.rollback()
        raise
    row.access_ciphertext = encrypt_secret(tokens.access, user_id=user_id, kind="access")
    if tokens.refresh:
        row.refresh_ciphertext = encrypt_secret(tokens.refresh, user_id=user_id, kind="refresh")
    row.access_expires_at = utc_now() + timedelta(seconds=tokens.expires_in)
    connection_id = row.connection_id
    await db.commit()
    return connection_id, tokens.access


async def take_connection(db: AsyncSession, *, user_id: uuid.UUID) -> CarTokens | None:
    """연결과 차 정보를 모두 지우고 현대자동차에 넘길 토큰을 돌려준다. 커밋은 부르는 쪽이 한다."""
    await db.execute(delete(CarLinkState).where(CarLinkState.user_id == user_id))
    row = (
        await db.execute(
            delete(CarConnection)
            .where(CarConnection.user_id == user_id)
            .returning(
                CarConnection.access_ciphertext,
                CarConnection.refresh_ciphertext,
                CarConnection.access_expires_at,
            )
        )
    ).one_or_none()
    if row is None or row.access_ciphertext is None:
        return None
    try:
        return CarTokens(
            access=decrypt_secret(row.access_ciphertext, user_id=user_id, kind="access"),
            refresh=(
                decrypt_secret(row.refresh_ciphertext, user_id=user_id, kind="refresh")
                if row.refresh_ciphertext
                else None
            ),
            stale=row.access_expires_at <= utc_now() + TOKEN_MARGIN,
        )
    except CarSecretUnreadableError, ValueError:
        return None


async def revoke_tokens(tokens: CarTokens | None) -> bool:
    """현대자동차의 토큰을 지웠는가. 실패해도 우리 쪽은 이미 지웠으므로 기록만 남긴다."""
    if tokens is None or not _client_ready():
        return False

    async def delete_token(access: str) -> None:
        await client.delete_token(access_token=access, redirect_uri=_redirect_uri())

    async def delete_renewed(refresh: str) -> None:
        renewed = await client.refresh(refresh_token=refresh, redirect_uri=_redirect_uri())
        await delete_token(renewed.access)

    try:
        async with bluelink.http_client() as http:
            client = BluelinkClient(http)
            if tokens.stale and tokens.refresh:
                await delete_renewed(tokens.refresh)
                return True
            try:
                await delete_token(tokens.access)
            except BluelinkLoginError:
                # 아직 남았다던 토큰을 거절했다. 한 번만 새로 받아 다시 지운다.
                if tokens.refresh is None:
                    raise
                await delete_renewed(tokens.refresh)
    except BluelinkError as exc:
        logger.warning("car_token_revoke_failed", error=type(exc).__name__)
        return False
    return True


async def disconnect(db: AsyncSession, *, user_id: uuid.UUID) -> bool:
    """우리 쪽을 모두 지우고 현대자동차의 토큰도 지웠는지 돌려준다."""
    tokens = await take_connection(db, user_id=user_id)
    await db.commit()
    return await revoke_tokens(tokens)


async def count_connections(db: AsyncSession) -> int:
    return int(await db.scalar(select(func.count()).select_from(CarConnection)) or 0)


async def disconnect_all(db: AsyncSession) -> tuple[int, int]:
    """모든 연결을 끊는다 — (지운 연결, 현대자동차의 토큰을 지우지 못한 연결).

    암호화 키를 바꾸거나 백업을 복원하기 전에 쓴다. 허용 목록이 비어 있어도 된다.
    """
    rows = (
        await db.execute(
            select(CarConnection.user_id, CarConnection.access_ciphertext.is_not(None))
        )
    ).all()
    await db.execute(delete(CarLinkState))
    await db.commit()
    left = 0
    for user_id, had_token in rows:
        if not await disconnect(db, user_id=user_id) and had_token:
            left += 1
    return len(rows), left


# ── 값 읽기 ─────────────────────────────────────────────────────────────────


@dataclass
class _CarValues:
    car: Car
    #: 이번에 답을 받은 항목만. 받지 못한 항목은 그 전 값을 그대로 둔다.
    columns: dict[str, Any]


async def _read_car(
    client: BluelinkClient, access: str, car: Car, slots: asyncio.Semaphore
) -> _CarValues | None:
    """차 한 대의 값. 그 차의 정보 제공 동의가 없으면 None이다."""
    no_consent = False

    async def call[T](request: Awaitable[T]) -> tuple[bool, T | None]:
        """(답을 받았는가, 값). 값이 없다는 답도 답이다."""
        async with slots:
            try:
                return True, await request
            except BluelinkNoDataError, BluelinkUnsupportedError:
                return True, None
            except BluelinkConsentError:
                nonlocal no_consent
                no_consent = True
                return False, None
            except BluelinkLoginError:
                raise
            except BluelinkError:
                return False, None

    columns: dict[str, Any] = {}

    async def measured(request: Awaitable[Measured | None], value: str, at: str) -> None:
        answered, found = await call(request)
        if answered:
            # 내림 — 주행 가능 거리를 실제보다 길게 보이지 않는다.
            columns[value] = None if found is None else math.floor(found.value)
            columns[at] = None if found is None else found.at

    async def charging() -> None:
        answered, found = await call(client.charging(access, car.car_id))
        if answered:
            columns["charging"], columns["charging_at"] = found or (None, None)

    #: 답한 경고등만 담는다. 답하지 않은 것은 앞의 상태를 지키고 `incomplete`로 알린다.
    warnings: dict[str, bool | None] = {"incomplete": False}

    async def lamp(name: str) -> bool | None:
        try:
            return await client.warning(access, car.car_id, name)
        except BluelinkUnsupportedError:
            return False  # 그 차에 없는 경고등은 켜질 수 없다.

    async def warning(name: str) -> None:
        answered, on = await call(lamp(name))
        if answered:
            warnings[name] = on
        else:
            warnings["incomplete"] = True

    async with asyncio.TaskGroup() as group:
        group.create_task(measured(client.range_km(access, car.car_id), "range_km", "range_at"))
        group.create_task(
            measured(client.odometer_km(access, car.car_id), "odometer_km", "odometer_at")
        )
        if car.kind in {"ev", "phev"}:
            group.create_task(
                measured(
                    client.battery_percent(access, car.car_id), "battery_percent", "battery_at"
                )
            )
            group.create_task(charging())
        for name in WARNING_PATHS:
            group.create_task(warning(name))
    columns["warnings"] = warnings
    return None if no_consent else _CarValues(car, columns)


async def _read_values(client: BluelinkClient, access: str) -> tuple[list[_CarValues], bool]:
    """(읽은 차, 동의가 없어 뺀 차가 있는가)."""
    cars = await client.cars(access)
    slots = asyncio.Semaphore(READ_CONCURRENCY)
    try:
        async with asyncio.TaskGroup() as group:
            tasks = [group.create_task(_read_car(client, access, car, slots)) for car in cars]
    except* BluelinkError as errors:
        found: BaseException = errors
        while isinstance(found, BaseExceptionGroup):
            found = found.exceptions[0]
        error = found
    else:
        values = [value for task in tasks if (value := task.result()) is not None]
        return values, len(values) < len(cars)
    raise error


async def _store_values(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    connection_id: uuid.UUID,
    values: list[_CarValues],
    no_consent: bool,
) -> None:
    """읽은 값으로 바꾼다. 목록에 없거나 동의를 거둔 차는 값까지 지운다."""
    row = await db.scalar(
        select(CarConnection)
        .where(CarConnection.user_id == user_id, CarConnection.connection_id == connection_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if row is None:
        await db.rollback()
        return
    hashes = {car_id_fingerprint(value.car.car_id): value for value in values}
    await db.execute(
        delete(CarVehicle).where(
            CarVehicle.user_id == user_id, CarVehicle.car_id_hash.not_in(hashes)
        )
    )
    for position, (car_hash, value) in enumerate(hashes.items()):
        known = {"name": value.car.name, "kind": value.car.kind, "position": position}
        vehicle_id = await db.scalar(
            insert(CarVehicle)
            .values(
                user_id=user_id,
                car_id_hash=car_hash,
                **known,
            )
            .on_conflict_do_update(
                index_elements=[CarVehicle.user_id, CarVehicle.car_id_hash], set_=known
            )
            .returning(CarVehicle.vehicle_id)
        )
        reading = insert(CarReading).values(vehicle_id=vehicle_id, **value.columns)
        merged = {"warnings": CarReading.warnings.op("||")(reading.excluded.warnings)}
        await db.execute(
            reading.on_conflict_do_update(
                index_elements=[CarReading.vehicle_id], set_=value.columns | merged
            )
        )
    vehicles = list(
        await db.scalars(
            select(CarVehicle)
            .where(CarVehicle.user_id == user_id)
            .order_by(CarVehicle.position)
            .execution_options(populate_existing=True)
        )
    )
    if vehicles and not any(vehicle.is_primary for vehicle in vehicles):
        vehicles[0].is_primary = True
    row.problem = "consent" if no_consent else None
    row.read_at = utc_now()
    await db.commit()


async def _claim_read(db: AsyncSession, *, user_id: uuid.UUID, older_than: timedelta) -> bool:
    """읽기를 한 요청만 맡는다. 실패한 읽기도 간격에 넣어 현대자동차를 잇달아 부르지 않는다."""
    now = utc_now()
    claimed = await db.scalar(
        update(CarConnection)
        .where(
            CarConnection.user_id == user_id,
            CarConnection.status == "active",
            or_(
                CarConnection.read_started_at.is_(None),
                CarConnection.read_started_at <= now - older_than,
            ),
        )
        .values(read_started_at=now)
        .returning(CarConnection.user_id)
    )
    await db.commit()
    return claimed is not None


async def _read(db: AsyncSession, *, user_id: uuid.UUID) -> None:
    connection_id: uuid.UUID | None = None
    try:
        async with bluelink.http_client() as http:
            client = BluelinkClient(http)
            # 토큰 갱신은 시간 제한으로 끊지 않는다. 끊으면 새 토큰을 받고도 잃는다.
            connection_id, access = await _access_token(db, client, user_id=user_id)
            deadline = asyncio.get_running_loop().time() + READ_TIMEOUT_SECONDS
            try:
                async with asyncio.timeout_at(deadline):
                    values, no_consent = await _read_values(client, access)
            except BluelinkLoginError:
                # 아직 남았다던 토큰을 거절했다. 한 번만 새로 받아 다시 읽는다.
                connection_id, access = await _access_token(
                    db, client, user_id=user_id, rejected=access
                )
                async with asyncio.timeout_at(deadline):
                    values, no_consent = await _read_values(client, access)
    except CarNotConnectedError:
        return
    except BluelinkConsentError:
        # 계정 전체의 동의가 없다. 전에 읽은 차와 값도 남기지 않는다.
        values, no_consent = [], True
    except (BluelinkError, TimeoutError) as exc:
        await db.rollback()
        logger.warning("car_read_failed", error=type(exc).__name__)
        changes: dict[str, Any] = {"problem": "unavailable"}
        login_ended = isinstance(exc, BluelinkLoginError)
        if login_ended:
            changes = {
                "status": "expired",
                "problem": None,
                "access_ciphertext": None,
                "refresh_ciphertext": None,
            }
        same = [CarConnection.user_id == user_id, CarConnection.status == "active"]
        if connection_id is not None:
            same.append(CarConnection.connection_id == connection_id)
        elif login_ended:
            return  # `_access_token`이 이미 만료로 적었다.
        changed = await db.scalar(
            update(CarConnection).where(*same).values(**changes).returning(CarConnection.user_id)
        )
        if login_ended and changed is not None:
            await _forget_values(db, user_id=user_id)
        await db.commit()
        return
    if connection_id is None:  # 동의 오류는 토큰을 얻은 뒤에만 난다.
        return
    await _store_values(
        db,
        user_id=user_id,
        connection_id=connection_id,
        values=values,
        no_consent=no_consent,
    )


def _vehicle_response(vehicle: CarVehicle, reading: CarReading | None) -> CarVehicleResponse:
    def distance(km: int | None, at: datetime | None) -> CarDistance | None:
        return None if km is None else CarDistance(km=km, at=at)

    return CarVehicleResponse.model_validate(
        {
            "vehicle_id": vehicle.vehicle_id,
            "name": vehicle.name,
            "kind": vehicle.kind,
            "is_primary": vehicle.is_primary,
            "fuel_type": vehicle.fuel_type,
            "range": distance(reading.range_km, reading.range_at) if reading else None,
            "odometer": distance(reading.odometer_km, reading.odometer_at) if reading else None,
            "battery": (
                CarBattery(percent=reading.battery_percent, at=reading.battery_at)
                if reading and reading.battery_percent is not None
                else None
            ),
            "charging": (
                CarCharging.model_validate({"state": reading.charging, "at": reading.charging_at})
                if reading and reading.charging
                else None
            ),
            "warnings": CarWarnings.model_validate(reading.warnings if reading else {}),
        }
    )


async def _stored(db: AsyncSession, *, user_id: uuid.UUID) -> MyCarResponse:
    row = await db.scalar(
        select(CarConnection)
        .where(CarConnection.user_id == user_id)
        .execution_options(populate_existing=True)
    )
    if row is None:
        return MyCarResponse(state="not_connected")
    if row.read_at is None:
        # 이 연결로는 차 목록을 받은 적이 없다. 차가 없다는 뜻이 아니다.
        return MyCarResponse.model_validate({"state": row.status, "problem": row.problem})
    vehicles = await db.execute(
        select(CarVehicle, CarReading)
        .outerjoin(CarReading, CarReading.vehicle_id == CarVehicle.vehicle_id)
        .where(CarVehicle.user_id == user_id)
        .order_by(CarVehicle.is_primary.desc(), CarVehicle.position)
        .execution_options(populate_existing=True)
    )
    return MyCarResponse.model_validate(
        {
            "state": row.status,
            "problem": row.problem,
            "read_at": row.read_at,
            "cars": [_vehicle_response(vehicle, reading) for vehicle, reading in vehicles],
        }
    )


async def my_car(db: AsyncSession, *, user_id: uuid.UUID) -> MyCarResponse:
    """저장한 값. 10분이 지났으면 먼저 한 번 읽는다. 읽지 못하면 그 전 값을 준다."""
    if await _claim_read(db, user_id=user_id, older_than=READ_TTL):
        await _read(db, user_id=user_id)
    return await _stored(db, user_id=user_id)


async def refresh_my_car(db: AsyncSession, *, user_id: uuid.UUID) -> MyCarResponse:
    if await _claim_read(db, user_id=user_id, older_than=REFRESH_INTERVAL):
        await _read(db, user_id=user_id)
        return await _stored(db, user_id=user_id)
    row = await db.scalar(
        select(CarConnection)
        .where(CarConnection.user_id == user_id)
        .execution_options(populate_existing=True)
    )
    if row is None:
        raise CarNotConnectedError("not connected")
    if row.status != "active" or row.read_started_at is None:
        return await _stored(db, user_id=user_id)
    left = (row.read_started_at + REFRESH_INTERVAL - utc_now()).total_seconds()
    raise CarRefreshTooSoonError(max(1, math.ceil(left)))


async def update_vehicle(
    db: AsyncSession, *, user_id: uuid.UUID, vehicle_id: uuid.UUID, body: CarVehicleUpdateRequest
) -> MyCarResponse:
    # 대표 차는 하나다. 연결 행을 잠가 두 요청이 겹치지 않게 한다.
    await db.scalar(
        select(CarConnection.user_id).where(CarConnection.user_id == user_id).with_for_update()
    )
    vehicle = await db.scalar(
        select(CarVehicle).where(CarVehicle.user_id == user_id, CarVehicle.vehicle_id == vehicle_id)
    )
    if vehicle is None:
        raise CarNotFoundError("no vehicle")
    if "fuel_type" in body.model_fields_set:
        vehicle.fuel_type = body.fuel_type
    if body.is_primary:
        await db.execute(
            update(CarVehicle)
            .where(CarVehicle.user_id == user_id, CarVehicle.vehicle_id != vehicle_id)
            .values(is_primary=False)
        )
        vehicle.is_primary = True
    await db.commit()
    return await _stored(db, user_id=user_id)

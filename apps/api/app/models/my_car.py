"""내 차(현대자동차 블루링크) 연결, 차, 차가 마지막으로 보낸 값 — `docs/integrations/my-car.md`.

토큰은 암호문만, 차 ID는 해시만 둔다. 연결을 끊거나 탈퇴하면 연결 행과 함께 모두 지워진다.
"""

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class CarLinkState(Base):
    """진행 중인 연결 시도. 사용자마다 하나이고 한 번 쓰면 지운다."""

    __tablename__ = "car_link_states"
    __table_args__ = (CheckConstraint("return_to IN ('web', 'app')", name="return_to"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("app.users.user_id", ondelete="CASCADE"), primary_key=True
    )
    state_hash: Mapped[str] = mapped_column(String(64), unique=True)
    handoff_hash: Mapped[str | None] = mapped_column(String(64))
    code_ciphertext: Mapped[str | None] = mapped_column(Text)
    return_to: Mapped[str] = mapped_column(String(8))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class CarConnection(Base):
    __tablename__ = "car_connections"
    __table_args__ = (
        CheckConstraint("status IN ('active', 'expired')", name="status"),
        CheckConstraint("problem IN ('unavailable', 'refused', 'consent')", name="problem"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("app.users.user_id", ondelete="CASCADE"), primary_key=True
    )
    #: 연결할 때마다 새로 만든다. 늦게 도착한 읽기 결과가 다른 연결에 섞이지 않게 한다.
    connection_id: Mapped[uuid.UUID]
    #: 만료로 적은 뒤에도 남긴다. 끊을 때 현대자동차에 지워 달라고 한다.
    access_ciphertext: Mapped[str] = mapped_column(Text)
    refresh_ciphertext: Mapped[str | None] = mapped_column(Text)
    access_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(16), server_default="active")
    problem: Mapped[str | None] = mapped_column(String(16))
    connected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    #: 마지막으로 읽기를 시작한 시각(실패도 센다)과 끝낸 시각.
    read_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    #: 읽기를 맡은 요청이 아직 끝내지 않았다. 서버가 중간에 멈추면 남으므로 시작한 시각과 함께 본다.
    reading: Mapped[bool] = mapped_column(server_default=text("false"))


class CarVehicle(Base):
    __tablename__ = "car_vehicles"
    __table_args__ = (
        UniqueConstraint("user_id", "car_id_hash"),
        Index(
            "uq_car_vehicles_primary",
            "user_id",
            unique=True,
            postgresql_where=text("is_primary"),
        ),
        CheckConstraint(
            "kind IN ('ev', 'gas', 'hybrid', 'phev', 'hydrogen', 'unknown')", name="kind"
        ),
        CheckConstraint(
            "fuel_type IN ('gasoline', 'premium_gasoline', 'diesel', 'lpg')", name="fuel_type"
        ),
    )

    vehicle_id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("app.car_connections.user_id", ondelete="CASCADE")
    )
    car_id_hash: Mapped[str] = mapped_column(String(64))
    name: Mapped[str] = mapped_column(String(80))
    kind: Mapped[str] = mapped_column(String(16))
    #: 현대자동차가 준 차례.
    position: Mapped[int] = mapped_column(server_default="0")
    is_primary: Mapped[bool] = mapped_column(server_default=text("false"))
    fuel_type: Mapped[str | None] = mapped_column(String(24))


class CarReading(Base):
    """차마다 마지막 값 한 벌. 지난 값은 쌓지 않는다."""

    __tablename__ = "car_readings"

    vehicle_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("app.car_vehicles.vehicle_id", ondelete="CASCADE"), primary_key=True
    )
    range_km: Mapped[int | None] = mapped_column(Integer)
    range_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    odometer_km: Mapped[int | None] = mapped_column(Integer)
    odometer_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    battery_percent: Mapped[int | None] = mapped_column(Integer)
    battery_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    charging: Mapped[str | None] = mapped_column(String(16))
    charging_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    #: 경고등 이름 → 켜짐(true), 꺼짐(false), 모름(null). `incomplete`는 이번에 답하지 않은 것이 있다는 표시,
    #: `not_registered`는 콘솔에 등록하지 않은 차라는 표시다.
    warnings: Mapped[dict[str, bool | None]] = mapped_column(JSONB, server_default=text("'{}'"))
    #: 마지막 읽기에서 답하지 않은 항목(`range`, `odometer`, `battery`, `charging`).
    unread: Mapped[list[str]] = mapped_column(JSONB, server_default=text("'[]'"))

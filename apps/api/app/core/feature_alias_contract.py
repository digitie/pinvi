"""Common의 alias-map v1을 Pinvi의 UUID와 원시 다이제스트로 연결한다.

Map 0083 이후의 비파생 UUIDv7도 그대로 검증한다. 과거 UUID 파생 함수는
고정 예제 대조용이며 저장된 참조를 추정해 채우는 데 사용하지 않는다.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Final

from kortravelcommon.feature import FEATURE_UUID_NAMESPACE, feature_uuid_from_legacy
from kortravelcommon.feature import alias_map as common

FEATURE_ALIAS_MAP_VERSION: Final = common.FEATURE_ALIAS_MAP_VERSION
LEGACY_ALIAS_KIND: Final = "legacy_feature_id"
KNOWN_ALIAS_KINDS: Final = common.FEATURE_ALIAS_KINDS
MAX_ALIAS_LENGTH: Final = common.MAX_FEATURE_ALIAS_LENGTH


def feature_uuid_namespace() -> uuid.UUID:
    return FEATURE_UUID_NAMESPACE


def derive_feature_uuid(alias: str) -> uuid.UUID:
    return feature_uuid_from_legacy(alias)


def validate_alias(value: str) -> str:
    return common.validate_feature_alias(value)


def parse_canonical_feature_uuid(value: str) -> uuid.UUID:
    return uuid.UUID(common.validate_canonical_feature_uuid(value))


@dataclass(frozen=True, slots=True)
class FeatureAliasRow:
    """Pinvi의 기존 행 타입. 검증은 소비 경계에서 수행한다."""

    alias: str
    feature_uuid: uuid.UUID
    alias_kind: str


def _common_row(row: FeatureAliasRow) -> common.FeatureAliasMapRowV1:
    # 문자열 UUID가 잘못 들어와도 str()로 통과시키지 않는다.
    if not isinstance(row.feature_uuid, uuid.UUID):
        raise ValueError("feature_uuid는 uuid.UUID 타입이어야 합니다.")
    return common.FeatureAliasMapRowV1(
        alias=row.alias, feature_uuid=str(row.feature_uuid), alias_kind=row.alias_kind
    )


def verify_alias_row(row: FeatureAliasRow) -> None:
    _common_row(row)


def alias_leaf_digest(row: FeatureAliasRow) -> bytes:
    return common.feature_alias_leaf_digest(_common_row(row))


def alias_map_merkle_root(rows: list[FeatureAliasRow]) -> bytes:
    """Common의 64자리 hex를 기존 DB·checksum 비교용 32바이트로 변환한다."""
    return bytes.fromhex(common.feature_alias_map_merkle_root([_common_row(row) for row in rows]))

"""운영 콘솔 Dagster 명명 operation(`KtOps*`)을 **이 lock의 dagster** 스키마로 검증한다.

`apps/api/app/services/ops_dagster.py`의 `OPS_DAGSTER_DOCUMENTS`는 API가 PinVi Dagster에 보내는 GraphQL
앱 전용 문서다(common ops console §4.10 레지스트리). API 시험은 응답을 흉내 낼 뿐이라 필드·인자·입력 타입이 실제
스키마와 어긋나도 초록이다 — 운영에서 `sources.dagster = unavailable`로만 드러난다. API 환경에는 dagster가
없으므로 운영 webserver와 같은 lock인 ETL 환경에서 검증한다(`test_admin_probe_graphql_schema.py`와 같은 방식).
앱 문서는 API를 import하지 않고 소스에서 읽고, 브리지 문서는 Common에서 가져온다.
"""

from __future__ import annotations

import ast
from pathlib import Path

from graphql import GraphQLSchema, OperationDefinitionNode, parse, validate
from kortravelcommon.ops.dagster_bridge import OPERATIONS as BRIDGE_OPERATIONS

_REPO_ROOT = Path(__file__).resolve().parents[3]
_OPS_DAGSTER = _REPO_ROOT / "apps" / "api" / "app" / "services" / "ops_dagster.py"
_NAME = "OPS_DAGSTER_DOCUMENTS"


def _documents() -> dict[str, str]:
    module = ast.parse(_OPS_DAGSTER.read_text(encoding="utf-8"))
    found = [
        node.value
        for node in module.body
        if isinstance(node, ast.AnnAssign)
        and isinstance(node.target, ast.Name)
        and node.target.id == _NAME
        and node.value is not None
    ]
    assert len(found) == 1, f"{_NAME} dict 리터럴을 정확히 하나 찾지 못했다: {_OPS_DAGSTER}"
    documents = ast.literal_eval(found[0])
    assert isinstance(documents, dict) and documents
    for name in ("KtOpsRunsUpdatedSince", "KtOpsBridgeRunScope", "KtOpsRunEvents"):
        documents[name] = BRIDGE_OPERATIONS[name]
    return documents


def _schema() -> GraphQLSchema:
    from dagster_graphql.schema import create_schema

    schema = create_schema().graphql_schema
    assert isinstance(schema, GraphQLSchema)
    return schema


def test_every_ops_operation_is_valid_against_the_locked_dagster_schema() -> None:
    schema = _schema()
    failures = {
        name: [error.message for error in validate(schema, parse(document))]
        for name, document in _documents().items()
    }
    assert {name: errors for name, errors in failures.items() if errors} == {}


def test_operation_names_match_registry_keys_and_use_the_ktops_prefix() -> None:
    for name, document in _documents().items():
        operations = [
            d for d in parse(document).definitions if isinstance(d, OperationDefinitionNode)
        ]
        assert len(operations) == 1, name
        assert operations[0].name is not None and operations[0].name.value == name
        assert name.startswith("KtOps")


def test_the_schema_check_rejects_an_unknown_field() -> None:
    """검증이 공허하지 않다 — 스키마에 없는 필드는 거부된다."""
    document = _documents()["KtOpsRunDetail"]
    broken = document.replace("canTerminate", "noSuchField")
    assert broken != document
    errors = validate(_schema(), parse(broken))
    assert any("noSuchField" in error.message for error in errors)

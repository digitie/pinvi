"""경보 규칙 정본(`infra/prometheus/alerts.yml`)이 API가 실제로 내보내는 지표·job을 고르는지 본다.

규칙은 n150 중앙 Prometheus(Manager 사본)에서 평가되므로, 이름이 어긋나면 경보는 오류 없이 영원히 조용하다.
"""

from __future__ import annotations

import re
from pathlib import Path

import yaml

from app.core import admin_roles_issue_metrics as metrics

_ROOT = Path(__file__).resolve().parents[4]
_RULES = _ROOT / "infra/prometheus/alerts.yml"
_METRIC_RE = re.compile(r"\b(pinvi_[a-z0-9_]+)\b")


def _rules() -> dict[str, dict[str, object]]:
    document = yaml.safe_load(_RULES.read_text(encoding="utf-8"))
    return {
        rule["alert"]: rule
        for group in document["groups"]
        for rule in group["rules"]
        if "alert" in rule
    }


def test_roles_issue_alert_selects_exported_counter_on_pinvi_api_job() -> None:
    rule = _rules()["PinviWebAdminRolesIssue"]
    expr = str(rule["expr"])
    assert 'job="pinvi-api"' in expr
    assert "[1h]" in expr
    assert expr.strip().endswith("> 0")
    assert "for" not in rule
    exported = {
        metrics.ADMIN_ROLES_ISSUES_TOTAL._name + "_total",
        metrics.ADMIN_ROLES_ISSUE_REPORTS_DROPPED_TOTAL._name + "_total",
    }
    assert set(_METRIC_RE.findall(expr)) <= exported
    assert "pinvi_web_admin_roles_issues_total" in expr


def test_rules_workflow_and_aggregate_gate_agree() -> None:
    """`prometheus-rules.yml` 트리거와 aggregate 게이트 블록이 같은 경로 집합이어야 한다.

    게이트가 더 넓으면 오지 않을 체크를 40분 기다리고, 더 좁으면 promtool이 빨개도 머지된다.
    """

    workflows = _ROOT / ".github/workflows"
    document = yaml.safe_load((workflows / "prometheus-rules.yml").read_text(encoding="utf-8"))
    on = document[True] if True in document else document["on"]
    pull = {p[:-2] if p.endswith("/**") else p for p in on["pull_request"]["paths"]}
    push = {p[:-2] if p.endswith("/**") else p for p in on["push"]["paths"]}
    assert pull == push

    source = (workflows / "aggregate-ci.yml").read_text(encoding="utf-8")
    end = source.index('requiredChecks.push("prometheus-rules")')
    start = source.rindex("if (hasAny([", 0, end)
    gate = set(re.findall(r'(?:equals|startsWith)\("([^"]+)"\)', source[start:end]))
    assert gate == pull

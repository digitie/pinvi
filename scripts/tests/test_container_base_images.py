"""배포 아카이브의 Dockerfile과 선택 GeoIP2 이미지의 베이스 계약."""

from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]


def bases(path: str) -> list[str]:
    lines = (ROOT / path / "Dockerfile").read_text().splitlines()
    return [line.split()[1] for line in lines if line.startswith("FROM ")]


class ContainerBaseTests(unittest.TestCase):
    def test_api_etl_same_python_and_uv(self) -> None:
        expected = [
            "ghcr.io/astral-sh/uv:0.14.0@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f",
            "python:3.12-slim-trixie@sha256:d348349087e79cfc52b4a3eda389c62ff9cee8f71f01cafb9e0f4e3e7eb70c14",
        ]
        for app in ("apps/api", "apps/etl"):
            self.assertEqual(bases(app), expected)

    def test_web_build_and_runtime_share_node(self) -> None:
        node = "node:26.15.1-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e"
        self.assertEqual(bases("apps/web"), [node] * 3)
        first = (ROOT / "apps/web/Dockerfile").read_text().splitlines()[0]
        self.assertEqual(
            first,
            "# syntax=docker/dockerfile:1.20.0@sha256:"
            "26147acbda4f14c5add9946e2fd2ed543fc402884fd75146bd342a7f6271dc1d",
        )

    def test_edge_uses_debian_nginx_module_pair(self) -> None:
        self.assertEqual(bases("infra/nginx"), [
            "debian:trixie-slim@sha256:353279db7fe205451ab3aaf24621c31ce51c344b72fc8a1e9e8003dc03833747",
        ])
        text = (ROOT / "infra/nginx/Dockerfile").read_text()
        self.assertIn("nginx libnginx-mod-http-geoip2", text)
        self.assertIn("nginx -T", text)

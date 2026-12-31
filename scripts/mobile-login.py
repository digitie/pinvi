#!/usr/bin/env python3
"""Common UI 발행본에서 DOM 의존성이 없는 로그인 클라이언트와 Expo 모듈만 복사·대조한다."""

import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import tarfile

FILES = (
    "LICENSE",
    "NOTICE",
    "dist/login-client.js",
    "dist/login-client.d.ts",
    "expo-module.config.json",
    "android-google/android/build.gradle",
    "android-google/android/src/main/AndroidManifest.xml",
    "android-google/android/src/main/java/org/kortravel/google/KTGoogleSignInModule.kt",
)


def require(ok, reason):
    if not ok:
        raise SystemExit(reason)


def extract(ledger, name):
    item = json.loads(ledger.read_bytes())["packages"]["@kor-travel/ui"]
    require(item["file"].startswith("file:"), "로컬 vendor 필요")
    archive = ledger.parent / item["file"][5:]
    require(
        archive.name == item["filename"] == f"kor-travel-ui-{item['version']}.tgz",
        "UI 파일명 불일치",
    )
    data = archive.read_bytes()
    sri = "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode()
    require(sri == item["integrity"], "UI tgz SRI 불일치")
    result = {}
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        entries = tar.getmembers()
        require(len(entries) == len({x.name for x in entries}), "중복 tar 경로")
        by_name = {x.name: x for x in entries}
        expected = {"package/" + path for path in FILES}
        native = {x for x in by_name if x.startswith("package/android-google/")}
        require(
            native == {x for x in expected if x.startswith("package/android-google/")},
            "Expo 소스 목록 변경",
        )
        for path in (*FILES, "package.json"):
            member = by_name["package/" + path]
            require(member.isfile(), "tar 일반 파일 필요")
            result[path.removeprefix("dist/")] = tar.extractfile(member).read()
    pkg = json.loads(result["package.json"])
    require(
        pkg["name"] == "@kor-travel/ui" and pkg["version"] == item["version"],
        "UI 버전 불일치",
    )
    manifest = {
        "name": name,
        "version": pkg["version"],
        "private": True,
        "license": "GPL-3.0-or-later",
        "type": "module",
        "main": "./login-client.js",
        "types": "./login-client.d.ts",
        "upstream": {"package": pkg["name"], "integrity": sri},
    }
    result["package.json"] = (json.dumps(manifest, indent=2) + "\n").encode()
    return result


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "--ledger", type=Path, default=Path("apps/mobile/common-artifacts.json")
    )
    cli.add_argument("--output", type=Path, default=Path("packages/mobile-login"))
    cli.add_argument("--name", default="@pinvi/mobile-login")
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    expected = extract(args.ledger, args.name)
    root = args.output
    require(not root.is_symlink(), "출력 링크 금지")
    actual = set()
    for path in root.rglob("*"):
        require(not path.is_symlink(), "패키지 링크 금지")
        if not path.is_dir():
            actual.add(path.relative_to(root).as_posix())
    require(actual <= expected.keys(), "예상하지 않은 모바일 로그인 파일")
    for relative, data in expected.items():
        dest = root / relative
        if args.write:
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
        require(
            dest.is_file() and dest.read_bytes() == data,
            f"모바일 로그인 원본 불일치 {relative}",
        )
    print(f"{args.name} UI SRI 및 원본 {len(FILES)}개 일치")


if __name__ == "__main__":
    main()

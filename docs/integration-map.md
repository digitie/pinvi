# 여행 일정·저장 장소 연동 경로

장소 원본은 Map, 날씨는 Weather, 이동 정보는 Transport가 제공한다. 저장 여부와 일정 순서는 Pinvi가 결정한다.

| 경계 | 확인 위치 | 확인할 동작 |
|---|---|---|
| 소비 범위 | [kor-travel-common.lock.json](../kor-travel-common.lock.json) | 패키지 버전과 잠금 파일 경로를 대조한다. |
| API | [apps/api/app/main.py](../apps/api/app/main.py) | 잘못된 입력의 응답과 공개 필드, 관리자 권한을 확인한다. |
| 관리 화면 | [apps/web/app/(admin)/admin/layout.tsx](../apps/web/app/(admin)/admin/layout.tsx) | 세션 변경 후 이전 데이터가 남는지 확인한다. |
| 수집 | [apps/etl/pinvi/etl/definitions.py](../apps/etl/pinvi/etl/definitions.py) | 예약 상태와 실행 주체가 둘 이상 생기지 않는지 확인한다. |
| 검사 | [.github/workflows/common-adoption.yml](../.github/workflows/common-adoption.yml) | 공용 검사기의 고정 리비전과 이 저장소의 실제 검사 범위를 확인한다. |

## 공용 패키지를 갱신할 때

Common의 `docs/evidence/releases/frontend-artifact-update.md`에 따라 제작 커밋과 카탈로그 커밋을 구분한다. 산출물의 SHA-256과 npm 잠금 파일의 무결성 값을 각각 대조한다.
`tools/update_frontend_artifacts.py`의 기본 실행으로 변경 계획부터 확인한다. 이 저장소의 대상 인자는 `--workspace apps/web --shared-workspace apps/mobile`이다.
웹이 소유한 vendor에서 모바일은 토큰만 참조한다. 채택 검사의 `--tokens-only apps/mobile` 범위를 유지한다. 루트 npm 잠금 파일에 있는 두 작업공간과 웹·모바일 정책 작업을 함께 확인한다.

| 대조 대상 | 확인 위치 |
|---|---|
| 프런트 선언 | [apps/web/package.json](../apps/web/package.json) · [apps/mobile/package.json](../apps/mobile/package.json) |
| npm 잠금 | [package-lock.json](../package-lock.json) |
| 산출물 기록 | [apps/mobile/common-artifacts.json](../apps/mobile/common-artifacts.json) · [apps/web/common-artifacts.json](../apps/web/common-artifacts.json) · [common-artifacts.json](../common-artifacts.json) |
| Python 잠금과 제약 | [apps/api/uv.lock](../apps/api/uv.lock) · [apps/etl/uv.lock](../apps/etl/uv.lock) |
| 프런트 정책 호출과 `common-ref` | [common-frontend-policy.yml](../.github/workflows/common-frontend-policy.yml) |
| 본문·보조문과 페이지 배경의 대비 | [packages/design-tokens/theme.css (theme)](../packages/design-tokens/theme.css) |

1. [채택 명세](../kor-travel-common.lock.json)의 종류·경로·범위를 [채택 검사](../.github/workflows/common-adoption.yml)의 `--lock` 순서와 대조한다. 정책 호출 SHA와 해당 `common-ref`를 맞추고 별도 체크아웃에 `tools/consumer_adoption.py`가 있는지 확인한다.
2. Common #286 검사기는 `--palette`에 지정한 색상 두 쌍과 `--ux`의 변경분을 검사한다. Common `docs/standards/ux-guide.md` UX-G9에 따라 실제 화면에서 키보드 이동과 초점 표시도 확인한다.
3. 운영 정보 가림은 [저장소 도구](../.github/workflows/common-adoption.yml)의 docs-check에서 `docs` 범위를 확인한다. Common #286은 문서 링크 전체와 변경 문서의 새 가림 대상을 따로 검사한다.
4. 워크플로 버전 정책은 소비자 루트에서 Common의 `tools/check_versions.py`에 `. --manifest kor-travel-common.lock.json`을 넘겨 별도로 확인한다. 루트 경로를 생략하면 엄격 검사 범위가 달라진다.
5. [OpenAPI 검사](../.github/workflows/api.yml)와 [경보 규칙 검사](../.github/workflows/prometheus-rules.yml)의 [규칙 설정](../infra/prometheus/lint.toml)은 별도로 확인한다. 채택 명세만으로 API 응답이나 경보 규칙을 검증할 수 없다.

### 관리자 설정과 접근성

[시스템 상태](../apps/web/app/%28admin%29/admin/system/page.tsx)

Common #286과 #288은 UI 1.7.3·Python 1.9.2 통합 발행본에 함께 포함된다. 설정 구역은 Common `packages/ui/README.md`의 ‘관리자 설정 구역’을 따른다. `SettingsWorkspace`에는 권한과 표시 조건을 확인한 구역만 전달한다.

| 앱 내 경로 | 구역과 접근 조건 |
|---|---|
| [/admin/files](../apps/web/app/%28admin%29/admin/files/page.tsx) | `storage`에서 첨부 파일과 전역 용량 정책을 다룬다. 삭제 사유와 확인 절차를 유지한다. |
| [/admin/backup](../apps/web/app/%28admin%29/admin/backup/page.tsx) | `backup`에 백업 이력과 복원 확인을 둔다. |
| [/admin/retention](../apps/web/app/%28admin%29/admin/retention/page.tsx) | `retention`에 보존 정책과 첨부 정리를 둔다. |
| [/admin/mcp-tokens](../apps/web/app/%28admin%29/admin/mcp-tokens/page.tsx) | `mcp`에 관리자 토큰 목록과 발급·폐기를 둔다. 발급 원문은 한 번만 표시한다. |
| [/admin/audit](../apps/web/app/%28admin%29/admin/audit/page.tsx) | `audit`에서 관리자 활동과 체인 검증을 제공한다. |
| [/admin/audit/location](../apps/web/app/%28admin%29/admin/audit/location/page.tsx) | 별도 `audit` 화면에서 위치 접근 기록을 조회한다. |
| [/admin/system](../apps/web/app/%28admin%29/admin/system/page.tsx) | 사용자 조회 성공, 사용자 ID와 `canReadOps`가 모두 확인되면 `checks`에 DB 점검을 넣는다. 의존 API와 컨테이너 자원은 별도 자식 카드다. |

관리 화면 진입에는 `cpo`도 포함되지만 운영 점검은 `operator`와 `admin`만 허용한다. 계정·역할·세션 세대가 바뀌면 점검 요청과 결과를 버린다. 각 URL에는 최대 한 구역만 있으므로 구역 이동 버튼이 없다.

파일 목록은 정책을 이미 읽은 경우에만 필터로 재시도하며 초기 정책 조회 실패 시 페이지 새로고침을 안내한다. 백업과 보존은 기존 새로고침을 쓴다. MCP와 감사 화면에는 일괄 재시도 버튼을 추가하지 않는다.

[서버 점검 시험](../apps/api/tests/unit/test_admin_api_checks.py)에서 허용된 작업과 거부 응답을 대조한다. `cpo`와 `user`의 DB 점검은 404로 처리한다. [파일 관리](../apps/web/app/%28admin%29/admin/files/page.tsx)의 접근 권한은 점검 권한과 별도로 확인한다. [관리자 MCP](../apps/web/app/%28admin%29/admin/mcp-tokens/page.tsx)와 [사용자 MCP](../apps/web/app/%28app%29/settings/mcp-tokens/page.tsx)의 발급·폐기 범위도 분리한다.

[화면 회귀 시험](../apps/web/tests/adminApiChecks.test.tsx) · [웹 지도 한글 검색](../apps/web/components/map/MapSearchBox.tsx) · [지도 표식 이동](../apps/web/components/map/MapMarkerKeyboard.tsx) · [유가 차트](../apps/web/components/map/FuelPriceChart.tsx) · [단일 구역 래퍼](../apps/web/components/admin/AdminSettingsPage.tsx) · [구역 회귀 시험](../apps/web/tests/AdminSettingsWorkspace.test.tsx) · [역할 판정](../apps/web/lib/admin-identity.ts)

Common `docs/standards/admin-console.md` AC-12·17에 따라 역할 응답이 잘못되면 쓰기를 잠그고 안내한다. 조회 재시도는 저장·삭제·점검을 재실행하지 않는다. 실행 권한은 서버에서 다시 확인한다.

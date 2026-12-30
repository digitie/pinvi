"""관리 셸의 역할 형식 오류를 API의 기존 pinvi_web 지표로 내보낸다.

역할 값·계정 ID는 라벨에 넣지 않는다. 공용 라우터가 같은 계정과 종류를 한 시간에 한 번만
세고, 알려지지 않은 종류와 상한 초과는 라벨 없는 dropped 지표로 보낸다.
"""

from typing import Final

from kortravelcommon.admin_roles import ADMIN_ROLES_ISSUES
from kortravelcommon.web.admin_roles_issues_metrics import admin_roles_issue_counters

ADMIN_ROLES_ISSUE_KINDS: Final = ADMIN_ROLES_ISSUES
COUNTERS = admin_roles_issue_counters("pinvi_web")
ADMIN_ROLES_ISSUES_TOTAL = COUNTERS.issues
ADMIN_ROLES_ISSUE_REPORTS_DROPPED_TOTAL = COUNTERS.reports_dropped

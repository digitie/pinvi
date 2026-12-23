import { activeOpsMenuId, opsMenuGroups } from '@kor-travel/ui/ops';
import {
  Activity,
  Bell,
  CalendarClock,
  ChartNoAxesCombined,
  LayoutDashboard,
  ScrollText,
  Network,
  Workflow,
} from 'lucide-react';

export const OPS_ROUTES = {
  overview: '/admin/ops',
  dagster: '/admin/ops/dagster',
  schedules: '/admin/ops/schedules',
  failures: '/admin/ops/failures',
  resources: '/admin/ops/resources',
  calls: '/admin/api-calls',
  logs: '/admin/debug/logs',
} as const;

export const COLLECTIONS_ROUTE = '/admin/ops/collections';

export const OPS_GROUPS = opsMenuGroups({
  capabilities: ['overview', 'dagster', 'failures', 'resources', 'logs', 'calls'],
  routes: OPS_ROUTES,
  collections: COLLECTIONS_ROUTE,
  icons: {
    overview: <LayoutDashboard className="size-4" aria-hidden="true" />,
    dagster: <Network className="size-4" aria-hidden="true" />,
    schedules: <CalendarClock className="size-4" aria-hidden="true" />,
    failures: <Bell className="size-4" aria-hidden="true" />,
    resources: <ChartNoAxesCombined className="size-4" aria-hidden="true" />,
    calls: <Activity className="size-4" aria-hidden="true" />,
    logs: <ScrollText className="size-4" aria-hidden="true" />,
  },
  // 앱 전용 링크 그룹(id `ops-extensions`) 이름(AC-2, ui 1.6.1). 도메인 그룹 `지도 데이터`와 겹치지 않게 한다.
  extensionsLabel: '수집 도구',
  extensions: [
    {
      id: 'etl',
      href: '/admin/etl',
      label: 'ETL',
      icon: <Workflow className="size-4" aria-hidden="true" />,
    },
  ],
});

export function opsItem(pathname: string) {
  const id = activeOpsMenuId(OPS_GROUPS, pathname, {
    logs: ['/admin/debug/request'],
    dagster: ['/admin/etl/runs'],
  });
  for (const group of OPS_GROUPS) {
    const item = group.items.find((entry) => entry.id === id);
    if (item) return { id: item.id, area: group.label, title: item.label, href: item.href };
  }
}

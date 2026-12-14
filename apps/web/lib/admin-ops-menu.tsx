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

// 서버 ops_user·ETL과 같은 역할만 공용 운영 메뉴를 조회한다.
export function canReadOps(roles: readonly string[]) {
  return roles.some((role) => role === 'admin' || role === 'operator');
}

export const OPS_GROUPS = opsMenuGroups({
  capabilities: ['overview', 'dagster', 'failures', 'resources', 'logs', 'calls'],
  routes: OPS_ROUTES,
  icons: {
    overview: <LayoutDashboard className="size-4" aria-hidden="true" />,
    dagster: <Network className="size-4" aria-hidden="true" />,
    schedules: <CalendarClock className="size-4" aria-hidden="true" />,
    failures: <Bell className="size-4" aria-hidden="true" />,
    resources: <ChartNoAxesCombined className="size-4" aria-hidden="true" />,
    calls: <Activity className="size-4" aria-hidden="true" />,
    logs: <ScrollText className="size-4" aria-hidden="true" />,
  },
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

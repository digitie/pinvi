import { activeOpsMenuId, opsMenuGroups } from '@kor-travel/ui/ops';
import {
  Bell,
  CalendarClock,
  ChartNoAxesCombined,
  LayoutDashboard,
  ListTree,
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
    dagster: <Workflow className="size-4" aria-hidden="true" />,
    schedules: <CalendarClock className="size-4" aria-hidden="true" />,
    failures: <Bell className="size-4" aria-hidden="true" />,
    resources: <ChartNoAxesCombined className="size-4" aria-hidden="true" />,
    calls: <Network className="size-4" aria-hidden="true" />,
    logs: <ListTree className="size-4" aria-hidden="true" />,
  },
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

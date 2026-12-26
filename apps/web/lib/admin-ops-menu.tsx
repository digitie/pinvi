import { activeOpsMenuId, opsMenuGroups } from '@kor-travel/ui/ops';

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

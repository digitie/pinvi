import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ADMIN_SORTS, adminApi, type AdminSortList } from '@pinvi/api-client';
import { describe, expect, it, vi } from 'vitest';

type Client = Parameters<typeof adminApi>[0];

const openapi = JSON.parse(readFileSync(join(__dirname, '../../api/openapi.json'), 'utf8')) as {
  paths: Record<string, { get: { parameters: { name: string; schema: unknown }[] } }>;
};

const PARAMETERS: Record<AdminSortList, [path: string, name: string]> = {
  users: ['/admin/users', 'sort'],
  trips: ['/admin/trips', 'sort'],
  pois: ['/admin/pois', 'sort'],
  files: ['/admin/files', 'sort'],
  featureRequests: ['/admin/feature-requests', 'sort'],
  featureReferenceReconciliations: ['/admin/feature-reference-reconciliations', 'sort'],
  noticePlans: ['/admin/notice-plans', 'sort'],
  emails: ['/admin/emails', 'sort'],
  audit: ['/admin/audit', 'sort'],
  locationAudit: ['/admin/audit/location', 'sort'],
  mcpTokens: ['/admin/mcp-tokens', 'sort'],
  dsrRequests: ['/admin/dsr', 'sort'],
  securityIncidents: ['/admin/incidents', 'sort'],
  contentReports: ['/admin/moderation/reports', 'sort'],
  retentionRuns: ['/admin/retention/runs', 'sort'],
  rateLimitBuckets: ['/admin/abuse', 'bucket_sort'],
  rateLimitSuspicious: ['/admin/abuse', 'suspicious_sort'],
  rateLimitOverrides: ['/admin/abuse', 'override_sort'],
  dedupReviews: ['/admin/dedup-review', 'sort'],
  integrityIssues: ['/admin/integrity/issues', 'sort'],
  consistencyReports: ['/admin/integrity/reports', 'sort'],
  providerImportJobs: ['/admin/provider-sync/import-jobs', 'sort'],
};

describe('관리 목록 정렬', () => {
  it.each(Object.keys(ADMIN_SORTS) as AdminSortList[])(
    '%s의 정렬 이름은 서버 명세와 같다',
    (list) => {
      const [path, name] = PARAMETERS[list];
      const parameter = openapi.paths[path]?.get.parameters.find((item) => item.name === name);
      const schema = parameter?.schema as { anyOf: { enum?: string[] }[] };
      expect(schema.anyOf.find((item) => item.enum)?.enum).toEqual([...ADMIN_SORTS[list]]);
    },
  );

  it('고른 정렬을 질의에 싣고, 고르지 않으면 싣지 않는다', async () => {
    const request = vi.fn().mockResolvedValue([]);
    const api = adminApi({ request } as unknown as Client);
    await api.listUsers({ page: 2, sort: 'email', order: 'desc' });
    await api.listAudit(100, { sort: 'action', order: 'asc' });
    await api.listAudit(100);
    await api.getRateLimitAbuseSummary({
      buckets: { sort: 'remaining', order: 'asc' },
      overrides: { sort: 'status', order: 'desc' },
    });
    expect(request.mock.calls.map(([path]) => path as string)).toEqual([
      '/admin/users?page=2&sort=email&order=desc',
      '/admin/audit?limit=100&sort=action&order=asc',
      '/admin/audit?limit=100',
      '/admin/abuse?bucket_sort=remaining&bucket_order=asc&override_sort=status&override_order=desc',
    ]);
  });
});

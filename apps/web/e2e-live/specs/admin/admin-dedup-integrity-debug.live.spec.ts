// ADM-022..027 — dedup review, integrity, debug logs, API call logs: READ-ONLY on prod.
// Verdict / issue-action submits are never clicked (Map merge and issue resolve are not reversible).
// Selectors: admin/dedup-review/page.tsx, admin/integrity/page.tsx, admin/debug/logs/page.tsx, admin/api-calls/page.tsx
import { expect, test } from '@playwright/test';
import { appAlerts, loginAsAdmin, shot, isMobileProject } from '../../helpers/live';
import { adminSelect, waitForGet } from '../../helpers/admin';

test.describe('ADM dedup / integrity / debug (read-only)', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(isMobileProject(), 'desktop only');
    await loginAsAdmin(page);
  });

  test('ADM-022 + ADM-023 dedup review list, detail panel, filter forwarding', async ({ page }) => {
    const list = waitForGet(page, /\/admin\/dedup-review/);
    await page.goto('/admin/dedup-review');
    // #651 (fixed by #660): the list is read through Map's ops dedup-review endpoint and answers 200.
    expect((await list).status(), 'GET /admin/dedup-review').toBe(200);
    await expect(page.getByRole('heading', { name: '중복 검토' })).toBeVisible();
    const rows = page.locator('[data-testid^="admin-dedup-row-"]');
    if (await rows.count()) {
      await rows.first().click();
      const detail = page.getByTestId('admin-dedup-detail');
      await expect(detail).toBeVisible();
      await expect(detail.locator('[data-testid^="admin-dedup-master-"]')).toHaveCount(2);
      await expect(detail).toContainText(/\d+(\.\d+)?/);
      // Verdict is never submitted on prod.
      await expect(page.getByTestId('admin-dedup-mutation-notice')).toHaveCount(0);
    } else {
      test.info().annotations.push({ type: 'data', description: 'dedup queue empty on prod' });
    }
    await shot(page, 'ADM-022', 'dedup');

    // ADM-023
    await page.getByTestId('admin-dedup-search').fill('seoul');
    await page.getByTestId('admin-dedup-min-score').fill('85');
    // Forwarding is a request-side contract (typing min_score already refetches without q, and the list
    // may answer 4xx — see catalog notes): wait for the submitted request that carries both params.
    const isDedupGet = (r: { method(): string; url(): string }, re: RegExp) =>
      r.method() === 'GET' && re.test(r.url());
    const filtered = page.waitForRequest(
      (r) => isDedupGet(r, /\/admin\/dedup-review\?(?=.*q=seoul)(?=.*min_score=85)/),
      { timeout: 30_000 },
    );
    await page.getByTestId('admin-dedup-submit').click();
    const url = new URL((await filtered).url());
    expect(url.searchParams.get('q')).toBe('seoul');
    expect(url.searchParams.get('min_score')).toBe('85');
    const statusReq = page.waitForRequest(
      (r) => isDedupGet(r, /\/admin\/dedup-review\?.*status=accepted/),
      { timeout: 30_000 },
    );
    await adminSelect(page, 'admin-dedup-status').selectOption('accepted');
    expect(new URL((await statusReq).url()).searchParams.getAll('status')).toContain('accepted');
    await expect(page.getByTestId('admin-dedup-mutation-notice')).toHaveCount(0);
  });

  test('ADM-024 + ADM-025 integrity issues/reports, pinvi_app read-only rows, filter forwarding', async ({
    page,
  }) => {
    const issues = waitForGet(page, /\/admin\/integrity\/issues/);
    const reports = waitForGet(page, /\/admin\/integrity\/reports/);
    await page.goto('/admin/integrity');
    await issues;
    await reports;
    await expect(page.getByRole('heading', { name: '정합성' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '문제 목록', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: '보고서', exact: true })).toBeVisible();

    const appIssues = waitForGet(page, /\/admin\/integrity\/issues\?.*source=pinvi_app/);
    await adminSelect(page, 'admin-integrity-source').selectOption('pinvi_app');
    await appIssues;
    const appRows = page.locator('[data-testid^="admin-integrity-issue-row-"]');
    const n = await appRows.count();
    for (let i = 0; i < Math.min(n, 10); i += 1) {
      await expect(appRows.nth(i)).toContainText('read-only');
      await expect(appRows.nth(i).locator('[data-testid^="admin-integrity-action-"]')).toHaveCount(
        0,
      );
    }
    test.info().annotations.push({ type: 'data', description: `pinvi_app issues: ${n}` });
    await shot(page, 'ADM-024', 'integrity');

    // ADM-025
    await adminSelect(page, 'admin-integrity-source').selectOption('all');
    const statusRes = waitForGet(page, /\/admin\/integrity\/issues\?.*status=acknowledged/);
    await adminSelect(page, 'admin-integrity-status').selectOption('acknowledged');
    await statusRes;
    const sevRes = waitForGet(page, /\/admin\/integrity\/issues\?.*severity=critical/);
    await adminSelect(page, 'admin-integrity-severity').selectOption('critical');
    const sev = new URL((await sevRes).url());
    expect(sev.searchParams.get('status')).toBe('acknowledged');
    expect(sev.searchParams.get('severity')).toBe('critical');
    const providers = adminSelect(page, 'admin-integrity-provider');
    await expect(providers.locator('option').nth(1)).toBeAttached();
    const provRes = waitForGet(page, /\/admin\/integrity\/issues\?.*provider=/);
    await providers.selectOption({ index: 1 });
    await provRes;
    const repRes = waitForGet(page, /\/admin\/integrity\/reports\?.*severity_max=ERROR/);
    await adminSelect(page, 'admin-integrity-report-severity').selectOption('ERROR');
    await repRes;
    await expect(page.getByTestId('admin-integrity-action-dialog')).toHaveCount(0);
  });

  test('ADM-026 디버그 로그 필터, 요청 타임라인과 가림', async ({ page }) => {
    const system = waitForGet(page, /\/admin\/ops\/logs\?/);
    await page.goto('/admin/debug/logs');
    const requestId = (await system).headers()['x-request-id'];
    await expect(page.getByRole('heading', { level: 1, name: '로그·요청 타임라인' })).toBeVisible();
    await expect(page.getByLabel('로그 검색', { exact: true })).toBeVisible();
    await page.getByRole('tab', { name: '실시간 로그' }).click();

    const filtered = waitForGet(page, /\/admin\/ops\/logs\?(?=.*min_level=ERROR)(?=.*q=timeout)/);
    await page.getByLabel('검색', { exact: true }).fill('timeout');
    expect((await filtered).ok()).toBe(true);

    const inbound = waitForGet(
      page,
      /\/admin\/ops\/map\/calls\/inbound\?(?=.*method=GET)(?=.*min_status=500)/,
    );
    await page.getByRole('tab', { name: 'Map', exact: true }).click();
    await page.getByLabel('메서드', { exact: true }).fill('GET');
    expect((await inbound).ok()).toBe(true);

    if (requestId && /^[0-9a-f-]{36}$/i.test(requestId)) {
      await page.getByLabel('요청 ID').fill(requestId);
      await page.getByRole('button', { name: '타임라인 보기' }).click();
      await expect(page.getByRole('heading', { name: '요청 타임라인' })).toBeVisible();
      await expect(page.locator('[data-slot=ops-timeline-request-id]')).toContainText(requestId);
    }
    const text = (await page.locator('main').textContent()) ?? '';
    expect(text).not.toMatch(/service_key=|token=[A-Za-z0-9]{8,}|password/i);
    await shot(page, 'ADM-026', 'debug-logs');
  });

  test('ADM-027 API call log page filters by provider', async ({ page }) => {
    await page.goto('/admin/api-calls');
    await expect(page.getByRole('heading', { name: 'API 호출' })).toBeVisible();
    await page.getByTestId('admin-api-calls-provider').fill('kor_travel_map');
    const res = waitForGet(
      page,
      /\/admin\/ops\/calls\/outbound\/list\?(?=.*target=kor_travel_map)/,
    );
    await page.getByTestId('admin-api-calls-submit').click();
    await res;
    // `admin-api-calls-error` is the "Error" filter input, not an error panel.
    await expect(appAlerts(page)).toHaveCount(0);
  });
});

/**
 * NTF — admin read-only surfaces for notifications.
 * Cases: NTF-022 (이메일 발송), NTF-023 (운영 개요 Telegram outbox 카드), NTF-024 (API 호출 로그 토큰 마스킹).
 *
 * UI: apps/web/app/(admin)/admin/emails/page.tsx, admin/ops/page.tsx, admin/api-calls/page.tsx
 */
import { expect, test } from '@playwright/test';
import { appAlerts, loginAsAdmin, shot } from '../../helpers/live';
import { adminTelegramCalls, isMobileProject } from '../../helpers/notify';

test.describe('NTF admin — 알림 운영 화면 (read-only)', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(isMobileProject(info), 'admin surfaces are desktop-only in this area');
    await loginAsAdmin(page);
  });

  test('NTF-022 /admin/emails 이메일 발송 smoke: 제목·deliverability 카드·상태 필터', async ({
    page,
  }) => {
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/admin/emails/deliverability')),
      page.goto('/admin/emails'),
    ]);
    expect(res.ok()).toBeTruthy();
    await expect(page.getByRole('heading', { name: '이메일 발송' })).toBeVisible();
    await expect(page.getByTestId('admin-email-deliverability')).toBeVisible();
    await expect(page.getByTestId('admin-email-deliverability-status')).not.toHaveText('');
    await expect(page.getByTestId('admin-emails-status-filter')).toBeVisible();
    await expect(page.getByTestId('admin-emails-refresh')).toBeEnabled();
    await expect(appAlerts(page)).toHaveCount(0);
    // Recipient addresses (to_email, font-mono cells) are real users' data — masked.
    await shot(page, 'NTF-022', 'emails', { mask: [page.locator('main .font-mono')] });
  });

  test('NTF-023 /admin/ops Telegram outbox 패널: due/backoff/stuck/retry exhausted 숫자 + 임계값', async ({
    page,
  }) => {
    // 운영 요약 카드는 공용 `{ops}/panels` + `OpsStatusPanels`(ops-console-parity §2.5)다.
    const [res] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === '/admin/ops/panels'),
      page.goto('/admin/ops'),
    ]);
    expect(res.ok()).toBeTruthy();
    const body = (await res.json()) as {
      data: {
        items: {
          key: string;
          state: string;
          metrics: { key: string; value: number | null }[];
          notes: string[];
          details: { category_stats?: { category: string }[] } | null;
        }[];
      };
    };
    const tg = body.data.items.find((item) => item.key === 'telegram_outbox');
    expect(tg, 'telegram_outbox panel must be present').toBeTruthy();
    expect(tg!.state, 'telegram_outbox panel must be computed').not.toBe('unknown');
    // 최대 시도 5회(telegram_outbox.MAX_TELEGRAM_ATTEMPTS)는 메모 줄에 싣는다.
    expect(tg!.notes.join(' ')).toContain('최대 5회');
    const card = page.locator('[data-slot=ops-status-panel][data-key=telegram_outbox]');
    await expect(card).toBeVisible();
    await expect(card).toContainText('Telegram outbox');
    for (const k of ['due', 'backoff', 'stuck', 'retry exhausted', 'sent', 'skipped', 'failed']) {
      await expect(card).toContainText(k);
    }
    const stuck = tg!.metrics.find((metric) => metric.key === 'stuck_pending')?.value;
    await expect(
      card.locator('[data-slot=ops-status-panel-metric][data-key=stuck_pending]'),
    ).toHaveText(String(stuck));
    // Operational signal, not a hard gate: stuck pending should be 0 in a healthy prod.
    test.info().annotations.push({
      type: 'telegram_outbox.stuck_pending',
      description: String(stuck),
    });
    await shot(page, 'NTF-023', 'etl-telegram-outbox');
  });

  test('NTF-024 /admin/api-calls provider=telegram: 봇 토큰이 항상 /bot<id>:***/ 로 마스킹', async ({
    page,
  }) => {
    const rows = await adminTelegramCalls(page);
    // Rows exist once anyone registered/verified a target or a notification was sent.
    test.skip(
      rows.length === 0,
      'api_call_log에 provider=telegram 행이 아직 없음 — NTF-004 이후 재실행',
    );
    for (const r of rows) {
      expect(r.provider).toBe('telegram');
      expect(r.endpoint).toMatch(
        /^https:\/\/api\.telegram\.org\/bot\d+:\*\*\*\/(getChat|sendMessage)/,
      );
      expect(r.endpoint).not.toMatch(/\/bot\d+:[A-Za-z0-9_-]{20,}/);
    }
    // Rendered table shows the masked endpoint too.
    await expect(page.getByText(/\/bot\d+:\*\*\*\/(getChat|sendMessage)/).first()).toBeVisible();
    await expect(appAlerts(page)).toHaveCount(0);
    await shot(page, 'NTF-024', 'api-calls-telegram');
  });
});

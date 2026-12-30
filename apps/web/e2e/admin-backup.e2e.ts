import { PINVI_BACKUP_STATE_LABELS } from '../lib/admin/backupStateLabels';
import { expect, test, type Page } from './fixtures';
import { mockAdminSession } from './admin-session';

const restoreUiEnabled = process.env.NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED === '1';

async function mockAdminAuth(page: Page) {
  await mockAdminSession(page, { roles: ['admin'] });
}

type MockRecord = {
  backup_id: string;
  filename: string;
  sha256: string | null;
  state: 'available' | 'verified' | 'unreadable';
  size_bytes: number;
  created_at: string;
};

function record(item: MockRecord) {
  return {
    role: 'pinvi_app',
    backup_id: item.backup_id,
    state: item.state,
    reason: null,
    pinned: false,
    created_at: item.created_at,
    database: null,
    size_bytes: item.size_bytes,
    sha256: item.sha256,
    schema_revision: null,
    server_version: null,
    source_instance: null,
    retention: 'default',
    labels: { schema: 'app', filename: item.filename, layout: 'pinvi-flat-v1' },
  };
}

const verifiedRecord = record({
  backup_id: 'pinvi-app-20260606-003000',
  filename: 'pinvi-app-20260606-003000.dump',
  sha256: 'b'.repeat(64),
  state: 'verified',
  size_bytes: 2097152,
  created_at: '2026-06-05T15:30:00Z',
});

const runId = '20260606003000_abcdef12';

function restorePlan(overrides: Record<string, unknown> = {}) {
  return {
    run_id: runId,
    backup_id: 'pinvi-app-20260606-003000',
    database: 'app schema',
    staging: `app_restore_${runId}`,
    previous: `app_previous_${runId}`,
    confirm_phrase: 'RESTORE app FROM pinvi-app-20260606-003000',
    plan_digest: 'd'.repeat(64),
    findings: [],
    steps: ['preflight', 'restoring', 'validating', 'draining', 'switching'],
    notes: ['같은 DB 안에서 스키마 이름을 교체합니다.'],
    can_run: true,
    current_oid: null,
    dump_sha256: 'b'.repeat(64),
    ...overrides,
  };
}

async function mockRecords(page: Page, records: unknown[]) {
  await page.route(/.*\/admin\/backup\/records(\?.*)?$/, async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: records }),
    });
  });
}

async function mockPlan(page: Page, plan: Record<string, unknown> = restorePlan()) {
  let calls = 0;
  await page.route(/.*\/admin\/backup\/restore-hotswap\/plan(\?.*)?$/, async (route) => {
    calls += 1;
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: plan }) });
  });
  return () => calls;
}

const dialog = (page: Page) => page.locator('[data-slot="restore-swap-dialog"]');
const executeButton = (page: Page) => page.getByRole('button', { name: '복원 교체 실행' });

test('Admin backup page가 공용 이력 표, 필터, 수동 trigger, restore 상태를 렌더링한다', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));

  await mockAdminAuth(page);

  // 서버는 최신순으로 준다. 표는 받은 차례를 바꾸지 않는다.
  const records = [
    record({
      backup_id: 'pinvi-app-20260606-003000',
      filename: 'pinvi-app-20260606-003000.dump',
      sha256: 'b'.repeat(64),
      state: 'available',
      size_bytes: 2097152,
      created_at: '2026-06-05T15:30:00Z',
    }),
    record({
      backup_id: 'pinvi-app-20260606-001500',
      filename: 'pinvi-app-20260606-001500.dump',
      sha256: 'a'.repeat(64),
      state: 'verified',
      size_bytes: 1048576,
      created_at: '2026-06-05T15:15:00Z',
    }),
  ];
  await page.route(/.*\/admin\/backup\/records(\?.*)?$/, async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: records }),
    });
  });

  await page.route(/.*\/admin\/backup\/snapshot$/, async (route) => {
    // 이력 표는 생성 응답을 낙관적으로 넣지 않고 공용 형식 이력을 다시 읽는다.
    records.unshift(
      record({
        backup_id: 'pinvi-app-20260606-004500',
        filename: 'pinvi-app-20260606-004500.dump',
        sha256: 'c'.repeat(64),
        state: 'verified',
        size_bytes: 3145728,
        created_at: '2026-06-05T15:45:00Z',
      }),
    );
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          snapshot_id: 'pinvi-app-20260606-004500',
          filename: 'pinvi-app-20260606-004500.dump',
          path: 'backup://pinvi-app-20260606-004500.dump',
          size_bytes: 3145728,
          checksum_sha256: 'c'.repeat(64),
          status: 'verified',
          created_at: '2026-06-06T00:45:00+09:00',
        },
      }),
    });
  });

  await page.goto('/admin/backup');

  await expect(page.getByRole('heading', { name: '백업', level: 1 })).toBeVisible();
  await expect(page.locator('[data-slot="backup-history"]')).toBeVisible();
  await expect(page.getByTestId('admin-backup-filename')).toHaveCount(2);
  await expect(page.getByTestId('admin-backup-visible-count')).toContainText('2 / 2');
  // 행 식별자는 파일 이름이다. 백업 크기는 이진 단위에 소수 한 자리를 쓴다.
  const verifiedRow = page.getByTestId('admin-backup-row-pinvi-app-20260606-001500.dump');
  // 상태 표시는 PinVi 표(`lib/admin/backupStateLabels`, 소유자 결정 2026-12-18: 데이터는 영어 엔진 값, 화면은 한국어).
  // common 기본 문구가 바뀌어도 이 표가 정본이다.
  await expect(verifiedRow).toContainText(PINVI_BACKUP_STATE_LABELS.verified.label);
  // 표가 PinVi 표를 실제로 쓰는지(common 기본과 문구가 같아 위 비교만으로는 구별되지 않는다)는 단위 시험
  // `adminBackupStateLabels.test.ts`가 본다. 여기서는 소유자 결정 문구를 글자로도 고정한다.
  await expect(verifiedRow).toContainText('검증됨');
  await expect(page.getByTestId('admin-backup-row-pinvi-app-20260606-003000.dump')).toContainText(
    PINVI_BACKUP_STATE_LABELS.available.label,
  );
  await expect(verifiedRow).toContainText('1.0 MiB');
  await expect(page.getByTestId('admin-table-scroll')).toBeVisible();
  // 최근 50건만 받으므로 받은 최신순 그대로 보이고, 그 안에서만 바꾸는 정렬 단추는 없다.
  await expect(page.getByTestId('admin-backup-filename').first()).toContainText(
    'pinvi-app-20260606-003000.dump',
  );
  await expect(page.getByText('최근 50건을 최신순으로 보여 줍니다.')).toBeVisible();
  await expect(page.getByTestId('admin-table-scroll').locator('th button')).toHaveCount(0);

  await page.getByTestId('admin-backup-search').fill('001500');
  await expect(page.getByTestId('admin-backup-filename')).toHaveCount(1);
  await expect(page.getByTestId('admin-backup-visible-count')).toContainText('1 / 2');
  await expect(page.getByTestId('admin-backup-filename')).toContainText(
    'pinvi-app-20260606-001500.dump',
  );

  await page.getByTestId('admin-backup-search').fill('');
  // 필터 option: value는 엔진 값, 글자는 표와 같은 PinVi 표기.
  await expect(
    page.getByTestId('admin-backup-status-filter').locator('option[value="available"]'),
  ).toHaveText(PINVI_BACKUP_STATE_LABELS.available.label);
  await page.getByTestId('admin-backup-status-filter').selectOption('available');
  await expect(page.getByTestId('admin-backup-filename')).toContainText(
    'pinvi-app-20260606-003000.dump',
  );
  await expect(page.getByTestId('admin-backup-visible-count')).toContainText('1 / 2');
  await expect(page.getByTestId('admin-backup-row-pinvi-app-20260606-003000.dump')).toContainText(
    '2.0 MiB',
  );
  await page.getByTestId('admin-backup-status-filter').selectOption('all');

  await page.getByTestId('admin-backup-create').click();
  await expect(page.getByText('수동 백업을 만들었습니다.')).toBeVisible();
  await expect(page.getByTestId('admin-backup-row-pinvi-app-20260606-004500.dump')).toContainText(
    '3.0 MiB',
  );
  await expect(verifiedRow).toContainText('1.0 MiB');
  await expect(page.getByTestId('admin-backup-filename').first()).toContainText(
    'pinvi-app-20260606-004500.dump',
  );

  if (restoreUiEnabled) {
    await expect(page.getByTestId('admin-backup-restore').first()).toBeEnabled();
  } else {
    await expect(page.getByTestId('admin-backup-restore').first()).toBeDisabled();
  }
  expect(requests.some((url) => url.includes('/admin/backup/restore-hotswap'))).toBe(false);
  expect(requests.some((url) => url.includes('/features/'))).toBe(false);
  expect(requests.some((url) => url.includes('12701'))).toBe(false);
});

test('Admin backup 복원 대화의 실행 단추는 기본·가리킴·누름 상태에서 글자 대비가 4.5 이상이다', async ({
  page,
}) => {
  test.skip(!restoreUiEnabled, '복원 UI가 활성화된 빌드에서만 검사합니다.');
  await mockAdminAuth(page);
  await mockRecords(page, [verifiedRecord]);
  await mockPlan(page);
  await page.goto('/admin/backup');
  await page.getByTestId('admin-backup-restore').first().click();
  await dialog(page).getByLabel(/사유/).fill('복원 훈련을 위한 대비 검사');
  await dialog(page).getByLabel('확인 문구').fill(restorePlan().confirm_phrase);

  const button = executeButton(page);
  await expect(button).toBeEnabled();
  const checkContrast = async (state: string) => {
    const ratio = await button.evaluate(async (el) => {
      const footer = el.closest('[data-slot="dialog-footer"]');
      const dialog = el.closest('[data-slot="restore-swap-dialog"]');
      if (!footer || !dialog) throw new Error('복원 대화 하단을 찾지 못했습니다.');
      await Promise.all(el.getAnimations().map((animation) => animation.finished));
      const ctx = document.createElement('canvas').getContext('2d');
      if (!ctx) throw new Error('색상 합성에 필요한 캔버스를 열지 못했습니다.');
      const luminance = () => {
        const data = ctx.getImageData(0, 0, 1, 1).data;
        if (data[3] !== 255) throw new Error('배경이 완전히 합성되지 않았습니다.');
        const linear = (value: number) => {
          const c = value / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * linear(data[0]!) + 0.7152 * linear(data[1]!) + 0.0722 * linear(data[2]!);
      };
      // 단추의 반투명 배경을 포털 안의 실제 대화 창과 하단 배경 위에 차례로 합성한다.
      for (const layer of [dialog, footer, el]) {
        ctx.fillStyle = getComputedStyle(layer).backgroundColor;
        ctx.fillRect(0, 0, 1, 1);
      }
      const bg = luminance();
      ctx.fillStyle = getComputedStyle(el).color;
      ctx.fillRect(0, 0, 1, 1);
      const text = luminance();
      return (Math.max(text, bg) + 0.05) / (Math.min(text, bg) + 0.05);
    });
    expect(ratio, `복원 교체 실행 단추 ${state} 글자 대비`).toBeGreaterThanOrEqual(4.5);
  };

  await checkContrast('기본');
  await button.hover();
  await checkContrast('가리킴');
  await page.mouse.down();
  try {
    await checkContrast('누름');
  } finally {
    // 실행 요청이 발생하지 않도록 단추 밖에서 놓는다.
    await page.mouse.move(0, 0);
    await page.mouse.up();
  }
});

test('Admin backup 공용 복원 대화가 서버 계획·정확 문구·진행 잠금·POST body를 검증한다', async ({
  page,
}) => {
  test.skip(
    !restoreUiEnabled,
    'NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED=1 빌드에서만 restore dialog를 검증합니다.',
  );

  await mockAdminAuth(page);
  await mockRecords(page, [verifiedRecord]);
  await mockPlan(page);

  let restoreBody: Record<string, unknown> | null = null;
  await page.route(/.*\/admin\/backup\/restore-hotswap$/, async (route) => {
    restoreBody = route.request().postDataJSON() as Record<string, unknown>;
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          restore_id: runId,
          snapshot_id: 'pinvi-app-20260606-003000',
          snapshot_path: 'backup://pinvi-app-20260606-003000.dump',
          restore_schema: `app_restore_${runId}`,
          previous_schema: `app_previous_${runId}`,
          status: 'succeeded',
          phases: [
            { name: 'preparing', status: 'success', message: 'snapshot verified' },
            { name: 'restoring', status: 'success', message: 'restored' },
            { name: 'validating', status: 'success', message: 'validated' },
            { name: 'draining', status: 'success', message: 'drained' },
            { name: 'switching', status: 'success', message: 'schema-swap completed' },
          ],
          started_at: '2026-06-06T00:31:00+09:00',
          completed_at: '2026-06-06T00:32:00+09:00',
        },
      }),
    });
  });

  await page.goto('/admin/backup');
  await expect(page.getByRole('heading', { name: '백업', level: 1 })).toBeVisible();
  await page.getByTestId('admin-backup-restore').first().click();

  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toHaveAttribute('data-step', 'confirm');
  await expect(page.locator('[data-slot="restore-confirm-phrase"]')).toHaveText(
    'RESTORE app FROM pinvi-app-20260606-003000',
  );
  await expect(executeButton(page)).toBeDisabled();

  // 실행 전에는 Escape·바깥 클릭으로 닫힌다.
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await page.getByTestId('admin-backup-restore').first().click();
  await expect(dialog(page)).toBeVisible();
  const overlay = page.locator('[data-slot="dialog-overlay"][data-state="open"]');
  await expect(overlay).toHaveCount(1);
  await overlay.click({ position: { x: 2, y: 2 } });
  await expect(dialog(page)).toHaveCount(0);

  await page.getByTestId('admin-backup-restore').first().click();
  await expect(dialog(page)).toHaveAttribute('data-step', 'confirm');
  await dialog(page).getByLabel(/사유/).fill('스테이징 schema-swap 훈련');
  await dialog(page).getByLabel('확인 문구').fill('pinvi-app-20260606-003000.dump');
  await expect(dialog(page).getByText('문구가 일치하지 않습니다.')).toBeVisible();
  await expect(executeButton(page)).toBeDisabled();

  await dialog(page).getByLabel('확인 문구').fill('RESTORE app FROM pinvi-app-20260606-003000');
  await expect(executeButton(page)).toBeEnabled();
  const restoreResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith('/admin/backup/restore-hotswap') &&
      response.request().method() === 'POST',
  );
  await executeButton(page).click();
  // 실행 중에는 닫기가 잠기고 Escape로도 닫히지 않는다.
  await expect(dialog(page).getByRole('button', { name: '닫기' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeVisible();

  expect((await restoreResponse).status()).toBe(200);
  await expect(dialog(page)).toHaveAttribute('data-step', 'running');
  await expect(page.locator('[data-slot="restore-phases"]')).toHaveAttribute('data-state', 'done');
  await expect(page.locator('[data-slot="restore-result"]')).toHaveAttribute('data-state', 'done');
  await expect(page.getByText(`복원 요청을 마쳤습니다. 복원 번호: ${runId}`)).toBeVisible();
  // 끝난 실행은 다시 제출할 수 없다(실행 버튼이 없다).
  await expect(executeButton(page)).toHaveCount(0);
  expect(restoreBody).toEqual({
    snapshot_id: 'pinvi-app-20260606-003000',
    access_reason: '스테이징 schema-swap 훈련',
    confirm_schema_swap: true,
    run_id: runId,
    plan_digest: 'd'.repeat(64),
    confirm: 'RESTORE app FROM pinvi-app-20260606-003000',
  });
});

test('Admin backup 복원 대화가 restore POST 5xx를 실패로 표시하고 계획 재조회 뒤 재시도를 허용한다', async ({
  page,
}) => {
  test.skip(
    !restoreUiEnabled,
    'NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED=1 빌드에서만 restore dialog를 검증합니다.',
  );

  await mockAdminAuth(page);
  await mockRecords(page, [verifiedRecord]);
  const planCalls = await mockPlan(page);

  let restoreCalls = 0;
  await page.route(/.*\/admin\/backup\/restore-hotswap$/, async (route) => {
    restoreCalls += 1;
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({
        detail: { code: 'RESTORE_FAILED', message: 'schema-swap 복구에 실패했습니다.' },
      }),
    });
  });

  await page.goto('/admin/backup');
  await expect(page.getByRole('heading', { name: '백업', level: 1 })).toBeVisible();
  await page.getByTestId('admin-backup-restore').first().click();
  await expect(dialog(page)).toHaveAttribute('data-step', 'confirm');
  await dialog(page).getByLabel(/사유/).fill('스테이징 schema-swap 훈련');
  await dialog(page).getByLabel('확인 문구').fill('RESTORE app FROM pinvi-app-20260606-003000');
  await executeButton(page).click();

  await expect(page.locator('[data-slot="restore-result"]')).toHaveAttribute(
    'data-state',
    'failed',
  );
  await expect(dialog(page).getByText('RESTORE_FAILED')).toBeVisible();
  await expect(page.getByText(/핫스왑 restore 요청이 완료됐습니다/)).toHaveCount(0);

  // 끝난 실행은 닫을 수 있고, 다시 열면 계획을 새로 조회해 재시도할 수 있다. 잠김이 풀리면 머리글 X(닫기)도
  // 다시 보이므로 하단 동작 줄의 닫기를 누른다.
  await dialog(page)
    .locator('[data-slot="dialog-footer"]')
    .getByRole('button', { name: '닫기' })
    .click();
  await expect(dialog(page)).toHaveCount(0);
  await page.getByTestId('admin-backup-restore').first().click();
  await expect(dialog(page)).toHaveAttribute('data-step', 'confirm');
  expect(planCalls()).toBe(2);
  await dialog(page).getByLabel(/사유/).fill('스테이징 schema-swap 재시도');
  await dialog(page).getByLabel('확인 문구').fill('RESTORE app FROM pinvi-app-20260606-003000');
  const retryResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith('/admin/backup/restore-hotswap') &&
      response.request().method() === 'POST',
  );
  await executeButton(page).click();
  await retryResponse;
  expect(restoreCalls).toBe(2);
});

test('Admin backup 복원 대화가 서버 차단 finding이면 실행 입력을 보이지 않는다', async ({
  page,
}) => {
  test.skip(
    !restoreUiEnabled,
    'NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED=1 빌드에서만 restore dialog를 검증합니다.',
  );

  await mockAdminAuth(page);
  await mockRecords(page, [verifiedRecord]);
  await mockPlan(
    page,
    restorePlan({
      can_run: false,
      dump_sha256: null,
      findings: [
        {
          code: 'API_RESTORE_FORBIDDEN',
          blocking: true,
          message:
            'staging/production schema-swap은 root-owned one-shot restore runner로만 실행합니다.',
        },
      ],
    }),
  );
  const restoreRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/admin/backup/restore-hotswap'))
      restoreRequests.push(request.url());
  });

  await page.goto('/admin/backup');
  await page.getByTestId('admin-backup-restore').first().click();
  await expect(dialog(page)).toHaveAttribute('data-step', 'confirm');
  await expect(page.locator('[data-slot="restore-plan"]')).toHaveAttribute('data-can-run', 'false');
  await expect(page.locator('[data-slot="restore-plan-blocking"]')).toContainText(
    'API_RESTORE_FORBIDDEN',
  );
  await expect(dialog(page).getByLabel('확인 문구')).toHaveCount(0);
  await expect(executeButton(page)).toBeDisabled();
  expect(restoreRequests).toEqual([]);
});

test('Admin backup page가 empty와 error 상태를 렌더링한다', async ({ page }) => {
  await mockAdminAuth(page);
  let shouldError = false;
  await page.route(/.*\/admin\/backup\/records(\?.*)?$/, async (route) => {
    if (shouldError) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          detail: { code: 'BACKUP_FAILED', message: 'backup://snapshot unavailable' },
        }),
      });
      return;
    }
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: [] }),
    });
  });

  await page.goto('/admin/backup');
  await expect(page.getByText('만든 백업이 없습니다.')).toBeVisible();

  shouldError = true;
  await page.reload();
  await expect(page.getByTestId('admin-backup-error')).toContainText(
    'backup://snapshot unavailable',
  );
  await expect(page.locator('[data-slot="backup-history"]').getByRole('alert')).toContainText(
    '백업 이력을 불러오지 못했습니다.',
  );
});

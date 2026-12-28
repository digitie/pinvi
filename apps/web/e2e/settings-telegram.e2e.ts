import { mockTripUser } from './tripUser';
import { expect, test } from './fixtures';

const targetId = '99999999-9999-4999-8999-999999999999';

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/users/me/travel-notification-preferences',
    async (route, request) => {
      if (request.method() !== 'GET') return route.fallback();
      await route.fulfill({
        json: {
          data: {
            telegram: { departure_days: [] },
            push: {
              departure_days: [],
              daily: false,
              weekly: false,
              weather: false,
              trip_created: false,
              trip_invitation: false,
              trip_join: false,
              send_time: '08:00',
              weekday: 0,
            },
          },
        },
      });
    },
  );
});

function targetBody(overrides: Record<string, unknown> = {}) {
  return {
    id: targetId,
    telegram_chat_id: '-1001234',
    telegram_chat_type: 'group',
    telegram_message_thread_id: null,
    telegram_label: '가족 단톡',
    title_snapshot: '가족 단톡방',
    is_default: true,
    is_enabled: true,
    last_verified_at: '2026-06-10T09:00:00+09:00',
    last_send_status: 'ok',
    created_at: '2026-06-10T09:00:00+09:00',
    ...overrides,
  };
}

test('Telegram 대상 등록 → 목록 반영 → 삭제', async ({ page }) => {
  const targets: Array<Record<string, unknown>> = [];

  await page.route(
    (url) => url.port === '12801' && url.pathname === '/users/me/telegram-targets',
    async (route, request) => {
      if (request.method() === 'POST') {
        targets.unshift(targetBody());
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ data: targetBody() }),
        });
        return;
      }
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: targets }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === `/users/me/telegram-targets/${targetId}`,
    async (route, request) => {
      if (request.method() !== 'DELETE') return route.fallback();
      targets.length = 0;
      await route.fulfill({ status: 204, body: '' });
    },
  );

  await mockTripUser(page);
  await page.goto('/settings/telegram');
  await expect(page.getByRole('heading', { name: 'Telegram 알림' })).toBeVisible();
  // settings 서브내비에 탭 노출.
  await expect(page.getByTestId('settings-tab-telegram')).toBeVisible();

  // label↔input 연결(접근성) — FormField.
  await expect(page.getByLabel('Chat ID')).toBeVisible();

  await page.getByTestId('telegram-chat-id').fill('-1001234');
  await page.getByTestId('telegram-label').fill('가족 단톡');
  await page.getByTestId('telegram-create').click();

  const list = page.getByTestId('telegram-chat-id');
  await expect(page.getByText('가족 단톡방')).toBeVisible(); // verify 스냅샷 표시
  await expect(list).toHaveValue(''); // 폼 리셋

  await page.getByTestId('telegram-delete--1001234').click();
  await expect(page.getByTestId('telegram-delete-confirm')).toContainText('가족 단톡');
  await expect(page.getByText('가족 단톡방')).toBeVisible();
  await page.getByTestId('telegram-delete-confirm-cancel').click();
  await expect(page.getByTestId('telegram-delete--1001234')).toBeFocused();
  await page.getByTestId('telegram-delete--1001234').click();
  await page.getByTestId('telegram-delete-confirm-confirm').click();
  await expect(page.getByText('가족 단톡방')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Telegram 알림' })).toBeFocused();
});

test('Chat ID 없이 연결하면 필드 오류 + aria-invalid + 포커스', async ({ page }) => {
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/users/me/telegram-targets',
    async (route, request) => {
      if (request.method() !== 'GET') return route.fallback();
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
    },
  );

  await mockTripUser(page);
  await page.goto('/settings/telegram');
  await page.getByTestId('telegram-create').click();

  const err = page.locator('#telegram-chat-id-error');
  await expect(err).toBeVisible();
  await expect(page.getByTestId('telegram-chat-id')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('telegram-chat-id')).toBeFocused();
});

test('모바일 프로필에서 알림 설정, 명시적 기본 지정과 테스트 전송', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  let tests = 0,
    defaults = 0;
  await page.route(
    (url) => url.port === '12801',
    async (route, req) => {
      const url = new URL(req.url());
      if (url.pathname === '/auth/me')
        return route.fulfill({
          json: {
            data: {
              user_id: targetId,
              email: 'test@example.com',
              nickname: '여행자',
              avatar_url: null,
              status: 'active',
              roles: ['user'],
              email_verified_at: null,
              has_password: true,
            },
          },
        });
      const root = '/users/me/telegram-targets';
      if (url.pathname === root)
        return route.fulfill({ json: { data: [targetBody({ is_default: defaults > 0 })] } });
      if (url.pathname === root + '/' + targetId + '/test' && req.method() === 'POST') {
        tests++;
        return route.fulfill({ status: 204 });
      }
      if (url.pathname === root + '/' + targetId + '/default' && req.method() === 'PUT') {
        defaults++;
        return route.fulfill({ json: { data: targetBody() } });
      }
      if (url.pathname.endsWith('/telegram-notification-preferences'))
        return route.fulfill({
          json: {
            data: {
              trip_created_enabled: true,
              companion_invited_enabled: false,
              weather_enabled: false,
              daily_enabled: false,
              weekly_enabled: false,
              send_time: '08:00',
              weekly_day: 0,
              weekly_target_id: null,
            },
          },
        });
      return route.fulfill({ json: { data: [] } });
    },
  );
  await page.goto('/settings');
  await expect(page.getByTestId('settings-tab-telegram')).toContainText('연결됨');
  await page.getByTestId('settings-tab-telegram').click();
  await expect(page.getByLabel('동행 초대')).not.toBeChecked();
  await page.getByRole('button', { name: '기본으로 지정', exact: true }).click();
  expect(defaults).toBe(0);
  await page.getByTestId('telegram-default-confirm-confirm').click();
  await expect(page.getByText('기본 대화방을 변경했습니다.')).toBeVisible();
  expect(defaults).toBe(1);
  expect(tests).toBe(0);
  await page.getByRole('button', { name: '테스트 전송' }).click();
  await expect(page.getByText(/테스트 메시지를 보냈습니다/)).toBeVisible();
  expect(tests).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

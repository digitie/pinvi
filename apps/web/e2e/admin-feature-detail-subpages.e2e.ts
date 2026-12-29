import { expect, test } from './fixtures';
import { adminPath, mockAdminSession } from './admin-session';
import type {
  AdminFeatureOverridesResponse,
  AdminFeatureSourcesResponse,
  AdminFeatureWeatherValuesResponse,
} from '@pinvi/schemas';

const adminUser = {
  user_id: '77777777-7777-4777-8777-777777777777',
  email: 'admin@example.com',
  nickname: '관리자',
  avatar_url: null,
  status: 'active',
  roles: ['user', 'admin'],
  email_verified_at: '2026-06-01T09:00:00+09:00',
  has_password: true,
  oauth_identities: [],
};

const sourcesResponse: AdminFeatureSourcesResponse = {
  feature_id: 'f_place_1',
  items: [
    {
      source_record_key: 'visitkorea:places:1',
      provider: 'visitkorea',
      dataset_key: 'places',
      source_entity_type: 'content',
      source_entity_id: '1',
      source_version: null,
      source_role: 'primary',
      match_method: 'natural_key',
      confidence: 100,
      is_primary_source: true,
      raw_name: '해운대 카페',
      raw_address: '부산 해운대구 해운대해변로',
      raw_longitude: 129.163,
      raw_latitude: 35.158,
      raw_payload_hash: 'sha256:abc',
      raw_data: { name: '해운대 카페' },
      fetched_at: '2026-06-11T00:00:00+09:00',
      imported_at: '2026-06-11T00:01:00+09:00',
      expires_at: null,
      linked_at: '2026-06-11T00:02:00+09:00',
    },
  ],
};

const overridesResponse: AdminFeatureOverridesResponse = {
  feature_id: 'f_place_1',
  items: [
    {
      override_id: 'ovr-1',
      source_record_key: 'visitkorea:places:1',
      field_path: 'detail.phone',
      source_value: '051-111-1111',
      override_value: '051-000-0000',
      prevent_provider_reactivation: true,
      status: 'active',
      reason: '운영 검수',
      created_by: 'pinvi-admin',
      created_at: '2026-06-12T00:10:00+09:00',
    },
  ],
};

const weatherValuesResponse: AdminFeatureWeatherValuesResponse = {
  feature_id: 'f_place_1',
  asof: '2026-06-12T10:00:00+09:00',
  latest_at: '2026-06-12T09:30:00+09:00',
  is_stale: false,
  source_styles: ['nowcast', 'short'],
  items: [
    {
      metric_key: 'T1H',
      metric_name: '기온',
      forecast_style: 'nowcast',
      timeline_bucket: 'current',
      provider_dataset_id: 41,
      dataset_key: 'kma_vilage_forecast',
      dataset_display_name: '기상청 단기예보',
      known_at: '2026-06-12T09:35:00+09:00',
      valid_at: '2026-06-12T10:00:00+09:00',
      issued_at: null,
      observed_at: null,
      value_number: 24.5,
      value_text: null,
      unit: '℃',
      severity: 'normal',
    },
    {
      metric_key: 'T1H',
      metric_name: '기온',
      forecast_style: 'short',
      timeline_bucket: 'current',
      provider_dataset_id: 41,
      dataset_key: 'kma_vilage_forecast',
      dataset_display_name: '기상청 단기예보',
      known_at: '2026-06-12T09:35:00+09:00',
      valid_at: '2026-06-12T10:00:00+09:00',
      issued_at: null,
      observed_at: null,
      value_number: 25.1,
      value_text: null,
      unit: '℃',
      severity: 'normal',
    },
    {
      metric_key: 'T1H',
      metric_name: '기온',
      forecast_style: 'nowcast',
      timeline_bucket: 'current',
      provider_dataset_id: 42,
      dataset_key: 'kma_observation',
      dataset_display_name: '기상청 관측',
      known_at: '2026-06-12T09:40:00+09:00',
      valid_at: '2026-06-12T10:00:00+09:00',
      issued_at: null,
      observed_at: null,
      value_number: 23.8,
      value_text: null,
      unit: '℃',
      severity: 'normal',
    },
  ],
};

test.beforeEach(async ({ page }) => {
  await mockAdminSession(page, adminUser);
});

test('Admin feature detail subpage가 deep link와 tab 상태를 처리한다', async ({ page }) => {
  test.setTimeout(60_000);
  const requests: string[] = [];

  await page.route(
    (url) => adminPath(url).startsWith('/admin/features/'),
    async (route) => {
      const pathname = adminPath(new URL(route.request().url()));
      requests.push(route.request().url());

      if (pathname === '/admin/features/f_place_1/sources') {
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ data: sourcesResponse }),
        });
        return;
      }
      if (pathname === '/admin/features/f_place_1/overrides') {
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ data: overridesResponse }),
        });
        return;
      }
      if (pathname === '/admin/features/f_place_1/weather-values') {
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ data: weatherValuesResponse }),
        });
        return;
      }
      if (pathname === '/admin/features/empty_feature/sources') {
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ data: { feature_id: 'empty_feature', items: [] } }),
        });
        return;
      }
      if (pathname === '/admin/features/bad_feature/overrides') {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            error: {
              code: 'FEATURE_SERVICE_UNAVAILABLE',
              message: 'kor_travel_map admin 서비스가 일시적으로 사용 불가합니다.',
            },
          }),
        });
        return;
      }

      await route.fulfill({ status: 404, body: '{}' });
    },
  );

  await page.goto('/admin/features/f_place_1/sources');
  await expect(page.getByRole('heading', { name: /원본$/, level: 1 })).toBeVisible();
  await expect(page.getByTestId('admin-feature-source-row-visitkorea:places:1')).toContainText(
    '해운대 카페',
  );

  await expect(page.getByTestId('admin-feature-tab-overrides')).toHaveAttribute(
    'href',
    '/admin/features/f_place_1/overrides',
  );
  await page.goto('/admin/features/f_place_1/overrides');
  await expect(page).toHaveURL(/\/admin\/features\/f_place_1\/overrides$/);
  await expect(page.getByTestId('admin-feature-override-row-ovr-1')).toContainText('detail.phone');

  await expect(page.getByTestId('admin-feature-tab-weather-values')).toHaveAttribute(
    'href',
    '/admin/features/f_place_1/weather-values',
  );
  await page.goto('/admin/features/f_place_1/weather-values?lat=37.5&lon=127');
  await expect(page).toHaveURL(/\/admin\/features\/f_place_1\/weather-values[?]lat=37.5&lon=127$/);
  const weatherRows = page.locator('[data-testid^="admin-feature-weather-row-T1H-"]');
  await expect(weatherRows).toHaveCount(3);
  await expect(weatherRows.filter({ hasText: '24.5' })).toContainText('nowcast');
  await expect(weatherRows.filter({ hasText: '25.1' })).toContainText('short');
  await expect(weatherRows.filter({ hasText: '24.5' })).toContainText('kma_vilage_forecast');
  await expect(weatherRows.filter({ hasText: '23.8' })).toContainText('기상청 관측');
  await expect(weatherRows.filter({ hasText: '23.8' })).toContainText('known');
  expect(requests.some((url) => url.includes('/weather-values?lat=37.5&lon=127'))).toBe(true);
  const weatherRowTestIds = await weatherRows.evaluateAll((rows) =>
    rows.map((row) => row.getAttribute('data-testid')),
  );
  expect(new Set(weatherRowTestIds).size).toBe(weatherRowTestIds.length);

  await page.goto('/admin/features/empty_feature/sources');
  await expect(page.getByText('원본 연결이 없습니다.')).toBeVisible();

  await page.goto('/admin/features/bad_feature/overrides');
  await expect(page.getByTestId('admin-table-error')).toContainText('일시적으로 사용 불가');

  expect(requests.some((url) => url.includes('12701'))).toBe(false);
});

test('장소 날씨 갱신 시 관측 시각이 없으면 정상으로 단정하지 않고 지연과 정상 회복을 구분한다', async ({
  page,
}) => {
  let data: AdminFeatureWeatherValuesResponse = { ...weatherValuesResponse, latest_at: null };
  await page.route(
    (url) => adminPath(url) === '/admin/features/f_place_1/weather-values',
    (route) => route.fulfill({ json: { data } }),
  );
  await page.goto('/admin/features/f_place_1/weather-values?lat=37.5&lon=127');
  const freshness = page.getByTestId('admin-feature-weather-freshness');
  const refresh = page.getByTestId('admin-feature-weather-refresh');
  await expect(page.locator('[data-testid^="admin-feature-weather-row-T1H-"]')).toHaveCount(3);
  await expect(freshness).toHaveText('판정 불가');
  data = { ...weatherValuesResponse, is_stale: true };
  await refresh.click();
  await expect(freshness).toHaveText('오래된 정보');
  data = weatherValuesResponse;
  await refresh.click();
  await expect(freshness).toHaveText('지연 신호 없음');
});

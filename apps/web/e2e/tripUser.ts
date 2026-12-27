import type { Page } from './fixtures';

/** 여행 목록과 상세는 로그인 계정을 확인한 뒤 소유자와 동행을 구분한다. */
export async function mockTripUser(page: Page, userId = '22222222-2222-4222-8222-222222222222') {
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      json: {
        data: {
          user_id: userId,
          email: 'sample@example.com',
          nickname: '시험 사용자',
          avatar_url: null,
          status: 'active',
          roles: ['user'],
          email_verified_at: '2026-06-01T09:00:00+09:00',
          has_password: true,
        },
      },
    }),
  );
}

/** 지도 캔버스를 켠 여행 상세 시험은 현재 영역의 장소도 조회한다. */
export async function mockTripDetailUser(page: Page, userId: string) {
  await mockTripUser(page, userId);
  if (process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1') return;
  await page.route(/\/features\/in-bounds(\?.*)?$/, (route, request) => {
    if (request.method() !== 'GET') return route.fallback();
    return route.fulfill({
      json: {
        data: {
          items: [],
          clusters: [],
          cluster_unit: 'individual',
          zoom: 12,
          bbox: { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 },
        },
      },
    });
  });
}

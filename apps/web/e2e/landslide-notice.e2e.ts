import { expect, test, type Page } from './fixtures';

/*
 * 산사태 예보 안내(`docs/design/landslide-notice.md`) — 여행 장소 상세에서 상태별 모양과, 좁은 화면·큰 글자에서 닿는지.
 * 발령 내용은 모두 예시다.
 */

const TRIP_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const FEATURE_ID = 'route-unak';
const NAME = '운악산 등산로';

const at = (time: string) => `2026-07-18T${time}:00+09:00`;
const notice = (kind: string, level: string, issuer: string, time: string) => ({
  kind,
  level,
  issuer,
  issued_at: at(time),
});
const WARNING = notice('경보', 'warning', '경기도 가평군', '09:10');
const THREE = [
  WARNING,
  notice('주의보', 'advisory', '경기도 가평군', '05:37'),
  notice('주의보', 'advisory', '경기도 포천시', '06:05'),
];
const answer = (status: string, notices: object[]) => ({ status, as_of: at('14:20'), notices });

const TRIP = {
  trip: {
    trip_id: TRIP_ID,
    owner_user_id: USER_ID,
    title: '가평 하루 (예시)',
    description: null,
    region_hint: '가평',
    primary_region_code: '41',
    primary_region_source: 'manual',
    start_date: '2026-07-18',
    end_date: '2026-07-18',
    visibility: 'private',
    status: 'planned',
    version: 1,
    created_at: at('09:00'),
    updated_at: at('09:00'),
  },
  days: [
    {
      day_index: 1,
      date: '2026-07-18',
      effective_date: '2026-07-18',
      title: '1일차',
      holidays: [],
      weather_cards: {},
      weather_by_feature_id: {},
      pois: [
        {
          poi_id: '44444444-4444-4444-8444-444444444441',
          feature_id: FEATURE_ID,
          sort_order: '0100',
          title: NAME,
          feature: { coord: { lon: 127.332, lat: 37.879 }, category: '등산로' },
          marker_color: 'P-06',
          marker_icon: 'park',
          feature_resolution_state: 'found',
          user_note: null,
          planned_arrival_at: null,
          planned_departure_at: null,
          budget_amount: null,
          actual_amount: null,
          currency: 'KRW',
          user_url: null,
          rise_set: null,
          feature_link_broken_at: null,
          version: 1,
          created_at: at('09:00'),
          updated_at: at('09:00'),
        },
      ],
    },
  ],
  companions: [],
  share_links: [],
  broken_feature_count: 0,
};

async function openTrail(
  page: Page,
  reply: object | 'down' | 'never',
  { available = true, fontSize = '' } = {},
) {
  const asked: string[] = [];
  const routes: [RegExp, () => unknown][] = [
    [/\/auth\/(refresh|me)$/, () => ({ user_id: USER_ID })],
    [/\/trips\/[0-9a-f-]{36}\/comments/, () => []],
    [/\/trips\/[0-9a-f-]{36}$/, () => TRIP],
    [
      /\/features\/[^/]+\/detail-card/,
      () => ({
        kind: 'route',
        feature_id: FEATURE_ID,
        name: NAME,
        category_label: '등산로',
        address_line: '경기도 가평군 조종면 운악리',
        ...(available ? { landslide_notice_available: true } : {}),
      }),
    ],
  ];
  for (const [pattern, data] of routes) {
    await page.route(pattern, async (route, request) => {
      if (!['fetch', 'xhr'].includes(request.resourceType())) return route.fallback();
      await route.fulfill({ json: { data: data() } });
    });
  }
  await page.route(/\/landslide-notice$/, async (route) => {
    asked.push(route.request().url());
    if (reply === 'never') return;
    if (reply === 'down') return route.fulfill({ status: 503, json: { error: { code: 'X' } } });
    await route.fulfill({ json: { data: reply } });
  });
  await page.clock.setFixedTime(new Date(at('14:32')));
  await page.goto(`/trips/${TRIP_ID}`);
  if (fontSize) {
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), fontSize);
  }
  await page
    .getByRole('button', { name: new RegExp(NAME) })
    .first()
    .click();
  const panel = page.getByTestId('place-info-panel');
  await expect(
    panel
      .getByRole('link', { name: /길찾기/ })
      .or(panel.getByText('조종면'))
      .first(),
  ).toBeAttached();
  return { panel, body: page.getByTestId('place-info-scroll'), asked };
}

test('경보가 상세 내용의 맨 위에 보인다', async ({ page }) => {
  const { body } = await openTrail(page, answer('ok', [WARNING]));
  const box = body.getByRole('region', { name: '산사태 예보' });
  await expect(box).toContainText('산사태 경보 경기도 가평군 발령');
  await expect(box).toContainText('7월 18일 09:10 · 산림청 · 14:20 기준');
  const first = await body.locator(':scope > div > *').first().getAttribute('data-testid');
  expect(first).toBe('landslide-notice');
});

test('답이 늦거나 오지 않아도 상세는 먼저 보인다', async ({ page }) => {
  const { panel, body, asked } = await openTrail(page, 'never');
  await expect(panel.getByText('경기도 가평군 조종면 운악리')).toBeVisible();
  expect(asked).toHaveLength(1);
  await expect(body.getByRole('region', { name: '산사태 예보' })).toHaveCount(0);
});

test('꺼져 있으면 묻지도 보이지도 않는다', async ({ page }) => {
  const { panel, body, asked } = await openTrail(page, answer('ok', [WARNING]), {
    available: false,
  });
  await expect(panel.getByText('경기도 가평군 조종면 운악리')).toBeVisible();
  await expect(body.getByRole('region', { name: '산사태 예보' })).toHaveCount(0);
  expect(asked).toEqual([]);
});

test('확인하지 못하면 그렇다고 적고 산사태정보시스템으로 잇는다', async ({ page }) => {
  const { body } = await openTrail(page, 'down');
  const box = body.getByTestId('landslide-unknown');
  await expect(box).toContainText('산사태 정보를 확인하지 못했습니다.');
  const link = box.getByRole('link', { name: '산사태정보시스템에서 보기' });
  await expect(link).toHaveAttribute('href', /^https:\/\/sansatai\.forest\.go\.kr/);
  await expect(link).toHaveAttribute('target', '_blank');
});

for (const { width, fontSize } of [
  { width: 320, fontSize: '' },
  { width: 320, fontSize: '200%' },
  { width: 390, fontSize: '200%' },
  { width: 1440, fontSize: '200%' },
]) {
  test(`${width}px${fontSize && ` 글자 ${fontSize}`} — 넘치지 않고, 스크롤로 닿고, 누를 수 있다`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const { body } = await openTrail(page, answer('stale', THREE), { fontSize });
    const box = body.getByTestId('landslide-notice');
    await expect(box).toBeAttached();
    // 처음에 화면 밖이어도 사람이 하듯 굴려서 상자의 처음과 끝이 모두 본문 안에 들어온다.
    const more = box.getByRole('button', { name: '외 2건' });
    await more.scrollIntoViewIfNeeded();
    await expect(more).toBeInViewport({ ratio: 0.99 });
    expect((await more.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await more.click();
    await expect(box.getByText('경기도 포천시 발령')).toBeVisible();
    const link = box.getByRole('link');
    await link.scrollIntoViewIfNeeded();
    await expect(link).toBeInViewport({ ratio: 0.99 });
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    // 제목이 한 글자씩 꺾이지 않는다.
    const lines = await box
      .locator('strong')
      .evaluateAll((titles) =>
        titles.map((title) => new Set([...title.getClientRects()].map((rect) => rect.top)).size),
      );
    expect(lines).toEqual([1, 1, 1]);

    const overflow = await box.evaluate((node) => {
      const edge = node.getBoundingClientRect();
      const outside = [...node.querySelectorAll('*')].filter((child) => {
        const rect = child.getBoundingClientRect();
        return rect.width > 0 && (rect.right > edge.right + 1 || rect.left < edge.left - 1);
      });
      return { page: document.documentElement.scrollWidth - innerWidth, outside: outside.length };
    });
    expect(overflow).toEqual({ page: 0, outside: 0 });
  });
}

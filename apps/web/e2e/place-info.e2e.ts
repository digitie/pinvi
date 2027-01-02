import { expect, test, type Page } from './fixtures';
import { POI, TRIP_VIEW, json, mockRoutes, tripId } from './placeFixtures';

/*
 * 출발 전 확인과 다른 기관의 자료(`docs/design/new-source-data.md`) — 여행의 장소 상세에서 놓이는 순서와, 좁은 화면·큰
 * 글자에서 닿는지. 내용은 모두 지어낸 것이다.
 */

const ID = 'feat-garam';
const NAME = '가람산 자연휴양림';
const SECTIONS = [
  {
    id: 'trail-controls',
    title: '탐방로 통제 공지 2건',
    summary: '날짜 모름 1 · 지난 이력 1',
    tone: 'warn',
    blocks: [
      {
        note: '지금 통제하는지는 이 자료로 알 수 없습니다. 가기 전에 공지를 확인하세요.',
        link: { label: '국립공원공단 공지 보기', url: 'https://www.knps.or.kr/' },
      },
      { head: '날짜를 알 수 없음 1', rows: [{ title: '솔고개 ~ 가람봉', line: '낙석 정비' }] },
      { fold: { title: '지난 이력 1건', rows: [{ title: '호우', line: '2025년 7월 (3일)' }] } },
    ],
  },
  {
    id: 'wildfire',
    title: '산불위험예보 높음',
    summary: '시안도 가람군 · 1월 2일 18:00 분석',
    blocks: [{ days: [{ label: '내일 1월 3일', value: '매우높음', strong: true }] }],
  },
];
const CARD = {
  kind: 'place',
  feature_id: ID,
  name: NAME,
  category_label: '자연휴양림',
  address_line: '시안도 가람군 물레면 숲길 1',
  safety_available: true,
  picks: [{ title: '100대 명산', line: '산림청이 2002년에 뽑음' }],
  info_sections: [
    {
      id: 'stays',
      title: '객실·요금',
      summary: '숲속의집 12채 · 야영장 30곳',
      blocks: [
        {
          rows: [
            { title: '숲속의집 4인실', aside: '8채', line: '평일 6만 원 · 성수기 10만 원' },
            { title: '야영 데크', aside: '30곳', line: '평일 1만 5천 원' },
          ],
        },
        { bars: [{ label: '1월 9일 토', value: 96, mark: '가장 붐빔', strong: true }] },
        { source: '출처: 산림청 · 기준일 2026-09-30' },
      ],
    },
  ],
  article: {
    headword: '가람산',
    meta: '자연지리 · 산',
    text: '세 갈래 능선이 한 봉우리로 모이는 산이다.',
    url: 'https://encykorea.aks.ac.kr/',
    citation: '한국민족문화대백과사전, 한국학중앙연구원',
  },
};

const SIGN = '산불위험예보 높음 · 일부 지역 매우높음';

async function openPlace(page: Page, { fontSize = '', down = false } = {}) {
  await mockRoutes(page);
  await json(page, /\/trips\/[0-9a-f-]{36}$/, () => ({
    ...TRIP_VIEW,
    days: [
      {
        ...TRIP_VIEW.days[0],
        pois: [
          {
            ...POI,
            feature_id: ID,
            title: NAME,
            safety_signs: [{ kind: 'wildfire', text: SIGN, tone: 'warn' }],
          },
        ],
      },
    ],
  }));
  await json(page, /\/features\/[^/]+\/detail-card(\?.*)?$/, () => CARD);
  const asked: string[] = [];
  await page.route(/\/features\/[^/]+\/safety$/, async (route) => {
    asked.push(route.request().url());
    await route.fulfill(
      down
        ? { status: 503, json: { error: { code: 'SAFETY_UNAVAILABLE' } } }
        : { json: { data: { sections: SECTIONS } } },
    );
  });
  await page.goto(`/trips/${tripId}`);
  if (fontSize) {
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), fontSize);
  }
  const row = page.getByRole('button', { name: new RegExp(NAME) }).first();
  const sign = page.getByTestId('safety-signs').first();
  await expect(sign).toHaveText(SIGN);
  // 글자를 키워도 일정의 표시가 줄 밖으로 나가지 않는다.
  expect(await sign.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
  // 장소마다 따로 묻지 않는다. 일정의 표시는 여행 응답에 들어 있다.
  expect(asked).toEqual([]);
  await row.click();
  const body = page.getByTestId('place-info-scroll');
  await expect(body.getByTestId('safety-notices')).toBeAttached();
  return { body, asked };
}

test('출발 전 확인, 선정, 백과사전, 접는 자료의 순서로 놓인다', async ({ page }) => {
  const { body, asked } = await openPlace(page);
  const tops = [];
  // 소개문이 없는 장소라 백과사전이 소개문 자리에 온다.
  for (const id of ['safety-notices', 'place-picks', 'place-encyclopedia', 'info-section-stays']) {
    tops.push((await body.getByTestId(id).boundingBox())!.y);
  }
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  expect(asked).toHaveLength(1);
  const controls = body.getByTestId('info-section-trail-controls');
  await expect(controls.getByText('솔고개 ~ 가람봉')).toBeHidden();
  await controls.getByRole('button', { name: /탐방로 통제 공지 2건/ }).click();
  await expect(controls.getByText('솔고개 ~ 가람봉')).toBeVisible();
  await expect(controls.getByText('2025년 7월 (3일)')).toBeHidden();
});

test('안전 정보를 읽지 못해도 상세는 열리고, 없는 것으로 보이지 않게 알린다', async ({ page }) => {
  const { body } = await openPlace(page, { down: true });
  await expect(body.getByTestId('safety-notices')).toContainText('확인하지 못했습니다');
  await expect(body.getByTestId('info-section-stays')).toBeAttached();
});

for (const { width, fontSize } of [
  { width: 320, fontSize: '' },
  { width: 320, fontSize: '200%' },
  { width: 1440, fontSize: '200%' },
]) {
  test(`${width}px${fontSize && ` 글자 ${fontSize}`} — 모두 펼쳐도 넘치지 않고 누를 수 있다`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const { body } = await openPlace(page, { fontSize });
    for (const name of [/탐방로 통제 공지/, /지난 이력 1건/, /산불위험예보 높음/, /객실·요금/]) {
      const toggle = body.getByRole('button', { name });
      await toggle.scrollIntoViewIfNeeded();
      expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    }
    const outside = await body.evaluate((node) => {
      const edge = node.getBoundingClientRect();
      return [
        ...node.querySelectorAll(
          ['safety-notices', 'place-picks', 'info-section-stays', 'place-encyclopedia']
            .map((id) => `[data-testid="${id}"] *`)
            .join(),
        ),
      ]
        .filter((child) => {
          const rect = child.getBoundingClientRect();
          return rect.width > 0 && (rect.right > edge.right + 1 || rect.left < edge.left - 1);
        })
        .map((child) => child.textContent);
    });
    expect(outside).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0);
  });
}

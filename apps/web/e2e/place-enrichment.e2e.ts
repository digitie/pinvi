import { expect, test, type Page } from './fixtures';
import { detailCard, featureIdOf, mockRoutes, tripId, json, TRIP_VIEW } from './placeFixtures';
import { installControllableWebSocket, waitForSocketCount, sendServerEvent } from './tripSocket';

const ref = { source_ids: ['s'] };
const checked_at = '2026-07-01T02:00:00Z';
const base = {
  category: 'general',
  checked_at,
  confidence: 4,
  sources: [{ id: 's', title: '시설 운영 안내', url: 'https://example.org/visit' }],
};
const visit = { ...ref, parking: '북문 공영주차장', last_entry: '17:30' };
const ready = (details: object = { visit }) => ({
  status: 'ready',
  refreshing: false,
  refreshable: [],
  data: { ...base, ...details },
});
const pending = { status: 'pending', refreshing: false, refreshable: [], data: null };
const empty = { ...pending, status: 'empty' };
const socketUpdate = (page: Page, id = tripId) =>
  sendServerEvent(page, { type: 'place_ai.changed', trip_id: id, payload: {} });
const accessible = 'AI 보강 정보';

async function show(page: Page, response: object, { withoutCardHours = false } = {}) {
  await mockRoutes(page);
  if (withoutCardHours) {
    await json(page, /\/features\/[^/]+\/detail-card(\?.*)?$/, (url) => ({
      ...detailCard(featureIdOf(url)),
      business_hours: null,
    }));
  }
  await installControllableWebSocket(page);
  let current = response;
  await json(page, /.*\/ai-info$/, () => current);
  await page.goto('/trips/' + tripId);
  await waitForSocketCount(page, 1);
  await page
    .getByRole('button', { name: /벨라스테이춘천/ })
    .first()
    .click();
  const body = page.getByTestId('place-info-scroll');
  const busy = body.getByText('AI 보강 중', { exact: true });
  const button = body.getByRole('button', { name: accessible });
  await expect(button).toBeVisible();
  return {
    body,
    busy,
    button,
    async info() {
      await button.click();
      const popup = page.getByRole('dialog', { name: accessible });
      await expect(popup).toBeVisible();
      return popup;
    },
    async update(value: object) {
      current = value;
      await socketUpdate(page);
    },
  };
}

test.use({ viewport: { width: 390, height: 844 } });
test('대기 중인 보강 결과가 도착하면 아이콘을 열지 않아도 같은 상세에 표시한다', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { body, busy, button, update } = await show(page, pending);
  await expect(busy).toBeVisible();
  await expect(button).toHaveAttribute('aria-busy', 'true');
  // 동작 줄이기에서도 진행 중인 작업은 느리게 계속 회전하고 완료와 함께 사라진다.
  const spinner = busy.locator('svg');
  await expect(spinner).toBeVisible();
  await expect(spinner).not.toHaveCSS('animation-name', 'none');
  await expect(spinner).toHaveCSS('animation-duration', '1.6s');
  await expect(spinner).toHaveCSS('animation-iteration-count', 'infinite');
  await update(ready());
  await expect(body.getByText(visit.parking)).toBeVisible({ timeout: 3500 });
  await expect(busy).toHaveCount(0);
  await expect(button).toHaveAttribute('aria-busy', 'false');
  await expect(body.getByText(/AI 신뢰도|AI 추가 정보/)).toHaveCount(0);
});
test('이미 보던 정보는 갱신 도중 유지하다가 새 판으로 교체한다', async ({ page }) => {
  const { body, busy, update } = await show(page, ready());
  await expect(body.getByText(visit.parking)).toBeVisible();
  await update({ ...pending, refreshing: true });
  await expect(busy).toBeVisible();
  await expect(body.getByText(visit.parking)).toBeVisible();
  const read = page.waitForRequest((r) => r.url().endsWith('/ai-info'), { timeout: 3000 });
  await update(ready({ visit: { ...visit, parking: '남문 주차장' } }));
  await read;
  await expect(body.getByText('남문 주차장')).toBeVisible();
  await expect(body.getByText(visit.parking)).toHaveCount(0);
});
test('다른 여행의 알림은 열어 둔 장소를 다시 읽지 않는다', async ({ page }) => {
  const { body, update } = await show(page, ready());
  await expect(body.getByText(visit.parking)).toBeVisible();
  const gets: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/ai-info')) gets.push(r.url());
  });
  await socketUpdate(page, '22222222-2222-4222-8222-222222222222');
  await update(ready({ visit: { ...visit, parking: '한자리' } }));
  await expect(body.getByText('한자리', { exact: true })).toBeVisible();
  expect(gets).toHaveLength(1);
});
test('관리자가 숨긴 내용은 열린 화면과 출처에서 사라진다', async ({ page }) => {
  const { body, update, info } = await show(page, ready());
  await expect(body.getByText(visit.parking)).toBeVisible();
  await update(empty);
  await expect(body.getByText(visit.parking)).toHaveCount(0);
  const dialog = await info();
  await expect(dialog.getByText(/아직 AI로/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: '출처 보기' })).toHaveCount(0);
});
test('실패 통지가 오면 대기 표시가 끝나고 기존 장소 안내는 남는다', async ({ page }) => {
  const { body, busy, info, update } = await show(page, pending);
  await expect(busy).toBeVisible();
  const read = page.waitForRequest((r) => r.url().endsWith('/ai-info'), { timeout: 3000 });
  await update({ ...empty, status: 'failed' });
  await read;
  await expect(busy).toHaveCount(0);
  await expect(body.getByText('강원 춘천시 중앙로 12')).toBeVisible();
  await expect((await info()).getByText(/AI 정보를 확인하지/)).toBeVisible();
});
test('장소를 닫은 뒤 도착한 알림은 상세 화면을 다시 열지 않는다', async ({ page }) => {
  const { body, busy, update } = await show(page, pending);
  await expect(busy).toBeVisible();
  await page.getByTestId('place-info-close').click();
  await expect(body).toHaveCount(0);
  const tripReload = page.waitForResponse((r) => r.url().endsWith('/trips/' + tripId));
  await update(ready());
  await tripReload;
  await expect(page.getByRole('button', { name: /벨라스테이춘천/ }).first()).toBeVisible();
  await expect(body).toHaveCount(0);
});
test('낮은 신뢰도도 안내는 표시하고 주의 문구만 아이콘에 둔다', async ({ page }) => {
  const { body, info } = await show(page, ready({ visit, confidence: 1 }));
  await expect(body.getByText(visit.parking)).toBeVisible();
  await expect(body.getByText(/근거가 부족/)).toHaveCount(0);
  const dialog = await info();
  await expect(dialog.getByText('AI 신뢰도 1/5')).toBeVisible();
  await expect(dialog.getByText(/근거가 부족/)).toBeVisible();
});
test('사용자에게 보강 분류 제안·내부 코드·판단 사유를 노출하지 않는다', async ({ page }) => {
  const { body, info } = await show(
    page,
    ready({
      visit,
      classification: {
        ...ref,
        code: '04010000',
        label: '별도 분류',
        reason: '내부 판단 근거',
        confidence: 4,
        applied: true,
      },
    }),
  );
  await expect(body.getByText(visit.parking)).toBeVisible();
  await info();
  await expect(page.getByText(/04010000|별도 분류|내부 판단 근거|분류 제안/)).toHaveCount(0);
});
test('같은 출처가 여러 항목에 쓰여도 한 번만 노출하고 미사용 출처는 제외한다', async ({ page }) => {
  const { body, info } = await show(
    page,
    ready({
      visit,
      family: [{ ...ref, text: '키즈석 있음' }],
      sources: [
        ...base.sources,
        { id: 'unused', title: '쓰지 않은 근거', url: 'https://example.org/unreferenced' },
      ],
    }),
  );
  await expect(body.getByText('키즈석 있음')).toBeVisible();
  const popup = await info();
  await popup.getByRole('button', { name: '출처 보기' }).click();
  await expect(popup.getByRole('link', { name: /시설 운영 안내/ })).toHaveAttribute(
    'href',
    'https://example.org/visit',
  );
  await expect(popup.getByText('쓰지 않은 근거')).toHaveCount(0);
});
test('공개 운영시간과 근거가 바뀌면 같은 상세에서 이전 시간과 링크를 함께 걷어낸다', async ({
  page,
}) => {
  const weekly = [...'월화수목금토일']
    .map((day, index) => `${day}요일: ${index < 5 ? '10:00~18:00' : '휴무'}`)
    .join(' · ');
  const { body, info, update } = await show(page, ready({ visit: { ...ref, hours: weekly } }), {
    withoutCardHours: true,
  });
  const guide = body.getByRole('region', { name: '이용 안내' });
  await expect(guide).toContainText('월~금 10:00~18:00 · 토~일 휴무');
  const original = await info();
  await original.getByRole('button', { name: '출처 보기' }).click();
  await expect(original.getByRole('link', { name: /시설 운영 안내/ })).toHaveAttribute(
    'href',
    'https://example.org/visit',
  );
  await page.keyboard.press('Escape');
  await expect(original).toBeHidden();

  const updatedUrl = 'https://example.org/new-hours';
  await update(
    ready({
      visit: { source_ids: ['new'], hours: '매일 11:00~19:00' },
      sources: [...base.sources, { id: 'new', title: '변경 시간 안내', url: updatedUrl }],
    }),
  );
  await expect(guide).toContainText('매일 11:00~19:00');
  await expect(guide).not.toContainText('토~일 휴무');
  const updated = await info();
  await updated.getByRole('button', { name: '출처 보기' }).click();
  await expect(updated.getByRole('link', { name: /변경 시간 안내/ })).toHaveAttribute(
    'href',
    updatedUrl,
  );
  await expect(updated.getByRole('link', { name: /시설 운영 안내/ })).toHaveCount(0);
});

test('장소의 주차와 입장 마감은 한 개의 이용 안내 안에 표시한다', async ({ page }) => {
  const { body } = await show(page, ready());
  const guide = body.getByRole('region', { name: '이용 안내' });
  await expect(guide.getByText('17:30')).toBeVisible();
  await expect(guide.getByText(visit.parking)).toHaveCount(1);
  await expect(guide).toHaveCount(1);
});
test('하루짜리 휴무는 여행 날짜가 맞는 공지만 표시한다', async ({ page }) => {
  const { body } = await show(
    page,
    ready({
      notices: [
        {
          ...ref,
          text: '당일 휴관',
          start_date: '2026-07-01',
          end_date: '2026-07-01',
          closure_scope: 'full',
        },
        { ...ref, text: '다음날 공사', start_date: '2026-07-02' },
      ],
    }),
  );
  await expect(body.getByText(/당일 휴관/)).toBeVisible();
  await expect(body.getByText(/다음날 공사/)).toHaveCount(0);
});
test('대표 메뉴는 가격이 없을 때 임의의 0원을 붙이지 않는다', async ({ page }) => {
  const { body } = await show(
    page,
    ready({
      category: 'cafe',
      menus: [
        { ...ref, id: 'a', name: '스페셜티', featured: true, price_krw: null },
        { ...ref, id: 'b', name: '생수', featured: false, price_krw: 0 },
      ],
    }),
  );
  await expect(body.getByText('스페셜티')).toBeVisible();
  await expect(body.getByText('생수')).toHaveCount(0);
  await expect(body.getByText('0원')).toHaveCount(0);
});
test('어린이 정보는 해당 메뉴와 연결하고 가격은 원 단위로 구분한다', async ({ page }) => {
  const { body } = await show(
    page,
    ready({
      category: 'restaurant',
      menus: [{ ...ref, id: 'b', name: '순한 국수', featured: true, price_krw: 8000 }],
      family: [{ ...ref, text: '양념 별도', menu_id: 'b' }],
    }),
  );
  await expect(body.getByText('8,000원')).toBeVisible();
  await expect(body.getByText('순한 국수 · 양념 별도')).toBeVisible();
});
test('방문일이 포함된 전시의 세부 정보와 목록으로 복귀를 확인한다', async ({ page }) => {
  const exhibit = {
    ...ref,
    id: 'a',
    title: '여름 전시',
    permanent: false,
    description: '신진 작가 기획전',
    venue: '제2관',
    start_date: '2026-06-25',
    end_date: '2026-07-01',
  };
  const { body } = await show(
    page,
    ready({
      category: 'gallery',
      exhibitions: [exhibit, { ...exhibit, id: 'b', title: '지난 전시', end_date: '2026-06-30' }],
    }),
  );
  await body.getByRole('button', { name: '전시·행사 전체 보기' }).click();
  await expect(page.getByRole('button', { name: '지난 전시' })).toHaveCount(0);
  await page.getByRole('button', { name: exhibit.title }).click();
  await expect(page.getByText(exhibit.description)).toBeVisible();
  await page.getByRole('button', { name: '목록으로' }).click();
  await expect(page.getByRole('button', { name: exhibit.title })).toBeVisible();
  // 뒤로 가기도 전시 → 전시 목록 → 장소 상세 순서로 하나씩 닫는다(2027-01-01).
  await page.getByRole('button', { name: exhibit.title }).click();
  await expect(page.getByText(exhibit.description)).toBeVisible();
  await page.goBack();
  await expect(page.getByText(exhibit.description)).toHaveCount(0);
  await expect(page.getByRole('button', { name: exhibit.title })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: exhibit.title })).toHaveCount(0);
  await expect(body).toBeVisible();
});

test('정보 오류 신고는 선택한 항목과 현재 확인 시점만 보내고 중복 제출을 막는다', async ({
  page,
}) => {
  const posts: unknown[] = [];
  await page.route(/\/ai-info\/report$/, async (route) => {
    posts.push(route.request().postDataJSON());
    await route.fulfill({ json: { data: { reported: true } } });
  });
  const { body, info } = await show(page, ready());
  await expect(body.getByText(visit.parking)).toBeVisible();
  const dialog = await info();
  await dialog.getByRole('button', { name: '정보 오류 신고' }).click();
  await dialog.getByRole('button', { name: '방문 정보 오류 신고' }).click();
  await expect(dialog.getByText('방문 정보 오류 신고가 접수되었습니다.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: '방문 정보 신고 완료' })).toBeDisabled();
  expect(posts).toEqual([{ field: 'visit', checked_at }]);
});
test('신고 전송 오류 뒤 원래 안내를 유지하고 다시 신고할 수 있다', async ({ page }) => {
  let count = 0;
  await page.route(/\/ai-info\/report$/, async (route) => {
    if (++count === 1) await route.fulfill({ status: 503, json: { detail: 'unavailable' } });
    else await route.fulfill({ json: { data: { reported: true } } });
  });
  const { body, info } = await show(page, ready());
  await expect(body.getByText(visit.parking)).toBeVisible();
  const dialog = await info();
  await dialog.getByRole('button', { name: '정보 오류 신고' }).click();
  const send = dialog.getByRole('button', { name: '방문 정보 오류 신고' });
  await send.click();
  await expect(dialog.getByText(/신고하지 못했습니다/)).toBeVisible();
  await send.click();
  await expect(dialog.getByText(/접수되었습니다/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(body.getByText(visit.parking)).toBeVisible();
});
test('사용자 갱신 동의 전에는 개인 핀을 외부로 요청하지 않는다', async ({ page }) => {
  const urls: string[] = [];
  await page.route(/\/ai-info\/refresh.*/, async (route) => {
    urls.push(route.request().url());
    await route.fulfill({ json: { data: pending } });
  });
  const { info, busy } = await show(page, { ...empty, can_start: true, needs_consent: true });
  const dialog = await info();
  await dialog.getByRole('button', { name: '장소 AI 보강' }).click();
  await expect(dialog.getByText(/개인 메모는 항상 제외/)).toBeVisible();
  await dialog.getByRole('button', { name: '취소' }).click();
  expect(urls).toHaveLength(0);
  await dialog.getByRole('button', { name: '장소 AI 보강' }).click();
  await dialog.getByRole('button', { name: '동의하고 보강' }).click();
  await expect(dialog.getByText(/검색하고 있습니다/)).toBeVisible();
  expect(urls).toHaveLength(1);
  expect(new URL(urls[0]!).search).toBe('?consent=true&poi_version=1');
  await page.keyboard.press('Escape');
  await expect(busy).toBeVisible();
});
test('갱신할 수 없는 장소에서 유료 요청 버튼을 숨긴다', async ({ page }) => {
  const { info } = await show(page, empty);
  const dialog = await info();
  await expect(dialog.getByText(/아직 AI로/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: /장소 AI 보강|장소 정보 업데이트/ })).toHaveCount(
    0,
  );
});
test('분류만 갱신 가능한 상태에서는 사용자에게 분류 갱신을 권하지 않는다', async ({ page }) => {
  const { info } = await show(page, { ...ready(), refreshable: ['classification'] });
  const dialog = await info();
  await expect(dialog.getByText(/AI 신뢰도/)).toBeVisible();
  await expect(dialog.getByText(/classification|갱신 대상|장소 정보 업데이트/)).toHaveCount(0);
});
test('공식 홈페이지 링크를 상세에 한 번 연결한다', async ({ page }) => {
  const { body } = await show(
    page,
    ready({ homepage: { ...ref, title: '시설', url: base.sources[0]!.url, scope: 'place' } }),
  );
  await expect(body.locator('a[href="https://example.org/visit"]')).toHaveCount(1);
});
test('실행 가능한 URL은 차단하고 정상적인 나머지 안내는 유지한다', async ({ page }) => {
  const { body } = await show(
    page,
    ready({
      visit,
      homepage: { ...ref, title: '시설', url: 'javascript:void(0)', scope: 'place' },
    }),
  );
  await expect(body.getByText(visit.parking)).toBeVisible();
  await expect(body.locator('a[href^="javascript:"]')).toHaveCount(0);
});
test('홈페이지와 출처가 동일해도 출처를 닫으면 상세 링크는 남는다', async ({ page }) => {
  const { body, info } = await show(
    page,
    ready({
      visit,
      homepage: { ...ref, title: '시설', url: base.sources[0]!.url, scope: 'place' },
    }),
  );
  const popup = await info();
  const toggle = popup.getByRole('button', { name: '출처 보기' });
  await toggle.click();
  await expect(popup.getByRole('link')).toHaveCount(1);
  await toggle.click();
  await expect(popup.getByRole('link')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(body.locator('a[href="https://example.org/visit"]')).toHaveCount(1);
});
test('전면 휴관일은 평소의 사전 예약 안내를 함께 표시하지 않는다', async ({ page }) => {
  const reservation = { ...ref, target: '별관 관람', status: 'required' };
  const { body, update } = await show(page, ready({ reservations: [reservation] }));
  await expect(body.getByText('별관 관람 · 필수')).toBeVisible();
  await update(
    ready({
      notices: [{ ...ref, text: '시설 점검 휴관', closure_scope: 'full' }],
      reservations: [reservation],
    }),
  );
  await expect(body.getByText(/시설 점검 휴관/)).toBeVisible();
  await expect(body.getByText(/별관 관람/)).toHaveCount(0);
});
test('보강 정보를 여러 번 수신해도 긴 안내가 좁은 화면 밖으로 밀리지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 690 });
  const { body, update } = await show(page, ready());
  await expect(body.getByText(visit.parking)).toBeVisible();
  const text = '방문안내'.repeat(80);
  await update(ready({ tips: [{ ...ref, text }] }));
  await expect(body.getByText(text, { exact: true })).toBeAttached();
  expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test('여행 재조회만 일시적으로 실패해도 열린 장소와 보강 결과가 남는다', async ({ page }) => {
  const { body, update } = await show(page, ready());
  await expect(body.getByText(visit.parking)).toBeVisible();
  await page.route('**/trips/' + tripId, (route) =>
    route.fulfill({ status: 503, json: { detail: 'busy' } }),
  );
  const failure = page.waitForResponse(
    (r) => r.url().endsWith('/trips/' + tripId) && r.status() === 503,
  );
  await update(ready({ visit: { ...visit, parking: '서쪽 출입구' } }));
  await failure;
  await expect(body.getByText('서쪽 출입구')).toBeVisible();
  await body.getByRole('button', { name: accessible }).click();
  await expect(page.getByRole('dialog', { name: accessible })).toBeVisible();
});
test('한도 소진으로 연기된 검색은 재개 일시를 표시하고 새 알림으로 즉시 복구한다', async ({
  page,
}) => {
  const { body, button, info, update } = await show(page, {
    ...pending,
    deferred_until: '2097-12-31T15:00:00Z',
  });
  await expect(body.getByText('AI 보강 대기')).toBeVisible();
  await expect(button).toHaveAttribute('aria-busy', 'false');
  await expect((await info()).getByText(/월 한도.*2098/)).toBeVisible();
  await page.keyboard.press('Escape');
  await update(ready());
  await expect(body.getByText(visit.parking)).toBeVisible();
  await expect(body.getByText('AI 보강 대기')).toHaveCount(0);
});
test('소켓 연결이 끊긴 사이 철회된 보강 정보는 재연결할 때 사라진다', async ({ page }) => {
  const { body } = await show(page, ready());
  await expect(body.getByText(visit.parking)).toBeVisible();
  await json(page, /.*\/ai-info$/, () => empty);
  await page.evaluate(() => {
    const sockets = (
      window as unknown as {
        __tripWsSockets: { __serverClose(code: number, reason: string): void }[];
      }
    ).__tripWsSockets;
    sockets.at(-1)!.__serverClose(1006, 'disconnected');
  });
  await waitForSocketCount(page, 2);
  await expect(body.getByText(visit.parking)).toHaveCount(0);
  await expect(body.getByRole('button', { name: accessible })).toBeVisible();
});
test('핀 편집으로 동의가 만료되면 새 장소를 다시 열고 자동 재시도하지 않는다', async ({ page }) => {
  const { body, info } = await show(page, { ...empty, can_start: true, needs_consent: true });
  const dialog = await info();
  await dialog.getByRole('button', { name: '장소 AI 보강' }).click();
  await json(page, /.*\/trips\/[0-9a-f-]{36}$/, () => ({
    ...TRIP_VIEW,
    days: TRIP_VIEW.days.map((day) => ({
      ...day,
      pois: day.pois.map((p) => ({ ...p, version: p.version + 1, title: '새 장소명' })),
    })),
  }));
  let posts = 0;
  await page.route(/\/ai-info\/refresh.*/, async (route) => {
    posts++;
    await route.fulfill({ status: 409, json: { detail: 'Changed' } });
  });
  await dialog.getByRole('button', { name: '동의하고 보강' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('place-info-title')).toContainText('새 장소명');
  await body.getByRole('button', { name: accessible }).click();
  await expect(dialog.getByRole('button', { name: '장소 AI 보강' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '동의하고 보강' })).toHaveCount(0);
  expect(posts).toBe(1);
});

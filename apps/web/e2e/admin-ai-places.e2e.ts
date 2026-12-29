import { adminPath, mockAdminSession } from './admin-session';
import { expect, test, type Page } from './fixtures';

const endpoint = '/admin/ai-places';
const now = '2026-12-29T01:00:00Z';
const place = {
  feature_id: 'museum-1',
  name: '바다박물관',
  address: '예시로 1',
  status: 'ready',
  revision: 3,
  original_code: '04010000',
  effective_code: '01040000',
  hidden: false,
  updated_at: now,
  next_auto_at: null,
  error: null,
  history: [],
  data: { category: 'museum', confidence: 2, visit: { hours: '오전 9시' } },
  candidate: null,
  allowed_actions: [
    'refresh',
    'hide',
    'show',
    'edit',
    'lock_classification',
    'restore',
    'publish',
    'reject',
  ],
};
const options = { '04010000': '온천', '01040000': '문화시설' };

function button(page: Page, name: string) {
  return page.getByRole('main').getByRole('button', { name, exact: true });
}

async function review(page: Page, initial: Record<string, unknown>, operator = false) {
  await mockAdminSession(page, { roles: [operator ? 'operator' : 'admin'] });
  let current = { ...place, ...initial };
  const writes: unknown[] = [];
  await page.route(
    (url) => adminPath(url) === endpoint,
    (route) =>
      route.fulfill({
        json: {
          data: {
            items: [current],
            total: 1,
            classification_options: options,
            can_manage_questions: !operator,
          },
        },
      }),
  );
  await page.goto(endpoint);
  await expect(page.getByRole('heading', { name: place.name })).toBeVisible();
  return {
    writes,
    update(changes: Record<string, unknown>) {
      current = { ...current, ...changes };
    },
    async respond(changes: Record<string, unknown>, conflict = false) {
      await page.route(
        (url) =>
          adminPath(url) === endpoint + '/' + encodeURIComponent(current.feature_id) + '/action',
        (route) => {
          writes.push(route.request().postDataJSON());
          if (conflict)
            return route.fulfill({
              status: 409,
              json: { error: { code: 'CONFLICT', message: '판이 변경되었습니다.' } },
            });
          current = { ...current, revision: 4, ...changes };
          return route.fulfill({ json: { data: current } });
        },
      );
    },
  };
}

test('운영자는 후보를 반려할 수 있지만 공개하거나 질문을 관리할 수 없다', async ({ page }) => {
  const api = await review(
    page,
    {
      status: 'review',
      candidate: { visit: { hours: '오후 2시' } },
      allowed_actions: ['reject', 'hide'],
    },
    true,
  );
  await api.respond({ status: 'ready', candidate: null });
  await expect(button(page, '질문 관리')).toHaveCount(0);
  await expect(button(page, '선택 반영')).toHaveCount(0);
  await expect(button(page, '내용 수정')).toHaveCount(0);
  await button(page, '후보 반려').click();
  await page.getByLabel('처리 사유').fill('  지점 불일치  ');
  await button(page, '후보 반려 확인').click();
  await expect(page.getByText('바다박물관 처리 완료 · v4')).toBeVisible();
  await expect(button(page, '후보 반려')).toHaveCount(0);
  await expect(button(page, '숨기기')).toBeEnabled();
  expect(api.writes).toEqual([{ action: 'reject', revision: 3, reason: '지점 불일치' }]);
});

test('개인 핀은 동의 안내를 표시하고 원천 조회와 재조사를 차단한다', async ({ page }) => {
  await review(page, { feature_id: 'pin:example', is_private: true });
  await expect(page.getByText(/개인 핀은 소유자의 개별 동의/)).toBeVisible();
  await expect(page.getByRole('link', { name: '기존 원천 보기' })).toHaveCount(0);
  await expect(button(page, '다시 조사')).toHaveCount(0);
  await expect(button(page, '분류 고정')).toBeEnabled();
});

test('조사 중에는 편집을 막고 긴급 숨김 후 다시 표시로 전환한다', async ({ page }) => {
  const api = await review(page, { status: 'pending' });
  await api.respond({ status: 'hidden', hidden: true });
  await expect(button(page, '내용 수정')).toHaveCount(0);
  await expect(button(page, '분류 고정')).toHaveCount(0);
  await button(page, '숨기기').click();
  await page.getByLabel('처리 사유').fill('   ');
  await expect(button(page, '숨기기 확인')).toBeDisabled();
  await page.getByLabel('처리 사유').fill('휴관 확인');
  await button(page, '숨기기 확인').click();
  await expect(page.getByRole('heading', { name: '바다박물관 · 숨김' })).toBeVisible();
  await expect(button(page, '다시 표시')).toBeEnabled();
  await expect(button(page, '숨기기')).toHaveCount(0);
  expect(api.writes).toEqual([{ action: 'hide', revision: 3, reason: '휴관 확인' }]);
});

test('분류를 고정하면 자동 교정 취소 대신 고정 해제 안내를 제공한다', async ({ page }) => {
  const api = await review(page, {
    can_undo_classification: true,
    allowed_actions: [...place.allowed_actions, 'undo_classification'],
  });
  await api.respond({
    locked_code: '04010000',
    effective_code: '04010000',
    allowed_actions: [...place.allowed_actions, 'unlock_classification'],
  });
  await expect(page.getByText('원본 분류 · 온천')).toBeVisible();
  await expect(page.getByText('적용 분류 · 문화시설')).toBeVisible();
  await expect(button(page, '자동 교정 취소')).toBeEnabled();
  await button(page, '분류 고정').click();
  const code = page.getByRole('combobox', { name: /고정할 분류/ });
  await expect(code).toHaveValue('01040000');
  await code.selectOption('04010000');
  await page.getByLabel('처리 사유').fill('원본 유지');
  await button(page, '분류 고정 확인').click();
  await expect(page.getByText('적용 분류 · 온천 · 관리자 고정')).toBeVisible();
  await expect(button(page, '자동 교정 취소')).toHaveCount(0);
  await button(page, '분류 고정 해제').click();
  await expect(page.getByText('다음 조사부터 AI 자동 교정을 허용합니다.')).toBeVisible();
  await expect(page.getByLabel('처리 사유')).toHaveValue('');
  expect(api.writes).toEqual([
    { action: 'lock_classification', revision: 3, code: '04010000', reason: '원본 유지' },
  ]);
});

test('박물관 재조사는 메뉴를 제외하고 선택을 유지한 분야만 요청한다', async ({ page }) => {
  const api = await review(page, {});
  await api.respond({ status: 'pending' });
  await button(page, '다시 조사').click();
  await expect(page.getByRole('checkbox', { name: '메뉴' })).toHaveCount(0);
  await page.getByLabel('처리 사유').fill('기획전 확인');
  await expect(button(page, '다시 조사 확인')).toBeDisabled();
  const visit = page.getByRole('checkbox', { name: '방문 정보' });
  await visit.check();
  await page.getByRole('checkbox', { name: '전시·행사' }).check();
  await visit.uncheck();
  await button(page, '다시 조사 확인').click();
  await expect(page.getByRole('button', { name: /바다박물관 · 조사 중/ })).toBeVisible();
  await expect(button(page, '다시 조사')).toHaveCount(0);
  expect(api.writes).toEqual([
    { action: 'refresh', fields: ['exhibitions'], revision: 3, reason: '기획전 확인' },
  ]);
});

test('후보와 다른 분야를 비교하고 방문 정보만 공개하면 나머지 후보는 사라진다', async ({
  page,
}) => {
  const visit = { hours: '오전 11시' };
  const api = await review(page, {
    status: 'review',
    conflicts: ['visit'],
    candidate: { visit, tips: [{ text: '임시 출입문' }], sources: [] },
  });
  await api.respond({
    status: 'ready',
    data: { ...place.data, visit },
    candidate: null,
    conflicts: [],
  });
  await expect(page.getByText('기존 자료와 다른 항목 · 방문 정보')).toBeVisible();
  await expect(page.getByText(/오전 9시/)).toBeVisible();
  await expect(page.getByText(/임시 출입문/)).toBeVisible();
  await expect(button(page, '다시 조사')).toHaveCount(0);
  await button(page, '선택 반영').click();
  await expect(page.getByRole('checkbox')).toHaveCount(2);
  await page.getByRole('checkbox', { name: '방문 정보' }).check();
  await page.getByLabel('처리 사유').fill('운영시간만 확인');
  await button(page, '선택 반영 확인').click();
  await expect(page.getByText('현재 AI 정보 · v4')).toBeVisible();
  await page.locator('summary').filter({ hasText: '방문 정보' }).click();
  await expect(page.getByText(/오전 11시/)).toBeVisible();
  await expect(page.getByText(/임시 출입문/)).toHaveCount(0);
  await expect(button(page, '다시 조사')).toBeEnabled();
  expect(api.writes).toEqual([
    { action: 'publish', revision: 3, fields: ['visit'], reason: '운영시간만 확인' },
  ]);
});

test('관람일 경계에서 전시 기간과 공지 종료를 구별하고 누락 근거를 알린다', async ({ page }) => {
  await review(page, {
    data: {
      ...place.data,
      notices: [{ text: '휴관', end_date: '2026-12-28', source_ids: ['lost'] }],
      exhibitions: [
        { title: '바다전', start_date: '2026-12-29', end_date: '2026-12-30', source_ids: ['s1'] },
      ],
      sources: [{ id: 's1', title: '전시 일정', url: 'https://example.org/show' }],
    },
  });
  const day = page.getByLabel(/관람일 예시/);
  await day.fill('2026-12-28');
  await expect(page.getByText('시작 전', { exact: true })).toBeVisible();
  await expect(page.getByText('기간 확인 필요')).toBeVisible();
  await day.fill('2026-12-29');
  await expect(page.getByText('기간 내', { exact: true })).toBeVisible();
  await expect(page.getByRole('strong').filter({ hasText: '종료' })).toBeVisible();
  await expect(page.getByText('근거 확인 필요 · lost')).toBeVisible();
  await expect(page.getByRole('link', { name: '근거 · 전시 일정' })).toHaveAttribute(
    'href',
    'https://example.org/show',
  );
});

test('공개본 편집은 배열을 거부하고 올바른 객체로 고친 뒤에만 저장한다', async ({ page }) => {
  const api = await review(page, {});
  const data = { ...place.data, confidence: 5 };
  await api.respond({ data });
  await button(page, '내용 수정').click();
  const editor = page.getByLabel(/공개본 수정/);
  await editor.fill('[]');
  await page.getByLabel('처리 사유').fill('공식 자료 재확인');
  await button(page, '내용 수정 확인').click();
  await expect(page.getByText('올바른 JSON 객체를 입력하세요.')).toBeVisible();
  expect(api.writes).toHaveLength(0);
  await editor.fill(JSON.stringify(data));
  await button(page, '내용 수정 확인').click();
  await expect(page.getByRole('button', { name: /바다박물관.*5\/5/ })).toBeVisible();
  await expect(editor).toHaveCount(0);
  expect(api.writes).toEqual([{ action: 'edit', revision: 3, reason: '공식 자료 재확인', data }]);
});

test('복원 판은 과거 이력만 제시하고 충돌 뒤 새로고침하면 이전 요청을 폐기한다', async ({
  page,
}) => {
  const history = [3, 2, 1].map((revision) => ({
    revision,
    action: 'edit',
    created_at: now,
    reason: '수정 기록 ' + revision,
  }));
  const api = await review(page, { history });
  await api.respond({}, true);
  await button(page, '이전 판 복원').click();
  const select = page.getByRole('combobox', { name: /복원할 판/ });
  await expect(select.getByRole('option')).toHaveText(['선택', 'v2', 'v1']);
  await page.getByLabel('처리 사유').fill('오류 정정');
  await expect(button(page, '이전 판 복원 확인')).toBeDisabled();
  await select.selectOption('1');
  await button(page, '이전 판 복원 확인').click();
  await expect(page.getByText(/목록을 새로고침하고 최신 판/)).toBeVisible();
  await expect(page.getByText('현재 AI 정보 · v3')).toBeVisible();
  api.update({ revision: 5, allowed_actions: [] });
  await button(page, '목록 새로고침').click();
  await expect(page.getByText('현재 AI 정보 · v5')).toBeVisible();
  await expect(page.getByText('현재 가능한 작업이 없습니다.')).toBeVisible();
  await expect(select).toHaveCount(0);
  expect(api.writes).toEqual([
    { action: 'restore', restore_revision: 1, revision: 3, reason: '오류 정정' },
  ]);
});

test('장소를 바꾸면 이전 장소의 편집 사유와 미저장 내용이 따라오지 않는다', async ({ page }) => {
  await mockAdminSession(page);
  const second = {
    ...place,
    feature_id: 'park-2',
    name: '호수공원',
    data: { category: 'general', confidence: 4 },
  };
  await page.route(
    (url) => adminPath(url) === endpoint,
    (route) => route.fulfill({ json: { data: { items: [place, second], total: 2 } } }),
  );
  await page.goto(endpoint);
  await button(page, '내용 수정').click();
  await page.getByLabel('처리 사유').fill('보류 중');
  await page.getByLabel(/공개본 수정/).fill('{}');
  await page.getByRole('button', { name: /호수공원/ }).click();
  await expect(page.getByRole('heading', { name: '호수공원' })).toBeVisible();
  await expect(page.getByLabel('처리 사유')).toHaveCount(0);
  await expect(page.getByRole('link', { name: '기존 원천 보기' })).toHaveAttribute(
    'href',
    '/admin/features/park-2/sources',
  );
  await button(page, '내용 수정').click();
  await expect(page.getByLabel('처리 사유')).toHaveValue('');
  await expect(page.getByLabel(/공개본 수정/)).toHaveValue(/general/);
});

test('두 번째 페이지에서 실패 상태를 검색하면 첫 페이지부터 조회하고 빈 결과의 상세를 닫는다', async ({
  page,
}) => {
  await mockAdminSession(page);
  const first = Array.from({ length: 20 }, (_, i) => ({
    ...place,
    feature_id: 'site-' + i,
    name: '전시장 ' + i,
  }));
  await page.route(
    (url) => adminPath(url) === endpoint,
    (route) => {
      const params = new URL(route.request().url()).searchParams;
      const offset = Number(params.get('offset'));
      const search = params.get('q') === '바다 & 섬' && params.get('status') === 'failed';
      const items = offset === 20 ? [place] : search ? [] : first;
      return route.fulfill({ json: { data: { items, total: search ? 0 : 21 } } });
    },
  );
  await page.goto(endpoint);
  await button(page, '다음').click();
  await expect(page.getByRole('heading', { name: place.name })).toBeVisible();
  await expect(button(page, '이전')).toBeEnabled();
  await page.getByLabel('장소 검색').fill('  바다 & 섬  ');
  await page.getByLabel('검토 상태').selectOption('failed');
  await button(page, '검색').click();
  await expect(page.getByText('검색 결과가 없습니다.')).toBeVisible();
  await expect(button(page, '이전')).toBeDisabled();
  await expect(button(page, '다음')).toBeDisabled();
  await expect(page.getByRole('heading', { name: place.name })).toHaveCount(0);
});

test('목록 갱신 실패 시 기존 공개본을 읽을 수 있지만 재조회 성공 전에는 변경할 수 없다', async ({
  page,
}) => {
  const api = await review(page, {});
  let fail = true;
  await page.route(
    (url) => adminPath(url) === endpoint,
    (route) =>
      fail
        ? route.fulfill({
            status: 503,
            json: { error: { code: 'UNAVAILABLE', message: '조회 점검 중' } },
          })
        : route.fallback(),
  );
  await button(page, '목록 새로고침').click();
  await expect(page.getByText('조회 점검 중')).toBeVisible();
  await expect(page.getByText('현재 AI 정보 · v3')).toBeVisible();
  await expect(button(page, '내용 수정')).toBeDisabled();
  fail = false;
  api.update({ revision: 6 });
  await button(page, '목록 새로고침').click();
  await expect(page.getByText('현재 AI 정보 · v6')).toBeVisible();
  await expect(button(page, '내용 수정')).toBeEnabled();
  await expect(page.getByText('조회 점검 중')).toHaveCount(0);
});

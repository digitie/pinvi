import { adminPath, mockAdminSession } from './admin-session';
import { expect, test, type Page } from './fixtures';

const endpoint = '/admin/ai-places/questions';
const visit = { id: 'visit', text: '입장 마감은?', hidden: false };
const tips = { id: 'tips', text: '방문 시 주의점은?', hidden: false };
const questions = [visit, tips];
const draft = {
  action: 'draft',
  revision: 2,
  actor: 'admin',
  reason: '임시 저장',
  created_at: '2026-12-29T01:00:00Z',
  defaults_version: '1',
  questions: [{ ...visit, text: '입장 방법은?' }],
};
const library = {
  scope: 'common',
  parent: null,
  revision: 3,
  defaults_version: '1',
  questions,
  defaults: questions,
  inherited: [],
  history: [draft, { ...draft, action: 'publish', revision: 1, reason: '최초 게시' }],
  catalog: [
    { code: '04000000', label: '온천·스파', depth: 1, state: 'default' },
    { code: '04010000', label: '온천·스파 > 온천', depth: 2, state: 'inherited' },
  ],
};

function button(page: Page, name: string) {
  return page.getByRole('main').getByRole('button', { name, exact: true });
}

test.beforeEach(async ({ page }) => {
  await mockAdminSession(page);
  await page.route(
    (url) => adminPath(url) === '/admin/ai-places',
    (route) =>
      route.fulfill({ json: { data: { items: [], total: 0, can_manage_questions: true } } }),
  );
  await page.route(
    (url) => adminPath(url) === endpoint,
    (route) => {
      const scope = new URL(route.request().url()).searchParams.get('scope');
      const data =
        scope === 'common'
          ? library
          : { ...library, scope, parent: '04000000', inherited: questions, history: [] };
      return route.fulfill({ json: { data } });
    },
  );
  await page.goto('/admin/ai-places');
});

test('질문 조회 실패 후 다시 시도하면 편집기를 열고 장소 목록으로 돌아간다', async ({ page }) => {
  await page.route(
    (url) => adminPath(url) === endpoint,
    (route) =>
      route.fulfill({
        status: 503,
        json: { error: { code: 'UNAVAILABLE', message: '질문 조회 점검 중' } },
      }),
    { times: 1 },
  );
  await button(page, '질문 관리').click();
  await expect(page.getByText('질문 조회 점검 중')).toBeVisible();
  await expect(button(page, '초안 저장')).toHaveCount(0);
  await button(page, '다시 시도').click();
  await expect(page.getByLabel('1. 기본값')).toHaveValue(visit.text);
  await button(page, '장소 목록').click();
  await expect(page.getByLabel('장소 검색')).toBeVisible();
});

test('분류 검색 후 미저장 질문을 유지하거나 버린 뒤 상속 분류로 이동한다', async ({ page }) => {
  await button(page, '질문 관리').click();
  const search = page.getByLabel('분류 검색');
  await search.fill('없는 분류');
  await expect(page.getByText('일치하는 분류가 없습니다.')).toBeVisible();
  await search.fill('0401');
  const category = page.getByRole('button', { name: /04010000 · 상속/ });
  await page.getByLabel('1. 기본값').fill('예약 기한은?');
  await category.click();
  await button(page, '계속 편집').click();
  await expect(page.getByLabel('1. 직접 수정')).toHaveValue('예약 기한은?');
  await category.click();
  await button(page, '버리고 이동').click();
  await expect(category).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('상위 질문 · 04000000')).toBeVisible();
  await expect(page.getByLabel('1. 상속')).toHaveValue(visit.text);
  await expect(button(page, '상위 설정 따르기')).toBeEnabled();
});

test('빈 추가 질문은 초안과 게시를 막고 추가 취소 시 기존 질문을 유지한다', async ({ page }) => {
  await button(page, '질문 관리').click();
  await page.getByLabel('변경 사유').fill('항목 추가');
  await button(page, '질문 추가').click();
  await expect(page.getByText(/빈 질문이 있거나/)).toBeVisible();
  await expect(button(page, '초안 저장')).toBeDisabled();
  await expect(button(page, '변경 비교 및 미리보기')).toBeDisabled();
  await button(page, '추가 취소').click();
  await expect(page.getByText('질문 편집 · 2개 표시')).toBeVisible();
  await expect(button(page, '초안 저장')).toBeEnabled();
  await expect(button(page, '변경 비교 및 미리보기')).toBeEnabled();
});

test('초안을 불러올 때 나중에 추가된 질문을 유지하고 숨김과 순서를 초안에만 저장한다', async ({
  page,
}) => {
  const saves: unknown[] = [];
  await page.route(
    (url) => adminPath(url) === endpoint + '/common',
    (route) => {
      saves.push(route.request().postDataJSON());
      return route.fulfill({ json: { data: { revision: 4 } } });
    },
  );
  await button(page, '질문 관리').click();
  await page.getByText(/초안과 게시 이력/).click();
  await button(page, 'v2 초안 불러오기').click();
  await expect(page.getByLabel('1. 직접 수정')).toHaveValue('입장 방법은?');
  await button(page, '2번 질문 위로').click();
  await expect(page.getByLabel(/1\. 알아두면 좋은 점/)).toHaveValue(tips.text);
  await page.getByRole('checkbox', { name: '숨김' }).first().check();
  await expect(page.getByText('질문 편집 · 1개 표시')).toBeVisible();
  await page.getByLabel('변경 사유').fill('  검토 예정  ');
  await page.route(
    (url) => adminPath(url) === endpoint,
    (route) => route.fulfill({ json: { data: { ...library, revision: 4 } } }),
  );
  await button(page, '초안 저장').click();
  await expect(page.getByText('초안 저장 완료 · v4')).toBeVisible();
  await expect(page.getByLabel('1. 기본값')).toHaveValue(visit.text);
  expect(saves).toEqual([
    {
      action: 'draft',
      revision: 3,
      reason: '검토 예정',
      questions: [{ ...tips, hidden: true }, ...draft.questions],
    },
  ]);
});

test('미리보기 뒤 질문을 고치면 이전 확인을 폐기하고 새 비교와 사유를 거쳐 게시한다', async ({
  page,
}) => {
  const edited = { ...visit, text: '동문 입장 마감은?' };
  const saves: unknown[] = [];
  await page.route(
    (url) => adminPath(url) === endpoint + '/common/preview',
    (route) => {
      const { questions } = route.request().postDataJSON();
      return route.fulfill({
        json: { data: { questions, affected: 2, prompt: questions[0].text } },
      });
    },
  );
  await page.route(
    (url) => adminPath(url) === endpoint + '/common',
    (route) => {
      saves.push(route.request().postDataJSON());
      return route.fulfill({ json: { data: { revision: 4 } } });
    },
  );
  await button(page, '질문 관리').click();
  const preview = button(page, '변경 비교 및 미리보기');
  const confirm = button(page, '게시 확인');
  await preview.click();
  await expect(confirm).toBeDisabled();
  await page.getByLabel('1. 기본값').fill(edited.text);
  await expect(confirm).toHaveCount(0);
  await preview.click();
  await expect(page.getByText(/전체 분류 중 2개 분류/)).toBeVisible();
  await page.getByText(/조사 질문과 화면 예시/).click();
  await page.getByLabel('예시 장소').fill('온천공원');
  await page.getByLabel('예시 방문일').fill('2026-12-30');
  await expect(page.getByText('온천공원 · 2026-12-30')).toBeVisible();
  await expect(page.locator('pre').filter({ hasText: edited.text })).toBeVisible();
  await page.getByLabel('변경 사유').fill('동문 추가');
  expect(saves).toHaveLength(0);
  await page.route(
    (url) => adminPath(url) === endpoint,
    (route) =>
      route.fulfill({ json: { data: { ...library, revision: 4, questions: [edited, tips] } } }),
  );
  await confirm.click();
  await expect(page.getByText('게시 완료 · v4')).toBeVisible();
  await expect(page.getByText(/질문 관리 · v4/)).toBeVisible();
  await expect(confirm).toHaveCount(0);
  expect(saves).toEqual([
    { action: 'publish', revision: 3, reason: '동문 추가', questions: [edited, tips] },
  ]);
});

test('이전 게시본 복구는 초안과 구분하여 선택한 판으로만 비교한다', async ({ page }) => {
  const previews: unknown[] = [];
  await page.route(
    (url) => adminPath(url) === endpoint + '/common/preview',
    (route) => {
      previews.push(route.request().postDataJSON());
      return route.fulfill({
        json: { data: { questions: draft.questions, affected: 1, prompt: '입장 방법은?' } },
      });
    },
  );
  await button(page, '질문 관리').click();
  await page.getByText(/초안과 게시 이력/).click();
  await expect(button(page, 'v2 이전 버전 복구')).toHaveCount(0);
  await button(page, 'v1 이전 버전 복구').click();
  await expect(
    page.getByRole('heading', { name: /이전 버전 복구 v1 · 게시 전 비교/ }),
  ).toBeVisible();
  await expect(button(page, '이전 버전 복구 확인')).toBeDisabled();
  expect(previews).toEqual([
    { action: 'restore', revision: 3, restore_revision: 1, reason: '미리보기' },
  ]);
});

test('질문 게시 충돌 시 재전송을 막고 로컬 입력과 최신 적용본을 함께 보여 준다', async ({
  page,
}) => {
  await page.route(
    (url) => adminPath(url) === endpoint + '/common/preview',
    (route) =>
      route.fulfill({
        json: {
          data: {
            questions: route.request().postDataJSON().questions,
            affected: 2,
            prompt: '방문',
          },
        },
      }),
  );
  await page.route(
    (url) => adminPath(url) === endpoint + '/common',
    (route) =>
      route.fulfill({
        status: 409,
        json: { error: { code: 'CONFLICT', message: '질문 변경 충돌' } },
      }),
  );
  await button(page, '질문 관리').click();
  await page.getByLabel('1. 기본값').fill('야간 입장 시간은?');
  await page.getByLabel('변경 사유').fill('야간 개장');
  await button(page, '변경 비교 및 미리보기').click();
  await button(page, '게시 확인').click();
  await expect(page.getByText(/다른 편집이 저장되었습니다/)).toBeVisible();
  await expect(button(page, '게시 확인')).toBeDisabled();
  await page.route(
    (url) => adminPath(url) === endpoint,
    (route) =>
      route.fulfill({
        json: {
          data: {
            ...library,
            revision: 5,
            questions: [{ ...visit, text: '주간 입장 시간은?' }, tips],
          },
        },
      }),
  );
  await button(page, '최신 판 다시 불러오기').click();
  await expect(page.getByText(/질문 관리 · v5/)).toBeVisible();
  await expect(page.getByText('충돌 전 입력 · 야간 개장')).toBeVisible();
  await expect(page.getByText('야간 입장 시간은?', { exact: true })).toBeVisible();
  await expect(page.getByLabel('1. 직접 수정')).toHaveValue('주간 입장 시간은?');
  await expect(button(page, '게시 확인')).toHaveCount(0);
});

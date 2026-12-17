import { expect, type Locator, type TestInfo } from '@playwright/test';

/** 같은 방향의 판매 목록과 추천 순서가 다른 응답. */
export const menuFood = {
  std_rest_code: '000123',
  rest_area_name: '평택휴게소',
  menu_count: 5,
  source_collected_at: '2026-12-16T06:00:00Z',
  menus: [
    { name: '평택 우동', price: 7500, tags: ['recommended'] },
    { name: '한우국밥', price: 11000, tags: ['best'] },
    { name: '수제 등심돈가스', price: 10500 },
    { name: '돌솥 산채비빔밥', price: 9500 },
    { name: '호두과자', price: 4000 },
  ],
  recommended_menus: ['수제 등심돈가스', '한우국밥'],
  menu_recommendations: [
    { name: '수제 등심돈가스', matched: true },
    { name: '평택 쌀도넛', matched: false },
    { name: '한우국밥', matched: true },
  ],
};

export async function expectFoodPicks(sheet: Locator, testInfo: TestInfo) {
  const section = sheet.getByTestId('rest-area-food');
  const list = section.getByRole('list', { name: 'AI 추천 메뉴' });
  await expect(list.getByRole('listitem')).toHaveText(menuFood.recommended_menus);
  await expect(section.getByTestId('rest-area-food-all').getByRole('listitem')).toHaveCount(5);
  const unlisted = section.getByRole('list', { name: 'AI 추천 · 공식 메뉴 미확인' });
  await expect(unlisted).toHaveText('평택 쌀도넛');
  await expect(section.getByTestId('rest-area-food-all')).not.toContainText('평택 쌀도넛');
  await list.scrollIntoViewIfNeeded();
  await expect(list).toBeInViewport();
  expect(await section.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await testInfo.attach('추천 메뉴', {
    body: await section.screenshot({
      path: testInfo.outputPath('section.png'),
      animations: 'disabled',
    }),
    contentType: 'image/png',
  });
}

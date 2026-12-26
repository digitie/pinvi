import type { RestAreaFood } from '@pinvi/schemas';

export const restAreaFood: RestAreaFood = {
  rest_area_name: '솔빛휴게소(강릉 방향)',
  std_rest_code: '123456',
  menu_count: 4,
  menus: [
    { name: '어묵우동', tags: [] },
    { name: '황태해장국', tags: [] },
    { name: '돌솥비빔밥', tags: [] },
    { name: '돈가스', tags: ['recommended'] },
  ],
  recommended_menus: ['황태해장국', '돌솥비빔밥', '어묵우동'],
  featured: [],
  seasonal: [],
  source_collected_at: '2026-12-17T09:00:00+09:00',
  attribution: '한국도로공사',
};

export const mixedFood: RestAreaFood = {
  ...restAreaFood,
  recommended_menus: undefined,
  menu_recommendations: [
    { name: '황태해장국', matched: true },
    { name: '들깨칼국수', matched: false },
    { name: '돌솥비빔밥', matched: true },
  ],
};

export const unmatchedFood: RestAreaFood = {
  ...restAreaFood,
  recommended_menus: [],
  menu_recommendations: [
    { name: '감자옹심이', matched: false },
    { name: '곤드레나물밥', matched: false },
    { name: '메밀전병', matched: false },
  ],
};

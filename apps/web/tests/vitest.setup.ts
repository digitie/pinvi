// RTL matchers (toBeInTheDocument 등). vitest 4 마이그레이션에서 node 환경을 제거하고
// 모든 테스트를 jsdom 단일 환경으로 통일했으므로, 이 setup은 전 테스트에 matcher만 등록한다.
import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import { afterAll, vi } from 'vitest';

// 바쁜 PC에서는 관리 화면을 처음 그리는 데 기본값 1초를 넘긴다. 나타날 것을 기다리는 시간만 늘린다(시험 하나의 제한은 5초).
configure({ asyncUtilTimeout: 4000 });

// jsdom에는 matchMedia가 없다. 시험이 따로 정하지 않으면 데스크톱 폭으로 본다.
// 서버 코드 시험(`@vitest-environment node`)에는 window가 없다.
if (typeof window !== 'undefined') {
  window.matchMedia ??= (query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList;
}

// 뒤로 가기 부품은 창이 닫히고 20ms 뒤에 방문 기록을 정리한다. 그 전에 jsdom이 사라지면 오류가 난다.
afterAll(async () => {
  vi.useRealTimers();
  await new Promise((resolve) => setTimeout(resolve, 60));
});

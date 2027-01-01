import { useEffect } from 'react';

// 지도 위에 창, 상세, 카드를 연 횟수. 늦게 도착한 위치가 그 사이 연 것을 밀어내지 않게 한다.
let opened = 0;

/** 지도 위에 열리는 것은 모두 부른다. */
export function useOpened(active = true) {
  useEffect(() => {
    if (active) opened += 1;
  }, [active]);
}

/** 지금부터 다른 것을 열었는지 알려 주는 함수를 돌려준다. */
export function watchOpened() {
  const before = opened;
  return () => opened !== before;
}

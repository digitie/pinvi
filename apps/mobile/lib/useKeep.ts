import { useEffect, useLayoutEffect, useRef } from 'react';

/** 화면을 내리는 순간의 값을 넘긴다. 다른 페이지에 다녀와도 보던 상태로 다시 열 때 쓴다. */
export function useKeep<T>(value: T, keep: (value: T) => void) {
  const latest = useRef({ value, keep });
  useLayoutEffect(() => {
    latest.current = { value, keep };
  });
  useEffect(() => () => latest.current.keep(latest.current.value), []);
}

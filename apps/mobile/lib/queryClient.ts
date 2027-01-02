import { QueryClient } from '@tanstack/react-query';

/** 화면 밖에 둔다. Android가 화면만 새로 만들어도 읽은 자료가 남아 로딩 없이 보인다. */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});

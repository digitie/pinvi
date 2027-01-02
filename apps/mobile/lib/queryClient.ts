import { QueryClient } from '@tanstack/react-query';

/** 화면 밖에 둔다. Android가 화면만 새로 만들어도 읽은 자료가 남아 로딩 없이 보인다. */
export const queryClient = new QueryClient({
  // 오래 다녀온 뒤 화면이 새로 만들어져도 남게 보던 자리(`lib/lastSeen.ts`)와 같이 30분 둔다.
  defaultOptions: { queries: { retry: 1, staleTime: 30_000, gcTime: 30 * 60_000 } },
});

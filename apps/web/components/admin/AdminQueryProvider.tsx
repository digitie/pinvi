'use client';

import { queryKeys } from '@pinvi/api-client';
import { type ReactNode, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AdminIdentityBody } from '@/lib/admin-identity';

/**
 * Admin 전용 TanStack Query provider. 모바일 `_layout.tsx`와 같은 기본값을 쓴다.
 * root layout을 침범하지 않도록 admin 레이아웃에서만 마운트한다(다른 route group은 raw fetch 유지).
 */
export function AdminQueryProvider({
  children,
  initialIdentity,
}: {
  children: ReactNode;
  initialIdentity?: AdminIdentityBody;
}) {
  const [client] = useState(() => {
    const cache = new QueryClient({
      defaultOptions: {
        queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: false },
      },
    });
    // 계정 전환을 확인한 응답만 이어받는다. 이전 계정의 다른 조회나 변경 내역은 복사하지 않는다.
    if (initialIdentity) cache.setQueryData(queryKeys.admin.me(), initialIdentity);
    return cache;
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

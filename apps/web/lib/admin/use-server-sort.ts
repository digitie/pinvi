import { useState } from 'react';
import {
  ADMIN_SORTS,
  type AdminSortKey,
  type AdminSortList,
  type AdminSortOrder,
  type AdminSortParams,
} from '@pinvi/api-client';

/**
 * 관리 목록의 서버 정렬 상태. `params`는 목록 요청에, `serverSort`는 `AdminTable`에 준다.
 *
 * 고르기 전에는 정렬을 보내지 않아 서버의 기본 차례를 받고, 머리글에는 그 기본 차례를 표시한다.
 * 기본 차례가 표에 없는 칸이면 `initial`은 null이고, 고를 때까지 표시된 칸이 없다.
 * `onSorted`에는 1쪽으로 돌아가는 일처럼 정렬이 바뀔 때 함께 할 일을 준다.
 */
export function useServerSort<L extends AdminSortList>(
  list: L,
  initial: { key: AdminSortKey<L>; order: AdminSortOrder } | null,
  onSorted?: (params: AdminSortParams<L>) => void,
) {
  const [params, setParams] = useState<AdminSortParams<L>>({});
  return {
    params,
    serverSort: {
      key: (params.sort ?? initial?.key ?? '') as string,
      order: params.sort ? (params.order ?? 'asc') : (initial?.order ?? 'asc'),
      onChange: (key: string, order: AdminSortOrder) => {
        const allowed: readonly string[] = ADMIN_SORTS[list];
        if (!allowed.includes(key)) {
          // 서버가 모르는 이름이다. 보내면 목록이 통째로 실패하므로 지금 차례를 그대로 둔다.
          console.warn(`[admin/${list}] 알 수 없는 정렬 키: ${key}`);
          return;
        }
        const next = { sort: key as AdminSortKey<L>, order };
        setParams(next);
        onSorted?.(next);
      },
    },
  };
}

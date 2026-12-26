import { adminErrorText } from '@/lib/errorText';

/** 목록 조회에서 `AdminTable`이 쓰는 것. react-query의 조회 결과가 그대로 맞는다. */
interface ListQuery {
  isError: boolean;
  error: unknown;
  isLoading: boolean;
  isPlaceholderData: boolean;
  refetch: () => Promise<unknown>;
}

/**
 * 조회 결과를 `AdminTable`의 상태 속성으로 바꾼다. `<AdminTable {...tableLoad(query, '…')} />`로 쓴다.
 *
 * `title`은 무엇을 받지 못했는지 한 문장이다. 서버의 문장과 요청 번호는 그 아래에 붙는다.
 */
export function tableLoad(query: ListQuery, title: string) {
  return {
    loading: query.isLoading,
    updating: query.isPlaceholderData,
    isError: query.isError,
    error: query.isError
      ? {
          title,
          message: adminErrorText(query.error, '서버가 응답하지 않았거나 요청이 거부되었습니다.'),
        }
      : null,
    onRetry: () => query.refetch(),
  };
}

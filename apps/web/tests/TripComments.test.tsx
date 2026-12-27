import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor, fireEvent } from '@testing-library/react';
import { ApiError } from '@pinvi/api-client';
import { TripComments } from '@/components/trips/TripComments';

const api = vi.hoisted(() => ({
  listComments: vi.fn(),
  listSharedComments: vi.fn(),
  createSharedComment: vi.fn(),
  deleteSharedComment: vi.fn(),
  deleteComment: vi.fn(),
  me: vi.fn(),
}));
vi.mock('@pinvi/api-client', async (original) => ({
  ...(await original<typeof import('@pinvi/api-client')>()),
  tripApi: () => api,
  authApi: () => ({ me: api.me }),
}));
vi.mock('@/lib/api', () => ({ apiClient: {}, sharedApiClient: {} }));
const comment = {
  comment_id: 'c1',
  author_user_id: 'author',
  body: '첫 의견',
  created_at: '2026-11-03T09:00:00+09:00',
};
beforeEach(() => {
  vi.clearAllMocks();
  api.me.mockResolvedValue({ user_id: 'owner' });
  api.listComments.mockResolvedValue([comment]);
  api.listSharedComments.mockResolvedValue([comment]);
});

describe('댓글 권한과 갱신', () => {
  it('작성자가 아닌 소유자에게도 삭제 버튼을 표시한다', async () => {
    render(<TripComments tripId="t1" ownerUserId="owner" />);
    expect(await screen.findByLabelText('댓글 삭제')).toBeInTheDocument();
  });
  it('지울 댓글을 보여 주고 확인한 뒤에만, 한 번만 지운다', async () => {
    let finish!: () => void;
    api.deleteComment.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    render(<TripComments tripId="t1" ownerUserId="owner" />);
    fireEvent.click(await screen.findByLabelText('댓글 삭제'));
    expect(screen.getByTestId('trip-comment-delete')).toHaveTextContent('첫 의견');
    expect(api.deleteComment).not.toHaveBeenCalled();
    const confirm = screen.getByTestId('trip-comment-delete-confirm');
    confirm.focus();
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(confirm).toHaveAttribute('aria-disabled', 'true'));
    fireEvent.click(confirm);
    expect(api.deleteComment).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveFocus();
    await act(async () => {
      finish();
    });
    expect(screen.queryByTestId('trip-comment-delete')).not.toBeInTheDocument();
  });
  it('comment 이벤트의 refreshKey가 바뀌면 목록을 다시 읽는다', async () => {
    const { rerender } = render(<TripComments tripId="t1" refreshKey={0} />);
    await screen.findByText('첫 의견');
    api.listComments.mockResolvedValue([
      comment,
      { ...comment, comment_id: 'c2', body: '새 의견' },
    ]);
    rerender(<TripComments tripId="t1" refreshKey={1} />);
    expect(await screen.findByText('새 의견')).toBeInTheDocument();
    expect(api.me).toHaveBeenCalledTimes(1);
  });
  it('늦게 끝난 이전 조회는 최신 댓글을 덮어쓰지 않는다', async () => {
    let resolveOld!: (value: (typeof comment)[]) => void;
    let resolveNew!: (value: (typeof comment)[]) => void;
    api.listComments.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
    );
    api.listComments.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveNew = resolve;
      }),
    );
    const { rerender } = render(<TripComments tripId="t1" refreshKey={0} />);
    rerender(<TripComments tripId="t1" refreshKey={1} />);
    await act(async () => {
      resolveNew([{ ...comment, body: '최신 의견' }]);
    });
    expect(await screen.findByText('최신 의견')).toBeInTheDocument();
    await act(async () => {
      resolveOld([comment]);
    });
    expect(screen.getByText('최신 의견')).toBeInTheDocument();
    expect(screen.queryByText('첫 의견')).not.toBeInTheDocument();
  });
  it('401이어도 공유 댓글 초안을 유지하고 재로그인을 안내한다', async () => {
    api.createSharedComment.mockRejectedValueOnce(
      new ApiError('TOKEN_INVALID', '로그인 필요', 401),
    );
    render(<TripComments tripId="t1" sharedViewerId="author" sharedToken="share" />);
    await screen.findByText('첫 의견');
    fireEvent.change(screen.getByLabelText('댓글 입력'), { target: { value: '댓글 초안' } });
    fireEvent.click(screen.getByRole('button', { name: '작성' }));
    await screen.findByRole('alert');
    expect(screen.getByLabelText('댓글 입력')).toHaveValue('댓글 초안');
    expect(screen.getByRole('link', { name: '새 탭에서 로그인' })).toHaveAttribute(
      'target',
      '_blank',
    );
  });
  it('공유 댓글은 토큰 범위 API로 읽고 작성한다', async () => {
    render(<TripComments tripId="t1" sharedViewerId="author" sharedToken="share-token" />);
    await screen.findByText('첫 의견');
    fireEvent.change(screen.getByLabelText('댓글 입력'), { target: { value: '공유 의견' } });
    fireEvent.click(screen.getByRole('button', { name: '작성' }));
    await waitFor(() =>
      expect(api.createSharedComment).toHaveBeenCalledWith('t1', 'share-token', {
        body: '공유 의견',
        target_type: 'trip',
      }),
    );
    expect(api.listComments).not.toHaveBeenCalled();
  });
});

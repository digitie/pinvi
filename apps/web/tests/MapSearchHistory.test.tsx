import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { MapSearchBox } from '@/components/map/MapSearchBox';

const me = vi.fn();
const searchPlaces = vi.fn();
vi.mock('@/lib/api', () => ({ apiClient: {}, sharedApiClient: {} }));
vi.mock('@pinvi/api-client', () => ({
  authApi: () => ({ me }),
  geoApi: () => ({ searchPlaces }),
}));

beforeEach(() => {
  localStorage.clear();
  me.mockResolvedValue({ user_id: 'a' });
  searchPlaces.mockResolvedValue({ results: [], degraded_sources: [] });
});

function open() {
  const view = render(<MapSearchBox variant="floating" onSelect={vi.fn()} />);
  act(() => screen.getByLabelText('장소·주소 검색').focus());
  return view;
}

async function submit(value: string) {
  fireEvent.change(screen.getByLabelText('장소·주소 검색'), { target: { value } });
  fireEvent.submit(screen.getByRole('search'));
  fireEvent.click(await screen.findByLabelText('검색어 지우기'));
}

it('계정별로 보관하고 최근 항목 재검색과 개별·전체 삭제를 지원한다', async () => {
  const first = open();
  await submit(' 서울역 ');
  await submit('부산역');
  first.unmount();
  me.mockResolvedValue({ user_id: 'b' });
  const second = open();
  await submit('대전역');
  await screen.findByText('대전역');
  expect(screen.queryByText('서울역')).toBeNull();
  second.unmount();
  me.mockResolvedValue({ user_id: 'a' });
  open();
  fireEvent.click(await screen.findByText('서울역'));
  expect(searchPlaces).toHaveBeenLastCalledWith(
    expect.objectContaining({ q: '서울역' }),
    expect.anything(),
  );
  fireEvent.click(await screen.findByLabelText('검색어 지우기'));
  await waitFor(() =>
    expect(screen.getAllByLabelText(/역 삭제$/).map((el) => el.getAttribute('aria-label'))).toEqual(
      ['서울역 삭제', '부산역 삭제'],
    ),
  );
  fireEvent.click(screen.getByLabelText('서울역 삭제'));
  await waitFor(() => expect(screen.queryByText('서울역')).toBeNull());
  fireEvent.click(screen.getByText('전체 삭제'));
  await waitFor(() => expect(localStorage.length).toBe(1));
  expect(screen.queryByText('최근 검색어')).toBeNull();
});

it('익명 검색은 기기 기록을 읽거나 저장하지 않는다', async () => {
  me.mockRejectedValue(new Error('익명'));
  const read = vi.spyOn(Storage.prototype, 'getItem');
  open();
  await submit('서울역');
  await act(async () => {});
  expect(read).not.toHaveBeenCalled();
  read.mockRestore();
  expect(localStorage.length).toBe(0);
});

import { DetailPanel, DetailPanelHeader } from '@/components/map/DetailPanel';
import { useDetailSteps } from '@/lib/useDetailSteps';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { useStationTrail } from '@/lib/useStationTrail';

const stop = (id: string | null) => ({
  station_name: `${id}역`,
  identity_key: id,
  place: id === null ? null : { feature_id: id, coord: { lon: 127, lat: 37.5 } },
});

it('옮긴 순서의 반대로 하나씩 돌아가고, 장소가 바뀌면 지운다', () => {
  const { result, rerender } = renderHook(({ root }) => useStationTrail(root), {
    initialProps: { root: 'a' as string | null },
  });
  act(() => result.current.open(stop('b')));
  act(() => result.current.open(stop('a')));
  act(() => result.current.open(stop(null)));
  expect(result.current.stations.map((station) => station.featureId)).toEqual(['b', 'a']);
  act(() => result.current.back());
  expect(result.current.current).toEqual({
    featureId: 'b',
    name: 'b역',
    lngLat: [127, 37.5],
    lineKey: 'b',
  });
  rerender({ root: null });
  expect(result.current.current).toBeNull();
  rerender({ root: 'a' });
  expect(result.current.stations).toEqual([]);
});

it('고른 노선은 역마다 기억하고, 새로 열면 따라온 노선이다', () => {
  const { result, rerender } = renderHook(({ root }) => useStationTrail(root), {
    initialProps: { root: 'a' },
  });
  expect(result.current.lineKey).toBeNull();
  act(() => result.current.chooseLine('a-2'));
  act(() => result.current.open(stop('b')));
  expect(result.current.lineKey).toBe('b');
  act(() => result.current.chooseLine('b-2'));
  act(() => result.current.open(stop('c')));
  act(() => result.current.back());
  expect(result.current.lineKey).toBe('b-2');
  act(() => result.current.back());
  expect(result.current.lineKey).toBe('a-2');
  rerender({ root: 'z' });
  expect(result.current.lineKey).toBeNull();
});

function Detail() {
  const [opened, setOpened] = useState(false);
  const trail = useStationTrail(opened ? 'a' : null);
  const id = trail.current?.featureId ?? 'a';
  const steps = useDetailSteps(opened ? id : null);
  return (
    <>
      <button type="button" onClick={() => setOpened(true)}>
        처음 연 버튼
      </button>
      {opened && (
        <DetailPanel steps={steps} trail={trail} onClose={() => setOpened(false)} testId="panel">
          <div key={id}>
            <DetailPanelHeader steps={steps} title={id} testId="panel" />
            <button type="button" onClick={() => trail.open(stop(`${id}b`))}>
              다음 역
            </button>
          </div>
        </DetailPanel>
      )}
    </>
  );
}

it.each<[string, () => void]>([
  ['X', () => fireEvent.click(screen.getByRole('button', { name: '닫기' }))],
  [
    'Escape',
    () => {
      // 뒤로 가기처럼 앞에 보던 역으로 먼저 돌아간다.
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      expect(screen.getByRole('heading')).toHaveTextContent(/^a$/);
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    },
  ],
])(
  '옆 역에 갔다가 돌아와 다시 옮긴 뒤 %s로 닫아도 처음 연 버튼에 초점이 돌아간다',
  async (_name, close) => {
    render(<Detail />);
    const opener = screen.getByRole('button', { name: '처음 연 버튼' });
    const move = () => {
      const next = screen.getByRole('button', { name: '다음 역' });
      next.focus();
      fireEvent.click(next);
    };
    opener.focus();
    fireEvent.click(opener);
    const panel = screen.getByTestId('panel');
    move();
    expect(screen.getByRole('heading')).toHaveTextContent('ab');
    expect(panel).toHaveFocus();
    // 본문에 초점이 있을 때 앞 역으로 돌아가도 같다(브라우저의 뒤로 가기는 e2e가 본다).
    screen.getByRole('button', { name: '다음 역' }).focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.getByRole('heading')).toHaveTextContent(/^a$/);
    expect(panel).toHaveFocus();
    move();
    close();
    expect(screen.queryByTestId('panel')).toBeNull();
    await waitFor(() => expect(opener).toHaveFocus());
  },
);

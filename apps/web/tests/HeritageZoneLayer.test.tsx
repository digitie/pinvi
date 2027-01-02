import type { FeatureDetailCard } from '@pinvi/schemas';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect, type ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { HeritageZoneLayer } from '../components/map/HeritageZoneLayer';
import { InfoSections } from '../components/map/PlaceInfo';
import { mapMovedSinceOpen, noteUserMapMove, useShowHeritageZones } from '../lib/heritageZones';

const heritageZones = vi.hoisted(() => vi.fn());
const zoom = vi.hoisted(() => ({ now: 15 }));
/** 구역에 맞춰 지도를 옮기는 때마다, 그사이 사용자가 지도를 움직였는지. */
const fits = vi.hoisted(() => vi.fn());
/** 지도에 넘긴 점선 배열. 그릴 때마다 새 배열이면 선을 지우고 다시 얹는다. */
const dashes = vi.hoisted(() => new Set<number[]>());
vi.mock('@pinvi/api-client', async (original) => ({
  ...(await original<typeof import('@pinvi/api-client')>()),
  featureApi: () => ({ heritageZones }),
}));
vi.mock('@/components/map/vworldPrimitives', () => ({
  RouteLine: ({ id, color, dashArray }: { id: string; color: string; dashArray?: number[] }) => {
    if (dashArray) dashes.add(dashArray);
    return <i data-testid="line" data-id={id} data-color={color} data-dash={dashArray?.join()} />;
  },
  HeritageZoneFit: ({ lines }: { lines: unknown }) => {
    useEffect(() => fits(mapMovedSinceOpen()), [lines]);
    return null;
  },
  AtZoom: ({ min, children }: { min: number; children: ReactNode }) =>
    zoom.now >= min ? children : null,
  Marker: (props: { lngLat: number[]; anchor: string; children: ReactNode }) => (
    <b data-testid="label" data-at={props.lngLat.join()} data-anchor={props.anchor}>
      {props.children}
    </b>
  ),
}));

const ring = [
  [126.97, 37.57],
  [126.98, 37.57],
  [126.98, 37.58],
  [126.97, 37.57],
];
const zone = (kind: string) => ({
  title: '경복궁',
  zone: kind,
  geometry: { type: 'MultiPolygon', coordinates: [[ring]] },
});
const card = (feature_id: string, heritage_zones_available = true) =>
  ({ kind: 'place', feature_id, heritage_zones_available }) as FeatureDetailCard;

const section = {
  id: 'heritage-zones',
  title: '국가유산 구역',
  tone: 'plain' as const,
  blocks: [{ facts: [], rows: [{ title: '지정구역' }], days: [], bars: [] }],
};
function Detail({ card }: { card: FeatureDetailCard }) {
  useShowHeritageZones(card);
  return <InfoSections sections={[section]} />;
}
const view = (shown: FeatureDetailCard | null, map = true) => (
  <>
    {shown && <Detail card={shown} />}
    {map && <HeritageZoneLayer onMove={() => {}} />}
  </>
);
const LEGAL = /참고용이며 법적 효력이 없습니다/;
const FAILED = '구역을 지도에 표시하지 못했습니다.';
const ids = () => screen.queryAllByTestId('line').map(({ dataset }) => dataset.id);
/** 답이 화면에 반영될 때까지. 없어야 할 것을 확인하기 전에 기다린다. */
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 20)));

beforeEach(() => {
  heritageZones.mockReset();
  fits.mockReset();
  zoom.now = 15;
});

it('상세를 연 동안만 지정구역과 보호구역의 선을 그린다', async () => {
  heritageZones.mockResolvedValue({ zones: [zone('designated'), zone('buffer')] });
  const { rerender } = render(view(card('palace')));
  await waitFor(() => expect(ids()).toHaveLength(4));
  const buffer = screen
    .getAllByTestId('line')
    .find(({ dataset }) => dataset.id === 'pinvi-heritage-buffer');
  expect(buffer?.dataset.dash).toBe('2,3');
  const labels = screen
    .getAllByTestId('label')
    .map(({ textContent, dataset }) => [textContent, dataset.at, dataset.anchor]);
  // 두 이름이 서로를 가리지 않게 북쪽 위와 남쪽 아래에 나눈다.
  expect(labels).toEqual([
    ['보호구역', '126.98,37.58', 'bottom'],
    ['지정구역', '126.97,37.57', 'top'],
  ]);
  rerender(view(card('palace')));
  expect(dashes.size).toBe(1);
  rerender(view(null));
  expect(ids()).toEqual([]);
});

it('구역을 그리면 지도를 한 번 맞추고, 읽는 사이 사용자가 지도를 움직였으면 그대로 둔다', async () => {
  let answer: (value: unknown) => void = () => {};
  const zones = { zones: [zone('designated')] };
  heritageZones.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  const { rerender } = render(view(card('palace')));
  await settle();
  act(() => answer(zones));
  await waitFor(() => expect(fits.mock.calls).toEqual([[false]]));
  rerender(view(card('palace')));
  rerender(view(null));
  noteUserMapMove(); // 앞 장소를 닫고 움직인 것은 세지 않는다.
  await settle();
  rerender(view(card('temple')));
  await settle();
  noteUserMapMove();
  act(() => answer(zones));
  await waitFor(() => expect(fits.mock.calls).toEqual([[false], [true]]));
});

it('다음 장소를 열면 앞 장소의 늦은 답을 그리지 않는다', async () => {
  const answers: Record<string, (value: unknown) => void> = {};
  heritageZones.mockImplementation(
    (id: string) => new Promise((resolve) => (answers[id] = resolve)),
  );
  const { rerender } = render(view(card('first')));
  rerender(view(card('second')));
  answers.second?.({ zones: [zone('designated')] });
  await waitFor(() => expect(ids()).toHaveLength(2));
  answers.first?.({ zones: [zone('designated'), zone('buffer')] });
  await settle();
  expect(ids()).toHaveLength(2);
});

it('구역이 작게 보이면 이름만 숨긴다', async () => {
  zoom.now = 9;
  heritageZones.mockResolvedValue({ zones: [zone('designated')] });
  render(view(card('palace')));
  await waitFor(() => expect(ids()).toHaveLength(2));
  expect(screen.queryByTestId('label')).toBeNull();
});

it('선에 대한 말은 지도에 그렸을 때만 하고, 그리지 못했으면 다시 시도할 수 있다', async () => {
  heritageZones.mockResolvedValue({ zones: [zone('designated')] });
  const { rerender } = render(view(card('palace'), false));
  await settle();
  expect(screen.queryByText(LEGAL)).toBeNull();
  rerender(view(card('palace')));
  expect(screen.getByText(LEGAL)).toHaveTextContent(/^빨간 선은 지정구역입니다/);

  heritageZones.mockRejectedValueOnce(new Error('끊김'));
  rerender(view(card('temple')));
  expect(screen.queryByText(LEGAL)).toBeNull();
  expect(screen.queryByText(FAILED)).toBeNull(); // 아직 읽는 중이다.
  expect(await screen.findByText(FAILED)).toBeInTheDocument();
  expect(screen.queryByText(LEGAL)).toBeNull();
  fireEvent.click(screen.getByText('다시 시도'));
  await waitFor(() => expect(ids()).toHaveLength(2));
  expect(screen.getByText(LEGAL)).toBeInTheDocument();
});

it('구역이 없는 장소는 부르지 않고, 읽지 못하면 선만 없다', async () => {
  const { rerender } = render(view(card('cafe', false)));
  expect(heritageZones).not.toHaveBeenCalled();
  heritageZones.mockRejectedValue(new Error('끊김'));
  rerender(view(card('palace')));
  await waitFor(() => expect(heritageZones).toHaveBeenCalledOnce());
  await settle();
  expect(ids()).toEqual([]);
});

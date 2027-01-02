import type { FeatureDetailCard } from '@pinvi/schemas';
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { HeritageZoneLayer } from '../components/map/HeritageZoneLayer';
import { useShowHeritageZones } from '../lib/heritageZones';

const heritageZones = vi.hoisted(() => vi.fn());
vi.mock('@pinvi/api-client', async (original) => ({
  ...(await original<typeof import('@pinvi/api-client')>()),
  featureApi: () => ({ heritageZones }),
}));
vi.mock('@/components/map/vworldPrimitives', () => ({
  RouteLine: ({ id, color, dashArray }: { id: string; color: string; dashArray?: number[] }) => (
    <i data-testid="line" data-id={id} data-color={color} data-dash={dashArray?.join()} />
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

function Detail({ card }: { card: FeatureDetailCard }) {
  useShowHeritageZones(card);
  return null;
}
const view = (shown: FeatureDetailCard | null) => (
  <>
    {shown && <Detail card={shown} />}
    <HeritageZoneLayer />
  </>
);
const ids = () => screen.queryAllByTestId('line').map(({ dataset }) => dataset.id);

beforeEach(() => {
  heritageZones.mockReset();
});

it('상세를 연 동안만 지정구역과 보호구역의 선을 그린다', async () => {
  heritageZones.mockResolvedValue({ zones: [zone('designated'), zone('buffer')] });
  const { rerender } = render(view(card('palace')));
  await waitFor(() => expect(ids()).toHaveLength(4));
  const buffer = screen
    .getAllByTestId('line')
    .find(({ dataset }) => dataset.id === 'pinvi-heritage-buffer');
  expect(buffer?.dataset.dash).toBe('2,3');
  rerender(view(null));
  expect(ids()).toEqual([]);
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
  await Promise.resolve();
  expect(ids()).toHaveLength(2);
});

it('구역이 없는 장소는 부르지 않고, 읽지 못하면 선만 없다', async () => {
  const { rerender } = render(view(card('cafe', false)));
  expect(heritageZones).not.toHaveBeenCalled();
  heritageZones.mockRejectedValue(new Error('끊김'));
  rerender(view(card('palace')));
  await waitFor(() => expect(heritageZones).toHaveBeenCalledOnce());
  expect(ids()).toEqual([]);
});

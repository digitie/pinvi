import type { FeatureDetailCard } from '@pinvi/schemas';
import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { FeatureDetailModalController } from '../components/map/FeatureDetailModalController';
import { useStationTrail } from '../lib/useStationTrail';

const h = vi.hoisted(() => ({ card: null as unknown, asked: [] as (string | null)[] }));
vi.mock('@/lib/useFeatureDetailCard', () => ({
  useFeatureDetailCard: () => ({ card: h.card, loading: false, error: null }),
}));
vi.mock('@/lib/useFeatureWeather', () => ({
  useFeatureWeather: (id: string | null) => {
    h.asked.push(id);
    return id === null
      ? null
      : {
          feature_id: id,
          source_styles: [],
          metrics: [],
          alert_check: { last_success_at: '2027-01-01T21:10:00Z', last_alerts: ['강풍주의보'] },
        };
  },
}));
vi.mock('@pinvi/api-client', async (original) => ({
  ...(await original<typeof import('@pinvi/api-client')>()),
  featureApi: () => ({ safety: () => new Promise(() => undefined) }),
}));
vi.mock('@/components/map/FeatureDetailCardBody', () => ({ FeatureDetailCardBody: () => null }));
vi.mock('@/components/weather/WeatherForecastPopup', () => ({ WeatherForecastBody: () => null }));
vi.mock('@/components/weather/WeatherBadge', () => ({ WeatherBadge: () => null }));

/** 여행 지도처럼 날씨를 물으라는 값을 넘기지 않는다. */
function Detail() {
  const trail = useStationTrail('t1');
  return <FeatureDetailModalController featureId="t1" trail={trail} onClose={() => undefined} />;
}
const card = (over: Partial<FeatureDetailCard>) =>
  ({
    feature_id: 't1',
    kind: 'route',
    name: '백운대 코스',
    degraded_providers: [],
    ...over,
  }) as FeatureDetailCard;

beforeEach(() => {
  h.asked = [];
});

it('여는 화면이 알려 주지 않아도 탐방로의 상세는 기상특보를 확인하지 못했다고 알린다', () => {
  h.card = card({ safety_available: true });
  render(<Detail />);
  expect(screen.getByRole('button', { name: /기상특보 확인 안 됨.*강풍주의보/ })).toBeVisible();
});

it('출발 전에 확인할 곳이 아닌 길은 날씨를 묻지 않는다', () => {
  h.card = card({ safety_available: false });
  render(<Detail />);
  expect(new Set(h.asked)).toEqual(new Set([null]));
});

import type {
  PlaceSearchResult,
  PlaceSearchResponse,
  WeatherMarkersInBoundsResponse,
} from '@pinvi/schemas';
import { resolveMarkerStyle } from './marker';

/**
 * 도시/지역 스케일부터 weather marker를 표시한다(T-368). 전국 스케일(zoom<8)에서는
 * `kor-travel-weather`의 반경 상한(500km)을 bbox 한 번으로 못 덮어 서버가 항상 빈
 * 목록을 돌려준다 — 클라이언트에서도 같은 문턱으로 미리 걸러 무의미한 호출을 줄인다.
 */
export const MIN_WEATHER_MARKER_ZOOM = 8;
export const MAP_SEARCH_MAX_CHARS = 120;
export const MAP_SEARCH_MIN_CHARS = 2;
export const MAP_SEARCH_DELAY_MS = 250;
export const mapSearchSources = {
  feature: '장소',
  my_poi: '내 여행',
  address: '주소',
  kakao: '카카오',
  naver: '네이버 검색',
} satisfies Record<PlaceSearchResult['source'], string>;

export function mapSearchParams(term: string, bbox: string | null) {
  return { q: term.trim(), limit: 8, bbox };
}

export function mapSearchEmpty(data: PlaceSearchResponse) {
  return data.degraded_sources.some((source) => source === 'features' || source === 'addresses')
    ? '일부 검색이 응답하지 않아 결과를 확인하지 못했습니다.'
    : '검색 결과가 없습니다.';
}

export function searchMarkerStyle(result: PlaceSearchResult) {
  return resolveMarkerStyle({
    upstreamColor: result.marker_color,
    upstreamIcon: result.marker_icon,
    upstreamCategory: result.category,
  });
}

export function groupByMapPosition<T>(
  points: readonly T[],
  coordinate: (point: T) => readonly number[],
) {
  const grouped = new Map<string, T[]>();
  for (const point of points) {
    const key = coordinate(point).join(',');
    const existing = grouped.get(key);
    if (existing) existing.push(point);
    else grouped.set(key, [point]);
  }
  return grouped;
}

export function searchResultCategory(result: PlaceSearchResult): string | null {
  if (result.category_label) return result.category_label;
  return result.source === 'feature' ? null : (result.category ?? null);
}

export function toWeatherPoints(data: WeatherMarkersInBoundsResponse) {
  return data.items.map((m) => ({
    id: `weather:${m.location_id}`,
    lngLat: [m.coord.lon, m.coord.lat] as [number, number],
    kind: 'weather' as const,
    locationId: m.location_id,
    title: m.name,
    temperatureC: m.temperature_c,
    condition: m.condition,
    provider: m.provider ?? null,
  }));
}

export type WeatherMapPoint = ReturnType<typeof toWeatherPoints>[number];
export const PROVIDER_LABELS: Readonly<Record<string, string>> = {
  'python-kma-api': '기상청',
  'python-airkorea-api': '환경공단',
  'python-khoa-api': '국립해양조사원',
  'python-krforest-api': '산림청',
  'python-krex-api': '한국도로공사',
  openweathermap: 'OpenWeatherMap',
  weatherapi: 'WeatherAPI',
  open_meteo: 'Open-Meteo',
  wttr_in: 'wttr.in',
};

export function providerLabel(provider: string | null | undefined): string | null {
  if (!provider) return null;
  return PROVIDER_LABELS[provider] ?? provider;
}

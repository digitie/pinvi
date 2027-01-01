import { mapWeather } from './mapControl';
import { useQuery } from '@tanstack/react-query';
import { weatherApi } from '@pinvi/api-client';
import {
  conditionLabel,
  clampZoom,
  MIN_WEATHER_MARKER_ZOOM,
  providerLabel,
  toWeatherPoints,
  type WeatherMapPoint,
} from '@pinvi/domain';
import { apiClient } from '../lib/api';
import { exploreBbox, type MapCamera } from '../lib/cameraBbox';
import type { PlatformMarkerItem } from './VWorldMap.types';
import { Body, Button, Card, Muted, Subheading } from './ui';

const conditions = { sunny: 'clear', cloudy: 'cloudy', rainy: 'rain', snowy: 'snow' } as const;
export function useExploreWeather(
  camera: MapCamera | null,
  settled: MapCamera | null,
  selected: WeatherMapPoint | undefined,
) {
  // 축소 직후에는 이전 화면의 결과를 기다리지 않고 숨긴다.
  const zoom = settled ? clampZoom(settled.zoom) : 0;
  const bbox =
    settled &&
    camera &&
    clampZoom(camera.zoom) >= MIN_WEATHER_MARKER_ZOOM &&
    zoom >= MIN_WEATHER_MARKER_ZOOM
      ? exploreBbox(settled)
      : null;
  const result = useQuery({
    queryKey: ['map-weather', bbox, zoom],
    queryFn: ({ signal }) =>
      weatherApi(apiClient).markersInBounds({ bbox: bbox!, zoom }, { signal }),
    enabled: !!bbox,
    select: toWeatherPoints,
    staleTime: 60000,
    gcTime: 60000,
    retry: false,
  });
  const points = bbox ? (result.data ?? []) : [];
  const active = openedPoint(points, selected, camera);
  // 카메라가 이동 중이면 이전 범위의 실패 안내와 재시도 동작을 노출하지 않는다.
  const retryWeather =
    result.isError &&
    !result.isFetching &&
    bbox &&
    camera &&
    clampZoom(camera.zoom) === zoom &&
    exploreBbox(camera) === bbox
      ? () => void result.refetch({ cancelRefetch: false })
      : null;
  return {
    active,
    points,
    markers: points.map((point) => weatherMarker(point, point === active)),
    retryWeather,
  };
}
/** 손으로 지도를 옮겨 결과에서 빠져도 연 창은 그대로 둔다. 축소하면 표시와 함께 닫는다. */
function openedPoint(
  points: WeatherMapPoint[],
  selected: WeatherMapPoint | undefined,
  camera: MapCamera | null,
) {
  if (camera && clampZoom(camera.zoom) < MIN_WEATHER_MARKER_ZOOM) return undefined;
  return points.find((point) => point.id === selected?.id) ?? selected;
}
function weatherMarker(point: WeatherMapPoint, selected: boolean): PlatformMarkerItem {
  const condition = conditions[point.condition];
  const label = Math.round(point.temperatureC) + '°C';
  return {
    id: point.id,
    coordinate: point.lngLat,
    selected,
    label,
    weather: { condition, night: false },
    color: '#3478ad',
    compact: true,
    ariaLabel: [point.title, conditionLabel(condition), label].join(', '),
  };
}
export function ExploreWeather({ point, close }: { point: WeatherMapPoint; close: () => void }) {
  return (
    <Card className={'gap-3 ' + mapWeather}>
      <Subheading>{point.title}</Subheading>
      <Body>
        {conditionLabel(conditions[point.condition])} · 현재 기온 {Math.round(point.temperatureC)}°C
      </Body>
      {point.provider ? <Muted>출처: {providerLabel(point.provider)}</Muted> : null}
      <Button label="닫기" variant="secondary" onPress={close} />
    </Card>
  );
}

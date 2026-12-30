import { useMapStyle } from '../lib/useMapStyle';
import { useState } from 'react';
import { queryKeys } from '@pinvi/api-client';
import { useQueries } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { View, useWindowDimensions } from 'react-native';
import type { TripResponse } from '@pinvi/schemas';
import { dashboardPoints, type TripDashboardMapPoint } from '@pinvi/domain';
import { api } from '../lib/api';
import { useVWorldToken } from '../lib/vworldToken';
import { fitCameraToPoints } from '../lib/tripMapCamera';
import { VWorldMapView } from './VWorldMap';
import { Button, Loading, Muted } from './ui';

export function useTripPoints(trips: TripResponse[]) {
  return useQueries({
    queries: trips.map((trip) => ({
      queryKey: queryKeys.trips.detail(trip.trip_id),
      queryFn: async () => api.trips.get(trip.trip_id),
      select: (view: Awaited<ReturnType<typeof api.trips.get>>) =>
        dashboardPoints(view.trip, view.days),
      staleTime: 0,
      retry: 1,
    })),
  });
}

export function TripOverview({ queries }: { queries: ReturnType<typeof useTripPoints> }) {
  const focused = useIsFocused();
  if (!focused) return null;
  if (queries.some((q) => q.isPending || q.isFetching)) return <Loading />;
  const points = queries.flatMap((q) => (q.isSuccess && q.isFetchedAfterMount ? q.data : []));
  return (
    <>
      {queries.some((q) => q.isError) && (
        <Muted>일부 여행 장소를 지도에 표시하지 못했습니다.</Muted>
      )}
      {points.length ? (
        <OverviewMap key={points.map((p) => p.poiId).join()} points={points} />
      ) : (
        <Muted>지도에 표시할 장소가 없습니다.</Muted>
      )}
    </>
  );
}
function OverviewMap({ points }: { points: TripDashboardMapPoint[] }) {
  const { mapType } = useMapStyle();
  const router = useRouter();
  const token = useVWorldToken();
  const { width } = useWindowDimensions();
  const [selected, setSelected] = useState<string>();
  const point = points.find((p) => p.poiId === selected);
  const target = fitCameraToPoints(
    points,
    { width: Math.max(160, width - 32), height: 288 },
    { left: 32, right: 32, top: 32, bottom: 32 },
    { maxZoom: 15 },
  );
  if (token.isPending) return <Loading />;
  if (token.isError || !token.data?.api_key || !target)
    return (
      <Button variant="secondary" label="지도 다시 시도" onPress={() => void token.refetch()} />
    );
  return (
    <>
      <View className="h-72 overflow-hidden rounded-md">
        <VWorldMapView
          style={{ flex: 1 }}
          apiKey={token.data.api_key}
          initialCenter={target.center}
          initialZoom={target.zoom}
          mapType={mapType}
          markers={points.map((p) => ({
            id: p.poiId,
            coordinate: [p.lon, p.lat] as [number, number],
            color: p.color,
            icon: p.icon,
            ariaLabel: p.title,
            selected: selected === p.poiId,
          }))}
          onFeaturePress={(marker) => {
            const id = (marker as { id?: unknown } | null)?.id;
            if (typeof id === 'string') setSelected(id);
          }}
        />
      </View>
      {point &&
        points
          .filter((p) => p.lon === point.lon && p.lat === point.lat)
          .map((p) => (
            <Button
              key={p.poiId}
              label={p.title + ' · ' + p.tripTitle}
              onPress={() => router.push(`/trips/${p.tripId}`)}
            />
          ))}
    </>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { featureApi } from '@pinvi/api-client';
import { heritageZoneLines } from '@pinvi/domain';
import type { FeatureDetailCard } from '@pinvi/schemas';
import { apiClient } from './api';
import { useHeritageZones } from './heritageZones';

/** 상세를 연 동안 그 장소의 국가유산 구역을 지도에 그리고, 지도가 떠 있으면 구역이 보이게 옮긴다. */
export function useShowHeritageZones(card: FeatureDetailCard | null | undefined) {
  const id = card?.heritage_zones_available ? card.feature_id : null;
  const { data, isError, refetch } = useQuery({
    queryKey: ['feature', 'heritage-zones', id],
    queryFn: ({ signal }) => featureApi(apiClient).heritageZones(id!, { signal }),
    enabled: id !== null,
    staleTime: 60 * 60_000,
    retry: false,
  });
  useEffect(() => {
    if (id === null || (!data && !isError)) return;
    const owner = Symbol(id);
    const lines = data ? heritageZoneLines(data) : null;
    useHeritageZones.setState({ shown: { owner, lines, retry: () => void refetch() } });
    if (lines) useHeritageZones.getState().map?.fit(lines);
    return () => {
      if (useHeritageZones.getState().shown?.owner === owner)
        useHeritageZones.setState({ shown: null });
    };
  }, [id, data, isError, refetch]);
}

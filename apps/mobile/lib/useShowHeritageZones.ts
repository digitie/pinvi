import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { featureApi } from '@pinvi/api-client';
import { heritageZoneLines } from '@pinvi/domain';
import type { FeatureDetailCard } from '@pinvi/schemas';
import { apiClient } from './api';
import { useHeritageZones } from './heritageZones';

/** 상세를 연 동안 그 장소의 국가유산 구역을 지도에 그린다. 읽지 못하면 선만 없다. */
export function useShowHeritageZones(card: FeatureDetailCard | null | undefined) {
  const id = card?.heritage_zones_available ? card.feature_id : null;
  const { data } = useQuery({
    queryKey: ['feature', 'heritage-zones', id],
    queryFn: ({ signal }) => featureApi(apiClient).heritageZones(id!, { signal }),
    enabled: id !== null,
    staleTime: 60 * 60_000,
    retry: false,
  });
  useEffect(() => {
    if (id === null || !data) return;
    const owner = Symbol(id);
    useHeritageZones.setState({ owner, lines: heritageZoneLines(data) });
    return () => {
      if (useHeritageZones.getState().owner === owner)
        useHeritageZones.setState({ owner: null, lines: null });
    };
  }, [id, data]);
}

import { Route } from 'lucide-react-native';
import { TripToolButton } from './TripToolButton';
import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { useDayOptimize } from '@pinvi/hooks';
import { formatDistanceMeters, friendlyErrorText } from '@pinvi/domain';
import type { TripViewPoi } from '@pinvi/schemas';
import { api } from '../lib/api';
import { Button, Body, Muted, ErrorBanner } from './ui';

type Day = { tripId: string; dayIndex: number; pois: TripViewPoi[] };

export function DayOptimize(props: Day) {
  const [open, setOpen] = useState(false);
  if (props.pois.length < 3) return null;
  return open ? (
    <Preview {...props} onClose={() => setOpen(false)} />
  ) : (
    <TripToolButton icon={Route} label="동선 최적화" onPress={() => setOpen(true)} />
  );
}

function Preview(props: Day & { onClose: () => void }) {
  const client = useQueryClient();
  const state = useDayOptimize({
    ...props,
    optimizeDay: api.trips.optimizeDay,
    publicErrorText: (e) => friendlyErrorText(e),
    onRefresh: async () => {
      try {
        await client.refetchQueries(
          { queryKey: queryKeys.trips.detail(props.tripId), exact: true },
          { throwOnError: true },
        );
        return true;
      } catch {
        return null;
      }
    },
  });
  const { data, view, error, stale, saved, applying, canRecalculate } = state;
  return (
    <View className="gap-2">
      <ErrorBanner message={error?.message ?? null} />
      {!data && !error && <Muted>짧은 순서를 찾고 있습니다.</Muted>}
      {stale && <Muted>일정이 변경되었습니다. 다시 계산하세요.</Muted>}
      {saved && <Body>순서를 바꿨습니다.</Body>}
      {view === 'best' && <Body>더 짧은 순서를 찾지 못했습니다.</Body>}
      {view === 'compare' && data && (
        <>
          <Muted>첫 장소를 유지한 직선거리 기준입니다.</Muted>
          {data.previous_distance_meters != null && data.distance_meters != null && (
            <Body>
              {formatDistanceMeters(data.previous_distance_meters)} →{' '}
              {formatDistanceMeters(data.distance_meters)}
            </Body>
          )}
          {data.ordered_poi_ids.map((id, i) => (
            <Body key={id}>
              {i + 1}. {props.pois.find((p) => p.poi_id === id)?.title ?? '제목 없는 장소'}
            </Body>
          ))}
          <Button
            label="이 순서로 바꾸기"
            disabled={applying}
            loading={applying}
            onPress={() => void state.apply()}
          />
        </>
      )}
      {canRecalculate && <Button label="다시 계산" onPress={state.recalculate} />}
      <Button label="닫기" variant="secondary" disabled={applying} onPress={props.onClose} />
    </View>
  );
}

'use client';

import { FerryTimetables } from '@/components/map/FerryTimetables';
import { StationTimetables } from '@/components/map/StationTimetables';
import { ferryPortKey, stationLines } from '@/components/map/TransportPlaceInsights';
import type { StationTrail } from '@/lib/useStationTrail';
import type { FeatureDetailCard } from '@pinvi/schemas';
import type { ReactNode } from 'react';

/**
 * 상세 맨 위의 시간표와 동작 줄 — 역은 방향별 다음 열차, 여객선 항구는 목적지별 다음 배가 먼저이고 그 아래 동작 줄에
 * "전체 시간표"를 함께 둔다. 다른 장소는 동작 줄만 있다.
 */
export function PlaceTimetables({
  card,
  testId,
  actions,
  trail,
}: {
  card: FeatureDetailCard | null | undefined;
  testId: string;
  actions: (timetableButton: ReactNode) => ReactNode;
  trail?: StationTrail;
}) {
  const portKey = ferryPortKey(card);
  if (portKey)
    return (
      <FerryTimetables
        key={portKey}
        portKey={portKey}
        testId={`${testId}-ferry`}
        actions={actions}
      />
    );
  const station = stationLines(card);
  if (!station) return actions(null);
  return (
    <StationTimetables
      key={station.initialLineKey}
      {...station}
      testId={`${testId}-station`}
      actions={actions}
      trail={trail}
    />
  );
}

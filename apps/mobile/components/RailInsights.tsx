import { useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { featureApi, transportApi } from '@pinvi/api-client';
import {
  formatTripDateWithWeekday,
  amenityPlaces,
  amenitySummary,
  shownAmenities,
  STOPPED_LABEL,
  referenceDateLabel,
  neighborRows,
  shortStationName,
  stationLines,
  timetableNotice,
  lineOption,
  groupTitle,
  withOccurrenceKeys,
  hasDeparted,
  minutesUntil,
  waitLabel,
} from '@pinvi/domain';
import { useRailStationDetail, useMinuteNow, useStationTrail } from '@pinvi/hooks';
import type {
  RailStationAmenity,
  RailStationLineRef,
  RailStationStop,
  RailStationTimetableResponse,
} from '@pinvi/schemas';
import { apiClient } from '../lib/api';
import { DisclosureRow, RowGroup, StaticRow } from './DisclosureRow';
import { TransportResult } from './TransportResult';
import { Body, Button, ChipGroup, Muted, Subheading } from './ui';

function Facility({ item }: { item: RailStationAmenity }) {
  const [open, setOpen] = useState(false);
  const summary = amenitySummary(item);
  if (!item.items.length) return <StaticRow label={item.name} value={summary} />;
  return (
    <DisclosureRow label={item.name} value={summary} expanded={open} onPress={() => setOpen(!open)}>
      {amenityPlaces(item).map((place) => (
        <View key={place.key}>
          <Body>
            {place.title}
            {place.stopped ? ' · ' + STOPPED_LABEL : ''}
          </Body>
          {place.detail ? <Muted>{place.detail}</Muted> : null}
        </View>
      ))}
    </DisclosureRow>
  );
}

function Facilities({ items }: { items: RailStationAmenity[] }) {
  const [all, setAll] = useState(false);
  const shown = shownAmenities(items);
  if (!shown) return null;
  const rows = all ? [...shown.common, ...shown.rest] : shown.common;
  return (
    <>
      <Subheading>역 편의시설</Subheading>
      <RowGroup>
        {rows.map((item) => (
          <Facility key={item.code} item={item} />
        ))}
      </RowGroup>
      {shown.rest.length ? (
        <Button
          expanded={all}
          label={all ? '자주 찾는 시설만 보기' : `나머지 시설 ${shown.rest.length}가지 보기`}
          variant="ghost"
          onPress={() => setAll(!all)}
        />
      ) : null}
      <Muted>
        KRIC 공개 자료
        {shown.referenceDate ? ' · 기준일 ' + referenceDateLabel(shown.referenceDate) : ''}
      </Muted>
      {rows.some((row) => !row.items.length) ? (
        <Muted>자료 없음은 시설이 없다는 뜻이 아닙니다.</Muted>
      ) : null}
    </>
  );
}

function TrainTimes({
  data,
  fetchedAt,
}: {
  data: RailStationTimetableResponse;
  fetchedAt: number;
}) {
  const [full, setFull] = useState(false);
  const now = useMinuteNow();
  const notice = timetableNotice(data);
  if (notice) return <Muted>{notice}</Muted>;
  return (
    <>
      <Muted>
        {formatTripDateWithWeekday(data.service_date)} · 예정 시각 · 실시간 아님
        {data.stale ? ' · 오래된 정보' : ''}
      </Muted>
      {withOccurrenceKeys(data.groups, groupTitle).map(({ item: group, key }) => {
        const next = group.next_departures
          .flatMap((row) =>
            row.departure_time && !hasDeparted(row.departure_time, fetchedAt, now)
              ? [row.departure_time]
              : [],
          )
          .slice(0, 2);
        const upcoming = next
          .map((time) => [time, waitLabel(minutesUntil(time, now))].filter(Boolean).join(' '))
          .join(' · ');
        return (
          <View key={key} className="gap-1 rounded-pv-label bg-surface-soft p-4">
            <Subheading>{groupTitle(group)}</Subheading>
            {!group.arrival_only ? (
              <Body>
                {data.next_departures_available && upcoming
                  ? upcoming
                  : '전체 시간표를 확인해 주세요.'}
              </Body>
            ) : null}
            <Muted>
              {[
                group.first_time && '첫차 ' + group.first_time,
                group.last_time && '막차 ' + group.last_time,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Muted>
            {full ? (
              <Body>
                {group.departures
                  .map((d) => d.departure_time ?? d.arrival_time)
                  .filter(Boolean)
                  .join(' · ')}
              </Body>
            ) : null}
          </View>
        );
      })}
      <Button
        variant="secondary"
        expanded={full}
        label={full ? '시간표 접기' : '전체 시간표'}
        onPress={() => setFull(!full)}
      />
    </>
  );
}

type Visit = (stop: RailStationStop) => void;
function Stops({ stops, visit }: { stops: RailStationStop[]; visit: Visit }) {
  return (
    <View className="flex-1 gap-1">
      {withOccurrenceKeys(stops, (stop) => stop.station_name).map(({ item, key }) =>
        item.place ? (
          <Button
            key={key}
            variant="secondary"
            label={shortStationName(item.station_name)}
            onPress={() => visit(item)}
          />
        ) : (
          <Body key={key}>{item.station_name}</Body>
        ),
      )}
    </View>
  );
}

function StationData({ identity, visit }: { identity: string; visit: Visit }) {
  const [detail, retry] = useRailStationDetail(apiClient, identity);
  const timetable = useQuery({
    queryKey: ['transport', 'rail', identity],
    queryFn: ({ signal }) => transportApi(apiClient).railStationTimetable(identity, { signal }),
    retry: false,
    staleTime: 60000,
    refetchInterval: 60000,
  });
  return (
    <>
      <TransportResult state={detail} retry={retry} label="인접역·편의시설">
        {(data) => (
          <>
            {neighborRows(data).map((row) => (
              <View key={row.key} className="gap-1">
                <Muted>
                  {row.routeName ? row.routeName + ' · ' : ''}인접역 · 노선 순서 기준
                  {data.stale ? ' · 오래된 정보' : ''}
                </Muted>
                <Subheading>{data.station_name}</Subheading>
                <View className="flex-row gap-2">
                  <Stops stops={row.previous} visit={visit} />
                  <Stops stops={row.next} visit={visit} />
                </View>
              </View>
            ))}
            <Facilities items={data.amenities} />
          </>
        )}
      </TransportResult>
      {timetable.data ? (
        <TrainTimes data={timetable.data} fetchedAt={timetable.dataUpdatedAt} />
      ) : timetable.isPending ? (
        <Muted>시간표 불러오는 중…</Muted>
      ) : (
        <Button
          label="시간표 다시 시도"
          variant="secondary"
          onPress={() => void timetable.refetch()}
        />
      )}
    </>
  );
}

export function RailInsights({
  lines,
  anchor,
  name,
}: {
  lines: RailStationLineRef[];
  anchor: string;
  name: string;
}) {
  const trail = useStationTrail(anchor);
  const { current } = trail;
  const featureId = current?.featureId;
  const other = useQuery({
    queryKey: ['feature', 'detail-card', featureId],
    queryFn: ({ signal }) => featureApi(apiClient).detailCard(featureId!, {}, { signal }),
    enabled: !!featureId,
    retry: false,
    staleTime: 600000,
  });
  const station = current ? stationLines(other.data) : { lines, initialLineKey: anchor };
  const selected =
    station?.lines.find((line) => line.identity_key === trail.lineKey) ??
    station?.lines.find((line) => line.identity_key === station.initialLineKey) ??
    station?.lines[0];
  return (
    <View className="gap-2 py-2">
      {current ? (
        <Button
          label={'이전 역으로 · ' + (trail.stations.at(-2)?.name ?? name)}
          variant="ghost"
          onPress={trail.back}
        />
      ) : null}
      <Subheading>{current?.name ?? name} · 예정 시간표</Subheading>
      {station && selected ? (
        <>
          <ChipGroup
            value={selected.identity_key}
            options={station.lines.map((line) => ({
              value: line.identity_key,
              label: lineOption(line, station.lines),
            }))}
            onChange={trail.chooseLine}
          />
          <StationData
            key={selected.identity_key}
            identity={selected.identity_key}
            visit={trail.open}
          />
        </>
      ) : other.isPending ? (
        <Muted>역 정보 불러오는 중…</Muted>
      ) : other.isError ? (
        <Button
          variant="secondary"
          label="역 정보 다시 시도"
          onPress={() => void other.refetch()}
        />
      ) : (
        <Muted>이 역의 시간표를 확인할 수 없습니다.</Muted>
      )}
    </View>
  );
}

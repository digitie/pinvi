import { useAirportBuses, useAirportDeparture, useMinuteNow } from '@pinvi/hooks';
import { AirportBuses, AirportNow } from './MoveInfo';
import { SegmentedChoice } from './SegmentedChoice';
import {
  flightBoard,
  flightChanged,
  formatTripDateWithWeekday,
  kstDayOffset,
  kstDate,
  type FlightDirection,
  ferryPortKey,
  stationLines,
} from '@pinvi/domain';
import { AirportParking } from './AirportParking';
import { RailInsights } from './RailInsights';
import { FerryInsights } from './FerryInsights';
import { connectedShape } from '../lib/connectedShape';
import { RowGroup } from './DisclosureRow';
import { PlaceSources } from './PlaceSources';
import type { AirportFlightsResponse } from '@pinvi/schemas';
import type { FeatureSourceInfo } from '../lib/featureIntroduction';
import { TransportMenus } from './RecommendedMenus';
import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { ApiError, transportApi } from '@pinvi/api-client';
import { apiClient } from '../lib/api';
import { Body, Button, Muted } from './ui';

export function AirportInsights({ iata }: { iata: string }) {
  if (!/^[A-Za-z]{3}$/.test(iata)) return null;
  return <AirportTabs iata={iata} />;
}

/** 이 공항에 그 자료가 없으면 404다. 단추도 만들지 않는다. */
const absent = (query: { error: unknown }) =>
  query.error instanceof ApiError && query.error.status === 404;

/** 맨 위에 출발 수속, 그 아래에 단추. 출발 수속과 공항버스는 받지 못했으면 자리를 만들지 않는다. */
function AirportTabs({ iata }: { iata: string }) {
  const [picked, setOpen] = useState<'parking' | 'flights' | 'buses' | null>('flights');
  const now = useMinuteNow();
  const departure = useAirportDeparture(apiClient, iata, now);
  const buses = useAirportBuses(apiClient, iata);
  const today = kstDate(now);
  const flights = useQuery({
    queryKey: ['transport', 'flights', iata, today],
    queryFn: ({ signal }) => transportApi(apiClient).airportFlights(iata, { signal }),
    retry: false,
    staleTime: 60000,
  });
  const parking = useQuery({
    queryKey: ['transport', 'parking', iata],
    queryFn: ({ signal }) => transportApi(apiClient).airportParking(iata, { signal }),
    retry: false,
    staleTime: 60000,
  });
  const tabs = [
    ...(absent(flights) ? [] : [['flights', '오늘 운항'] as const]),
    ...(absent(parking) ? [] : [['parking', '주차장'] as const]),
    ...(buses ? [['buses', '공항버스'] as const] : []),
  ];
  const open = tabs.find(([key]) => key === picked)?.[0] ?? null;
  const active = open === 'parking' ? parking : flights;
  return (
    <View className="gap-3">
      {departure ? <AirportNow data={departure} /> : null}
      <View className="flex-row flex-wrap gap-pv-seam">
        {tabs.map(([key, label], index) => {
          const on = open === key;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected: on, expanded: on }}
              aria-expanded={on}
              aria-pressed={Platform.OS === 'web' ? on : undefined}
              android_ripple={{ foreground: true }}
              onPress={() => setOpen(on ? null : key)}
              className={`min-h-12 grow items-center justify-center overflow-hidden px-2 active:opacity-75 ${on ? 'bg-pv-accent' : 'bg-surface-strong'} ${connectedShape(on, index, tabs.length - 1)}`}
            >
              <Text
                className={`text-center text-sm font-pinvi-semibold ${on ? 'text-pv-on-accent' : 'text-ink'}`}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {open && open !== 'buses' && active.isPending ? <Muted>불러오는 중</Muted> : null}
      {open && open !== 'buses' && active.isError ? (
        <>
          <Muted>{open === 'flights' ? '운항' : '주차장'} 정보를 잠시 불러올 수 없습니다.</Muted>
          <Button label="다시 시도" variant="secondary" onPress={() => void active.refetch()} />
        </>
      ) : null}
      {open === 'buses' && buses ? <AirportBuses data={buses} /> : null}
      {open === 'parking' && parking.data ? (
        <AirportParking key={iata} data={parking.data} />
      ) : null}
      {open === 'flights' && flights.data ? (
        <FlightsList key={iata + today} data={flights.data} />
      ) : null}
    </View>
  );
}

const flightTime = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const pageSize = 20;

function FlightsList({ data }: { data: AirportFlightsResponse }) {
  const [direction, setDirection] = useState<FlightDirection>(() =>
    data.items.some((f) => f.direction === 'departure') ? 'departure' : 'arrival',
  );
  const { upcoming, past } = flightBoard(data.items, direction, useMinuteNow());
  const [showPast, togglePast] = useState(false);
  return (
    <>
      <Muted>
        {formatTripDateWithWeekday(data.local_date)} · 한국 시간{' '}
        {data.sample ? '· 예시 데이터' : ''}
      </Muted>
      <SegmentedChoice
        value={direction}
        options={[
          { value: 'departure', label: '출발' },
          { value: 'arrival', label: '도착' },
        ]}
        onChange={(next) => {
          setDirection(next);
          togglePast(false);
        }}
      />
      {past.length > 0 && (
        <Button
          variant="secondary"
          expanded={showPast}
          label={showPast ? '지난 편 접기' : '지난 편 보기 · ' + past.length + '편'}
          onPress={() => togglePast(!showPast)}
        />
      )}
      {showPast && past.length > 0 && (
        <FlightRows key={'past' + direction} items={past} date={data.local_date} />
      )}
      {upcoming.length === 0 ? (
        <Muted>{past.length ? '남은 운항이 없습니다.' : '운항 정보가 없습니다.'}</Muted>
      ) : (
        <FlightRows key={direction} items={upcoming} date={data.local_date} />
      )}
    </>
  );
}

function displayFlight(iso: string, date: string) {
  const day = kstDayOffset(iso, date);
  return (
    flightTime.format(new Date(iso)) + (day === 0 ? '' : ' (' + (day > 0 ? '+' : '') + day + '일)')
  );
}

function FlightRows({ items, date }: { items: AirportFlightsResponse['items']; date: string }) {
  const [limit, setLimit] = useState(pageSize);
  return (
    <>
      <RowGroup>
        {items.slice(0, limit).map((f) => (
          <View
            className="gap-1 rounded-checkbox bg-surface-soft p-4"
            key={[
              f.flight_number,
              f.direction,
              f.scheduled_at,
              f.origin_airport,
              f.destination_airport,
            ].join('|')}
          >
            <View className="flex-row flex-wrap justify-between gap-2">
              <Body className="font-pinvi-semibold">
                {displayFlight(f.estimated_at ?? f.scheduled_at, date)} · {f.flight_number}
              </Body>
              {f.status ? <Body>{f.status}</Body> : null}
            </View>
            <Muted>
              {f.origin_airport} → {f.destination_airport}
            </Muted>
            {flightChanged(f) ? (
              <Muted>기존 예정 {displayFlight(f.scheduled_at, date)}</Muted>
            ) : null}
          </View>
        ))}
      </RowGroup>
      {items.length > limit ? (
        <Button
          variant="secondary"
          label="운항 더 보기"
          onPress={() => setLimit((n) => n + pageSize)}
        />
      ) : null}
    </>
  );
}

export function PlaceTransport({
  info,
  name,
}: {
  info: Pick<FeatureSourceInfo, 'place' | 'menuRef' | 'airport'>;
  name: string;
}) {
  const { airport, menuRef } = info;
  const ferry = ferryPortKey(info.place);
  const station = stationLines(info.place);
  return (
    <>
      {info.place ? <PlaceSources card={info.place} /> : null}
      {airport ? <AirportInsights iata={airport} /> : null}
      {station ? (
        <RailInsights
          key={station.initialLineKey}
          anchor={station.initialLineKey}
          lines={station.lines}
          name={name}
        />
      ) : null}
      {ferry ? <FerryInsights key={ferry} portKey={ferry} /> : null}
      {menuRef ? (
        <TransportMenus
          key={menuRef.kind + ':' + menuRef.state_feature_id}
          place={info.place}
          showFuel
          layer={menuRef.kind}
          featureId={menuRef.state_feature_id}
        />
      ) : null}
    </>
  );
}

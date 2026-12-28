import { ferryPortKey, stationLines } from '@pinvi/domain';
import { RailInsights } from './RailInsights';
import { FerryInsights } from './FerryInsights';
import { PlaceSources } from './PlaceSources';
import type { AirportFlightsResponse, AirportParkingResponse } from '@pinvi/schemas';
import type { FeatureSourceInfo } from '../lib/featureIntroduction';
import { TransportMenus } from './RecommendedMenus';
import { useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { transportApi } from '@pinvi/api-client';
import { apiClient } from '../lib/api';
import { Body, Button, Muted } from './ui';

export function AirportInsights({ iata }: { iata: string }) {
  const [open, setOpen] = useState<'parking' | 'flights' | null>(null);
  const parking = useQuery({
    queryKey: ['transport', 'parking', iata],
    queryFn: ({ signal }) => transportApi(apiClient).airportParking(iata, { signal }),
    enabled: open === 'parking',
    retry: false,
    staleTime: 60000,
  });
  const flights = useQuery({
    queryKey: ['transport', 'flights', iata],
    queryFn: ({ signal }) => transportApi(apiClient).airportFlights(iata, { signal }),
    enabled: open === 'flights',
    retry: false,
    staleTime: 60000,
  });
  if (!/^[A-Za-z]{3}$/.test(iata)) return null;
  const active = open === 'parking' ? parking : flights;
  return (
    <View className="gap-2">
      <View className="flex-row gap-2">
        <Button
          label="공항 주차장"
          variant="secondary"
          onPress={() => setOpen(open === 'parking' ? null : 'parking')}
        />
        <Button
          label="오늘 운항"
          variant="secondary"
          onPress={() => setOpen(open === 'flights' ? null : 'flights')}
        />
      </View>
      {open && active.isPending ? <Muted>불러오는 중</Muted> : null}
      {open && active.isError ? (
        <Button label="다시 시도" variant="secondary" onPress={() => void active.refetch()} />
      ) : null}
      {open === 'parking' && parking.data ? <ParkingList data={parking.data} /> : null}
      {open === 'flights' && flights.data ? <FlightsList data={flights.data} /> : null}
    </View>
  );
}

function ParkingList({ data }: { data: AirportParkingResponse }) {
  return (
    <>
      {data.lots.length === 0 ? <Muted>주차 정보가 없습니다.</Muted> : null}
      {data.lots.map((lot) => (
        <View key={[lot.terminal, lot.category, lot.parking_lot_name].join('|')}>
          <Body>
            {lot.parking_lot_name} · 여유 {lot.available_spaces} / {lot.total_spaces}면
          </Body>
          <Muted>
            {lot.congestion_label} {lot.observed_at}{' '}
            {data.stale || !lot.fresh ? '· 오래된 정보' : ''}
          </Muted>
        </View>
      ))}
    </>
  );
}

function FlightsList({ data }: { data: AirportFlightsResponse }) {
  return (
    <>
      <Muted>
        {data.local_date} · 한국 시간 {data.sample ? '· 예시 데이터' : ''}
      </Muted>
      {data.items.length === 0 ? <Muted>운항 정보가 없습니다.</Muted> : null}
      {data.items.map((f) => (
        <Body key={[f.flight_number, f.direction, f.scheduled_at].join('|')}>
          {new Date(f.estimated_at ?? f.scheduled_at).toLocaleTimeString('ko-KR', {
            timeZone: 'Asia/Seoul',
            hour: '2-digit',
            minute: '2-digit',
          })}{' '}
          · {f.flight_number} {f.origin_airport} → {f.destination_airport} {f.status}
        </Body>
      ))}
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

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
      {open === 'parking' && parking.data ? (
        <>
          {parking.data.lots.length === 0 ? <Muted>주차 정보가 없습니다.</Muted> : null}
          {parking.data.lots.map((lot, i) => (
            <View key={i}>
              <Body>
                {lot.parking_lot_name} · 여유 {lot.available_spaces} / {lot.total_spaces}면
              </Body>
              <Muted>
                {lot.congestion_label} {lot.observed_at}{' '}
                {parking.data.stale || !lot.fresh ? '· 오래된 정보' : ''}
              </Muted>
            </View>
          ))}
        </>
      ) : null}
      {open === 'flights' && flights.data ? (
        <>
          <Muted>
            {flights.data.local_date} · 한국 시간 {flights.data.sample ? '· 예시 데이터' : ''}
          </Muted>
          {flights.data.items.length === 0 ? <Muted>운항 정보가 없습니다.</Muted> : null}
          {flights.data.items.map((f, i) => (
            <Body key={i}>
              {new Date(f.estimated_at ?? f.scheduled_at).toLocaleTimeString('ko-KR', {
                timeZone: 'Asia/Seoul',
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              · {f.flight_number} {f.origin_airport} → {f.destination_airport} {f.status}
            </Body>
          ))}
        </>
      ) : null}
    </View>
  );
}

export function StationLine({ identity, label }: { identity: string; label: string }) {
  const [open, setOpen] = useState(false);
  const { data, isPending } = useQuery({
    queryKey: ['transport', 'rail', identity],
    queryFn: ({ signal }) => transportApi(apiClient).railStationTimetable(identity, { signal }),
    enabled: open,
    retry: false,
    staleTime: 60000,
  });
  return (
    <View className="gap-1">
      <Button label={label + ' 예정 시간표'} variant="secondary" onPress={() => setOpen(!open)} />
      {open ? (
        isPending ? (
          <Muted>불러오는 중</Muted>
        ) : data?.groups.length ? (
          <>
            <Muted>
              {data.service_date} {data.stale ? '· 오래된 정보' : ''}
            </Muted>
            {data.groups.map((group, i) => (
              <Body key={i}>
                {group.destination_name}{' '}
                {group.arrival_only
                  ? '도착 전용'
                  : group.departures
                      .map((d) => d.departure_time)
                      .filter(Boolean)
                      .join(' · ')}
              </Body>
            ))}
          </>
        ) : (
          <Muted>시간표를 확인할 수 없습니다.</Muted>
        )
      ) : null}
    </View>
  );
}

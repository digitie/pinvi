import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import {
  cancelledLabel,
  fareLabel,
  ferryCancelNotice,
  ferryCollectedLabel,
  ferryDays,
  ferryEmptyLabel,
  ferryIslands,
  forecastLabel,
  isCancelled,
  kstClock,
  kstDate,
  laterLabel,
  vesselNote,
  waitLabel,
  withOccurrenceKeys,
  type FerryIsland,
} from '@pinvi/domain';
import { useFerryTimetable } from '@pinvi/hooks';
import type { FerryTimetableResponse, FerryDeparture } from '@pinvi/schemas';
import { apiClient } from '../lib/api';
import { FerryMore, VesselExtra } from './MoveInfo';
import { TransportResult } from './TransportResult';
import { Body, Button, ChipGroup, Muted, Subheading } from './ui';

function Island({ island, now }: { island: FerryIsland; now: number }) {
  const [next, ...later] = island.left;
  return (
    <View className="gap-1 rounded-pv-label bg-surface-soft p-4">
      <Subheading>{island.name}</Subheading>
      {next ? (
        <>
          <Body>
            {next.time} · {waitLabel(Math.floor(next.at / 60000) - Math.floor(now / 60000))} ·{' '}
            {fareLabel(island.fare)}
          </Body>
          <Muted>{laterLabel(later)}</Muted>
        </>
      ) : null}
      {island.cancelled.length ? (
        <Body className="text-error-text">결항 {cancelledLabel(island.cancelled)}</Body>
      ) : null}
      {!next && !island.cancelled.length ? <Muted>오늘 남은 배가 없어요.</Muted> : null}
    </View>
  );
}

function Today({ data, now }: { data: FerryTimetableResponse; now: number }) {
  const [all, setAll] = useState(false);
  if (data.status === 'not_collected')
    return <Muted>오늘 시간표를 아직 받지 못했어요. 배가 있는지는 선사에 확인해 주세요.</Muted>;
  const islands = ferryIslands(data.departures, now);
  const any = data.departures.some(isCancelled);
  const cancelled = any && data.departures.every(isCancelled);
  const message = ferryEmptyLabel(islands[0], any, cancelled);
  const shown = !message || islands[0]?.cancelled.length ? islands : [];
  return (
    <>
      {message ? <Body>{message}</Body> : null}
      {(all ? shown : shown.slice(0, 6)).map((island) => (
        <Island key={island.name} island={island} now={now} />
      ))}
      {shown.length > 6 ? (
        <Button
          expanded={all}
          label={all ? '목적지 6곳만 보기' : `목적지 ${shown.length - 6}곳 더 보기`}
          onPress={() => setAll(!all)}
          variant="ghost"
        />
      ) : null}
      <Body>{ferryCancelNotice(any, cancelled)}</Body>
      <Muted>
        {[
          '예정 시각 · 실시간 아님',
          ferryCollectedLabel(data, now),
          forecastLabel(data, now),
          data.source_name,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Muted>
    </>
  );
}

function Sailing({ boat, now }: { boat: FerryDeparture; now: number }) {
  const [all, setAll] = useState(false);
  const ports = boat.destinations;
  return (
    <View className="gap-1 rounded-pv-label bg-surface-soft p-4">
      <Subheading>
        {kstClock(boat.departure_time)} {boat.vessel_name}
        {Date.parse(boat.departure_time) <= now ? ' · 지난 배' : ''}
      </Subheading>
      {isCancelled(boat) ? (
        <Body className="text-error-text">결항 {boat.forecast_reason}</Body>
      ) : null}
      {withOccurrenceKeys(all ? ports : ports.slice(0, 4), (p) => p.port_name).map(
        ({ item, key }) => (
          <Body key={key}>
            {item.port_name} · {fareLabel(item.fare_krw)}
          </Body>
        ),
      )}
      <VesselExtra departure={boat} />
      {ports.length > 4 ? (
        <Button
          variant="ghost"
          expanded={all}
          label={all ? '목적지 4곳만 보기' : `목적지 ${ports.length - 4}곳 더 보기`}
          onPress={() => setAll(!all)}
        />
      ) : null}
    </View>
  );
}

function Day({ data, now }: { data: FerryTimetableResponse; now: number }) {
  if (data.status === 'not_collected')
    return <Muted>이날 시간표를 아직 받지 못했어요. 선사에 확인해 주세요.</Muted>;
  if (!data.departures.length) return <Muted>이날은 등록된 배편이 없어요.</Muted>;
  const note = vesselNote(data.departures);
  return (
    <>
      {data.stale ? <Muted>오래된 정보 · {ferryCollectedLabel(data, now)}</Muted> : null}
      {withOccurrenceKeys(data.departures, (row) =>
        [row.departure_time, row.vessel_name].join('|'),
      ).map(({ item, key }) => (
        <Sailing key={key} boat={item} now={now} />
      ))}
      {note ? <Muted>{note}</Muted> : null}
    </>
  );
}

function FullSchedule({
  today,
  now,
  portKey,
}: {
  today: FerryTimetableResponse;
  now: number;
  portKey: string;
}) {
  const [picked, setPicked] = useState<string>();
  const days = ferryDays(now);
  const date = days.find((day) => day.date === picked)?.date ?? days[0]!.date;
  const current = date === kstDate(now);
  const [other, retry] = useFerryTimetable(apiClient, current ? null : portKey, date);
  return (
    <>
      <ChipGroup
        value={date}
        onChange={setPicked}
        options={days.map((day) => ({ label: day.label, value: day.date }))}
      />
      {current ? (
        <Day data={today} now={now} />
      ) : (
        <TransportResult state={other} retry={retry} label="배 시간표">
          {(data) => <Day data={data} now={now} />}
        </TransportResult>
      )}
    </>
  );
}

export function FerryInsights({ portKey }: { portKey: string }) {
  const [full, setFull] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') tick();
    }, 30000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  const [state, retry] = useFerryTimetable(apiClient, portKey, kstDate(now));
  if (state?.state === 'disabled') return null;
  return (
    <View className="gap-2 py-2">
      <Subheading>여객선 시간표</Subheading>
      <TransportResult state={state} retry={retry} label="배 시간표">
        {(data) => (
          <>
            <Today data={data} now={now} />
            <Button
              expanded={full}
              label={full ? '시간표 접기' : '전체 시간표'}
              onPress={() => setFull(!full)}
              variant="secondary"
            />
            {full ? <FullSchedule today={data} now={now} portKey={portKey} /> : null}
          </>
        )}
      </TransportResult>
      <FerryMore portKey={portKey} notices={(state?.state === 'ok' && state.data.notices) || []} />
    </View>
  );
}

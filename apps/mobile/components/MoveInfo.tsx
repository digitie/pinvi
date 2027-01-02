import {
  busBoard,
  busFacts,
  busHours,
  carsLabel,
  collectedFrom,
  departureView,
  facilityDate,
  facilityRows,
  gateHours,
  gateName,
  gateWait,
  longDate,
  lotOrder,
  lotSpaces,
  lotsSource,
  lotsTitle,
  monthRows,
  MOVE_TEXT,
  noticeView,
  routeBoard,
  routeName,
  shortestLabel,
  stopNote,
  withOccurrenceKeys,
  type Seen,
} from '@pinvi/domain';
import { useFerrySupplement, useMinuteNow, useParkLots } from '@pinvi/hooks';
import type {
  AirportBus,
  AirportBusesResponse,
  AirportDepartureResponse,
  FerryDeparture,
  FerryNotice,
  FerryRoute,
  FerryRouteStop,
  FerrySupplementResponse,
} from '@pinvi/schemas';
import { ExternalLink } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { apiClient } from '../lib/api';
import { usePalette } from '../lib/theme';
import { DisclosureRow, RowGroup } from './DisclosureRow';
import { Body, Button, Field, Muted, Subheading } from './ui';

const openLink = (url: string) => void Linking.openURL(url).catch(() => undefined);
const named = (...parts: (string | null)[]) => parts.filter(Boolean).join(' · ');

/** 오래된 값은 작고 흐리게 적고, 몇 분 전 값인지 붙인다. */
function Cell({
  label,
  value,
  seen,
  note = seen.label,
}: {
  label: string;
  value: string;
  seen: Seen;
  note?: string;
}) {
  const { stale } = seen;
  return (
    <View
      accessible
      accessibilityLabel={named(label, value, note)}
      className="min-w-32 flex-1 gap-0.5 rounded-checkbox bg-surface-soft p-4"
    >
      <Text className="text-xs text-muted">{label}</Text>
      <Text className={stale ? 'text-base text-muted' : 'font-pinvi-bold text-xl text-ink'}>
        {value}
      </Text>
      <Text className={`text-xs ${stale ? 'font-pinvi-semibold text-warning-text' : 'text-muted'}`}>
        {note}
      </Text>
    </View>
  );
}

function Line({
  left,
  sub,
  right,
  stale,
}: {
  left: string;
  sub: string;
  right: string;
  stale: boolean;
}) {
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-x-3 rounded-checkbox bg-surface-soft px-4 py-3">
      <View className="shrink">
        <Body className="text-ink">{left}</Body>
        {sub ? <Text className="text-xs text-muted">{sub}</Text> : null}
      </View>
      <Body className={`ml-auto ${stale ? 'text-muted' : 'font-pinvi-semibold text-ink'}`}>
        {right}
      </Body>
    </View>
  );
}

/** 공항 상세 맨 위의 출발 수속. 보일 값이 없으면 자리를 만들지 않는다. */
export function AirportNow({ data }: { data: AirportDepartureResponse }) {
  const now = useMinuteNow();
  const [all, setAll] = useState(false);
  const view = departureView(data, now);
  if (!view) return null;
  const gates = view.kind === 'gates';
  const rows = gates
    ? view.gates.map((gate) => ({
        key: gate.terminal + gate.gate_id,
        name: gateName(gate),
        sub: gateHours(gate),
        value: gateWait(gate),
      }))
    : view.sections.map(({ name, value }) => ({ key: name, name, sub: '', value }));
  const stale = gates ? view.seen.stale : view.cells.some(({ seen }) => seen.stale);
  const note = [
    stale && MOVE_TEXT.staleNote,
    gates && `${view.seen.label} · ${MOVE_TEXT.gateNote}`,
    `출처: ${gates ? '인천국제공항공사' : '한국공항공사'}`,
  ];
  return (
    <View className="gap-2">
      <Subheading>{gates ? '출국장 대기' : '국내선 출발 수속'}</Subheading>
      <View className="flex-row flex-wrap gap-pv-seam overflow-hidden rounded-pv-group">
        {gates
          ? view.shortest.map((gate) => (
              <Cell
                key={gate.terminal}
                label={gate.label}
                value={gateWait(gate)}
                seen={gate.seen}
                note={shortestLabel(gate.name)}
              />
            ))
          : view.cells.map((cell) => <Cell key={cell.label} {...cell} />)}
      </View>
      {all ? (
        <RowGroup>
          {rows.map((row) => (
            <Line key={row.key} left={row.name} sub={row.sub} right={row.value} stale={stale} />
          ))}
        </RowGroup>
      ) : null}
      {rows.length ? (
        <Button
          variant="ghost"
          expanded={all}
          label={all ? '접기' : gates ? `출국장 ${rows.length}곳 모두 보기` : '구간별로 보기'}
          onPress={() => setAll(!all)}
        />
      ) : null}
      <Muted>{note.filter(Boolean).join(' ')}</Muted>
    </View>
  );
}

const FIRST_BUSES = 5;

function BusRow({ bus }: { bus: AirportBus }) {
  const [open, setOpen] = useState(false);
  return (
    <DisclosureRow
      label={named(bus.name, bus.category)}
      value={[bus.route, busHours(bus)].filter(Boolean).join('\n')}
      expanded={open}
      onPress={() => setOpen(!open)}
    >
      {busFacts(bus).map(([name, value]) => (
        <Body key={name}>
          {name} · {value}
        </Body>
      ))}
    </DisclosureRow>
  );
}

export function AirportBuses({ data }: { data: AirportBusesResponse }) {
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(FIRST_BUSES);
  const [stoppedOpen, setStoppedOpen] = useState(false);
  const { running, stopped } = busBoard(data.items, q);
  return (
    <View className="gap-3">
      <Muted>{MOVE_TEXT.busNote}</Muted>
      <Field
        label="노선이나 정류장"
        maxLength={100}
        value={q}
        onChangeText={(text) => {
          setQ(text);
          setLimit(FIRST_BUSES);
        }}
      />
      {running.length === 0 ? <Muted>맞는 노선이 없어요.</Muted> : null}
      <RowGroup>
        {running.slice(0, limit).map((bus) => (
          <BusRow key={bus.provider_id} bus={bus} />
        ))}
      </RowGroup>
      {running.length > limit ? (
        <Button
          variant="secondary"
          label={`더 보기 (${running.length - limit}개 남음)`}
          onPress={() => setLimit(limit + 10)}
        />
      ) : null}
      {stopped.length ? (
        <RowGroup>
          <DisclosureRow
            label={`운행 중지로 안내된 노선 ${stopped.length}개`}
            value={MOVE_TEXT.busSuspended}
            expanded={stoppedOpen}
            onPress={() => setStoppedOpen(!stoppedOpen)}
          >
            {stopped.map((bus) => (
              <View key={bus.provider_id}>
                <Body className="font-pinvi-semibold text-ink">
                  {named(bus.name, bus.category)}
                </Body>
                {bus.interval ? <Muted>안내 원문: {bus.interval}</Muted> : null}
                {bus.contact ? <Muted>문의: {bus.contact}</Muted> : null}
              </View>
            ))}
          </DisclosureRow>
        </RowGroup>
      ) : null}
      <Muted>{collectedFrom(data.collected_at, data.provider)}</Muted>
    </View>
  );
}

function Stops({ stops, here }: { stops: readonly FerryRouteStop[]; here: string }) {
  return (
    <Body>
      {withOccurrenceKeys(stops, (stop) => stop.port_name).map(({ item: stop, key }, index) => (
        <Text key={key}>
          {index ? ' → ' : ''}
          <Text className={stop.port_name === here ? 'font-pinvi-bold text-ink' : ''}>
            {stop.port_name}
          </Text>
          {stopNote(stop) ? `(${stopNote(stop)})` : ''}
        </Text>
      ))}
    </Body>
  );
}

/** 달마다 계획과 운항한 편. 받은 달이 없으면 줄이 없다. */
function Months({ route }: { route: FerryRoute }) {
  const [open, setOpen] = useState(false);
  const rows = monthRows(route);
  const [last] = rows;
  if (!last) return null;
  const head = { month: '달', planned: '계획', operated: '운항', weather: '기상특보 취소' };
  return (
    <>
      <Body>
        {last.month} 계획 {last.planned}편 중{' '}
        <Text className="font-pinvi-semibold text-ink">{last.operated}편 운항</Text>
      </Body>
      {open ? (
        <>
          {[head, ...rows].map((row) => (
            <View
              key={row.month}
              accessible
              accessibilityLabel={
                row === head
                  ? '달, 계획, 운항, 기상특보 취소'
                  : `${row.month}, 계획 ${row.planned}, 운항 ${row.operated}, 기상특보 취소 ${row.weather}`
              }
              className="flex-row gap-2 py-1"
            >
              <Body className="flex-[1.5]">{row.month}</Body>
              <Body className="flex-1 text-right">{row.planned}</Body>
              <Body className="flex-1 text-right text-ink">{row.operated}</Body>
              <Body className="flex-[1.5] text-right">{row.weather}</Body>
            </View>
          ))}
          <Muted>{MOVE_TEXT.monthNote}</Muted>
        </>
      ) : null}
      <Button
        variant="ghost"
        expanded={open}
        label={open ? '접기' : '달마다 보기'}
        onPress={() => setOpen(!open)}
      />
    </>
  );
}

function RouteItem({ route, here }: { route: FerryRoute; here: string }) {
  const [all, setAll] = useState(false);
  const ways = route.services.filter(({ stops }) => stops.length > 0);
  return (
    <View className="gap-1 border-t border-hairline pt-3">
      <Subheading>{routeName(route)}</Subheading>
      {withOccurrenceKeys(all ? ways : ways.slice(0, 1), ({ name }) => name ?? '').map(
        ({ item, key }) => (
          <Stops key={key} stops={item.stops} here={here} />
        ),
      )}
      {ways.length > 1 ? (
        <Button
          variant="ghost"
          expanded={all}
          label={all ? '접기' : `들르는 순서가 다른 배 ${ways.length - 1}개`}
          onPress={() => setAll(!all)}
        />
      ) : null}
      <Months route={route} />
    </View>
  );
}

const FIRST_ROUTES = 5;

function RouteList({ routes, here }: { routes: readonly FerryRoute[]; here: string }) {
  const [limit, setLimit] = useState(FIRST_ROUTES);
  return (
    <>
      {routes.slice(0, limit).map((route) => (
        <RouteItem key={route.licensed_route_code} route={route} here={here} />
      ))}
      {routes.length > limit ? (
        <Button
          variant="secondary"
          label={`더 보기 (${routes.length - limit}개 남음)`}
          onPress={() => setLimit(limit + 10)}
        />
      ) : null}
    </>
  );
}

function NoticeRow({ notice }: { notice: FerryNotice }) {
  const { ink } = usePalette();
  const { title, note } = noticeView(notice);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={named(title, note)}
      android_ripple={{ foreground: true }}
      onPress={() => openLink(notice.url!)}
      style={{ minHeight: 56 }}
      className="flex-row items-center gap-3 overflow-hidden rounded-checkbox bg-surface-soft px-4 py-2 active:bg-surface-strong"
    >
      <View className="flex-1 gap-0.5">
        <Text className="text-base text-ink">{title}</Text>
        <Text className="text-sm text-muted">{note}</Text>
      </View>
      <ExternalLink size={20} color={ink} accessible={false} />
    </Pressable>
  );
}

/** 최근 1년 안에 다닌 항로를 먼저 보이고, 지금 다니는지 모르는 항로는 접어 둔다. */
function FerryRoutes({
  data,
  board: { known, unknown },
}: {
  data: FerrySupplementResponse;
  board: ReturnType<typeof routeBoard>;
}) {
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState(false);
  const sure = known.length > 0;
  return (
    <DisclosureRow
      label="들르는 항구"
      value={sure ? `최근 1년 안에 다닌 항로 ${known.length}개` : `항로 ${unknown.length}개`}
      expanded={open}
      onPress={() => setOpen(!open)}
    >
      <RouteList routes={sure ? known : unknown} here={data.port_name} />
      {sure && unknown.length > 0 ? (
        <>
          <Button
            variant="ghost"
            expanded={all}
            label={all ? '접기' : `지금 다니는지 모르는 항로 ${unknown.length}개`}
            onPress={() => setAll(!all)}
          />
          {all ? <RouteList routes={unknown} here={data.port_name} /> : null}
        </>
      ) : null}
      <Muted>
        {(sure ? MOVE_TEXT.routeNote : MOVE_TEXT.routeUnknownNote) +
          ' ' +
          collectedFrom(data.collected_at.routes, '한국해양교통안전공단')}
      </Muted>
    </DisclosureRow>
  );
}

/** 시간표 아래의 공식 안내, 들르는 항구, 항구 시설. 받지 못한 것은 줄을 만들지 않는다. */
export function FerryMore({
  portKey,
  notices,
}: {
  portKey: string;
  notices: readonly FerryNotice[];
}) {
  const data = useFerrySupplement(apiClient, portKey);
  const board = routeBoard(data?.routes ?? []);
  const sailed = board.known.length + board.unknown.length > 0;
  const facilities = facilityRows(data?.facilities ?? []);
  const asOf = facilityDate(data?.facilities ?? []);
  const [facilityOpen, setFacilityOpen] = useState(false);
  const links = notices.filter(({ url }) => url);
  if (!sailed && links.length + facilities.length === 0) return null;
  return (
    <RowGroup>
      {links.map((notice) => (
        <NoticeRow key={notice.url} notice={notice} />
      ))}
      {data && sailed ? <FerryRoutes data={data} board={board} /> : null}
      {facilities.length > 0 ? (
        <DisclosureRow
          label="항구 시설"
          {...(asOf ? { value: `${longDate(asOf)} 기준` } : {})}
          expanded={facilityOpen}
          onPress={() => setFacilityOpen(!facilityOpen)}
        >
          {facilities.map(({ key, facts }) => (
            <View key={key} className="gap-1">
              {facts.map(([name, value]) => (
                <Body key={name}>
                  {name} · {value}
                </Body>
              ))}
            </View>
          ))}
          <Muted>
            {(asOf ? `${longDate(asOf)} 자료라 지금과 다를 수 있어요. ` : '') +
              '출처: 한국해양수산개발원'}
          </Muted>
        </DisclosureRow>
      ) : null}
    </RowGroup>
  );
}

/** 하루 시간표 한 줄에 붙는 차량 대수와 예약처. */
export function VesselExtra({ departure }: { departure: FerryDeparture }) {
  const cars = carsLabel(departure.vehicle_capacity);
  const { booking_url: url } = departure;
  return (
    <>
      {cars ? <Muted>{cars}</Muted> : null}
      {url ? (
        <Button
          variant="ghost"
          icon={ExternalLink}
          className="self-start"
          label="예약 사이트"
          onPress={() => openLink(url)}
        />
      ) : null}
    </>
  );
}

const FIRST_LOTS = 3;

/** 국립공원 상세의 주차장. `parkId`는 국립공원공단의 공원 번호이고, 없으면 자리를 만들지 않는다. */
export function ParkLots({
  parkId,
  address,
}: {
  parkId: string | null | undefined;
  address: string | null;
}) {
  const [all, setAll] = useState(false);
  const data = useParkLots(apiClient, parkId ?? null);
  if (!data || data.items.length === 0) return null;
  const { near, lots } = lotOrder(data.items, address);
  const rest = lots.length - FIRST_LOTS;
  return (
    <View className="gap-2 border-t border-hairline pt-3">
      <Subheading>{lotsTitle(data)}</Subheading>
      {near ? <Muted>{MOVE_TEXT.lotNote}</Muted> : null}
      <RowGroup>
        {(all ? lots : lots.slice(0, FIRST_LOTS)).map((lot) => (
          <View
            key={lot.provider_id}
            className="gap-0.5 rounded-checkbox bg-surface-soft px-4 py-3"
          >
            <Body className="font-pinvi-semibold text-ink">{lot.name}</Body>
            {lotSpaces(lot) ? <Body>{lotSpaces(lot)}</Body> : null}
            {lot.address ? <Muted>{lot.address}</Muted> : null}
          </View>
        ))}
      </RowGroup>
      {rest > 0 ? (
        <Button
          variant="ghost"
          expanded={all}
          label={all ? '접기' : `주차장 ${rest}곳 더 보기`}
          onPress={() => setAll(!all)}
        />
      ) : null}
      <Muted>{lotsSource(data)}</Muted>
    </View>
  );
}

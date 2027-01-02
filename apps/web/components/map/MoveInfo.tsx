'use client';

import { DETAIL_ACTION_CLASS } from '@/components/map/PlaceDetailParts';
import { apiClient } from '@/lib/api';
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
import { useFerrySupplement, useParkLots } from '@pinvi/hooks';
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
import { VirtualTable, type VirtualTableProps } from '@kor-travel/ui/virtual-table';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

const MUTED = 'text-xs text-muted';
const MORE =
  'focus-ring min-h-12 w-full rounded-sm border border-hairline px-3 text-sm font-semibold text-ink hover:bg-surface-soft';

function Arrow({ open }: { open: boolean }) {
  return (
    <ChevronDown
      className={`size-5 shrink-0 text-muted ${open ? 'rotate-180' : ''}`}
      aria-hidden="true"
    />
  );
}

/** 이름과 짧은 값을 보이고 누르면 그 자리에서 펼치는 줄. */
function Fold({
  label,
  value,
  children,
  initial = false,
}: {
  label: string;
  value?: string | undefined;
  children: ReactNode;
  initial?: boolean;
}) {
  const [open, setOpen] = useState(initial);
  const id = useId();
  return (
    <div className="border-t border-hairline">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="focus-ring flex min-h-12 w-full items-center gap-3 rounded-sm py-2 text-left text-sm"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink">{label}</span>
          {value && <span className="block text-xs text-muted">{value}</span>}
        </span>
        <Arrow open={open} />
      </button>
      {open && (
        <div id={id} className="space-y-2 pb-3">
          {children}
        </div>
      )}
    </div>
  );
}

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
    <div className="min-w-0 space-y-0.5 bg-canvas p-3 break-keep">
      <p className="text-xs text-muted">{label}</p>
      <p className={stale ? 'text-base text-muted' : 'text-xl font-bold text-ink tabular-nums'}>
        {value}
      </p>
      <p
        className={`text-xs tabular-nums ${stale ? 'font-semibold text-warning-text' : 'text-muted'}`}
      >
        {note}
      </p>
    </div>
  );
}

type NowRow = { key: string; name: string; sub: string; value: string };

/** 접어 둔 출국장이나 구간 전체. */
function AllRows({ rows, gates, stale }: { rows: NowRow[]; gates: boolean; stale: boolean }) {
  const [all, setAll] = useState(false);
  if (rows.length === 0) return null;
  return (
    <>
      {all && (
        <ul
          className="divide-y divide-hairline text-sm"
          aria-label={gates ? '출국장별 대기' : '구간별 시간'}
        >
          {rows.map((row) => (
            <li key={row.key} className="flex flex-wrap justify-between gap-x-3 py-2">
              <span className="min-w-0 text-ink">
                {row.name}
                {row.sub && <span className="block text-xs text-muted">{row.sub}</span>}
              </span>
              <span
                className={`ml-auto tabular-nums ${stale ? 'text-muted' : 'font-semibold text-ink'}`}
              >
                {row.value}
              </span>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className={DETAIL_ACTION_CLASS}
        aria-expanded={all}
        onClick={() => setAll(!all)}
      >
        {all ? '접기' : gates ? `출국장 ${rows.length}곳 모두 보기` : '구간별로 보기'}
      </button>
    </>
  );
}

/** 공항 상세 맨 위의 출발 수속. 보일 값이 없으면 자리를 만들지 않는다. */
export function AirportNow({ data, nowMs }: { data: AirportDepartureResponse; nowMs: number }) {
  const view = departureView(data, nowMs);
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
    <section aria-label="출발 수속" className="space-y-2" data-testid="airport-now">
      <h3 className="text-sm font-semibold text-ink">
        {gates ? '출국장 대기' : '국내선 출발 수속'}
      </h3>
      {(!gates || view.shortest.length > 0) && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(8rem,100%),1fr))] gap-px overflow-hidden rounded-md border border-hairline bg-hairline">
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
        </div>
      )}
      <AllRows rows={rows} gates={gates} stale={stale} />
      <p className={MUTED}>{note.filter(Boolean).join(' ')}</p>
    </section>
  );
}

/** 이름과 값이 짝인 줄. */
function Facts({ id, rows }: { id?: string; rows: readonly (readonly [string, string])[] }) {
  return (
    <dl
      id={id}
      className="mb-2 grid grid-cols-[minmax(4rem,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm text-ink"
    >
      {rows.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="break-keep text-muted">{name}</dt>
          <dd className="[overflow-wrap:anywhere] whitespace-pre-line">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function BusName({ bus }: { bus: AirportBus }) {
  return (
    <span className="block text-ink">
      <span className="font-semibold">{bus.name}</span>{' '}
      <span className="text-xs text-muted">{bus.category}</span>
    </span>
  );
}

function BusRow({ bus }: { bus: AirportBus }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const hours = busHours(bus);
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="focus-ring flex min-h-12 w-full items-center gap-2 rounded-sm py-2 text-left text-sm"
      >
        <span className="min-w-0 flex-1">
          <BusName bus={bus} />
          {bus.route && (
            <span className={`block text-body ${open ? '' : 'truncate'}`}>{bus.route}</span>
          )}
          {hours && <span className="block text-xs text-muted tabular-nums">{hours}</span>}
        </span>
        <Arrow open={open} />
      </button>
      {open && <Facts id={id} rows={busFacts(bus)} />}
    </li>
  );
}

const FIRST_BUSES = 5;

export function AirportBuses({ data }: { data: AirportBusesResponse }) {
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(FIRST_BUSES);
  const { running, stopped } = busBoard(data.items, q);
  return (
    <div className="space-y-2" data-testid="airport-buses">
      <p className={MUTED}>{MOVE_TEXT.busNote}</p>
      <input
        className="min-h-12 w-full rounded-lg border border-muted bg-canvas px-3 text-sm"
        aria-label="노선이나 정류장"
        placeholder="노선이나 정류장"
        maxLength={100}
        value={q}
        onChange={(event) => {
          setQ(event.target.value);
          setLimit(FIRST_BUSES);
        }}
      />
      {running.length === 0 && (
        <p role="status" className="text-sm text-muted">
          맞는 노선이 없어요.
        </p>
      )}
      <ul className="divide-y divide-hairline" aria-label="공항버스 노선">
        {running.slice(0, limit).map((bus) => (
          <BusRow key={bus.provider_id} bus={bus} />
        ))}
      </ul>
      {running.length > limit && (
        <button type="button" className={MORE} onClick={() => setLimit(limit + 10)}>
          더 보기 ({running.length - limit}개 남음)
        </button>
      )}
      {stopped.length > 0 && (
        <Fold label={`운행 중지로 안내된 노선 ${stopped.length}개`} value={MOVE_TEXT.busSuspended}>
          <ul className="space-y-2 text-sm">
            {stopped.map((bus) => (
              <li key={bus.provider_id}>
                <BusName bus={bus} />
                {bus.interval && (
                  <span className="block text-xs text-muted">안내 원문: {bus.interval}</span>
                )}
                {bus.contact && (
                  <span className="block text-xs text-muted">문의: {bus.contact}</span>
                )}
              </li>
            ))}
          </ul>
        </Fold>
      )}
      <p className={MUTED}>{collectedFrom(data.collected_at, data.provider)}</p>
    </div>
  );
}

function Stops({ stops, here }: { stops: readonly FerryRouteStop[]; here: string }) {
  return (
    <p className="text-sm break-keep text-body">
      {withOccurrenceKeys(stops, (stop) => stop.port_name).map(({ item: stop, key }, index) => (
        <span key={key}>
          {index > 0 && ' → '}
          <span className={stop.port_name === here ? 'font-bold text-ink' : undefined}>
            {stop.port_name}
          </span>
          {stopNote(stop) && <span className="text-xs text-muted">({stopNote(stop)})</span>}
        </span>
      ))}
    </p>
  );
}

type MonthRow = ReturnType<typeof monthRows>[number];
const MONTH_COLUMNS: VirtualTableProps<MonthRow>['columns'] = (
  [
    ['month', '달'],
    ['planned', '계획'],
    ['operated', '운항'],
    ['weather', '기상특보 취소'],
  ] as const
).map(([id, header]) => ({
  id,
  header,
  enableSorting: false,
  meta: id === 'month' ? { rowHeader: true } : { align: 'right' },
  cell: ({ row }) => row.original[id],
}));

/** 달마다 계획과 운항한 편. 받은 달이 없으면 줄이 없다. */
function Months({ route }: { route: FerryRoute }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const rows = monthRows(route);
  const [last] = rows;
  if (!last) return null;
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="focus-ring flex min-h-12 w-full items-center gap-2 rounded-sm text-left text-sm text-body tabular-nums"
      >
        <span className="min-w-0 flex-1">
          {last.month} 계획 {last.planned}편 중{' '}
          <span className="font-semibold text-ink">{last.operated}편 운항</span>
        </span>
        <Arrow open={open} />
      </button>
      {open && (
        <div id={id} className="space-y-2">
          <VirtualTable
            ariaLabel={`${routeName(route)} 달마다 계획과 운항(최근 달부터)`}
            data={rows}
            getRowId={(row) => row.month}
            virtualized={false}
            wrapCells
            columns={MONTH_COLUMNS}
          />
          <p className={MUTED}>{MOVE_TEXT.monthNote}</p>
        </div>
      )}
    </>
  );
}

function RouteItem({ route, here }: { route: FerryRoute; here: string }) {
  const [all, setAll] = useState(false);
  const ways = route.services.filter(({ stops }) => stops.length > 0);
  return (
    <li className="space-y-1 py-2">
      <p className="text-sm font-semibold text-ink">{routeName(route)}</p>
      {withOccurrenceKeys(all ? ways : ways.slice(0, 1), ({ name }) => name ?? '').map(
        ({ item, key }) => (
          <Stops key={key} stops={item.stops} here={here} />
        ),
      )}
      {ways.length > 1 && (
        <button
          type="button"
          className="focus-ring min-h-12 rounded-sm text-sm font-semibold text-ink underline underline-offset-2"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? '접기' : `들르는 순서가 다른 배 ${ways.length - 1}개`}
        </button>
      )}
      <Months route={route} />
    </li>
  );
}

const FIRST_ROUTES = 5;

function RouteList({ routes, here }: { routes: readonly FerryRoute[]; here: string }) {
  const [limit, setLimit] = useState(FIRST_ROUTES);
  return (
    <>
      <ul className="divide-y divide-hairline">
        {routes.slice(0, limit).map((route) => (
          <RouteItem key={route.licensed_route_code} route={route} here={here} />
        ))}
      </ul>
      {routes.length > limit && (
        <button type="button" className={MORE} onClick={() => setLimit(limit + 10)}>
          더 보기 ({routes.length - limit}개 남음)
        </button>
      )}
    </>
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
  const [all, setAll] = useState(false);
  const sure = known.length > 0;
  return (
    <Fold
      label="들르는 항구"
      value={sure ? `최근 1년 안에 다닌 항로 ${known.length}개` : `항로 ${unknown.length}개`}
      initial
    >
      <RouteList routes={sure ? known : unknown} here={data.port_name} />
      {sure && unknown.length > 0 && (
        <>
          <button
            type="button"
            className={DETAIL_ACTION_CLASS}
            aria-expanded={all}
            onClick={() => setAll(!all)}
          >
            {all ? '접기' : `지금 다니는지 모르는 항로 ${unknown.length}개`}
          </button>
          {all && <RouteList routes={unknown} here={data.port_name} />}
        </>
      )}
      <p className={MUTED}>
        {sure ? MOVE_TEXT.routeNote : MOVE_TEXT.routeUnknownNote}{' '}
        {collectedFrom(data.collected_at.routes, '한국해양교통안전공단')}
      </p>
    </Fold>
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
  const links = notices.filter(({ url }) => url);
  if (!sailed && links.length + facilities.length === 0) return null;
  return (
    <div data-testid="ferry-more">
      {links.map((notice) => (
        <a
          key={notice.url}
          href={notice.url!}
          target="_blank"
          rel="noopener noreferrer"
          className="focus-ring flex min-h-12 items-center gap-3 rounded-sm border-t border-hairline py-2 text-sm"
        >
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-ink">{noticeView(notice).title}</span>
            <span className="block text-xs text-muted">{noticeView(notice).note}</span>
          </span>
          <ExternalLink className="size-4 shrink-0 text-muted" aria-hidden="true" />
        </a>
      ))}
      {data && sailed && <FerryRoutes data={data} board={board} />}
      {facilities.length > 0 && (
        <Fold label="항구 시설" value={asOf ? `${longDate(asOf)} 기준` : undefined}>
          {facilities.map(({ key, facts }) => (
            <Facts key={key} rows={facts} />
          ))}
          <p className={MUTED}>
            {asOf && `${longDate(asOf)} 자료라 지금과 다를 수 있어요. `}
            출처: 한국해양수산개발원
          </p>
        </Fold>
      )}
    </div>
  );
}

/** 하루 시간표 한 줄에 붙는 차량 대수와 예약처. */
export function VesselExtra({ departure }: { departure: FerryDeparture }) {
  const cars = carsLabel(departure.vehicle_capacity);
  return (
    <>
      {cars && <p className="mt-0.5 text-xs text-muted">{cars}</p>}
      {departure.booking_url && (
        <a
          href={departure.booking_url}
          target="_blank"
          rel="noopener noreferrer"
          className="focus-ring inline-flex min-h-12 items-center gap-1 text-sm font-semibold text-ink underline underline-offset-2"
        >
          예약 사이트 <ExternalLink className="size-4" aria-hidden="true" />
        </a>
      )}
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
    <section
      aria-label="국립공원 주차장"
      className="space-y-2 border-t border-hairline pt-3"
      data-testid="park-lots"
    >
      <h3 className="text-sm font-semibold text-ink">{lotsTitle(data)}</h3>
      {near && <p className={MUTED}>{MOVE_TEXT.lotNote}</p>}
      <ul className="divide-y divide-hairline">
        {(all ? lots : lots.slice(0, FIRST_LOTS)).map((lot) => (
          <li key={lot.provider_id} className="py-2 text-sm [overflow-wrap:anywhere]">
            <p className="font-semibold text-ink">{lot.name}</p>
            {lotSpaces(lot) && <p className="text-body tabular-nums">{lotSpaces(lot)}</p>}
            {lot.address && <p className="text-xs text-muted">{lot.address}</p>}
          </li>
        ))}
      </ul>
      {rest > 0 && (
        <button
          type="button"
          className={DETAIL_ACTION_CLASS}
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? '접기' : `주차장 ${rest}곳 더 보기`}
        </button>
      )}
      <p className={MUTED}>{lotsSource(data)}</p>
    </section>
  );
}

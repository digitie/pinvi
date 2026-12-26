import { railLineStyle } from '@/lib/railLineStyle';
import { neighborRows, shortStationName } from '@/lib/stationNeighbors';
import type { RailStationDetailResponse, RailStationStop } from '@pinvi/schemas';
import { ChevronLeft, ChevronRight } from 'lucide-react';

function StationName({ name }: { name: string }) {
  const short = shortStationName(name);
  if (short === name) return <span>{name}</span>;
  return (
    <span>
      <span aria-hidden="true">{short}</span>
      <span className="sr-only">{name}</span>
    </span>
  );
}

/** 한쪽 옆 역들. 장소를 아는 역만 누를 수 있고 화살표가 붙는다. */
function Side({
  stops,
  next = false,
  divider,
  onStation,
}: {
  stops: readonly RailStationStop[];
  next?: boolean;
  /** 갈라지는 두 역 사이의 선 색. */
  divider: string;
  onStation?: (stop: RailStationStop) => void;
}) {
  const rows = 'flex min-h-11 w-full items-center gap-0.5 py-1.5';
  const side = next ? 'justify-end pr-[10px] pl-[8px] text-right' : 'pr-[8px] pl-[10px] text-left';
  return stops.map((stop, index) => (
    <li
      key={`${stop.identity_key}:${stop.station_name}`}
      className={`${next ? 'col-start-3' : 'col-start-1'} ${index > 0 ? 'border-t' : ''}`}
      style={{ gridRow: stops.length > 1 ? index + 1 : '1 / -1', borderTopColor: divider }}
    >
      {stop.place && onStation ? (
        <button
          type="button"
          className={`focus-ring rounded-lg ${rows} ${side}`}
          onClick={() => onStation(stop)}
        >
          {!next && <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />}
          <StationName name={stop.station_name} />
          <span className="sr-only"> 상세 보기</span>
          {next && <ChevronRight className="size-4 shrink-0" aria-hidden="true" />}
        </button>
      ) : (
        <span className={`${rows} ${side}`}>
          <StationName name={stop.station_name} />
        </span>
      )}
    </li>
  ));
}

/**
 * 고른 노선의 앞뒤 역. 바탕은 노선 색이고 모르면 검은색이다. 왼쪽·오른쪽은 노선 자료의 순번일 뿐 상행·하행이 아니다. 확인된
 * 이웃이 없으면 아무것도 그리지 않는다. 글자를 키웠거나 화면이 좁아 넘치면 자르지 않고 줄을 바꾼다. 안쪽 여백과 모서리는
 * 글자를 따라 커지지 않게 px로 둔다.
 */
export function StationNeighbors({
  identityKey,
  detail,
  reserved = false,
  onStation,
  testId,
}: {
  identityKey: string;
  detail: RailStationDetailResponse | null;
  /** 이웃을 아직 모르거나 끝내 모를 때도 이 역만 있는 띠를 그린다. */
  reserved?: boolean;
  onStation?: (stop: RailStationStop) => void;
  testId: string;
}) {
  const known = detail ? neighborRows(detail) : [];
  const rows =
    known.length === 0 && reserved
      ? [{ key: 'reserved', routeName: null, previous: [], next: [] }]
      : known;
  if (rows.length === 0) return null;
  const name = detail?.station_name ?? identityKey.split('|').at(-1) ?? '';
  const style = railLineStyle(identityKey);
  // 띠 색과 글자색을 섞은 불투명한 색이라 밝은 노선과 어두운 노선에서 모두 보인다.
  const divider = `color-mix(in srgb, currentColor 40%, ${style.fill?.backgroundColor ?? 'var(--color-ink)'})`;
  return (
    <div className="space-y-2" data-testid={testId}>
      {rows.map((row) => (
        <div key={row.key} className="space-y-1">
          {row.routeName && <p className="text-xs text-muted">{row.routeName}</p>}
          <ol
            aria-label={row.routeName ? `${row.routeName} 앞뒤 역` : '앞뒤 역'}
            className="grid grid-cols-[minmax(0,1fr)_fit-content(48%)_minmax(0,1fr)] items-center rounded-lg bg-ink text-sm font-semibold break-normal text-balance text-canvas"
            style={{
              ...style.fill,
              gridTemplateRows: `repeat(${Math.max(1, row.previous.length, row.next.length)}, auto)`,
            }}
          >
            <Side stops={row.previous} divider={divider} onStation={onStation} />
            <li
              aria-current="location"
              className="col-start-2 flex min-h-11 items-center rounded-lg border-2 border-ink bg-canvas px-[16px] py-1.5 text-center text-ink"
              style={{ ...style.border, gridRow: '1 / -1' }}
            >
              <StationName name={name} />
            </li>
            <Side stops={row.next} next divider={divider} onStation={onStation} />
          </ol>
        </div>
      ))}
    </div>
  );
}

import { neighborRows, shortStationName } from '@/lib/stationNeighbors';
import type { RailStationDetailResponse } from '@pinvi/schemas';

function StationName({ name }: { name: string }) {
  const short = shortStationName(name);
  if (short === name) return <>{name}</>;
  return (
    <>
      <span aria-hidden="true">{short}</span>
      <span className="sr-only">{name}</span>
    </>
  );
}

/**
 * 고른 노선의 앞뒤 역 이름. 누를 수 없으므로 화살표를 그리지 않는다. 왼쪽·오른쪽은 노선 자료의 순번일 뿐
 * 상행·하행이 아니다. 확인된 이웃이 없으면 아무것도 그리지 않는다.
 */
export function StationNeighbors({
  detail,
  testId,
}: {
  detail: RailStationDetailResponse | null;
  testId: string;
}) {
  const rows = detail ? neighborRows(detail) : [];
  if (!detail || rows.length === 0) return null;
  return (
    <div className="space-y-2" data-testid={testId}>
      {rows.map((row) => (
        <div key={row.key} className="space-y-1">
          {row.routeName && <p className="text-xs text-muted">{row.routeName}</p>}
          <ol
            aria-label={row.routeName ? `${row.routeName} 앞뒤 역` : '앞뒤 역'}
            className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center rounded-full bg-ink text-sm font-semibold text-canvas"
          >
            {row.previous !== null && (
              <li className="col-start-1 truncate pr-2 pl-4">
                <StationName name={row.previous} />
              </li>
            )}
            <li
              aria-current="location"
              className="col-start-2 max-w-40 truncate rounded-full border-2 border-ink bg-canvas px-4 py-1.5 text-ink"
            >
              <StationName name={detail.station_name} />
            </li>
            {row.next !== null && (
              <li className="col-start-3 truncate pr-4 pl-2 text-right">
                <StationName name={row.next} />
              </li>
            )}
          </ol>
        </div>
      ))}
    </div>
  );
}

import { railLineStyle } from '@/lib/railLineStyle';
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
 * 고른 노선의 앞뒤 역 이름. 바탕은 노선 색이고 모르면 검은색이다. 누를 수 없으므로 화살표를 그리지 않는다. 왼쪽·오른쪽은 노선 자료의 순번일 뿐
 * 상행·하행이 아니다. 확인된 이웃이 없으면 아무것도 그리지 않는다. 글자를 키웠거나 화면이 좁아 넘치면 자르지 않고
 * 줄을 바꾼다. 안쪽 여백과 모서리는 글자를 따라 커지지 않게 px로 둔다.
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
  const style = railLineStyle(detail.identity_key);
  return (
    <div className="space-y-2" data-testid={testId}>
      {rows.map((row) => (
        <div key={row.key} className="space-y-1">
          {row.routeName && <p className="text-xs text-muted">{row.routeName}</p>}
          <ol
            aria-label={row.routeName ? `${row.routeName} 앞뒤 역` : '앞뒤 역'}
            className="grid grid-cols-[minmax(0,1fr)_fit-content(48%)_minmax(0,1fr)] items-center rounded-[18px] bg-ink text-sm font-semibold break-normal text-balance text-canvas"
            style={style.fill}
          >
            {row.previous !== null && (
              <li className="col-start-1 py-1.5 pr-[8px] pl-[16px]">
                <StationName name={row.previous} />
              </li>
            )}
            <li
              aria-current="location"
              className="col-start-2 rounded-[18px] border-2 border-ink bg-canvas px-[16px] py-1.5 text-center text-ink"
              style={style.border}
            >
              <StationName name={detail.station_name} />
            </li>
            {row.next !== null && (
              <li className="col-start-3 py-1.5 pr-[16px] pl-[8px] text-right">
                <StationName name={row.next} />
              </li>
            )}
          </ol>
        </div>
      ))}
    </div>
  );
}

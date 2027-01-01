'use client';
import { groupByMapPosition } from '@pinvi/domain';
import { useMemo, useState } from 'react';
import { EscapeBackLayer } from '@/lib/EscapeBackLayer';
import { FeatureDetailModal } from './FeatureDetailModal';

type Point = { id?: string | number; lngLat: readonly number[] };
function key(p: Point) {
  return p.lngLat.join(',');
}

// 클러스터 개수에는 모든 장소를 포함하고 같은 위치를 누를 때만 선택지를 펼친다.
export function usePlacePicker<T extends Point>(
  points: readonly T[],
  name: (p: T) => string,
  onSelect: (p: T) => void,
  /** 지금 고른 장소. */
  current: Point['id'] | null | undefined,
) {
  const grouped = useMemo(() => groupByMapPosition(points, (p) => p.lngLat), [points]);
  const [location, setLocation] = useState<string | null>(null);
  // 목록에서 고른 장소. 그 장소를 닫으면 고르던 목록으로 돌아간다.
  const [picked, setPicked] = useState<{ location: string; id: Point['id'] } | null>(null);
  // 일정에 넣기, 분류 칩, 묶음, 다른 장소처럼 닫지 않고 사라진 선택은 돌아갈 목록도 버린다.
  if (picked && picked.id !== current) setPicked(null);
  const choices = location ? grouped.get(location) : undefined;
  if (location && (!choices || choices.length < 2)) setLocation(null);
  const choose = (point: T) => {
    setPicked(null);
    if ((grouped.get(key(point))?.length ?? 0) > 1) setLocation(key(point));
    else onSelect(point);
  };
  const label = (point: T) => {
    const count = grouped.get(key(point))?.length ?? 1;
    return count > 1 ? name(point) + ' 외 ' + (count - 1) + '곳' : name(point);
  };
  /** 고른 장소를 닫았다. 목록에서 골랐으면 그 목록을 다시 연다. */
  const closed = (id: Point['id'] | undefined = picked?.id) => {
    if (picked && picked.id === id) setLocation(picked.location);
    setPicked(null);
  };
  const list =
    choices && choices.length > 1 ? (
      <FeatureDetailModal
        open
        title={'같은 위치의 장소 ' + choices.length + '곳'}
        testId="same-position-picker"
        onClose={() => setLocation(null)}
      >
        <ul className="divide-y divide-hairline">
          {choices.map((point) => (
            <li key={point.id}>
              <button
                type="button"
                className="focus-ring min-h-12 w-full py-3 text-left"
                onClick={() => {
                  setLocation(null);
                  if (location) setPicked({ location, id: point.id });
                  onSelect(point);
                }}
              >
                {name(point)}
              </button>
            </li>
          ))}
        </ul>
      </FeatureDetailModal>
    ) : null;
  // 고른 장소의 팝업보다 먼저 그려야 뒤로 가기가 팝업부터 닫는다.
  const dialog = (
    <>
      <EscapeBackLayer open={picked != null} onDismiss={() => closed()} />
      {list}
    </>
  );
  return { choose, dialog, label, closed };
}

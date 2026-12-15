'use client';
import { useMemo, useState } from 'react';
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
) {
  const grouped = useMemo(() => {
    const groups = new Map<string, T[]>();
    for (const point of points) {
      const existing = groups.get(key(point));
      if (existing) existing.push(point);
      else groups.set(key(point), [point]);
    }
    return groups;
  }, [points]);
  const [location, setLocation] = useState<string | null>(null);
  const choices = location ? grouped.get(location) : undefined;
  if (location && (!choices || choices.length < 2)) setLocation(null);
  const choose = (point: T) => {
    if ((grouped.get(key(point))?.length ?? 0) > 1) setLocation(key(point));
    else onSelect(point);
  };
  const label = (point: T) => {
    const count = grouped.get(key(point))?.length ?? 1;
    return count > 1 ? name(point) + ' 외 ' + (count - 1) + '곳' : name(point);
  };
  const dialog =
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
                className="focus-ring min-h-11 w-full py-3 text-left"
                onClick={() => {
                  setLocation(null);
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
  return { choose, dialog, label };
}

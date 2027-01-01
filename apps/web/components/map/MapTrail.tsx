'use client';

import { useBackDismiss } from '@kor-travel/ui/back-dismiss';
import { Undo2 } from 'lucide-react';
import { Fragment } from 'react';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import type { MapTrail } from '@/lib/useMapTrail';

function SpotLayer({ onBack }: { onBack: () => void }) {
  useBackDismiss({ open: true, onDismiss: onBack });
  return null;
}

/**
 * 돌아갈 자리마다 뒤로 가기 하나. 그 뒤에 연 팝업이나 상세가 먼저 닫힌다. 화면마다 한 번 둔다.
 *
 * 되살릴 목록이 있으면 그 목록의 단계를 아래에 하나 더 남겨 둔다. 목록이 돌아온 뒤 새로 더하면 브라우저의 뒤로 단추가 사용자
 * 조작 없이 더한 기록으로 보고 건너뛴다.
 */
export function MapTrailLayers({ trail }: { trail: MapTrail }) {
  return (
    <>
      {trail.spots.map(({ id, owner, undo }) => (
        <Fragment key={id}>
          {undo && <SpotLayer onBack={trail.back} />}
          {owner == null && <SpotLayer onBack={trail.back} />}
        </Fragment>
      ))}
    </>
  );
}

/** "이전 위치로" 칩. 팝업이나 상세가 위치를 맡고 있으면 그것을 닫는 것이 되돌리기라 감춘다. */
export function MapTrailChip({
  trail,
  getMap,
  hidden = false,
  className = '',
}: {
  trail: MapTrail;
  getMap: () => MapLibreMap | null;
  /** 좁은 화면에서 상세 시트가 열려 있다. */
  hidden?: boolean;
  className?: string;
}) {
  const top = trail.spots.at(-1);
  if (hidden || !top || top.owner != null) return null;
  return (
    <button
      type="button"
      onClick={() => {
        // 칩이 사라지면 초점이 갈 곳이 없다.
        const next = trail.spots.at(-2);
        if (!next || next.owner != null) getMap()?.getCanvas().focus({ preventScroll: true });
        trail.back();
      }}
      data-map-overlay=""
      data-testid="map-trail-back"
      className={`focus-ring pointer-events-auto inline-flex min-h-[48px] w-fit shrink-0 items-center gap-2 rounded-full bg-canvas px-4 text-sm font-semibold text-ink shadow-card hover:bg-surface-soft ${className}`}
    >
      <Undo2 className="size-4" aria-hidden="true" />
      이전 위치로
    </button>
  );
}

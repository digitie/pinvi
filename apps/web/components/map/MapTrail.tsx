'use client';

import { useBackDismiss } from '@kor-travel/ui/back-dismiss';
import { Undo2 } from 'lucide-react';
import type { MapTrail } from '@/lib/useMapTrail';

function SpotLayer({ onBack }: { onBack: () => void }) {
  useBackDismiss({ open: true, onDismiss: onBack });
  return null;
}

/** 돌아갈 자리마다 뒤로 가기 하나. 그 뒤에 연 팝업이나 상세가 먼저 닫힌다. 화면마다 한 번 둔다. */
export function MapTrailLayers({ trail }: { trail: MapTrail }) {
  return (
    <>
      {trail.spots.map(
        ({ id, owner, undo }) =>
          // 되살릴 목록이 있으면 주인이 열려 있는 동안에도 그 목록의 단계를 남겨 둔다.
          (owner == null || undo) && <SpotLayer key={id} onBack={trail.back} />,
      )}
    </>
  );
}

/** "이전 위치로" 칩. 팝업이나 상세가 위치를 맡고 있으면 그것을 닫는 것이 되돌리기라 감춘다. */
export function MapTrailChip({
  trail,
  hidden = false,
  className = '',
}: {
  trail: MapTrail;
  /** 좁은 화면에서 상세 시트가 열려 있다. */
  hidden?: boolean;
  className?: string;
}) {
  const top = trail.spots.at(-1);
  if (hidden || !top || top.owner != null) return null;
  return (
    <button
      type="button"
      onClick={trail.back}
      data-map-overlay=""
      data-testid="map-trail-back"
      className={`focus-ring pointer-events-auto inline-flex min-h-12 w-fit shrink-0 items-center gap-2 rounded-full bg-canvas px-4 text-sm font-semibold text-ink shadow-card hover:bg-surface-soft ${className}`}
    >
      <Undo2 className="size-4" aria-hidden="true" />
      이전 위치로
    </button>
  );
}

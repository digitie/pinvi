'use client';

import { Directions } from '@/components/map/FuelStationActions';
import { MapLinkButton } from '@/components/map/MapLinkButton';
import { buildMapLinks } from '@/lib/mapLinks';
import { telHref } from '@pinvi/domain';
import { Bookmark, Navigation, Phone } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

/** 상세 머리글 아래 동작 버튼 한 개의 모양 — 저장·길찾기·전화·전체 시간표가 같이 쓴다. */
export const DETAIL_ACTION_CLASS =
  'focus-ring inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-sm border border-hairline bg-canvas px-3 text-sm font-semibold text-ink hover:bg-surface-soft aria-expanded:bg-surface-soft';

/** 이미 일정에 담은 장소라는 표시. 누르는 버튼이 아니라서 테두리 없이 채운 아이콘과 글자로 두고, 화면 낭독기에는 "일정에 저장됨"으로 읽는다. */
export function SavedMark({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 cursor-default items-center font-semibold text-ink ${
        compact ? 'gap-1 py-1 text-xs' : 'min-h-11 gap-1.5 pr-1 text-sm'
      }`}
      data-testid="saved-mark"
    >
      <Bookmark
        className={compact ? 'size-3.5' : 'size-4'}
        fill="currentColor"
        aria-hidden="true"
      />
      <span aria-hidden="true">저장</span>
      <span className="sr-only">일정에 저장됨</span>
    </span>
  );
}

/** 담긴 장소의 저장 표시 — 누르면 일정 목록에서 그 줄을 보여 준다. */
function ShowInPlanButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={DETAIL_ACTION_CLASS}
      data-testid="place-show-in-plan"
    >
      <Bookmark className="size-4" fill="currentColor" aria-hidden="true" />
      <span className="sr-only">일정에 저장됨. </span>일정에서 보기
    </button>
  );
}

export interface PlaceActionsProps {
  /** 담긴 장소에서 일정 목록의 그 줄로 간다. */
  onShowInPlan?: () => void;
  name: string;
  address?: string | null;
  coord: { lon: number; lat: number } | null;
  phone?: string | null;
  saved?: boolean;
  /** 저장과 길찾기 사이의 버튼(역의 전체 시간표). */
  extra?: ReactNode;
}

/** 상세 종류와 관계없이 같은 자리·같은 순서의 동작 줄. 길찾기는 바로 아래에 지도 앱 목록을 펼친다. */
export function PlaceActions({
  name,
  address,
  coord,
  phone,
  saved,
  extra,
  onShowInPlan,
}: PlaceActionsProps) {
  const [directions, setDirections] = useState(false);
  const regionId = useId();
  const tel = phone ? telHref(phone) : null;
  if (!saved && !extra && !coord && !tel) return null;
  return (
    <div className="space-y-3" data-testid="place-actions">
      <div className="flex flex-wrap gap-2">
        {saved && (onShowInPlan ? <ShowInPlanButton onClick={onShowInPlan} /> : <SavedMark />)}
        {extra}
        {coord && (
          <button
            type="button"
            className={DETAIL_ACTION_CLASS}
            aria-expanded={directions}
            aria-controls={regionId}
            onClick={() => setDirections(!directions)}
            data-testid="place-info-maps-toggle"
          >
            <Navigation className="size-4" aria-hidden="true" />
            길찾기
          </button>
        )}
        {tel && (
          <a href={tel} className={DETAIL_ACTION_CLASS} data-testid="place-info-call">
            <Phone className="size-4" aria-hidden="true" />
            전화<span className="sr-only"> {phone}</span>
          </a>
        )}
      </div>
      {directions && coord && (
        <div id={regionId} className="space-y-3" data-testid="place-info-maps">
          <Directions
            item={{ name, address: { road: address ?? null, jibun: null }, coord }}
            category="장소"
          />
          <section aria-label="지도 앱" className="flex gap-2">
            {buildMapLinks({ name, ...coord }).map((link) => (
              <MapLinkButton key={link.provider} link={link} />
            ))}
          </section>
        </div>
      )}
    </div>
  );
}

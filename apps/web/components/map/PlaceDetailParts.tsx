'use client';

import { Directions } from '@/components/map/FuelStationActions';
import { MapLinkButton } from '@/components/map/MapLinkButton';
import { buildMapLinks } from '@/lib/mapLinks';
import { telHref } from '@pinvi/domain';
import { Bookmark, Navigation, Phone } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode, type RefObject } from 'react';

/** 상세 머리글 아래 동작 버튼 한 개의 모양 — 저장·길찾기·전화·전체 시간표가 같이 쓴다. */
export const DETAIL_ACTION_CLASS =
  'focus-ring inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-sm border border-hairline bg-canvas px-3 text-sm font-semibold text-ink hover:bg-surface-soft aria-expanded:bg-surface-soft';

/** 이미 일정에 담은 장소라는 표시. 누르는 버튼이 아니라서 화면 낭독기에는 "일정에 저장됨"으로 읽는다. */
export function SavedMark({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-sm border border-ink font-semibold text-ink ring-1 ring-inset ring-ink ${
        compact ? 'gap-1 px-2 py-1 text-xs' : 'min-h-11 gap-1.5 px-3 text-sm'
      }`}
      data-testid="saved-mark"
    >
      <Bookmark className={compact ? 'size-3.5' : 'size-4'} aria-hidden="true" />
      <span aria-hidden="true">저장</span>
      <span className="sr-only">일정에 저장됨</span>
    </span>
  );
}

export interface PlaceActionsProps {
  name: string;
  address?: string | null;
  coord: { lon: number; lat: number } | null;
  phone?: string | null;
  saved?: boolean;
  /** 저장과 길찾기 사이의 버튼(역의 전체 시간표). */
  extra?: ReactNode;
}

/** 상세 종류와 관계없이 같은 자리·같은 순서의 동작 줄. 길찾기는 바로 아래에 지도 앱 목록을 펼친다. */
export function PlaceActions({ name, address, coord, phone, saved, extra }: PlaceActionsProps) {
  const [directions, setDirections] = useState(false);
  const regionId = useId();
  if (!saved && !extra && !coord && !phone) return null;
  return (
    <div className="space-y-3" data-testid="place-actions">
      <div className="flex flex-wrap gap-2">
        {saved && <SavedMark />}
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
        {phone && (
          <a href={telHref(phone)} className={DETAIL_ACTION_CLASS} data-testid="place-info-call">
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

/** 요소가 화면에 한 번이라도 들어왔는지. `ready` 전에는 보지 않는다(위 내용이 늦게 와 밀려나는 동안의 오판 방지). */
export function useSeen(ref: RefObject<HTMLElement | null>, ready: boolean): boolean {
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (seen || !ready || !ref.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, ready, seen]);
  return seen && ready;
}

/** 머리글의 날씨 버튼이 부르는 이동 — 같은 상세 안에 펼쳐 둔 날씨로 옮기고 초점도 준다. */
export function revealSection(ref: RefObject<HTMLElement | null>) {
  const section = ref.current;
  if (!section) return;
  section.focus({ preventScroll: true });
  // `scrollIntoView`는 지도 화면 전체까지 밀어 올린다. 상세 안의 스크롤만 움직인다.
  let scroller = section.parentElement;
  while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) {
    scroller = scroller.parentElement;
  }
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  scroller?.scrollBy?.({
    top: section.getBoundingClientRect().top - scroller.getBoundingClientRect().top,
    behavior: reduced ? 'auto' : 'smooth',
  });
}

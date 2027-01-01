'use client';

import { skyClockAt, skyDay, koreanDay } from '@pinvi/domain';
import { ChevronRight, Sunrise, Sunset } from 'lucide-react';
import { loadOpenSky } from './loadOpenSky';
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';

export interface SkyPlace {
  name: string;
  lat: number;
  lon: number;
  /** 한국 날짜. 없으면 오늘이다. */
  date: string | null;
  /** 계획한 도착 시각 */
  arrival?: string | null;
}
export interface SkyTarget extends SkyPlace {
  /** 닫은 뒤 초점이 돌아갈 곳 */
  returnFocus: () => HTMLElement | null;
}
/** 여행의 날짜. 해·달 화면이 'N일차'를 함께 적는다. */
export type SkyTripDay = { date: string; dayIndex: number };

interface Sky {
  target: SkyTarget | null;
  days: readonly SkyTripDay[];
  open: (target: SkyTarget) => void;
  close: () => void;
}
const SkyContext = createContext<Sky | null>(null);
const NO_DAYS: readonly SkyTripDay[] = [];

/** 해·달 화면을 열 수 있는 지도 화면을 감싼다. 감싸지 않은 화면(공유 등)은 일출·일몰 글자만 보인다. */
export function SkyProvider({
  days = NO_DAYS,
  children,
}: {
  days?: readonly SkyTripDay[];
  children: ReactNode;
}) {
  const [target, setTarget] = useState<SkyTarget | null>(null);
  const sky = useMemo(
    () => ({ target, days, open: setTarget, close: () => setTarget(null) }),
    [target, days],
  );
  return <SkyContext value={sky}>{children}</SkyContext>;
}

export const useSky = () => use(SkyContext);

/** 일출·일몰 한 줄. 누르면 해·달 화면을 연다. 화면과 같은 계산을 써서 시각이 어긋나지 않는다. */
export function SkyRow({
  place,
  note,
  testId,
  onOpen,
  returnFocus,
}: {
  place: SkyPlace;
  /** '정동진 기준', '오늘' */
  note?: string;
  testId: string;
  onOpen?: () => void;
  returnFocus?: () => HTMLElement | null;
}) {
  const sky = useSky();
  const { lat, lon } = place;
  const date = place.date ?? koreanDay(new Date());
  const { rise, set } = useMemo(() => skyDay('sun', date, lat, lon), [date, lat, lon]);
  const canOpen = sky != null;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    // 받지 못했으면 누를 때 다시 받는다.
    if (canOpen) loadOpenSky().catch(() => undefined);
  }, [canOpen]);
  if (!sky || !rise || !set) return null;
  const open = async (row: HTMLElement) => {
    setFailed(false);
    try {
      await loadOpenSky();
    } catch {
      setFailed(true);
      return;
    }
    // 받는 동안 이 줄이 있던 상세나 팝업을 닫았으면 열지 않는다.
    if (!row.isConnected) return;
    onOpen?.();
    sky.open({ ...place, returnFocus: returnFocus ?? (() => row) });
  };
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        data-testid={testId}
        className="focus-ring mb-3 flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md border border-hairline bg-canvas py-1.5 pr-2 pl-3 text-left text-sm text-ink hover:bg-surface-soft"
        onClick={(event) => void open(event.currentTarget)}
      >
        <span className="flex flex-auto flex-wrap gap-x-3">
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <Sunrise className="size-4.5" aria-hidden="true" />
            일출 {skyClockAt(rise.at)}
          </span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <Sunset className="size-4.5" aria-hidden="true" />
            일몰 {skyClockAt(set.at)}
          </span>
          {note && <span className="min-w-0 break-words text-muted">{note}</span>}
        </span>
        <span className="ml-auto inline-flex items-center gap-0.5 font-semibold whitespace-nowrap">
          해·달 방향
          <ChevronRight className="size-4.5" aria-hidden="true" />
        </span>
      </button>
      {failed && (
        <p
          role="status"
          className="-mt-2 mb-3 text-xs text-error-text"
          data-testid="sky-load-failed"
        >
          해·달 화면을 받지 못했습니다. 연결을 확인하고 다시 눌러 주세요.
        </p>
      )}
    </>
  );
}

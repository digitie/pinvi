'use client';

import { useId, useRef, useState, type MouseEvent } from 'react';
import { leaveSection, revealSection } from '@/lib/detailSection';
import { DESKTOP_LAYOUT_QUERY } from '@/lib/useMobileWebLayout';

/**
 * 상세의 높이와 "날씨 위치" 단계. 날씨 버튼은 모바일에서 상세를 전체 높이로 올리고 날씨 자리로 옮기며, 뒤로 가기·닫기
 * 버튼·Escape·날씨 닫기는 모두 버튼을 누르기 전으로 한 번에 되돌린다.
 */
export function useDetailSteps(contentKey: string | null) {
  const [expanded, setExpanded] = useState(false);
  const [weather, setWeather] = useState<{ grew: boolean } | null>(null);
  const [shownKey, setShownKey] = useState(contentKey);
  if (shownKey !== contentKey) {
    setShownKey(contentKey);
    setWeather(null);
    if (contentKey == null) setExpanded(false);
  }
  const weatherRef = useRef<HTMLElement>(null);
  const weatherButtonRef = useRef<HTMLButtonElement>(null);

  const openWeather = () => {
    const grew = !expanded && !window.matchMedia(DESKTOP_LAYOUT_QUERY).matches;
    if (grew) setExpanded(true);
    // 이미 다 보이면 옮길 곳이 없다. 헛도는 뒤로 가기 단계를 만들지 않는다.
    if (revealSection(weatherRef) || grew) setWeather({ grew });
  };
  const closeWeather = () => {
    leaveSection(weatherRef, weatherButtonRef);
    if (weather?.grew) setExpanded(false);
    setWeather(null);
  };
  return {
    /** 부제가 상세의 설명으로 읽힌다. */
    subtitleId: useId(),
    contentKey: contentKey ?? undefined,
    expanded,
    onExpandedChange: (next: boolean) => {
      setExpanded(next);
      if (!next && weather) closeWeather();
    },
    atWeather: weather != null,
    openWeather,
    closeWeather,
    /** 날씨 위치에서는 닫기 버튼도 먼저 요약으로 돌아간다. */
    onCloseClick: (event: MouseEvent) => {
      if (!weather) return;
      event.preventDefault();
      closeWeather();
    },
    /** 손으로 맨 위까지 올리면 날씨 단계가 끝난다. */
    onBodyScroll: (top: number) => {
      if (weather && top <= 0) setWeather(null);
    },
    weatherRef,
    weatherButtonRef,
  };
}

export type DetailSteps = ReturnType<typeof useDetailSteps>;

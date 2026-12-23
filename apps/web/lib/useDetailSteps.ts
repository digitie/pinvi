'use client';

import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { followSection, isAtTop, leaveSection, revealSection } from '@/lib/detailSection';
import { DESKTOP_LAYOUT_QUERY } from '@/lib/useMobileWebLayout';

const isDesktop = () => window.matchMedia(DESKTOP_LAYOUT_QUERY).matches;

/**
 * 상세의 높이와 "날씨 위치" 단계. 날씨 버튼은 모바일에서 상세를 전체 높이로 올리고 날씨 자리로 옮기며, 뒤로 가기·닫기
 * 버튼·Escape·날씨 닫기는 모두 버튼을 누르기 전으로 한 번에 되돌린다. 되돌릴 것이 없으면 바로 상세를 닫는다.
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
  /** 날씨로 옮긴 뒤 사용자가 손으로 움직였는가. */
  const movedRef = useRef(false);
  const atWeather = weather != null;

  const openWeather = () => {
    // 이미 날씨 위치면 처음 누르기 전의 높이를 그대로 기억한다.
    const grew = weather?.grew || (!expanded && !isDesktop());
    if (grew) setExpanded(true);
    movedRef.current = false;
    // 상세의 내용이 늦게 오면 그때 넘치므로, 지금 다 보여도 되돌아갈 단계는 남긴다.
    setWeather({ grew });
    revealSection(weatherRef);
  };
  const closeWeather = () => {
    leaveSection(weatherRef, weatherButtonRef);
    if (weather?.grew) setExpanded(false);
    setWeather(null);
  };

  /** 닫기 한 번이 요약으로 돌아가는 데 쓰이는가. 높이가 줄지 않고(PC는 높이가 하나다) 이미 맨 위면 화면이 그대로라 쓰지 않는다. */
  const returns = () => weather != null && ((weather.grew && !isDesktop()) || !isAtTop(weatherRef));
  const changeExpanded = (next: boolean) => {
    setExpanded(next);
    if (!next && weather) closeWeather();
  };

  // 상세가 커지는 동안과 위 내용이 늦게 와 밀려날 때도 날씨를 보인다. 사용자가 직접 움직이면 그만둔다.
  useEffect(() => (weather ? followSection(weatherRef, movedRef) : undefined), [weather]);

  return {
    /** 부제가 상세의 설명으로 읽힌다. */
    subtitleId: useId(),
    contentKey: contentKey ?? undefined,
    expanded,
    onExpandedChange: changeExpanded,
    atWeather,
    openWeather,
    closeWeather,
    /** 날씨 위치에서 뒤로 가기·Escape를 눌렀을 때. */
    dismissWeather: (closeDetail: () => void) => {
      if (returns()) closeWeather();
      else if (expanded && !isDesktop()) changeExpanded(false);
      else closeDetail();
    },
    /** 날씨 위치에서는 닫기 버튼도 먼저 요약으로 돌아간다. */
    onCloseClick: (event: MouseEvent) => {
      if (!returns()) return;
      event.preventDefault();
      closeWeather();
    },
    /** 손으로 맨 위까지 올리면 날씨 단계가 끝난다. */
    onBodyScroll: (top: number) => {
      if (weather && movedRef.current && top <= 0) setWeather(null);
    },
    weatherRef,
    weatherButtonRef,
  };
}

export type DetailSteps = ReturnType<typeof useDetailSteps>;

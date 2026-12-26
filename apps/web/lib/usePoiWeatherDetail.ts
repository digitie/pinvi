'use client';

import { isAbortError } from '@/lib/abort';
import { apiClient } from '@/lib/api';
import { createTtlCache } from '@/lib/ttlCache';
import type { usePoiWeather } from '@/lib/usePoiWeather';
import { ApiError, poiApi } from '@pinvi/api-client';
import type { FeatureWeatherCard } from '@pinvi/schemas';
import { createContext, useContext, useEffect, useState } from 'react';

/**
 * 사용자가 **보고 있는** 장소 날씨 상세(ADR-086) — `GET /trips/{trip}/pois/{poi}/weather/detail`.
 *
 * 예보 팝업·장소 정보 패널의 날씨 칸(화면에 들어온 뒤)·날짜 날씨의 "+N" 펼침과 지난 날 시간대별이 쓴다. 늘 보이는 기본 화면(배지·날짜
 * 칩·지도 마커)은 이 훅을 쓰지 않는다 — 계속 기본 카드(`usePoiWeather`·trip view)를 읽는다.
 *
 * **기능 유무는 trip view의 `weather_detail_available`로 안다** — 그 값을 `WeatherDetailAvailableContext`로 내려 주는
 * 여행 화면 안에서만 부른다. 기본값 false라 꺼진 배포·공유 화면·옛 서버는 상세 요청이 0건이다(지금과 같다).
 *
 * 호출부는 `detail ?? 기본 카드`로 그린다. 상세가 오기 전·꺼졌을 때·실패했을 때는 null이라 기본 카드가 그대로 보인다
 * (깜빡이지 않고, 장소 카드는 늘 그려진다).
 * - 켜져 있다고 들었는데 404 `WEATHER_DETAIL_DISABLED`면(설정이 바뀐 직후) 이 탭에서는 다시 묻지 않는다.
 * - 성공은 5분 동안 다시 받지 않는다(팝업을 닫았다 다시 열어도). 실패는 캐시하지 않는다.
 * - 두 번째 값(`reload`)은 캐시를 버리고 다시 받는다 — 팝업의 "새로고침"이 기본 카드와 함께 부른다.
 */

export type PoiWeatherDetailLoader = (
  tripId: string,
  poiId: string,
  opts: { date?: string; signal: AbortSignal },
) => Promise<FeatureWeatherCard>;

const defaultLoader: PoiWeatherDetailLoader = async (tripId, poiId, opts) =>
  poiApi(apiClient).weatherDetail(tripId, poiId, opts);

const detailCache = createTtlCache<FeatureWeatherCard>(5 * 60_000, 100);
let disabled = false;
let loader: PoiWeatherDetailLoader = defaultLoader;

/**
 * 시험 격리용 — 캐시·꺼짐 기억을 비우고 loader를 바꾼다. 인자가 없으면 꺼진 배포처럼 404 `WEATHER_DETAIL_DISABLED`를
 * 주는 loader다(상세를 다루지 않는 컴포넌트 시험이 네트워크로 나가지 않게).
 */
export function __resetPoiWeatherDetailForTest(next?: PoiWeatherDetailLoader): void {
  detailCache.clear();
  disabled = false;
  loader =
    next ??
    (async () => {
      throw new ApiError('WEATHER_DETAIL_DISABLED', '날씨 상세 기능이 꺼져 있습니다.', 404);
    });
}

/** 여행 화면이 trip view의 `weather_detail_available`를 내려 준다. 기본 false = 상세를 부르지 않는다. */
export const WeatherDetailAvailableContext = createContext(false);

export interface PoiWeatherDetailTarget {
  tripId: string;
  poiId: string;
}

function detailKey(target: PoiWeatherDetailTarget | null | undefined, date?: string | null) {
  return target ? `${target.tripId}|${target.poiId}|${date ?? ''}` : null;
}

/** 실패 처리 — 꺼짐은 이 탭에서 기억하고, 그 밖의 실패(503 등)는 조용히 기본 카드로 남는다(다음에 열 때 다시 묻는다). */
function rememberFailure(err: unknown): void {
  if (err instanceof ApiError && err.code === 'WEATHER_DETAIL_DISABLED') disabled = true;
}

/** 요청 하나 — `loadKey`가 바뀌면 직전 요청을 취소한다. */
function useDetailRequest(
  loadKey: string | null,
  request: { key: string; target: PoiWeatherDetailTarget; date?: string | null } | null,
  onLoad: (key: string, card: FeatureWeatherCard) => void,
): void {
  useEffect(() => {
    if (!loadKey || !request) return;
    const controller = new AbortController();
    const { key, target, date } = request;
    loader(target.tripId, target.poiId, {
      date: date ?? undefined,
      signal: controller.signal,
    }).then(
      (card) => {
        if (controller.signal.aborted) return;
        detailCache.set(key, card);
        onLoad(key, card);
      },
      (err: unknown) => {
        if (isAbortError(err) || controller.signal.aborted) return;
        rememberFailure(err);
      },
    );
    return () => controller.abort();
    // `request`·`onLoad`는 `loadKey`가 값 표현이다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadKey]);
}

/**
 * `enabled`가 true가 된 뒤에만 부른다(사용자가 열었을 때). `target`이 없거나 꺼진 배포면 요청하지 않고 null이다.
 * `date`(YYYY-MM-DD, KST)가 있으면 그 날짜로 자른 상세다.
 */
export function usePoiWeatherDetail(
  target: PoiWeatherDetailTarget | null | undefined,
  { enabled, date }: { enabled: boolean; date?: string | null },
): [FeatureWeatherCard | null, () => void] {
  const key = detailKey(target, date);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; card: FeatureWeatherCard } | null>(null);
  const active = useContext(WeatherDetailAvailableContext) && enabled && key !== null;
  const cached = active && key ? detailCache.get(key) : undefined;
  const loadKey = active && !cached && !disabled ? `${key}#${attempt}` : null;
  useDetailRequest(loadKey, key && target ? { key, target, date } : null, (loadedKey, card) =>
    setLoaded({ key: loadedKey, card }),
  );

  const reload = () => {
    if (!key) return;
    detailCache.delete(key);
    setLoaded(null);
    setAttempt((value) => value + 1);
  };
  if (!active) return [null, reload];
  return [cached ?? (loaded?.key === key ? loaded.card : null), reload];
}

type BasicPoiWeather = ReturnType<typeof usePoiWeather>;

export interface OpenedPoiWeather {
  /** 상세가 왔으면 상세, 아니면 기본 카드. */
  card: FeatureWeatherCard | null;
  loading: boolean;
  failed: boolean;
  /** 새로고침 — 상세(캐시 버림)와 기본 카드를 함께 다시 받는다. */
  refresh: () => void;
}

/**
 * 연 날씨 화면(예보 팝업·장소 정보 패널 "날씨·예보")이 그릴 카드 — `opened`인 동안 상세를 읽고, 오기 전·꺼짐·실패면
 * 기본 카드(`usePoiWeather`)의 값·상태를 그대로 쓴다.
 */
export function useOpenedPoiWeather(
  weather: BasicPoiWeather,
  target: PoiWeatherDetailTarget,
  opened: boolean,
): OpenedPoiWeather {
  const [loaded, reload] = usePoiWeatherDetail(target, { enabled: opened });
  const basic = 'card' in weather ? weather.card : null;
  // 값 없는 상세는 기본 카드를 이기지 않는다(TripWeatherSummary와 같은 규칙).
  const detail = loaded && loaded.metrics.length > 0 ? loaded : null;
  const usingBasic = detail == null;
  return {
    card: detail ?? basic,
    loading: usingBasic && weather.status === 'loading',
    failed: usingBasic && weather.status === 'error',
    refresh: () => {
      reload();
      weather.refresh();
    },
  };
}

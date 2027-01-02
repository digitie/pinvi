import { ApiError, transportApi, type ApiClient } from '@pinvi/api-client';
import type {
  AirportDepartureResponse,
  FuelProductCode,
  FuelStationPriceDistributionResponse,
  FuelStationPriceTrendResponse,
} from '@pinvi/schemas';
import { useEffect, useState } from 'react';

/**
 * 주유소 상세의 가격 비교·30일 추이(ADR-086 — PinVi 서버가 kor-travel-transport service export를 직접 읽는다).
 *
 * 두 요청(가격 분포·가격 이력)을 시트를 열 때 병렬로 한 번씩 보낸다. 유종을 바꾸면 가격 분포만 다시 묻는다.
 * 결과 상태:
 * - `undefined` — 불러오는 중
 * - `ok` — 데이터
 * - `disabled` — 서버 설정이 없다(404 `TRANSPORT_EXPORT_DISABLED`). 시트는 예전 모습으로 남는다.
 * - `unavailable` — 이 주유소는 제공하지 않는다(그 밖의 404, `reason`). 재시도하지 않는다.
 * - `error` — 일시 장애(503·타임아웃). `retryAfter`초(서버 `Retry-After`, 최대 60초) 뒤 다시 시도할 수 있다.
 */
export type InsightState<T> =
  | { state: 'ok'; data: T }
  | { state: 'disabled' }
  | { state: 'unavailable'; reason: string | null }
  | { state: 'error'; retryAfter: number };

/** 화면에서 재시도를 막는 최대 시간 — 서버 `Retry-After`(최대 1시간)를 그대로 따르면 버튼이 사실상 사라진다. */
export const MAX_RETRY_WAIT_SECONDS = 60;

/**
 * 오류 → 화면 상태. 404는 "이 장소에 없음"(꺼짐은 `disabled`), 그 밖의 4xx(400·422 — 서버가 키 형식을 거절)도
 * 다시 시도해 풀릴 일이 아니라 `unavailable`이다(끝없는 "다시 시도"를 만들지 않는다). 5xx·시간 초과만 `error`.
 */
export function classifyTransportError(err: unknown): InsightState<never> {
  if (err instanceof ApiError && err.status === 404) {
    if (err.code === 'TRANSPORT_EXPORT_DISABLED') return { state: 'disabled' };
    const reason = err.details?.reason;
    return { state: 'unavailable', reason: typeof reason === 'string' ? reason : null };
  }
  if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 429) {
    return { state: 'unavailable', reason: err.code || null };
  }
  const retryAfter = err instanceof ApiError ? (err.retryAfterSeconds ?? 0) : 0;
  return { state: 'error', retryAfter: Math.min(Math.max(0, retryAfter), MAX_RETRY_WAIT_SECONDS) };
}

type Keyed<T> = { key: string } & InsightState<T>;

/**
 * `key`가 바뀔 때마다 한 번 부르는 transport 상세 요청(주유소·공항·역 시간표 공용). `key`가 null이면 부르지 않는다
 * (꺼진 배포·대상 없음 — 요청 0건). 두 번째 값은 같은 key로 다시 부르는 재시도다.
 */
export function useTransportRemote<T>(
  key: string | null,
  load: (signal: AbortSignal) => Promise<T>,
): [InsightState<T> | undefined, () => void] {
  const [attempt, setAttempt] = useState(0);
  const fullKey = key === null ? null : `${key}#${attempt}`;
  const [result, setResult] = useState<Keyed<T>>();
  useEffect(() => {
    if (fullKey === null) return;
    const controller = new AbortController();
    load(controller.signal)
      .then((data) => {
        // 키가 바뀐 뒤 늦게 온 응답은 버린다 — 새 키의 결과를 덮어 "불러오는 중"에 묶이지 않게.
        if (controller.signal.aborted) return;
        setResult({ key: fullKey, state: 'ok', data });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError'))
          return;
        setResult({ key: fullKey, ...classifyTransportError(err) });
      });
    return () => controller.abort();
    // `load`는 key가 같으면 같은 요청이다 — key가 값 표현이다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullKey]);
  const current = result && result.key === fullKey ? result : undefined;
  return [current, () => setAttempt((value) => value + 1)];
}

export function useFuelStationInsights(
  apiClient: ApiClient,
  stationId: string | null,
  productCode: FuelProductCode | null,
) {
  const api = transportApi(apiClient);
  const [distribution, retryDistribution] =
    useTransportRemote<FuelStationPriceDistributionResponse>(
      stationId === null ? null : `${stationId}:${productCode ?? ''}`,
      (signal) =>
        api.fuelPriceDistribution(stationId ?? '', productCode ? { productCode } : {}, { signal }),
    );
  const [trend, retryTrend] = useTransportRemote<FuelStationPriceTrendResponse>(
    stationId,
    (signal) => api.fuelStationPriceTrend(stationId ?? '', { signal }),
  );
  return { distribution, trend, retryDistribution, retryTrend };
}

export function useFerryTimetable(client: ApiClient, portKey: string | null, date: string) {
  return useTransportRemote(portKey === null ? null : `ferry:${portKey}:${date}`, (signal) =>
    transportApi(client).ferryTimetable(portKey ?? '', date, { signal }),
  );
}

/** 덧붙이는 칸. 불러오는 중이거나 받지 못했으면 null이고, 화면은 그 칸을 만들지 않는다. */
function useExtra<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>): T | null {
  const [state] = useTransportRemote(key, load);
  return state?.state === 'ok' ? state.data : null;
}

/** 저장된 값이 바뀌는 간격. 상세를 열어 둔 동안 이만큼마다 다시 묻는다. */
const DEPARTURE_REFRESH_MS = 300_000;

export function useAirportDeparture(client: ApiClient, iata: string, nowMs: number) {
  const round = Math.floor(nowMs / DEPARTURE_REFRESH_MS);
  const [last, setLast] = useState<{ iata: string; data: AirportDepartureResponse } | null>(null);
  const data = useExtra(`departure:${iata}:${round}`, (signal) =>
    transportApi(client).airportDeparture(iata, { signal }),
  );
  // 다시 묻는 동안이나 실패했을 때는 앞의 값을 둔다. 오래되면 화면이 시각을 보고 흐리게 하거나 숨긴다.
  if (data && last?.data !== data) setLast({ iata, data });
  return data ?? (last?.iata === iata ? last.data : null);
}

export function useAirportBuses(client: ApiClient, iata: string) {
  return useExtra(`buses:${iata}`, (signal) => transportApi(client).airportBuses(iata, { signal }));
}

export function useFerrySupplement(client: ApiClient, portKey: string) {
  return useExtra(`ferry-supplement:${portKey}`, (signal) =>
    transportApi(client).ferrySupplement(portKey, { signal }),
  );
}

export function useParkLots(client: ApiClient, parkId: string | null) {
  return useExtra(parkId === null ? null : `park-lots:${parkId}`, (signal) =>
    transportApi(client).parkLots(parkId ?? '', { signal }),
  );
}

export function useRailStationDetail(client: ApiClient, identity: string | null) {
  return useTransportRemote(identity === null ? null : `station-detail:${identity}`, (signal) =>
    transportApi(client).railStationDetail(identity ?? '', { signal }),
  );
}

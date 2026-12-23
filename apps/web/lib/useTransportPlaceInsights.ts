'use client';

import { isAbortError } from '@/lib/abort';
import { apiClient } from '@/lib/api';
import { classify, useRemote, type InsightState } from '@/lib/useFuelStationInsights';
import { transportApi } from '@pinvi/api-client';
import type {
  AirportFlightsResponse,
  AirportParkingResponse,
  FerryTimetableResponse,
  RailStationDetailResponse,
  RailStationTimetableResponse,
  TransportDetailResponse,
} from '@pinvi/schemas';
import { useEffect, useState } from 'react';

/**
 * 공항·지하철역 장소 상세(ADR-086 — PinVi 서버가 kor-travel-transport service export를 직접 읽는다).
 *
 * 상태 의미는 `useFuelStationInsights`와 같다(`undefined` 불러오는 중 · `ok` · `disabled` 404 기능 꺼짐 · `unavailable`
 * 그 밖의 404·4xx = 이 장소는 그 칸이 없다 · `error` 일시 장애). 키가 null이면 요청하지 않는다 — 카드가
 * `airport_insights_available`·`station_timetable_available`=false면 호출부가 null을 넘긴다.
 */
export function useAirportInsights(iata: string | null, kstDay: string) {
  const api = transportApi(apiClient);
  // 시트를 열 때 오늘만 두 경로를 병렬로 한 번씩 부른다(다른 날짜·공항을 미리 부르지 않는다). 출도착 키에 한국 날짜를
  // 넣어 자정을 넘기면 새 날의 목록을 다시 부른다(어제 목록을 "오늘"로 두지 않는다).
  const [flights, retryFlights] = useRemote<AirportFlightsResponse>(
    iata === null ? null : `flights:${iata}:${kstDay}`,
    (signal) => api.airportFlights(iata ?? '', { signal }),
  );
  const [parking, retryParking] = useRemote<AirportParkingResponse>(
    iata === null ? null : `parking:${iata}`,
    (signal) => api.airportParking(iata ?? '', { signal }),
  );
  return { flights, parking, retryFlights, retryParking };
}

/**
 * 고속도로 휴게소 장소 상세(소유자 결정 2026-12-02) — 방향별 유가·먹거리·편의시설. 값은 Transport 상태 API에서 온다
 * (ADR-086의 "기본 화면 값"). 키는 장소 카드의 `transport_ref.state_feature_id`(휴게소 상태 id, Map #1604) 하나다 —
 * 이름·좌표 매칭 폴백은 걷었다(T-REST-AREA-REF ②). 시트를 열 때 한 번 부른다. 상태 의미는 위와 같다 — 404(이어진
 * 휴게소 없음)·꺼짐은 `unavailable`이라 칸이 없고(기본 카드만), 503·시간 초과는 "다시 시도".
 */
export function useRestAreaPlaceInsights(stateFeatureId: string | null) {
  const api = transportApi(apiClient);
  return useRemote<TransportDetailResponse>(
    stateFeatureId === null ? null : `rest-area:state:${stateFeatureId}`,
    (signal) => api.detail('rest_area', stateFeatureId ?? '', { signal }),
  );
}

/**
 * 주유소 장소 상세(Map #1639) — 교통 레이어 주유소 시트와 같은 `/transport/fuel-stations/{id}` 응답. 키는 장소 카드의
 * `transport_ref.state_feature_id`(주유소 상태 id)다 — PG place `feature_id`(UUID)와 다른 이름공간이다. 상태 의미는
 * 휴게소와 같다(404·꺼짐은 칸 없음, 503·시간 초과는 "다시 시도").
 */
export function useFuelStationPlaceInsights(stateFeatureId: string | null) {
  const api = transportApi(apiClient);
  return useRemote<TransportDetailResponse>(
    stateFeatureId === null ? null : `fuel-station:state:${stateFeatureId}`,
    (signal) => api.detail('fuel_station', stateFeatureId ?? '', { signal }),
  );
}

type Fetched<T> = { key: string; state: InsightState<T>; fetchedAt: number };

/**
 * `epoch`가 바뀔 때마다 같은 키를 다시 부르되, 새 응답이 올 때까지 앞 응답을 그대로 보인다(깜빡이지 않는다). 다시
 * 부르다 실패하면 앞의 정상 응답을 남긴다. 키가 바뀌면 앞 키의 응답은 보이지 않는다(다른 역의 시간표가 새지 않는다).
 */
function useRefreshingRemote<T>(
  key: string | null,
  epoch: number,
  load: (signal: AbortSignal) => Promise<T>,
): { state: InsightState<T> | undefined; fetchedAt: number | null; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Fetched<T>>();
  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    load(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setResult({ key, state: { state: 'ok', data }, fetchedAt: Date.now() });
      })
      .catch((err: unknown) => {
        if (isAbortError(err) || controller.signal.aborted) return;
        setResult((prev) =>
          prev && prev.key === key && prev.state.state === 'ok'
            ? prev
            : { key, state: classify(err), fetchedAt: Date.now() },
        );
      });
    return () => controller.abort();
    // `load`는 key가 같으면 같은 요청이다 — key·epoch·attempt가 값 표현이다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, epoch, attempt]);
  const current = result && key !== null && result.key === key ? result : undefined;
  return {
    state: current?.state,
    fetchedAt: current?.fetchedAt ?? null,
    retry: () => setAttempt((value) => value + 1),
  };
}

/**
 * 지하철역 노선 하나의 오늘 시간표. 응답의 "다음 열차 3개"는 서버가 부른 때 계산하므로 `epoch`(1분마다·탭이 다시
 * 보일 때)가 바뀌면 다시 부른다. 일반철도·KTX 노선은 호출부가 null을 넘긴다(서버도 404로 막는다).
 */
export function useStationTimetable(identityKey: string | null, epoch: number) {
  const api = transportApi(apiClient);
  return useRefreshingRemote<RailStationTimetableResponse>(
    identityKey === null ? null : `timetable:${identityKey}`,
    epoch,
    (signal) => api.railStationTimetable(identityKey ?? '', { signal }),
  );
}

/** 여객선 항구 하나의 하루 시간표. 계획 시간표라 날이 바뀔 때만 다시 부른다. */
export function useFerryTimetable(portKey: string | null, date: string) {
  const api = transportApi(apiClient);
  return useRemote<FerryTimetableResponse>(
    portKey === null ? null : `ferry:${portKey}:${date}`,
    (signal) => api.ferryTimetable(portKey ?? '', date, { signal }),
  );
}

/** 시간표가 먼저 왔을 때 앞뒤 역을 기다리는 시간. 둘을 함께 그려 방향 카드가 밀리지 않게 한다. */
export const NEIGHBORS_WAIT_MS = 500;

/**
 * 지하철역 노선 하나의 시간표와 앞뒤 역. 앞뒤 역은 노선을 고를 때 한 번만 부르고, 실패하면 조용히 비운다(시간표는
 * 그대로다). 시간표보다 `NEIGHBORS_WAIT_MS` 넘게 늦으면 카드만 보이고, 그 노선을 보는 동안에는 넣지 않는다(읽는 중인
 * 카드가 밀린다). 노선을 바꾸거나 상세를 다시 열면 다시 함께 그린다.
 */
export function useStationLine(identityKey: string | null, epoch: number) {
  const api = transportApi(apiClient);
  const timetable = useStationTimetable(identityKey, epoch);
  const [detail] = useRemote<RailStationDetailResponse>(
    identityKey === null ? null : `station-detail:${identityKey}`,
    (signal) => api.railStationDetail(identityKey ?? '', { signal }),
  );
  /** 앞뒤 역 없이 카드를 그린 노선. */
  const [late, setLate] = useState<string | null>(null);
  if (late !== null && late !== identityKey) setLate(null);
  const isLate = late !== null && late === identityKey;
  const waiting = timetable.fetchedAt !== null && detail === undefined && !isLate;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setLate(identityKey), NEIGHBORS_WAIT_MS);
    return () => clearTimeout(timer);
  }, [waiting, identityKey]);
  return {
    ...timetable,
    state: waiting ? undefined : timetable.state,
    neighbors: detail?.state === 'ok' ? detail.data : null,
    /** 앞뒤 역이 늦어 카드를 먼저 그렸다. 뒤에 넣으면 카드가 밀린다. */
    late: isLate,
    /** 카드 아래에 이어지므로 늦게 와도 보인다. */
    amenities: detail?.state === 'ok' ? detail.data.amenities : undefined,
  };
}

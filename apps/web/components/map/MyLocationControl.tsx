'use client';

import { HeadingIcon, useCompassDevice } from '@/components/sky/Heading';
import { useSky } from '@/components/sky/SkyContext';
import {
  HEADING_PROBLEM,
  turnOffHeading,
  turnOnHeading,
  useHeadingState,
} from '@/lib/deviceHeading';
import { MAP_BUTTON_CLASS, MapStyleControl } from './MapStyleControl';
import { publicErrorText } from '@/lib/errorText';
import { LocationConsentDialog } from '@/components/map/LocationConsentDialog';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { apiClient } from '@/lib/api';
import { getLocationConsentState, setLocationConsentGranted } from '@/lib/locationConsent';
import { moveMap } from '@/lib/mapDestination';
import { uncoveredCenter } from '@/lib/mapFitPadding';
import { useLiftAboveObstacle } from '@/lib/useLiftAboveObstacle';
import {
  useLocationFollow,
  type LocationFollowMode,
  type UseLocationFollowOptions,
} from '@/lib/useLocationFollow';
import { userApi } from '@pinvi/api-client';
import { locationConsentItems } from '@pinvi/domain';
import { Compass, LocateFixed, Locate, Minus, Navigation, Plus } from 'lucide-react';
import { createElement, useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';

const MODE_LABEL: Record<LocationFollowMode, string> = {
  off: '내 위치로 이동',
  locating: '내 위치 찾는 중',
  follow: '내 위치를 따라가는 중',
  tracking: '내 위치로 돌아가기',
};

/**
 * 지도 "내 위치" 컨트롤 상태 — 버튼·동의 다이얼로그·안내는 `MyLocationControl`이, 파란 점은 호출부가
 * 지도 안에 `UserLocationMarker`로 그린다(마커는 지도 컨텍스트 안에서만 그릴 수 있다).
 */
export function useMyLocationControl(
  getMap: () => MapLibreMap | null,
  onLeave?: UseLocationFollowOptions['onLeave'],
) {
  const [consentOpen, setConsentOpen] = useState(false);
  const [consentSaving, setConsentSaving] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  // 동의 직후 측위 시작은 follow 훅이 준다 — 훅보다 먼저 만든 콜백이 늦게 붙는 값을 읽게 ref로 둔다.
  const startRef = useRef<() => void>(() => {});

  const ensureConsent = useCallback(async () => {
    // 세션 캐시에 기대지 않는다 — 다른 탭에서의 철회도 즉시 반영(위치정보법 제16조, FeatureMapView와 같은 규칙).
    const state = await getLocationConsentState({ force: true });
    if (state === 'granted') return true;
    setConsentError(null);
    setConsentOpen(true);
    return false;
  }, []);

  const follow = useLocationFollow({ getMap, ensureConsent, onLeave });
  const { startWatch } = follow;
  useEffect(() => {
    startRef.current = startWatch;
  }, [startWatch]);

  const agree = useCallback(async () => {
    setConsentSaving(true);
    setConsentError(null);
    try {
      await userApi(apiClient).putConsents(locationConsentItems());
      setLocationConsentGranted();
      setConsentOpen(false);
      startRef.current();
    } catch (err) {
      setConsentError(publicErrorText(err, '동의 저장에 실패했습니다.'));
    } finally {
      setConsentSaving(false);
    }
  }, []);

  return {
    ...follow,
    consentOpen,
    consentSaving,
    consentError,
    agree,
    cancelConsent: () => setConsentOpen(false),
  };
}

export type MyLocationControlState = ReturnType<typeof useMyLocationControl>;

/** 왼쪽 아래의 축척과 출처도 아래 상세 위로 함께 올린다(globals.css `--map-lift`). */
function useMapLift(root: HTMLElement | null, lift: number | null) {
  useEffect(() => {
    const boundary = root?.closest<HTMLElement>('[data-map-fit-boundary]');
    if (!boundary || lift == null) return undefined;
    boundary.style.setProperty('--map-lift', `${lift}px`);
    return () => void boundary.style.removeProperty('--map-lift');
  }, [root, lift]);
}

function LocationButton({ state }: { state: MyLocationControlState }) {
  const { mode } = state;
  const icon = mode === 'follow' ? Navigation : mode === 'tracking' ? Locate : LocateFixed;
  return (
    <button
      type="button"
      onClick={() => void state.activate()}
      aria-label={MODE_LABEL[mode]}
      title={MODE_LABEL[mode]}
      aria-pressed={mode === 'follow'}
      aria-busy={mode === 'locating'}
      data-map-location-control=""
      data-testid="map-my-location"
      data-follow-mode={mode}
      data-follow-ready={state.ready ? 'true' : 'false'}
      className={`${MAP_BUTTON_CLASS} ${mode === 'follow' ? 'text-primary' : 'text-ink'}`}
    >
      {createElement(icon, {
        className: `h-5 w-5 ${mode === 'locating' ? 'animate-pulse' : ''}`,
        'aria-hidden': true,
        ...(mode === 'follow' ? { fill: 'currentColor' } : {}),
      })}
    </button>
  );
}

/**
 * 내 위치 점에 휴대폰이 보는 쪽을 그린다. 점이 없으면 그릴 곳이 없으므로 꺼진 모습이고, 누르면 위치부터 찾는다. 나침반이
 * 없는 PC에는 두지 않는다.
 */
function HeadingButton({ located, locate }: { located: boolean; locate: () => void }) {
  const on = useHeadingState().on && located;
  const toggle = async () => {
    if (on) turnOffHeading();
    else if ((await turnOnHeading()) && !located) locate();
  };
  return (
    <button
      type="button"
      aria-label="보는 방향"
      title="보는 방향"
      aria-pressed={on}
      data-testid="map-heading"
      className={`${MAP_BUTTON_CLASS} ${on ? 'text-primary' : 'text-ink'}`}
      onClick={() => void toggle()}
    >
      <HeadingIcon className="size-5.5" on={on} />
    </button>
  );
}

function HeadingNotice() {
  const { problem } = useHeadingState();
  const compass = useCompassDevice();
  if (!problem || !compass) return null;
  return (
    <p
      role="status"
      className="pointer-events-auto max-w-[16rem] rounded-sm bg-canvas-veil px-2 py-1 text-xs text-body shadow-card"
      data-testid="heading-problem"
    >
      {HEADING_PROBLEM[problem]}
    </p>
  );
}

/** 보는 방향은 내 위치 옆에 두어 단추 줄이 위의 검색과 칩까지 올라가지 않게 한다. */
function OwnButtons({
  state,
  located,
  onHeadingLocate,
}: {
  state: MyLocationControlState;
  located: boolean;
  onHeadingLocate: () => void;
}) {
  const compass = useCompassDevice();
  return (
    <div className="flex gap-2">
      {compass && <HeadingButton located={located} locate={onHeadingLocate} />}
      <LocationButton state={state} />
    </div>
  );
}

/**
 * 지도 오른쪽 아래 단추 묶음 — 지도 종류, 나침반, 확대, 축소, 내 위치를 세로로 쌓는다. 맨 아래가 구글·네이버 지도식 "내 위치" 버튼이다. 누르면 현재 위치로 옮기고 따라가기를 켠다. 지도를 손으로 끌면
 * 따라가기만 꺼지고(아이콘이 빈 과녁으로 바뀐다) 다시 누르면 돌아온다.
 */
export function MyLocationControl({
  state,
  position = state.position,
  getMap,
  zoom = false,
  hidden = false,
}: {
  state: MyLocationControlState;
  /** 지도에 찍은 내 위치. 탐색 지도는 들어올 때 한 번 잡은 위치도 찍는다. */
  position?: [number, number] | null;
  getMap: () => MapLibreMap | null;
  /** 나침반과 확대·축소. 데스크톱 배치에서만 둔다. 휴대전화는 두 손가락으로 한다. */
  zoom?: boolean;
  /** 내 위치와 지도 종류를 두지 않는 화면(비로그인 공유 등). 상태 훅은 호출부가 늘 부른다. */
  hidden?: boolean;
}) {
  // 아래에서 올라온 장소 패널(`data-map-location-avoid`)이 있으면 그 위로 올린다 — 패널에 가려지지 않게.
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const lift = useLiftAboveObstacle(root);
  useMapLift(root, lift);
  // 휴대전화의 해·달 화면에서는 지도 종류만 둔다. 보는 방향은 그 화면 안의 단추로 켠다.
  const skyOpen = useSky()?.target != null && !zoom;
  const own = !hidden && !skyOpen;
  // 보는 방향을 켜려고 위치를 찾는 중이다. 동의를 취소하거나 위치를 찾지 못하면 켜지 않은 것이다.
  const forHeading = useRef(false);
  const located = position != null;
  useEffect(() => {
    if (!located && !state.error) return;
    if (!located && forHeading.current) turnOffHeading();
    forHeading.current = false;
  }, [located, state.error]);
  const locateForHeading = () => {
    forHeading.current = true;
    void state.activate();
  };
  const cancelConsent = () => {
    if (forHeading.current) turnOffHeading();
    forHeading.current = false;
    state.cancelConsent();
  };
  if (hidden && !zoom) return null;
  return (
    <>
      <div
        ref={setRoot}
        className={`pointer-events-none absolute right-3 z-10 flex flex-col items-end gap-2 ${
          zoom ? 'bottom-9' : 'bottom-3'
        }`}
        style={lift != null ? { bottom: lift } : undefined}
        data-map-overlay=""
        data-lifted={lift != null ? 'true' : 'false'}
        data-testid="map-my-location-control"
      >
        {state.error && (
          <p
            role="status"
            className="pointer-events-auto max-w-[16rem] rounded-sm bg-canvas-veil px-2 py-1 text-xs text-body shadow-card"
            data-testid="my-location-error"
          >
            {state.error}
          </p>
        )}
        {own && <HeadingNotice />}
        {/* 낮은 화면(가로로 든 휴대전화)에서는 위의 칩과 겹치지 않게 옆으로 놓는다. */}
        <div className="flex flex-col items-end gap-2 [@media(max-height:26rem)]:flex-row">
          {!hidden && <MapStyleControl />}
          {zoom && <ZoomControls getMap={getMap} />}
          {own && (
            <OwnButtons state={state} located={located} onHeadingLocate={locateForHeading} />
          )}
        </div>
      </div>
      <LocationConsentDialog
        open={state.consentOpen}
        saving={state.consentSaving}
        error={state.consentError}
        onAgree={() => void state.agree()}
        onCancel={cancelConsent}
      />
    </>
  );
}

/** 상세가 덮지 않은 부분의 가운데를 기준으로 확대·축소한다. */
function zoomBy(map: MapLibreMap, step: 1 | -1, data: { originalEvent: Event }) {
  moveMap(map, 'easeTo', { zoom: map.getZoom() + step, ...uncoveredCenter(map) }, data);
}

/** 북쪽 맞춤, 확대, 축소. 사용자가 움직인 것으로 알려 자동 맞춤과 따라가기가 다시 당기지 않게 한다. */
function ZoomControls({ getMap }: { getMap: () => MapLibreMap | null }) {
  const press =
    (run: (map: MapLibreMap, data: { originalEvent: Event }) => void) =>
    (event: MouseEvent<HTMLButtonElement>) => {
      const map = getMap();
      if (map) run(map, { originalEvent: event.nativeEvent });
    };
  return (
    <>
      <button
        type="button"
        aria-label="북쪽을 위로"
        title="북쪽을 위로"
        data-testid="map-compass"
        className={`${MAP_BUTTON_CLASS} text-ink`}
        onClick={press((map, data) => map.resetNorthPitch({}, data))}
      >
        <Compass className="size-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="지도 확대"
        title="지도 확대"
        data-testid="map-zoom-in"
        className={`${MAP_BUTTON_CLASS} text-ink`}
        onClick={press((map, data) => zoomBy(map, 1, data))}
      >
        <Plus className="size-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="지도 축소"
        title="지도 축소"
        data-testid="map-zoom-out"
        className={`${MAP_BUTTON_CLASS} text-ink`}
        onClick={press((map, data) => zoomBy(map, -1, data))}
      >
        <Minus className="size-5" aria-hidden="true" />
      </button>
    </>
  );
}

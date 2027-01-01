'use client';

import { magneticDeclination } from '@pinvi/domain';
import { useMediaQuery } from '@kor-travel/ui/use-media-query';
import { useEffect, useRef } from 'react';
import { Marker, type MapLibreMap } from '@/components/map/vworldPrimitives';
import { useHeadingState, watchHeading } from '@/lib/deviceHeading';

/** 점에서 펼친 부채꼴. 북쪽 맞춤(나침반)과 내 위치 따라가기(화살)와 다른 그림을 쓴다. 켜지면 속을 채운다. */
export function HeadingIcon({ on = false, className }: { on?: boolean; className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 18.5L3.5 7.5A13.9 13.9 0 0 1 20.5 7.5Z" fill={on ? 'currentColor' : 'none'} />
      <circle cx="12" cy="18.5" r="3" fill={on ? 'currentColor' : '#fff'} />
    </svg>
  );
}

/** 나침반이 있을 만한 기기인가. 마우스를 쓰는 PC에는 단추를 두지 않는다. */
export function useCompassDevice() {
  return useMediaQuery('(pointer: coarse)');
}

/** 켜져 있는 동안 진북 기준 방향을 알린다. 화면을 다시 그리지 않고 그림만 움직이게 콜백으로 준다. */
export function useTrueHeading(
  active: boolean,
  lat: number,
  lon: number,
  onHeading: (heading: number | null) => void,
) {
  const { on } = useHeadingState();
  const latest = useRef(onHeading);
  useEffect(() => {
    latest.current = onHeading;
  });
  // 걷는 동안 자리가 바뀌어도 센서는 그대로 두고 편각만 바꾼다.
  const declination = useRef(0);
  useEffect(() => {
    declination.current = magneticDeclination(lat, lon, new Date());
  }, [lat, lon]);
  const listening = active && on;
  useEffect(() => {
    if (!listening) return undefined;
    const stop = watchHeading((heading) =>
      latest.current((heading + declination.current + 360) % 360),
    );
    return () => {
      stop();
      latest.current(null);
    };
  }, [listening]);
}

/** 내 위치 점에서 휴대폰이 보는 쪽으로 펼친 부채꼴. 지도를 돌려도 맞게 지도 방위를 뺀다. */
export function HeadingCone({
  lngLat,
  getMap,
  zIndex,
}: {
  lngLat: [number, number];
  getMap: () => MapLibreMap | null;
  zIndex: number;
}) {
  const { on } = useHeadingState();
  const compass = useCompassDevice();
  if (!on || !compass) return null;
  return (
    <Marker lngLat={lngLat} zIndex={zIndex} className="pinvi-heading-cone">
      <Cone lngLat={lngLat} getMap={getMap} />
    </Marker>
  );
}

function Cone({ lngLat, getMap }: { lngLat: [number, number]; getMap: () => MapLibreMap | null }) {
  const box = useRef<SVGSVGElement>(null);
  const heading = useRef<number | null>(null);
  const draw = () => {
    if (!box.current) return;
    const angle = heading.current;
    box.current.style.visibility = angle == null ? 'hidden' : 'visible';
    if (angle != null)
      box.current.style.transform = `rotate(${(angle - (getMap()?.getBearing() ?? 0)).toFixed(1)}deg)`;
  };
  useTrueHeading(true, lngLat[1], lngLat[0], (next) => {
    heading.current = next;
    draw();
  });
  const redraw = useRef(draw);
  useEffect(() => {
    redraw.current = draw;
  });
  useEffect(() => {
    const map = getMap();
    if (!map) return undefined;
    const onRotate = () => redraw.current();
    map.on('rotate', onRotate);
    return () => void map.off('rotate', onRotate);
  }, [getMap]);
  return (
    <svg
      ref={box}
      width="120"
      height="120"
      viewBox="-60 -60 120 120"
      aria-hidden="true"
      data-testid="heading-cone"
      style={{ visibility: 'hidden' }}
    >
      <path
        d="M0 0L-26.3 -53.9A60 60 0 0 1 26.3 -53.9Z"
        fill="#1e88e5"
        fillOpacity="0.5"
        stroke="#fff"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

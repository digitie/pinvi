'use client';

import {
  firstMoment,
  moonPhase,
  momentOf,
  readSky,
  directionLabel,
  skyClock,
  skyDateLabel,
  skyDay,
  SKY_BODY_NAME,
  type SkyBody,
  type SkyDay,
} from '@pinvi/domain';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { moveMap, viewOf } from '@/lib/mapDestination';
import { fitLeftInset } from '@/lib/mapFitPadding';
import type { MapTrail } from '@/lib/useMapTrail';
import { useMobileWebLayout } from '@/lib/useMobileWebLayout';
import { SkyOverlay, type SkyArea } from './SkyOverlay';
import { SkyPanel } from './SkyPanel';
import { useSky, type SkyTarget } from './SkyContext';

/** 이보다 멀리서 보고 있었으면 장소 둘레가 보이게 당긴다. */
const NEAR_ZOOM = 14;

interface SkyViewProps {
  /** 옆의 일정에서 고른 것. 해·달 화면을 연 채 다른 것을 고르면 닫고 그것을 보인다. */
  picked?: string;
  getMap: () => MapLibreMap | null;
  /** 지도에 찍힌 내 위치. 위치를 켜지 않았으면 없다. */
  position: [number, number] | null;
  trail: MapTrail;
  /** 지도를 옮기기 직전. 내 위치 따라가기와 자동 맞춤을 멈춘다. */
  onMove: () => void;
}

/** 해·달 화면. 연 장소를 가운데 두고 지도 위에 방향을 그린다. 닫으면 지도와 아래 화면이 열기 전으로 돌아간다. */
export function SkyView(props: SkyViewProps) {
  const sky = useSky();
  if (!sky?.target) return null;
  const close = () => {
    props.trail.release();
    sky.close();
  };
  const { lat, lon, date, arrival } = sky.target;
  return (
    // 연 채로 다른 날이나 장소의 줄을 누르면 그 장소로 새로 연다.
    <OpenSky
      key={[lat, lon, date, arrival].join()}
      {...props}
      target={sky.target}
      days={sky.days}
      onClose={close}
    />
  );
}

/** 아래 창과 왼쪽 카드를 뺀 지도 자리에 맞춘 동그라미 */
function measure(map: MapLibreMap, mobile: boolean): SkyArea {
  const container = map.getContainer();
  const box = container.getBoundingClientRect();
  const panel = document.querySelector('[data-sky-panel]')?.getBoundingClientRect();
  const left = mobile ? 0 : fitLeftInset(container);
  const right = box.width - (mobile ? 0 : 72);
  const top = mobile ? 8 : 16;
  const bottom = mobile && panel ? panel.top - box.top - 16 : box.height - 40;
  const space = Math.min((right - left) / 2 - 26, (bottom - top) / 2 - (mobile ? 24 : 40), 250);
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    r: Math.round(Math.max(44, space)),
    left,
    right,
  };
}

/** 자리를 재고 장소를 그 가운데로 옮긴다. 창이나 아래 창의 크기가 바뀌면 다시 한다. */
function useSkyArea(
  map: MapLibreMap | null,
  { trail, onMove }: Pick<SkyViewProps, 'trail' | 'onMove'>,
  { lat, lon }: SkyTarget,
  expanded: boolean,
) {
  const mobile = useMobileWebLayout();
  const [area, setArea] = useState<SkyArea | null>(null);
  const placed = useRef<string>('');
  const { hold } = trail;
  const place = useCallback(
    (first: boolean) => {
      if (!map) return;
      const next = measure(map, mobile);
      const key = JSON.stringify([next, lat, lon]);
      if (key === placed.current) return;
      placed.current = key;
      setArea(next);
      const { clientWidth, clientHeight } = map.getContainer();
      const to = {
        center: [lon, lat] as const,
        zoom: Math.max(viewOf(map).zoom, NEAR_ZOOM),
        pitch: 0,
        offset: [next.x - clientWidth / 2, next.y - clientHeight / 2] as const,
        ...(first ? {} : { duration: 0 }),
      };
      moveMap(map, 'easeTo', to);
    },
    [map, mobile, lat, lon],
  );
  const before = useRef(onMove);
  useLayoutEffect(() => {
    if (!map) return;
    before.current();
    hold();
    place(true);
  }, [map, hold, place]);
  useEffect(() => {
    const panel = document.querySelector('[data-sky-panel]');
    // 전체 높이에서는 지도가 거의 보이지 않아 앞의 자리를 그대로 둔다.
    if (!map || !panel || expanded) return undefined;
    let timer = 0;
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      // 끌거나 펴는 동안에는 기다린다.
      timer = window.setTimeout(() => place(false), 250);
    });
    observer.observe(map.getContainer());
    observer.observe(panel);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [map, place, expanded]);
  return area;
}

/** 그림을 보지 못해도 같은 내용을 안다. */
function describe(body: SkyBody, day: SkyDay, when: string, reading: string) {
  const name = SKY_BODY_NAME[body];
  const set = day.set ?? day.nextDaySet;
  return [
    `${when}, ${reading}.`,
    day.rise &&
      `${name}${body === 'sun' ? '는' : '은'} ${directionLabel(day.rise.azimuth)}에서 뜹니다.`,
    set && `${directionLabel(set.azimuth)}으로 집니다.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** 내 위치 점이 그림의 동그라미 안에 보이는가. 그러면 보는 방향을 장소가 아니라 그 점에 그린다. */
function useNearMe(
  map: MapLibreMap | null,
  position: [number, number] | null,
  { lat, lon }: SkyTarget,
  r: number,
) {
  const subscribe = useCallback(
    (notify: () => void) => {
      map?.on('zoom', notify);
      return () => void map?.off('zoom', notify);
    },
    [map],
  );
  return useSyncExternalStore(
    subscribe,
    () => {
      if (!map || !position) return false;
      const me = map.project(position);
      const place = map.project([lon, lat]);
      return Math.hypot(me.x - place.x, me.y - place.y) <= r;
    },
    () => false,
  );
}

function OpenSky({
  target,
  days,
  onClose,
  getMap,
  position,
  picked,
  ...props
}: SkyViewProps & {
  target: SkyTarget;
  days: NonNullable<ReturnType<typeof useSky>>['days'];
  onClose: () => void;
}) {
  const { lat, lon } = target;
  const [map] = useState(getMap);
  const [openedWith] = useState(picked);
  const leave = useEffectEvent(onClose);
  useEffect(() => {
    if (picked !== openedWith) leave();
  }, [picked, openedWith]);
  const [first] = useState(() => firstMoment(target.date, target.arrival ?? null, lat, lon));
  const [body, setBody] = useState<SkyBody>('sun');
  const [moment, setMoment] = useState({ date: first.date, minute: first.minute });
  const [band, setBand] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const { date, minute } = moment;
  const day = useMemo(() => skyDay(body, date, lat, lon), [body, date, lat, lon]);
  const now = readSky(body, day, date, minute, lat, lon);
  const phase = useMemo(() => moonPhase(momentOf(date, minute)), [date, minute]);
  const area = useSkyArea(map, props, target, expanded);
  const atPlace = !useNearMe(map, position, target, area?.r ?? 0);
  return (
    <>
      {map && area && (
        <SkyOverlay
          map={map}
          area={area}
          name={target.name}
          atPlace={atPlace}
          lat={lat}
          lon={lon}
          body={body}
          day={day}
          year={band && body === 'sun' ? date.slice(0, 4) : null}
          now={now}
          moonAngle={phase.angle}
          label={describe(body, day, `${skyDateLabel(date)} ${skyClock(minute)}`, now.text)}
        />
      )}
      <SkyPanel
        target={target}
        arrival={first.arrival}
        days={days}
        body={body}
        onBody={setBody}
        moment={moment}
        onMoment={setMoment}
        day={day}
        now={now}
        phase={phase}
        atPlace={atPlace}
        band={band}
        onBand={setBand}
        expanded={expanded}
        onExpandedChange={setExpanded}
        onClose={onClose}
      />
    </>
  );
}

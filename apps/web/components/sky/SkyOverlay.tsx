'use client';

import {
  SKY_COLORS,
  SKY_EVENT_NAME,
  skyClockAt,
  skyDay,
  visibleArcs,
  type SkyBody,
  type SkyDay,
  type SkyPosition,
  type SkyReading,
} from '@pinvi/domain';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { MoonDisc } from './MoonPicture';
import { useTrueHeading } from './Heading';

/** 그림이 놓일, 지도에서 가려지지 않은 자리(px, 지도 왼쪽 위 기준) */
export interface SkyArea {
  x: number;
  y: number;
  /** 지평선 동그라미의 반지름 */
  r: number;
  left: number;
  right: number;
}
type Point = [number, number];

const RAD = Math.PI / 180;
const text = ([x, y]: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;
const line = (points: Point[]) => 'M' + points.map(text).join('L');
const LABEL = {
  textAnchor: 'middle',
  stroke: '#fff',
  strokeLinejoin: 'round',
  paintOrder: 'stroke',
} as const;

/** 흰 테두리를 두른 선. 밝은 지도, 위성 지도, 어두운 지도에서 모두 보인다. */
function Cased({ d, color, width }: { d: string; color: string; width: number }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke="#000" strokeOpacity="0.33" strokeWidth={width + 5} />
      <path d={d} stroke="#fff" strokeWidth={width + 3.5} />
      <path d={d} stroke={color} strokeWidth={width} />
    </g>
  );
}

/** 지도를 끌면 그림의 자리만 옮기고, 돌리면 이 그림만 다시 그린다. */
function useMapPlace(
  map: MapLibreMap,
  group: RefObject<SVGGElement | null>,
  lat: number,
  lon: number,
) {
  const [bearing, setBearing] = useState(() => map.getBearing());
  useEffect(() => {
    const move = () => {
      const { x, y } = map.project([lon, lat]);
      group.current?.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    };
    const rotate = () => setBearing(map.getBearing());
    move();
    map.on('move', move);
    map.on('resize', move);
    map.on('rotate', rotate);
    return () => {
      map.off('move', move);
      map.off('resize', move);
      map.off('rotate', rotate);
    };
  }, [map, group, lat, lon]);
  return bearing;
}

function pillsOf(body: SkyBody, day: SkyDay) {
  const { rise, set, nextDaySet } = day;
  const colors = SKY_COLORS[body];
  const names = SKY_EVENT_NAME[body];
  const ends = [];
  if (rise)
    ends.push({ ...rise, color: colors.rise, label: `${names.rise} ${skyClockAt(rise.at)}` });
  if (set) ends.push({ ...set, color: colors.set, label: `${names.set} ${skyClockAt(set.at)}` });
  else if (nextDaySet)
    ends.push({
      ...nextDaySet,
      color: colors.set,
      label: `${names.set} 다음 날 ${skyClockAt(nextDaySet.at)}`,
    });
  return ends;
}

/**
 * 장소를 가운데 둔 하늘 그림. 동그라미는 지평선이고 가운데로 갈수록 높다. 지도가 돌아가 있으면 그만큼 돌려 그리고 글자는
 * 바로 세운다.
 */
export function SkyOverlay({
  map,
  area,
  atPlace,
  name,
  lat,
  lon,
  body,
  day,
  year,
  now,
  moonAngle,
  label,
}: {
  map: MapLibreMap;
  area: SkyArea;
  /** 보는 방향을 이 장소에 그린다. 내 위치 점이 가까이 있으면 그 점에 그린다. */
  atPlace: boolean;
  name: string;
  lat: number;
  lon: number;
  body: SkyBody;
  day: SkyDay;
  /** 한 해 범위를 그릴 해. 없으면 그리지 않는다. */
  year: string | null;
  now: SkyReading;
  moonAngle: number;
  label: string;
}) {
  const group = useRef<SVGGElement>(null);
  const bearing = useMapPlace(map, group, lat, lon);
  const { r } = area;
  const at = ({ azimuth, altitude }: SkyPosition, radius = r): Point => {
    const turn = (azimuth - bearing) * RAD;
    const away = radius * Math.cos(altitude * RAD);
    return [away * Math.sin(turn), -away * Math.cos(turn)];
  };
  const pills = pillsOf(body, day).map((end) => {
    const point = at({ ...end, altitude: 0 });
    const width = end.label.length > 9 ? 142 : 88;
    const room = (side: number) => side - area.x;
    const x = Math.max(
      room(area.left) + width / 2 + 6,
      Math.min(room(area.right) - width / 2 - 6, point[0] + (point[0] > 0 ? 14 : -14)),
    );
    // 가로로 든 휴대폰처럼 동그라미가 작으면 가운데를 가리지 않게 바깥 옆에 적는다.
    if (r < 80)
      return {
        ...end,
        point,
        width,
        x: point[0] + (point[0] > 0 ? 1 : -1) * (width / 2 + 20),
        y: point[1],
      };
    return { ...end, point, width, x, y: point[1] - 26 };
  });
  const here = at(now);
  return (
    <svg
      role="img"
      aria-label={label}
      data-testid="sky-overlay"
      data-heading-at={atPlace ? 'place' : 'me'}
      data-bearing={Math.round(bearing)}
      className="pointer-events-none absolute inset-0 size-full overflow-hidden"
      // 알약과 동그라미가 px 크기라 글자도 px로 맞춘다.
      fontSize="13"
      fontWeight="600"
    >
      <g ref={group}>
        <circle
          r={r}
          fill="#fff"
          fillOpacity="0.15"
          stroke="#000"
          strokeOpacity="0.27"
          strokeWidth="3"
        />
        <circle r={r} fill="none" stroke="#fff" strokeWidth="1.5" />
        {year && <YearBand year={year} r={r} at={at} lat={lat} lon={lon} />}
        {(['북', '동', '남', '서'] as const).map((side, i) => {
          const [x, y] = at({ azimuth: i * 90, altitude: 0 }, r + 13);
          // 시각을 적은 자리와 겹치면 방위 글자를 뺀다.
          const covered = pills.some(
            (pill) => Math.abs(x - pill.x) < pill.width / 2 + 10 && Math.abs(y - pill.y) < 22,
          );
          return covered ? null : (
            <text key={side} {...LABEL} x={x} y={y + 4.5} fill="#222" strokeWidth="3.5">
              {side}
            </text>
          );
        })}
        {visibleArcs(day).map((arc) => (
          <Cased
            key={arc[0]?.at.getTime()}
            d={line(arc.map((point) => at(point)))}
            color={SKY_COLORS[body].path}
            width={3.5}
          />
        ))}
        {pills.map((pill) => (
          <Cased key={pill.label} d={`M0 0L${text(pill.point)}`} color={pill.color} width={5} />
        ))}
        {atPlace && <HeadingWedge lat={lat} lon={lon} r={r * 0.62} bearing={bearing} />}
        {now.up && <Cased d={`M0 0L${text(here)}`} color="#222" width={4} />}
        {pills.map((pill) => (
          <g key={pill.label} transform={`translate(${pill.x.toFixed(1)} ${pill.y.toFixed(1)})`}>
            <rect
              x={-pill.width / 2}
              y="-13"
              width={pill.width}
              height="26"
              rx="13"
              fill="#fff"
              stroke={pill.color}
              strokeWidth="2"
            />
            <text y="4.5" textAnchor="middle" fill="#222">
              {pill.label}
            </text>
          </g>
        ))}
        {now.up && (
          <g transform={`translate(${text(here)})`} data-testid="sky-now">
            <circle r="15" fill="#fff" />
            {body === 'moon' && (
              <g transform="scale(11.5)">
                <MoonDisc angle={moonAngle} />
              </g>
            )}
            <circle
              r="12"
              fill={body === 'sun' ? SKY_COLORS.sun.dot : 'none'}
              stroke="#222"
              strokeWidth="2.5"
            />
          </g>
        )}
        <circle r="10" fill="#e00b41" stroke="#fff" strokeWidth="3" />
        <circle r="3.5" fill="#fff" />
        <text {...LABEL} y="-19" fill="#222" strokeWidth="4">
          {name.length > 14 ? name.slice(0, 13) + '…' : name}
        </text>
      </g>
    </svg>
  );
}

const yearEnd = (date: string, lat: number, lon: number) => {
  const day = skyDay('sun', date, lat, lon);
  return { arc: visibleArcs(day)[0] ?? [], noon: day.transit };
};

/** 하지와 동지 사이. 한 해 동안 해가 지나는 자리다. */
function YearBand({
  year,
  r,
  at,
  lat,
  lon,
}: {
  year: string;
  r: number;
  at: (point: SkyPosition) => Point;
  lat: number;
  lon: number;
}) {
  const ends = useMemo(
    () => [yearEnd(`${year}-06-21`, lat, lon), yearEnd(`${year}-12-22`, lat, lon)] as const,
    [year, lat, lon],
  );
  const [june, december] = ends.map(({ arc }) => arc.map((point) => at(point))) as [
    Point[],
    Point[],
  ];
  const [juneSet, decemberRise] = [june.at(-1), december[0]];
  if (!juneSet || !decemberRise) return null;
  const edge = (to: Point) => `A${r} ${r} 0 0 1 ${text(to)}`;
  return (
    <g data-testid="sky-year">
      <path
        d={`${line(december)}${edge(juneSet)}L${[...june].reverse().map(text).join('L')}${edge(decemberRise)}Z`}
        fill="#ffcf24"
        fillOpacity="0.35"
      />
      {[june, december].map((points, i) => (
        <g key={i ? '12월 22일' : '6월 21일'} fill="none">
          <path d={line(points)} stroke="#fff" strokeOpacity="0.9" strokeWidth="3.5" />
          <path d={line(points)} stroke="#7a5600" strokeWidth="1.5" strokeDasharray="5 4" />
        </g>
      ))}
      {ends.map(({ noon }, i) => {
        if (!noon) return null;
        const [x, y] = at(noon);
        return (
          <text
            key={noon.at.getTime()}
            {...LABEL}
            x={x}
            y={y + (i ? 16 : Math.max(16, 36 - y))}
            fill="#4d3600"
            strokeWidth="3.5"
          >
            {i ? '12월 22일' : '6월 21일'}
          </text>
        );
      })}
    </g>
  );
}

/** 휴대폰이 보는 쪽. 방향이 바뀌면 이 조각의 각도만 고친다. */
function HeadingWedge({
  lat,
  lon,
  r,
  bearing,
}: {
  lat: number;
  lon: number;
  r: number;
  bearing: number;
}) {
  const wedge = useRef<SVGPathElement>(null);
  const heading = useRef<number | null>(null);
  const draw = () => {
    const angle = heading.current;
    wedge.current?.setAttribute('visibility', angle == null ? 'hidden' : 'visible');
    if (angle != null)
      wedge.current?.setAttribute('transform', `rotate(${(angle - bearing).toFixed(1)})`);
  };
  useEffect(draw, [bearing]);
  useTrueHeading(true, lat, lon, (next) => {
    heading.current = next;
    draw();
  });
  const [x, y] = [r * Math.sin(26 * RAD), -r * Math.cos(26 * RAD)];
  return (
    <path
      ref={wedge}
      visibility="hidden"
      data-testid="sky-heading"
      d={`M0 0L${text([-x, y])}A${r} ${r} 0 0 1 ${text([x, y])}Z`}
      fill={SKY_COLORS.heading}
      fillOpacity="0.5"
      stroke="#fff"
      strokeWidth="2"
      strokeLinejoin="round"
    />
  );
}

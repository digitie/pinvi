import { Text, View } from 'react-native';
import { memo, useMemo } from 'react';
import Svg, { Path } from 'react-native-svg';
import { useStore } from 'zustand';
import {
  readSky,
  SKY_COLORS,
  SKY_EVENT_NAME,
  skyClockAt,
  skyDay,
  type SkyDay,
  type SkyPosition,
  visibleArcs,
} from '@pinvi/domain';
import { useHeading } from '../lib/heading';
import { myPlaceInRing, ringRadius, SKY_MARGIN, type SkyStore } from '../lib/sky';

const PILL = { width: 92, height: 28 };
const RAD = Math.PI / 180;

type Point = [number, number];
const text = ([x, y]: Point) => x.toFixed(1) + ' ' + y.toFixed(1);
const line = (points: Point[]) => 'M' + points.map(text).join('L');
const circle = ([x, y]: Point, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/** 흰 테두리를 두른 선. 어느 지도 위에서도 보인다. */
function Cased({ d, color, width }: { d: string; color: string; width: number }) {
  const round = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <>
      <Path d={d} {...round} stroke="#000000" strokeOpacity={0.33} strokeWidth={width + 5} />
      <Path d={d} {...round} stroke="#ffffff" strokeWidth={width + 3.5} />
      <Path d={d} {...round} stroke={color} strokeWidth={width} />
    </>
  );
}

/**
 * 장소를 가운데 둔 하늘 그림. 동그라미는 지평선이고 가운데로 갈수록 높다.
 * 지도가 돌아가 있으면 그만큼 돌려 그리고 글자는 바로 세운다.
 */
export const SkyRing = memo(function SkyRing({
  store,
  lat,
  lon,
}: {
  store: SkyStore;
  lat: number;
  lon: number;
}) {
  const state = useStore(store);
  const { body, date, minute, band, bearing, size } = state;
  const day = useMemo(() => skyDay(body, date, lat, lon), [body, date, lat, lon]);
  const r = ringRadius(size);
  const box = { width: Math.min(size.width, 2 * (r + PILL.width)), height: 2 * (r + SKY_MARGIN) };
  const center: Point = [box.width / 2, box.height / 2];
  const at = ({ azimuth, altitude }: SkyPosition, radius = r): Point => {
    const turn = (azimuth - bearing) * RAD;
    const away = radius * Math.cos(altitude * RAD);
    return [center[0] + away * Math.sin(turn), center[1] - away * Math.cos(turn)];
  };
  const colors = SKY_COLORS[body];
  const now = readSky(body, day, date, minute, lat, lon);
  const here = at(now);
  const events = [
    day.rise && { ...day.rise, name: SKY_EVENT_NAME[body].rise, color: colors.rise },
    day.set && { ...day.set, name: SKY_EVENT_NAME[body].set, color: colors.set },
  ].filter((event) => !!event);
  const pills = events.map((event) => {
    const [x, y] = at({ ...event, altitude: 0 });
    return {
      ...event,
      x: clamp(x + (x > center[0] ? 14 : -14) - PILL.width / 2, box.width - PILL.width),
      y: clamp(y - 26 - PILL.height / 2, box.height - PILL.height),
    };
  });
  return (
    <View style={box} pointerEvents="none" testID="sky-ring">
      <Svg width={box.width} height={box.height} style={{ position: 'absolute' }}>
        <Path
          d={circle(center, r)}
          fill="#ffffff"
          fillOpacity={0.2}
          stroke="#000000"
          strokeOpacity={0.27}
          strokeWidth={3}
        />
        <Path d={circle(center, r)} fill="none" stroke="#ffffff" strokeWidth={1.5} />
        {band && body === 'sun' ? (
          <YearBand year={date.slice(0, 4)} r={r} at={at} lat={lat} lon={lon} />
        ) : null}
        {visibleArcs(day).map((arc) => (
          <Cased
            key={arc[0]!.at.getTime()}
            d={line(arc.map((point) => at(point)))}
            color={colors.path}
            width={3.5}
          />
        ))}
        {events.map((event) => (
          <Cased
            key={event.name}
            d={line([center, at({ ...event, altitude: 0 })])}
            color={event.color}
            width={5}
          />
        ))}
        {now.up ? (
          <>
            <Cased d={line([center, here])} color="#222222" width={4} />
            <Path d={circle(here, 15)} fill="#ffffff" />
            <Path d={circle(here, 12)} fill={colors.dot} stroke="#222222" strokeWidth={2.5} />
          </>
        ) : null}
        <HeadingFan
          center={center}
          r={r}
          bearing={bearing}
          me={myPlaceInRing(state, { lat, lon })}
        />
      </Svg>
      {(['북', '동', '남', '서'] as const).map((name, i) => {
        const [x, y] = at({ azimuth: i * 90, altitude: 0 }, r + 14);
        // 시각을 적은 자리와 겹치면 방위 글자를 뺀다.
        const covered = pills.some(
          (pill) =>
            x > pill.x - 14 &&
            x < pill.x + PILL.width + 14 &&
            y > pill.y - 12 &&
            y < pill.y + PILL.height + 12,
        );
        return covered ? null : <MapLabel key={name} x={x} y={y} text={name} />;
      })}
      {pills.map((pill) => (
        <View
          key={pill.name}
          className="absolute items-center justify-center rounded-full"
          style={{
            ...PILL,
            left: pill.x,
            top: pill.y,
            backgroundColor: '#ffffff',
            borderWidth: 2,
            borderColor: pill.color,
          }}
        >
          <Text
            maxFontSizeMultiplier={1.1}
            numberOfLines={1}
            className="font-pinvi-semibold"
            style={{ fontSize: 13, color: '#222222' }}
          >
            {pill.name} {skyClockAt(pill.at)}
          </Text>
        </View>
      ))}
      {band && body === 'sun'
        ? yearEnds(date.slice(0, 4), lat, lon).map(({ label, day: end }, i) => {
            const [x, y] = at(end.transit!);
            // 12월 선은 동그라미 끝에 가까워, 지도 축척과 겹치지 않게 안쪽에 적는다.
            return <MapLabel key={label} x={x} y={i ? y - 16 : y + 16} text={label} wide />;
          })
        : null}
    </View>
  );
});

const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));

function MapLabel({
  x,
  y,
  text: label,
  wide,
}: {
  x: number;
  y: number;
  text: string;
  wide?: boolean;
}) {
  // 밝은 지도와 어두운 지도 모두에서 읽히게 흰 바탕을 깐다.
  const width = wide ? 76 : 22;
  return (
    <View
      className="absolute items-center justify-center rounded-full"
      style={{
        // 날짜는 남쪽을 향한 방향선과 '남' 글자를 비켜 오른쪽에 적는다.
        left: wide ? x + 18 : x - width / 2,
        top: y - 11,
        width,
        height: 22,
        backgroundColor: 'rgba(255,255,255,0.88)',
      }}
    >
      <Text
        maxFontSizeMultiplier={1.1}
        className="font-pinvi-bold"
        style={{ fontSize: 13, lineHeight: 18, color: '#222222' }}
      >
        {label}
      </Text>
    </View>
  );
}

const yearEnds = (year: string, lat: number, lon: number) =>
  [
    { label: '6월 21일', day: skyDay('sun', year + '-06-21', lat, lon) },
    { label: '12월 22일', day: skyDay('sun', year + '-12-22', lat, lon) },
  ].filter(({ day }) => day.transit);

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
  const [june, december] = useMemo(
    () => yearEnds(year, lat, lon).map(({ day }: { day: SkyDay }) => visibleArcs(day)[0] ?? []),
    [year, lat, lon],
  );
  if (!june?.length || !december?.length) return null;
  const summer = june.map((point) => at(point));
  const winter = december.map((point) => at(point));
  const edge = (to: Point) => `A${r} ${r} 0 0 1 ${text(to)}`;
  return (
    <>
      <Path
        d={`${line(winter)}${edge(summer.at(-1)!)}L${[...summer].reverse().map(text).join('L')}${edge(winter[0]!)}Z`}
        fill="#ffcf24"
        fillOpacity={0.35}
      />
      {[summer, winter].map((points) => (
        <Path
          key={text(points[0]!)}
          d={line(points)}
          fill="none"
          stroke="#7a5600"
          strokeWidth={1.5}
          strokeDasharray="5 4"
        />
      ))}
    </>
  );
}

/** 휴대폰이 향한 쪽. 방향이 바뀌면 이 조각만 다시 그린다. */
function HeadingFan({
  center: place,
  r,
  bearing,
  me,
}: {
  center: Point;
  r: number;
  bearing: number;
  /** 장소에서 내 위치까지. 멀거나 모르면 null이고 장소에 그린다. */
  me: Point | null;
}) {
  const angle = useHeading((state) => state.angle);
  if (angle === null) return null;
  const center: Point = me ? [place[0] + me[0], place[1] + me[1]] : place;
  const end = (side: number): Point => {
    const turn = (angle - bearing + side) * RAD;
    return [center[0] + r * 0.62 * Math.sin(turn), center[1] - r * 0.62 * Math.cos(turn)];
  };
  return (
    <>
      <Path
        d={`M${text(center)}L${text(end(-26))}A${r * 0.62} ${r * 0.62} 0 0 1 ${text(end(26))}Z`}
        fill={SKY_COLORS.heading}
        fillOpacity={0.5}
        stroke="#ffffff"
        strokeWidth={2}
      />
      {me ? (
        <Path d={circle(center, 8)} fill={SKY_COLORS.heading} stroke="#ffffff" strokeWidth={3} />
      ) : null}
    </>
  );
}

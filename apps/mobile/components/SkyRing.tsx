import { Text, View } from 'react-native';
import { memo, useMemo } from 'react';
import Svg, { Path } from 'react-native-svg';
import { useStore } from 'zustand';
import { SKY_COLORS, skyClockAt, skyDay, type SkySpot, visibleArcs } from '@pinvi/domain';
import { useHeading } from '../lib/heading';
import { myPlaceInRing, type SkyStore } from '../lib/sky';
import { DATE_LABEL, PILL, SIDE_LABEL, skyLayout, yearEnds } from '../lib/skyLayout';

const RAD = Math.PI / 180;

type Point = SkySpot;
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
  const { body, date, band, bearing } = state;
  const day = useMemo(() => skyDay(body, date, lat, lon), [body, date, lat, lon]);
  const year = band && body === 'sun' ? date.slice(0, 4) : null;
  const ends = useMemo(() => (year ? yearEnds(year, lat, lon) : null), [year, lat, lon]);
  const { r, box, center, at, now, here, events, sides, curves, dates } = skyLayout(
    state,
    day,
    ends,
    { lat, lon },
  );
  const colors = SKY_COLORS[body];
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
        <YearBand curves={curves} r={r} />
        {visibleArcs(day).map((arc) => (
          <Cased
            key={arc[0]!.at.getTime()}
            d={line(arc.map((point) => at(point)))}
            color={colors.path}
            width={3.5}
          />
        ))}
        {events.map((event) => (
          <Cased key={event.name} d={line([center, event.point])} color={event.color} width={5} />
        ))}
        {/* 해와 그 방향선은 부채꼴에 가리지 않는다. */}
        <HeadingFan
          center={center}
          r={r}
          bearing={bearing}
          me={myPlaceInRing(state, { lat, lon })}
        />
        {now.up ? (
          <>
            <Cased d={line([center, here])} color="#222222" width={4} />
            <Path d={circle(here, 15)} fill="#ffffff" />
            <Path d={circle(here, 12)} fill={colors.dot} stroke="#222222" strokeWidth={2.5} />
          </>
        ) : null}
      </Svg>
      {sides.map(({ name, spot }) => (
        <MapLabel key={name} spot={spot} size={SIDE_LABEL} text={name} />
      ))}
      {events.map((pill) => (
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
      {dates.map(({ label, spot }) => (
        <MapLabel key={label} spot={spot} size={DATE_LABEL} text={label} />
      ))}
    </View>
  );
});

function MapLabel({
  spot: [x, y],
  size,
  text: label,
}: {
  spot: Point;
  size: { width: number; height: number };
  text: string;
}) {
  // 밝은 지도와 어두운 지도 모두에서 읽히게 흰 바탕을 깐다.
  return (
    <View
      className="absolute items-center justify-center rounded-full"
      style={{
        ...size,
        left: x - size.width / 2,
        top: y - size.height / 2,
        backgroundColor: 'rgba(255,255,255,0.88)',
      }}
    >
      <Text
        maxFontSizeMultiplier={1.1}
        className="font-pinvi-bold"
        style={{ fontSize: 13, color: '#222222' }}
      >
        {label}
      </Text>
    </View>
  );
}

/** 하지와 동지 사이. 한 해 동안 해가 지나는 자리다. */
function YearBand({ curves: [summer, winter], r }: { curves: Point[][]; r: number }) {
  if (!summer?.length || !winter?.length) return null;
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

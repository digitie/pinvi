import { type ComponentProps, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  List,
  Sun,
} from 'lucide-react-native';
import { useStore } from 'zustand';
import {
  addSkyDays,
  arrivalText,
  skyNow,
  clampMinute,
  koreanDay,
  minuteOf,
  momentOf,
  moonPhase,
  readSky,
  SKY_EVENT_NAME,
  skyClock,
  skyClockAt,
  skyDateLabel,
  type SkyDay,
  type SkyReading,
  sunParts,
  turnAt,
} from '@pinvi/domain';
import { useHeading } from '../lib/heading';
import { pickDay } from '../lib/pickDay';
import { myPlaceInRing, type SkyStore } from '../lib/sky';
import { HeadingIcon } from './HeadingIcon';
import { connectedShape } from '../lib/connectedShape';
import { usePalette } from '../lib/theme';
import { useHeadingNotice } from './HeadingControl';
import { RowGroup } from './DisclosureRow';
import { MorphPressable } from './MorphPressable';
import { MoonPicture } from './MoonPicture';
import { SkyTimeBar } from './SkyTimeBar';
import { Button, Muted } from './ui';

type Place = { lat: number; lon: number };

/** 해·달 화면의 아래 창 내용. */
export function SkyPanel({
  store,
  lat,
  lon,
  arrival,
  tripDay,
  large,
  headingOn,
  showAll,
  onShowAll,
}: Place & {
  store: SkyStore;
  arrival: Date | null;
  /** 여행 날짜이면 몇 일차인지 돌려준다. */
  tripDay: (date: string) => number | null;
  /** 글자를 크게 쓰는가. */
  large: boolean;
  headingOn: boolean;
  showAll: boolean;
  onShowAll: (show: boolean) => void;
}) {
  const body = useStore(store, (state) => state.body);
  const date = useStore(store, (state) => state.date);
  const minute = useStore(store, (state) => state.minute);
  const day = store.dayOf(body, date);
  // 막대를 움직이면 막대가 제 값을 읽으므로 같은 시각을 또 읽지 않는다.
  const byBar = useStore(store, (state) => state.minute === state.barMinute);
  const now = readSky(body, day, date, minute, lat, lon);
  const arriving = arrival && koreanDay(arrival) === date ? minuteOf(date, arrival) : null;
  return (
    <>
      <DateRow store={store} tripDay={tripDay} large={large} />
      <View
        accessibilityLiveRegion={byBar ? 'none' : 'polite'}
        className="flex-row flex-wrap items-baseline gap-x-2"
      >
        <Text className="font-pinvi-bold text-pv-title text-ink" testID="sky-clock">
          {skyClock(minute)}
        </Text>
        <Text className="text-base font-pinvi-semibold text-ink">{now.phase}</Text>
        <Text className="w-full text-sm font-pinvi-regular text-body">{now.text}</Text>
      </View>
      {headingOn ? <Turn {...{ store, lat, lon, body, day, date, minute, now }} /> : null}
      <SkyTimeBar
        store={store}
        day={day}
        reading={now.phase + ', ' + now.text}
        arrival={arriving}
        sparse={large}
      />
      <Moments store={store} day={day} large={large} />
      {arriving === null ? null : <Arrival store={store} day={day} minute={arriving} />}
      {body === 'sun' ? (
        <SunMore store={store} day={day} showAll={showAll} onShowAll={onShowAll} />
      ) : (
        <MoonFacts at={momentOf(date, minute)} large={large} />
      )}
      <Muted>
        평평한 땅을 기준으로 계산합니다. 산이나 건물에 가리면 실제로는 더 늦게 보이고 더 일찍
        사라집니다.
      </Muted>
    </>
  );
}

/** 누르는 동안 모서리가 줄어드는 바탕색 단추. */
function TonalPressable({
  className,
  ...props
}: Omit<ComponentProps<typeof MorphPressable>, 'radius' | 'pressedRadius'>) {
  return (
    <MorphPressable
      accessibilityRole="button"
      radius={24}
      pressedRadius={12}
      {...props}
      className={
        'min-h-12 items-center justify-center bg-surface-strong active:opacity-80 ' + className
      }
    />
  );
}

function DateRow({
  store,
  tripDay,
  large,
}: {
  store: SkyStore;
  tripDay: (date: string) => number | null;
  large: boolean;
}) {
  const { ink } = usePalette();
  const date = useStore(store, (state) => state.date);
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState(false);
  const move = (next: string) => store.setState({ date: next });
  const index = tripDay(date);
  async function choose() {
    if (!pickDay || opening) return;
    setOpening(true);
    setFailed(false);
    try {
      const next = await pickDay('날짜 고르기', date);
      if (next) move(next);
    } catch {
      setFailed(true);
    } finally {
      setOpening(false);
    }
  }
  const label = skyDateLabel(date) + (index ? ' ' + index + '일차' : '');
  return (
    <View className="gap-1">
      <View className={'flex-row items-center gap-2 ' + (large ? 'flex-wrap' : '')}>
        <TonalPressable
          accessibilityLabel="전날"
          onPress={() => move(addSkyDays(date, -1))}
          className="w-12"
        >
          <ChevronLeft size={20} color={ink} />
        </TonalPressable>
        <TonalPressable
          containerClassName="grow shrink"
          accessibilityRole={pickDay ? 'button' : 'text'}
          accessibilityLabel={pickDay ? '날짜 고르기, ' + label : label}
          accessibilityState={pickDay ? { expanded: opening } : undefined}
          disabled={!pickDay}
          onPress={choose}
          className="flex-row gap-2 px-3 py-2"
        >
          <CalendarDays size={18} color={ink} />
          <View className="shrink flex-row flex-wrap items-baseline justify-center gap-x-2">
            <Text className="text-sm font-pinvi-semibold text-ink">{skyDateLabel(date)}</Text>
            {index ? <Text className="text-xs text-muted">{index}일차</Text> : null}
          </View>
        </TonalPressable>
        <TonalPressable
          accessibilityLabel="다음 날"
          onPress={() => move(addSkyDays(date, 1))}
          className="w-12"
        >
          <ChevronRight size={20} color={ink} />
        </TonalPressable>
        <TonalPressable
          accessibilityLabel="지금 시각으로"
          onPress={() => {
            store.setState(skyNow());
          }}
          className="px-4"
        >
          <Text className="text-sm font-pinvi-semibold text-ink">지금</Text>
        </TonalPressable>
      </View>
      {failed ? (
        <Text accessibilityLiveRegion="polite" className="text-sm text-error-text">
          날짜 선택을 열지 못했습니다. 다시 눌러 주세요.
        </Text>
      ) : null}
    </View>
  );
}

/** 휴대폰을 얼마나 돌리면 되는가. 방향이 바뀔 때 이 줄만 다시 그린다. */
function Turn(props: {
  store: SkyStore;
  lat: number;
  lon: number;
  body: 'sun' | 'moon';
  day: SkyDay;
  date: string;
  minute: number;
  now: SkyReading;
}) {
  const angle = useHeading((state) => state.angle);
  const notice = useHeadingNotice(true);
  const { onSelected } = usePalette();
  const { store, lat, lon, body, day, date, minute, now } = props;
  const atMe = useStore(store, (state) => !!myPlaceInRing(state, { lat, lon }));
  const turn = angle === null ? null : turnAt(body, day, date, minute, now, angle);
  if (!turn && !notice) return null;
  return (
    <View className="gap-1 rounded-pv-option bg-pv-selected px-4 py-3" testID="sky-turn">
      {turn ? (
        <View className="flex-row items-center gap-2">
          <HeadingIcon active color={onSelected} />
          <Text className="flex-1 text-base font-pinvi-semibold text-pv-on-selected">{turn}</Text>
        </View>
      ) : null}
      {turn && !atMe ? (
        <Text className="text-sm text-pv-on-selected">이 장소에 섰을 때 기준입니다.</Text>
      ) : null}
      {notice ? (
        <Text accessibilityLiveRegion="polite" className="text-sm text-pv-on-selected">
          {notice}
        </Text>
      ) : null}
    </View>
  );
}

/** 눌러서 바로 가는 시각들. */
function Moments({ store, day, large }: { store: SkyStore; day: SkyDay; large: boolean }) {
  const body = useStore(store, (state) => state.body);
  const date = useStore(store, (state) => state.date);
  const minute = useStore(store, (state) => state.minute);
  const names = SKY_EVENT_NAME[body];
  const items: { label: string; at?: Date }[] = [
    { label: names.rise, at: day.rise?.at },
    { label: '남중', at: day.transit?.at },
    ...(body === 'sun' ? [{ label: '황금 시간', at: day.light?.goldenStart }] : []),
    { label: names.set, at: day.set?.at },
  ];
  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap gap-pv-seam">
        {items.map(({ label, at }, index) => {
          const target = at ? clampMinute(minuteOf(date, at)) : null;
          const selected = target === minute;
          const time = at ? skyClockAt(at) : '없음';
          return (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={label + ' ' + time}
              accessibilityState={{ disabled: target === null, selected }}
              disabled={target === null}
              android_ripple={{ foreground: true }}
              onPress={() => target !== null && store.setState({ minute: target })}
              style={{ flexBasis: large ? '45%' : 0 }}
              className={`min-h-14 grow items-center justify-center overflow-hidden px-1 py-2 active:opacity-75 ${selected ? 'bg-pv-accent' : 'bg-surface-strong'} ${large ? 'rounded-pv-option' : connectedShape(selected, index, items.length - 1, true)}`}
            >
              <Text
                className={`text-center text-xs font-pinvi-medium ${selected ? 'text-pv-on-accent' : 'text-body'}`}
              >
                {label}
              </Text>
              <Text
                className={`text-center text-sm font-pinvi-bold ${selected ? 'text-pv-on-accent' : target === null ? 'text-muted' : 'text-ink'}`}
              >
                {time}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {body === 'moon' ? <MoonSetNote day={day} /> : null}
    </View>
  );
}

function MoonSetNote({ day }: { day: SkyDay }) {
  const notes = [
    ...(day.rise ? [] : ['이 날은 달이 뜨지 않습니다.']),
    ...(day.set ? [] : ['이 날은 달이 지지 않습니다.']),
    ...(day.nextDaySet ? [`이 날 뜬 달은 다음 날 ${skyClockAt(day.nextDaySet.at)}에 집니다.`] : []),
  ];
  return notes.length ? <Muted>{notes.join(' ')}</Muted> : null;
}

/** 도착 예정과 해 뜨는 때의 차이. 누르면 그 시각을 본다. */
function Arrival({ store, day, minute }: { store: SkyStore; day: SkyDay; minute: number }) {
  const { ink } = usePalette();
  const body = useStore(store, (state) => state.body);
  const date = useStore(store, (state) => state.date);
  const note =
    body === 'sun' && day.rise ? ', ' + arrivalText(day.rise.at, momentOf(date, minute)) : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`도착 예정 ${skyClock(minute)}${note}. 그때의 방향 보기`}
      android_ripple={{ foreground: true }}
      onPress={() => store.setState({ minute })}
      className="min-h-12 flex-row items-center gap-2 overflow-hidden rounded-pv-option bg-surface-strong px-4 py-2 active:opacity-75"
    >
      <Clock size={18} color={ink} />
      <Text className="flex-1 text-sm text-ink">
        <Text className="font-pinvi-bold">도착 예정 {skyClock(minute)}</Text>
        {note}
      </Text>
    </Pressable>
  );
}

function SunMore({
  store,
  day,
  showAll,
  onShowAll,
}: {
  store: SkyStore;
  day: SkyDay;
  showAll: boolean;
  onShowAll: (show: boolean) => void;
}) {
  const date = useStore(store, (state) => state.date);
  const minute = useStore(store, (state) => state.minute);
  const band = useStore(store, (state) => state.band);
  return (
    <>
      <View className="flex-row flex-wrap gap-2">
        <Button
          label="한 해 범위"
          icon={band ? Check : Sun}
          variant={band ? 'tonal' : 'secondary'}
          selected={band}
          onPress={() => store.setState({ band: !band })}
          className="grow"
        />
        <Button
          label={showAll ? '시간대 접기' : '시간대 모두 보기'}
          icon={List}
          variant={showAll ? 'tonal' : 'secondary'}
          expanded={showAll}
          onPress={() => onShowAll(!showAll)}
          className="grow"
        />
      </View>
      {band ? (
        <Muted>
          노란 띠는 한 해 동안 해가 지나는 자리입니다. 가운데에 가까울수록 해가 높습니다.
        </Muted>
      ) : null}
      {showAll ? (
        <View testID="sky-parts">
          <RowGroup>
            {sunParts(day, date).map((part) => {
              const selected = part.from === minute;
              const time =
                skyClock(part.from) +
                (part.to !== undefined
                  ? '~' + skyClock(part.to)
                  : part.key === 'night'
                    ? ' 이후'
                    : '');
              return (
                <Pressable
                  key={part.key}
                  accessibilityRole="button"
                  accessibilityLabel={[part.label, time, part.note].filter(Boolean).join(', ')}
                  accessibilityState={{ selected }}
                  onPress={() => store.setState({ minute: part.from })}
                  android_ripple={{ foreground: true }}
                  className={`min-h-14 flex-row items-center gap-3 overflow-hidden rounded-checkbox px-4 py-2 active:opacity-75 ${selected ? 'bg-pv-selected' : 'bg-surface-soft'}`}
                >
                  <View
                    className="h-8 w-1.5 rounded-full"
                    style={{ backgroundColor: part.color }}
                  />
                  <View className="flex-1">
                    <Text
                      className={`text-sm font-pinvi-semibold ${selected ? 'text-pv-on-selected' : 'text-ink'}`}
                    >
                      {part.label}
                    </Text>
                    {part.note ? (
                      <Text
                        className={`text-xs ${selected ? 'text-pv-on-selected' : 'text-muted'}`}
                      >
                        {part.note}
                      </Text>
                    ) : null}
                  </View>
                  <Text
                    className={`text-sm font-pinvi-semibold ${selected ? 'text-pv-on-selected' : 'text-ink'}`}
                  >
                    {time}
                  </Text>
                </Pressable>
              );
            })}
          </RowGroup>
        </View>
      ) : null}
    </>
  );
}

/** 고른 시각의 달 모양과 거리, 다음 보름과 삭. */
function MoonFacts({ at, large }: { at: Date; large: boolean }) {
  const phase = moonPhase(at);
  const facts = [
    { label: '밝은 면', value: Math.round(phase.fraction * 100) + '%' },
    { label: '월령', value: phase.age.toFixed(1) + '일' },
    { label: '거리', value: Math.round(phase.distanceKm).toLocaleString('ko-KR') + 'km' },
    {
      label: '다음 보름',
      value: skyDateLabel(koreanDay(phase.nextFull)) + ' ' + skyClockAt(phase.nextFull),
    },
    {
      label: '다음 삭',
      value: skyDateLabel(koreanDay(phase.nextNew)) + ' ' + skyClockAt(phase.nextNew),
    },
  ];
  return (
    <View className="gap-3 rounded-pv-option bg-surface-soft p-4" testID="moon-facts">
      <View className="flex-row items-center gap-4">
        <MoonPicture angle={phase.angle} name={phase.name} size={72} />
        <Text className="shrink text-lg font-pinvi-bold text-ink">{phase.name}</Text>
      </View>
      {facts.map(({ label, value }) => (
        <View
          key={label}
          accessible
          accessibilityLabel={label + ' ' + value}
          className={large ? 'gap-0.5' : 'flex-row justify-between gap-3'}
        >
          <Text className="text-sm text-muted">{label}</Text>
          <Text className="shrink text-sm font-pinvi-semibold text-ink">{value}</Text>
        </View>
      ))}
    </View>
  );
}

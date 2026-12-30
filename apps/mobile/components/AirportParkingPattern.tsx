import { SegmentedChoice } from './SegmentedChoice';
import { Select } from './settings/Select';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import type { AirportParkingResponse, AirportParkingWeekdayRow } from '@pinvi/schemas';
import { parkingClock, spaces } from '../lib/AirportParking';
import { Button, Muted, Subheading } from './ui';

type Pattern = NonNullable<AirportParkingResponse['weekday_hour']>;
type Hour = { hour: number; value: number | null };

function Weekdays({
  rows,
  selected,
  today,
  select,
}: {
  rows: Pattern['rows'];
  selected: number;
  today: number;
  select: (day: number) => void;
}) {
  return (
    <View className="flex-row flex-wrap gap-1">
      {rows.map(({ weekday, weekday_name: name }) => {
        const active = weekday === selected;
        return (
          <Pressable
            key={weekday}
            accessibilityRole="button"
            accessibilityLabel={name + '요일' + (weekday === today ? ' · 오늘' : '')}
            accessibilityState={{ selected: active }}
            onPress={() => select(weekday)}
            className={
              active
                ? 'min-h-12 min-w-12 items-center justify-center rounded-full bg-pv-selected px-2'
                : 'min-h-12 min-w-12 items-center justify-center rounded-full bg-canvas px-2 active:bg-surface-strong'
            }
          >
            <Text
              className={
                active
                  ? 'text-base font-pinvi-bold text-pv-on-selected'
                  : 'text-base font-pinvi-semibold text-ink'
              }
            >
              {name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Chart({ cells, current, max }: { cells: Hour[]; current: number | null; max: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      className="gap-1"
    >
      <View className="h-24 flex-row gap-0.5 border-b border-hairline">
        {cells.map(({ hour, value }) => (
          <View
            key={hour}
            className={
              current === hour
                ? 'flex-1 justify-end rounded-full border border-ink bg-pv-selected'
                : 'flex-1 justify-end'
            }
          >
            {value !== null ? (
              <View
                className={value === 0 ? 'rounded-full bg-muted' : 'rounded-full bg-pv-accent'}
                style={{ height: value === 0 ? 2 : Math.max(4, Math.round((value / max) * 88)) }}
              />
            ) : null}
          </View>
        ))}
      </View>
      <View className="flex-row">
        {[0, 6, 12, 18].map((hour) => (
          <Muted key={hour} className="flex-1">
            {hour}시
          </Muted>
        ))}
      </View>
    </View>
  );
}

function HourGrid({ cells, current }: { cells: Hour[]; current: number | null }) {
  return (
    <View className="flex-row flex-wrap">
      {cells.map(({ hour, value }) => {
        const display = value === null ? '관측 없음' : spaces.format(value) + '면';
        const active = hour === current;
        return (
          <View key={hour} className="w-1/3 p-0.5">
            <View
              accessible
              accessibilityLabel={hour + '시' + (active ? ' 지금' : '') + ', ' + display}
              className={
                active
                  ? 'flex-1 gap-1 rounded-pv-label border border-ink bg-canvas p-2'
                  : 'flex-1 gap-1 rounded-pv-label bg-canvas p-2'
              }
            >
              <Muted>
                {hour}시{active ? ' · 지금' : ''}
              </Muted>
              <Text
                className={
                  value === null ? 'text-sm text-muted' : 'text-sm font-pinvi-semibold text-ink'
                }
              >
                {display}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function DayStats({
  row,
  pattern,
  current,
}: {
  row: AirportParkingWeekdayRow;
  pattern: Pattern;
  current: number | null;
}) {
  const cells = row.average_available_spaces.map((value, hour) => ({ hour, value }));
  // 요일을 바꿔도 막대 높이를 비교할 수 있도록 공항 전체의 최댓값을 쓴다.
  const max = Math.max(
    1,
    ...pattern.rows.flatMap((day) => day.average_available_spaces.map((value) => value ?? 0)),
  );
  return (
    <>
      <Subheading>{row.weekday_name}요일 시간대별 평균 여유</Subheading>
      <Muted>
        최근 {pattern.history_days}일 · {row.weekday_name}요일 관측{' '}
        {spaces.format(row.observations)}건 · 한국 시간(KST) · 주차장 관측 1건당 평균 여유 면수예요.
        공항 전체 합계와 달라요.
      </Muted>
      <Chart cells={cells} max={max} current={current} />
      <Muted>
        높을수록 여유가 많아요. 빈칸은 관측 없음{current !== null ? ' · 테두리는 지금' : ''}
      </Muted>
      <HourGrid cells={cells} current={current} />
    </>
  );
}

const hours = Array.from({ length: 24 }, (_, h) => ({ label: h + '시', value: String(h) }));

function WeekComparison({
  pattern,
  hour,
  choose,
}: {
  pattern: Pattern;
  hour: number;
  choose: (hour: number) => void;
}) {
  const rows = [...pattern.rows].sort((a, b) => a.weekday - b.weekday);
  const max = Math.max(1, ...rows.map((row) => row.average_available_spaces[hour] ?? 0));
  return (
    <>
      <Select
        label="비교 시각 (한국 시간)"
        value={String(hour)}
        options={hours}
        onChange={(v) => choose(Number(v))}
      />
      <Subheading>{hour}시 요일별 평균 여유</Subheading>
      <Muted>
        최근 {pattern.history_days}일 · 주차장 관측 1건당 평균 여유 면수예요. 공항 전체 합계와
        달라요.
      </Muted>
      {rows.map((row) => {
        const value = row.average_available_spaces[hour];
        const display = value == null ? '관측 없음' : spaces.format(value) + '면';
        return (
          <View
            key={row.weekday}
            accessible
            accessibilityLabel={row.weekday_name + '요일 ' + hour + '시, ' + display}
            className="gap-2 rounded-pv-label bg-canvas p-3"
          >
            <View className="flex-row flex-wrap justify-between gap-2">
              <Text className="font-pinvi-semibold text-ink">{row.weekday_name}요일</Text>
              <Text className="font-pinvi-bold text-ink">{display}</Text>
            </View>
            {value != null && (
              <View className="rounded-full bg-surface-strong h-2">
                <View
                  className="rounded-full bg-pv-accent h-2"
                  style={{ width: `${(100 * value) / max}%` }}
                />
              </View>
            )}
          </View>
        );
      })}
    </>
  );
}

export function AirportParkingPattern({ pattern, now }: { pattern: Pattern; now: number }) {
  const [view, setView] = useState<'day' | 'hour'>('day');
  const [chosenHour, chooseHour] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const { weekday, hour } = parkingClock(now);
  const row = pattern.rows.find((day) => day.weekday === (selected ?? weekday)) ?? pattern.rows[0];
  if (!row) return null;
  return (
    <View className="gap-2">
      <Button
        label="요일·시간대 통계"
        icon={open ? ChevronUp : ChevronDown}
        expanded={open}
        variant="secondary"
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <View className="gap-3 rounded-pv-group bg-surface-soft p-3">
          <SegmentedChoice
            value={view}
            options={[
              { value: 'day', label: '시간대별' },
              { value: 'hour', label: '요일별' },
            ]}
            onChange={setView}
          />
          {view === 'day' ? (
            <>
              <Weekdays
                rows={pattern.rows}
                selected={row.weekday}
                today={weekday}
                select={setSelected}
              />
              <DayStats
                row={row}
                pattern={pattern}
                current={weekday === row.weekday ? hour : null}
              />
            </>
          ) : (
            <WeekComparison pattern={pattern} hour={chosenHour ?? hour} choose={chooseHour} />
          )}
        </View>
      ) : null}
    </View>
  );
}

import { formatTripDateWithWeekday, tripWeekday } from '@pinvi/domain';
import { Text } from 'react-native';
import { ChipButton, ChipStrip } from './ChipStrip';

export interface DayOption {
  /** 없으면 모든 날짜. */
  index: number | null;
  date?: string | null;
  title?: string | null;
}

/** 날짜 고르기. 이어진 단추이고, 화면보다 길면 가로로 민다. */
export function DayStrip({
  days,
  selected,
  onSelect,
}: {
  days: readonly DayOption[];
  selected: number | null;
  onSelect: (index: number | null) => void;
}) {
  return (
    <ChipStrip connected>
      {days.map(({ index, date, title }, position) => {
        const active = selected === index;
        const label = date ? formatTripDateWithWeekday(date).replace(/^\d+년 /, '') : null;
        const first = position === 0 ? 'rounded-l-full' : 'rounded-l-sm';
        const last = position === days.length - 1 ? 'rounded-r-full' : 'rounded-r-sm';
        return (
          <ChipButton
            key={index ?? 'all'}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            aria-selected={active}
            accessibilityLabel={
              index === null ? '전체' : [index + '일차', label, title].filter(Boolean).join(' · ')
            }
            onPress={() => onSelect(index)}
            className={`min-h-14 min-w-14 grow items-center justify-center overflow-hidden px-3 py-1 ${active ? 'rounded-full bg-pv-selected' : `bg-surface-strong ${first} ${last}`}`}
          >
            {label && (
              <Text className={`text-xs ${active ? 'text-pv-on-selected' : 'text-muted'}`}>
                {tripWeekday(date)?.label}
              </Text>
            )}
            <Text className={`font-pinvi-semibold ${active ? 'text-pv-on-selected' : 'text-ink'}`}>
              {date
                ? Number(date.slice(5, 7)) + '/' + Number(date.slice(8))
                : index === null
                  ? '전체'
                  : index + '일차'}
            </Text>
          </ChipButton>
        );
      })}
    </ChipStrip>
  );
}

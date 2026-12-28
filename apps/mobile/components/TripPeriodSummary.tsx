import { Text } from 'react-native';
import type { TripPeriodProps } from './TripPeriod';

export function TripPeriodSummary({ start, end }: Pick<TripPeriodProps, 'start' | 'end'>) {
  const first = Date.parse(start + 'T00:00:00Z');
  const last = Date.parse(end + 'T00:00:00Z');
  if (!Number.isFinite(first) || !Number.isFinite(last)) return null;
  if (
    new Date(first).toISOString().slice(0, 10) !== start ||
    new Date(last).toISOString().slice(0, 10) !== end
  )
    return null;
  const nights = (last - first) / 86400000;
  if (nights < 0)
    return (
      <Text accessibilityLiveRegion="polite" className="px-3 text-sm text-error-text">
        종료일을 시작일과 같거나 늦게 선택해 주세요.
      </Text>
    );
  return (
    <Text
      accessibilityLiveRegion="polite"
      className="px-3 py-1 text-sm font-pinvi-semibold text-ink"
    >
      {nights === 0 ? '당일 여행' : nights + '박 ' + (nights + 1) + '일'}
    </Text>
  );
}

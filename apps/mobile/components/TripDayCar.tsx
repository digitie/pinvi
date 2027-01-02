import { carDayCard } from '@pinvi/domain';
import type { MyCar, TripViewDay } from '@pinvi/schemas';
import { BatteryLow, CarFront, Fuel, Zap } from 'lucide-react-native';
import { Text, View } from 'react-native';
import { usePalette } from '../lib/theme';
import { Button } from './ui';

/** 그날 장소 목록 위의 차 카드. */
export function TripDayCar({
  car,
  day,
  now,
  onFind,
}: {
  car: MyCar;
  day: TripViewDay;
  now: number;
  onFind: (target: 'ev' | 'fuel') => void;
}) {
  const { accent, warning } = usePalette();
  const card = carDayCard(car, day, now);
  if (!card) return null;
  const { action } = card;
  const short = card.tone === 'short';
  const Icon = !short ? CarFront : action?.target === 'fuel' ? Fuel : BatteryLow;
  return (
    <View
      testID="trip-day-car"
      className={`mb-1 flex-row items-start gap-3 rounded-pv-panel p-4 ${short ? 'bg-warning-bg' : 'bg-surface-soft'}`}
    >
      <View
        className={`size-12 items-center justify-center rounded-pv-control ${short ? 'bg-canvas' : 'bg-primary-tint'}`}
      >
        <Icon size={22} color={short ? warning : accent} accessible={false} />
      </View>
      <View className="flex-1 items-start gap-0.5">
        <Text className="text-base font-pinvi-bold text-ink">{card.title}</Text>
        {card.lines.map((line) => (
          <Text key={line} className="text-sm font-pinvi-regular text-body">
            {line}
          </Text>
        ))}
        {action && (
          <Button
            icon={action.target === 'ev' ? Zap : Fuel}
            label={action.label}
            variant="secondary"
            className="mt-2"
            onPress={() => onFind(action.target)}
          />
        )}
      </View>
    </View>
  );
}

import { TripPeriodSummary } from './TripPeriodSummary';
import { PeriodField } from './PeriodField';

export type TripPeriodProps = {
  start: string;
  end: string;
  onChange: (start: string, end: string) => void;
};

export function TripPeriod({ start, end, onChange }: TripPeriodProps) {
  return (
    <>
      <PeriodField
        label="시작일 (선택)"
        value={start}
        onChangeText={(value) => onChange(value, end)}
      />
      <PeriodField
        label="종료일 (선택)"
        value={end}
        onChangeText={(value) => onChange(start, value)}
      />
      <TripPeriodSummary start={start} end={end} />
    </>
  );
}

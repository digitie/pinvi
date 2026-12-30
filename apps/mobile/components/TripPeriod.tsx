import { TripPeriodSummary } from './TripPeriodSummary';
import { PeriodField } from './PeriodField';

export type TripPeriodProps = {
  start: string;
  end: string;
  /** 저장된 기간은 서버가 비우지 않으므로 지우기를 숨긴다. */
  clearable?: boolean;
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

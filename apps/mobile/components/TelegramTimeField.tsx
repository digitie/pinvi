import { Field } from './ui';

export type TimeProps = {
  value: string;
  disabled: boolean;
  onChange: (time: string) => void;
};

export function TelegramTimeField({ value, disabled, onChange }: TimeProps) {
  return (
    <Field
      label="발송 시각 (KST)"
      editable={!disabled}
      value={value}
      maxLength={5}
      placeholder="09:00"
      onChangeText={onChange}
    />
  );
}

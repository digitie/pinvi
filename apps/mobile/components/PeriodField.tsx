import { Field } from './ui';

export function PeriodField(props: {
  label: string;
  error?: string;
  value: string;
  onChangeText: (value: string) => void;
}) {
  return (
    <Field
      {...props}
      autoCorrect={false}
      autoCapitalize="none"
      placeholder="YYYY-MM-DD"
      maxLength={10}
    />
  );
}

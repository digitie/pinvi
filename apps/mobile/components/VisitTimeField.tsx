import { Field } from './ui';
export type VisitTimeProps = {
  label: string;
  date?: string | null;
  value: string;
  onChange: (value: string) => void;
};
export function VisitTimeField({ label, value, onChange }: VisitTimeProps) {
  return (
    <Field
      label={label}
      placeholder="YYYY-MM-DD HH:mm"
      value={value.replace('T', ' ')}
      onChangeText={(text) => onChange(text.replace(' ', 'T'))}
    />
  );
}

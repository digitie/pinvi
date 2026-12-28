import { View } from 'react-native';
import { Button, ErrorBanner } from './ui';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
export function PeriodField({
  label,
  error,
  value,
  onChangeText,
}: {
  label: string;
  error?: string;
  value: string;
  onChangeText: (value: string) => void;
}) {
  function open() {
    DateTimePickerAndroid.open({
      mode: 'date',
      value: value ? new Date(value + 'T12:00:00') : new Date(),
      positiveButton: { label: '확인' },
      negativeButton: { label: '취소' },
      neutralButton: { label: '지우기' },
      onNeutralButtonPress: () => onChangeText(''),
      onValueChange: (_, day) => {
        const month = String(day.getMonth() + 1).padStart(2, '0');
        const date = String(day.getDate()).padStart(2, '0');
        onChangeText([day.getFullYear(), month, date].join('-'));
      },
    });
  }
  return (
    <View>
      <Button variant="secondary" label={label + ' · ' + (value || '날짜 선택')} onPress={open} />
      <ErrorBanner message={error ?? null} />
    </View>
  );
}

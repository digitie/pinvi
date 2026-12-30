import { View } from 'react-native';

/** 입력칸과 고르는 칸의 밑줄. 평소에는 가늘고, 고르는 중이거나 오류이면 굵어진다. */
export function FieldUnderline({
  active = false,
  error = false,
}: {
  active?: boolean;
  error?: boolean;
}) {
  const tone = error ? 'h-0.75 bg-error-text' : active ? 'h-0.75 bg-pv-accent' : 'h-px bg-muted';
  return <View pointerEvents="none" className={`absolute bottom-0 left-0 right-0 ${tone}`} />;
}

import { Alert } from 'react-native';

/**
 * 파괴적 액션 확인 — 웹 `ConfirmDialog(tone='danger')` 대응(issue #215/#203).
 * 취소가 기본이고, 확인 버튼만 `destructive` 스타일로 mutate를 실행한다.
 */
export function confirmDestructive(options: {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
}): void {
  Alert.alert(options.title, options.message, [
    { text: '취소', style: 'cancel' },
    { text: options.confirmLabel, style: 'destructive', onPress: options.onConfirm },
  ]);
}

/** 고치는 사이 동행이 먼저 저장했을 때. 취소하면 입력한 내용이 화면에 그대로 남는다. */
export function confirmReload(onConfirm: () => void): void {
  confirmDestructive({
    title: '동행이 먼저 고쳤습니다',
    message: '최신 내용을 불러오면 지금 입력한 내용은 사라집니다.',
    confirmLabel: '최신 내용 불러오기',
    onConfirm,
  });
}

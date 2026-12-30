import { Alert as SystemAlert, type AlertButton, type AlertOptions } from 'react-native';

export interface AlertRequest {
  title: string;
  message?: string;
  buttons: AlertButton[];
  options?: AlertOptions;
}
type Listener = (request: AlertRequest) => void;
let listener: Listener | null = null;

/** 앱 루트의 `AlertHost`만 부른다. */
export function listenAlerts(next: Listener) {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}

/**
 * React Native `Alert.alert`와 같은 모양으로 앱의 확인 창을 띄운다.
 * iOS와 루트가 아직 없는 때에는 기기 기본 창을 쓴다.
 */
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) {
    if (listener)
      listener({
        title,
        message: message || undefined,
        buttons: buttons?.length ? buttons : [{ text: '확인' }],
        options,
      });
    else SystemAlert.alert(title, message, buttons, options);
  },
};

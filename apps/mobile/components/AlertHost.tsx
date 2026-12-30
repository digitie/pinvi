import { CircleAlert, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Platform, Text, type AlertButton } from 'react-native';
import { listenAlerts, type AlertRequest } from '../lib/alert';
import { usePalette } from '../lib/theme';
import { DialogAction, DialogFrame } from './DialogFrame';

/** 앱의 확인·안내 창. 여러 번 부르면 차례로 보여 준다. */
export function AlertHost() {
  const [queue, setQueue] = useState<AlertRequest[]>([]);
  useEffect(() => {
    if (Platform.OS === 'ios') return;
    return listenAlerts((request) => setQueue((current) => [...current, request]));
  }, []);
  const request = queue[0];
  if (!request) return null;
  const close = (button?: AlertButton) => {
    setQueue((current) => (current[0] === request ? current.slice(1) : current));
    if (button) button.onPress?.();
    else request.options?.onDismiss?.();
  };
  return <AlertDialog request={request} close={close} />;
}

function AlertDialog({
  request: { title, message, buttons, options },
  close,
}: {
  request: AlertRequest;
  close: (button?: AlertButton) => void;
}) {
  const palette = usePalette();
  const danger = buttons.find((button) => button.style === 'destructive');
  const cancel = buttons.find((button) => button.style === 'cancel');
  // 고를 것이 둘 이상인데 취소가 없으면 바깥을 눌러 닫지 않는다.
  const dismissible = options?.cancelable ?? (cancel !== undefined || buttons.length === 1);
  const dismiss = () => {
    if (dismissible) close(cancel ?? (buttons.length === 1 ? buttons[0] : undefined));
  };
  const Icon = /삭제|지우/.test(danger?.text ?? '') ? Trash2 : CircleAlert;
  return (
    <DialogFrame
      title={title}
      centered={danger !== undefined}
      icon={danger && <Icon size={24} color={palette.danger} />}
      onDismiss={dismiss}
      actions={buttons.map((button) => (
        <DialogAction
          key={button.text}
          label={button.text ?? '확인'}
          destructive={button.style === 'destructive'}
          onPress={() => close(button)}
        />
      ))}
    >
      {message ? (
        <Text selectable className="text-sm leading-5 font-pinvi-regular text-body">
          {message}
        </Text>
      ) : null}
    </DialogFrame>
  );
}

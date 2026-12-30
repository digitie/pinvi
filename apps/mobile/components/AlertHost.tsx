import { CircleAlert, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View, type AlertButton } from 'react-native';
import { listenAlerts, type AlertRequest } from '../lib/alert';
import { usePalette } from '../lib/theme';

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
  const dismissible =
    options?.cancelable ?? (cancel !== undefined || buttons.length === 1);
  const dismiss = () => {
    if (dismissible) close(cancel ?? (buttons.length === 1 ? buttons[0] : undefined));
  };
  const Icon = /삭제|지우/.test(danger?.text ?? '') ? Trash2 : CircleAlert;
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={dismiss}>
      <View className="flex-1 items-center justify-center bg-scrim-modal px-6">
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          onPress={dismiss}
          className="absolute inset-0"
          testID="alert-scrim"
        />
        <View
          accessibilityViewIsModal
          role="alertdialog"
          aria-label={title}
          className="max-h-[80%] w-full max-w-[400px] gap-4 rounded-pv-panel bg-pv-raised p-6"
        >
          {danger && (
            <View className="items-center">
              <Icon size={24} color={palette.danger} />
            </View>
          )}
          <Text
            accessibilityRole="header"
            className={`text-pv-headline font-pinvi-semibold text-ink ${danger ? 'text-center' : ''}`}
          >
            {title}
          </Text>
          {message ? (
            <ScrollView className="shrink grow-0">
              <Text selectable className="text-sm leading-5 font-pinvi-regular text-body">
                {message}
              </Text>
            </ScrollView>
          ) : null}
          <View className="flex-row flex-wrap justify-end gap-2 pt-2">
            {buttons.map((button) => (
              <AlertAction key={button.text} button={button} onPress={() => close(button)} />
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

function AlertAction({ button, onPress }: { button: AlertButton; onPress: () => void }) {
  const destructive = button.style === 'destructive';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      android_ripple={{ foreground: true }}
      style={{ minHeight: 48, minWidth: 48 }}
      className={`max-w-full items-center justify-center overflow-hidden rounded-full active:rounded-pv-label ${destructive ? 'bg-pv-danger px-6' : 'px-4'}`}
    >
      <Text
        className={`text-center text-sm font-pinvi-semibold ${destructive ? 'text-pv-on-danger' : 'text-pv-accent'}`}
      >
        {button.text ?? '확인'}
      </Text>
    </Pressable>
  );
}

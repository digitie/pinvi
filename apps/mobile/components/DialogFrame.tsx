import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useOpened } from '../lib/opened';

/** 화면 가운데 뜨는 확인 창의 틀. 글이 길면 안쪽만 민다. */
export function DialogFrame({
  title,
  centered = false,
  icon,
  onDismiss,
  actions,
  children,
}: {
  title: string;
  centered?: boolean;
  icon?: ReactNode;
  /** 바깥을 누르거나 뒤로 갈 때 부른다. */
  onDismiss: () => void;
  actions: ReactNode;
  children?: ReactNode;
}) {
  useOpened();
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onDismiss}>
      <View className="flex-1 items-center justify-center bg-scrim-modal px-6">
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          onPress={onDismiss}
          className="absolute inset-0"
          testID="alert-scrim"
        />
        <View
          accessibilityViewIsModal
          role="alertdialog"
          aria-label={title}
          className="max-h-[80%] w-full max-w-[400px] gap-4 rounded-pv-panel bg-pv-raised p-6"
        >
          {icon ? <View className="items-center">{icon}</View> : null}
          <Text
            accessibilityRole="header"
            className={`text-pv-headline font-pinvi-semibold text-ink ${centered ? 'text-center' : ''}`}
          >
            {title}
          </Text>
          {children ? (
            <ScrollView className="shrink grow-0" contentContainerClassName="gap-3">
              {children}
            </ScrollView>
          ) : null}
          <View className="flex-row flex-wrap justify-end gap-2 pt-2">{actions}</View>
        </View>
      </View>
    </Modal>
  );
}

export function DialogAction({
  label,
  destructive = false,
  disabled = false,
  onPress,
}: {
  label: string;
  destructive?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ foreground: true }}
      style={{ minHeight: 48, minWidth: 48 }}
      className={`max-w-full items-center justify-center overflow-hidden rounded-full active:rounded-pv-label ${destructive ? 'px-6' : 'px-4'} ${!destructive ? '' : disabled ? 'bg-surface-strong' : 'bg-pv-danger'}`}
    >
      <Text
        className={`text-center text-sm font-pinvi-semibold ${disabled ? 'text-muted' : destructive ? 'text-pv-on-danger' : 'text-pv-accent-text'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

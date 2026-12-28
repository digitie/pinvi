import type { LucideIcon } from 'lucide-react-native';
import {
  forwardRef,
  useState,
  useRef,
  useImperativeHandle,
  type ComponentRef,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { ScreenArea } from './ScreenArea';
import { Choice } from './Choice.android';
import { usePalette } from '../lib/theme';
import { colors, spacing } from '@pinvi/design-tokens';

/**
 * 모바일 RN UI 키트(NativeWind). 웹 shadcn/ui 대응 — 각자 구현(frontend.md §2.1).
 * 색/타이포는 @pinvi/design-tokens CSS 테마(`theme.css`)에서 온다.
 */

/** 화면 컨테이너 — SafeArea + 스크롤 + canvas 배경. */
export function Screen({
  children,
  scroll = true,
  hasHeader = false,
  contentClassName,
}: {
  children: ReactNode;
  scroll?: boolean;
  hasHeader?: boolean;
  contentClassName?: string;
}) {
  const inner = <View className={`flex-1 px-6 py-4 ${contentClassName ?? ''}`}>{children}</View>;
  return (
    <ScreenArea edges={hasHeader ? ['bottom'] : ['top', 'bottom']}>
      {scroll ? (
        <ScrollView
          className="flex-1"
          contentContainerClassName="flex-grow"
          keyboardShouldPersistTaps="handled"
        >
          {inner}
        </ScrollView>
      ) : (
        inner
      )}
    </ScreenArea>
  );
}

export function Heading({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Text className={`text-2xl font-bold font-pinvi-bold text-ink ${className ?? ''}`}>
      {children}
    </Text>
  );
}

export function Subheading({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Text className={`text-base font-semibold font-pinvi-semibold text-ink ${className ?? ''}`}>
      {children}
    </Text>
  );
}

export function Body({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Text className={`text-sm font-pinvi-regular text-body ${className ?? ''}`}>{children}</Text>
  );
}

export function Muted({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Text className={`text-xs font-pinvi-regular text-muted ${className ?? ''}`}>{children}</Text>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <View className={`rounded-xl bg-surface-soft p-4 ${className ?? ''}`}>{children}</View>;
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const BUTTON_BG: Record<ButtonVariant, string> = {
  primary: 'bg-cta dark:bg-primary-disabled',
  secondary: 'bg-surface-soft',
  ghost: 'bg-transparent',
  danger: 'bg-error-bg',
};
const BUTTON_TEXT: Record<ButtonVariant, string> = {
  primary: 'text-on-primary dark:text-plus',
  secondary: 'text-ink',
  ghost: 'text-cta dark:text-primary-disabled',
  danger: 'text-error-text',
};

export function Button({
  icon: Icon,
  expanded,
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  selected,
  className,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: LucideIcon;
  expanded?: boolean;
  disabled?: boolean;
  loading?: boolean;
  selected?: boolean;
  className?: string;
}) {
  const palette = usePalette();
  const isOff = disabled || loading;
  const inactive = disabled && !loading;
  const primary = variant === 'primary';
  const foreground = primary ? (palette.dark ? colors.plus : colors['on-primary']) : palette.ink;
  const background = inactive ? 'bg-surface-strong' : BUTTON_BG[variant];
  const text = inactive ? 'text-muted' : BUTTON_TEXT[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-busy={loading}
      aria-expanded={expanded}
      style={{ minHeight: primary ? spacing[12] + spacing[1] : spacing[12], minWidth: spacing[12] }}
      aria-pressed={Platform.OS === 'web' ? selected : undefined}
      accessibilityState={{ disabled: isOff, busy: loading, selected, expanded }}
      disabled={isOff}
      android_ripple={{ foreground: true }}
      onPress={onPress}
      className={`overflow-hidden flex-row items-center justify-center gap-2 rounded-full py-2.5 ${background} ${isOff ? '' : 'active:opacity-80 active:rounded-pv-control'} ${className ?? ''}`}
    >
      <ButtonContent
        label={label}
        icon={Icon}
        foreground={inactive ? colors.muted : foreground}
        loading={loading}
        primary={primary}
        text={text}
      />
    </Pressable>
  );
}

function ButtonContent({
  label,
  icon: Icon,
  foreground,
  loading,
  primary,
  text,
}: {
  label: string;
  icon?: LucideIcon;
  foreground: string;
  loading: boolean;
  primary: boolean;
  text: string;
}) {
  return (
    <View
      className={
        Icon
          ? 'shrink flex-row items-center justify-center gap-2 px-4'
          : 'shrink items-center justify-center px-7'
      }
    >
      {loading ? (
        <ActivityIndicator
          accessibilityLabel="처리 중"
          color={foreground}
          className={Icon ? '' : 'absolute left-1'}
        />
      ) : Icon ? (
        <Icon size={20} strokeWidth={2} color={foreground} />
      ) : null}
      <Text
        className={`shrink text-center font-semibold font-pinvi-semibold ${primary ? 'text-base' : 'text-sm'} ${text}`}
      >
        {label}
      </Text>
    </View>
  );
}

function fieldColors(dark: boolean, active: boolean, error?: string) {
  return {
    accent: dark ? colors['primary-disabled'] : colors.cta,
    muted: dark ? colors['border-strong'] : colors.muted,
    labelTone: error
      ? 'text-error-text'
      : active
        ? 'text-cta dark:text-primary-disabled'
        : 'text-muted',
    underline: error ? 'bg-error-text' : 'bg-cta dark:bg-primary-disabled',
  };
}
/** 라벨 + TextInput + 오류 메시지(공용 validateForm 결과 결선용). */
export type FieldHandle = ComponentRef<typeof TextInput>;
export const Field = forwardRef<
  FieldHandle,
  TextInputProps & { label: string; error?: string; icon?: LucideIcon }
>(function Field({ label, error, icon: Icon, className, onFocus, onBlur, ...props }, ref) {
  const [focused, setFocused] = useState(false);
  const { dark, ink } = usePalette();
  const input = useRef<FieldHandle>(null);
  useImperativeHandle(ref, () => input.current!, []);
  const disabled = props.editable === false || props.readOnly === true;
  const active = focused && !disabled;
  const { accent, muted, labelTone, underline } = fieldColors(dark, active, error);
  const highlighted = active || !!error;
  return (
    <View className="gap-1.5">
      <Pressable
        accessible={false}
        onPress={() => input.current?.focus()}
        disabled={disabled}
        style={{ minHeight: spacing[12] + spacing[2] }}
        className={`flex-row items-center gap-3 px-4 py-2 overflow-hidden bg-surface-strong ${highlighted ? 'rounded-t-pv-option rounded-b-checkbox' : 'rounded-pv-option'} ${disabled ? 'opacity-60' : ''}`}
      >
        {Icon && <Icon size={20} color={ink} />}
        <View className="flex-1">
          <Text accessible={false} className={`text-xs font-pinvi-medium ${labelTone}`}>
            {label}
          </Text>
          <TextInput
            ref={input}
            accessibilityLabel={label}
            accessibilityHint={error}
            accessibilityState={{ disabled }}
            placeholderTextColor={muted}
            cursorColor={accent}
            underlineColorAndroid="transparent"
            className={`min-h-7 p-0 text-base text-ink ${className ?? ''}`}
            {...props}
            onFocus={(event) => {
              setFocused(true);
              onFocus?.(event);
            }}
            onBlur={(event) => {
              setFocused(false);
              onBlur?.(event);
            }}
          />
        </View>
        {highlighted && (
          <View
            pointerEvents="none"
            className={`absolute bottom-0 left-0 right-0 h-0.75 ${underline}`}
          />
        )}
      </Pressable>
      {error ? (
        <Text className="px-3 text-sm text-error-text" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
});

/** 폼 상단 일반 오류 배너. */
export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }
  return (
    <View className="rounded-md bg-error-bg px-3 py-2.5">
      <Text className="text-sm text-error-text">{message}</Text>
    </View>
  );
}

/** 목록 빈 상태. */
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <View className="items-center gap-2 py-16">
      <Text className="text-base font-semibold font-pinvi-semibold text-ink">{title}</Text>
      {description ? <Text className="text-center text-sm text-muted">{description}</Text> : null}
      {action ? <View className="mt-2">{action}</View> : null}
    </View>
  );
}

/** 쿼리 오류 + 재시도. */
export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View className="items-center gap-3 py-16">
      <Text className="text-center text-sm text-error-text">{message}</Text>
      {onRetry ? <Button label="다시 시도" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

/** 중앙 로딩 스피너. */
export function Loading() {
  return (
    <View className="flex-1 items-center justify-center py-16">
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

/** 체크박스 + 라벨/요약(동의 항목 등). */
export function Checkbox({
  checked,
  onToggle,
  label,
  summary,
}: {
  checked: boolean;
  onToggle: (next: boolean) => void;
  label: string;
  summary?: string;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      aria-checked={checked}
      style={{ minHeight: spacing[12] }}
      onPress={() => onToggle(!checked)}
      className="flex-row items-center gap-3 rounded-md py-2 active:bg-surface-soft"
    >
      <View
        className={`h-6 w-6 items-center justify-center rounded-sm border ${checked ? 'border-cta bg-cta' : 'border-border-strong bg-canvas'}`}
      >
        {checked ? <Text className="text-sm font-bold text-on-primary">✓</Text> : null}
      </View>
      <View className="flex-1">
        <Text className="text-sm font-medium font-pinvi-medium text-ink">{label}</Text>
        {summary ? <Text className="text-xs font-pinvi-regular text-muted">{summary}</Text> : null}
      </View>
    </Pressable>
  );
}

/** 단일 선택 칩 그룹(visibility/status 등 enum 선택). */
export function ChipGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
}) {
  if (Platform.OS === 'android' && options.length >= 5 && options.some((o) => o.value === value)) {
    return <Choice label={label} value={value} options={options} onChange={onChange} />;
  }
  const web = Platform.OS === 'web';
  return (
    <View className="gap-1.5">
      {label ? (
        <Text className="text-sm font-medium font-pinvi-medium text-ink">{label}</Text>
      ) : null}
      <View
        accessibilityRole={web ? 'none' : 'radiogroup'}
        accessibilityLabel={label}
        className="flex-row flex-wrap gap-1.5"
      >
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <Pressable
              key={opt.value}
              accessibilityRole={web ? 'button' : 'radio'}
              accessibilityLabel={opt.label}
              accessibilityState={web ? { selected: active } : { checked: active }}
              aria-pressed={web ? active : undefined}
              style={{ minHeight: spacing[12], minWidth: spacing[12] }}
              android_ripple={{ foreground: true }}
              onPress={() => {
                if (!active) onChange(opt.value);
              }}
              className={`max-w-full overflow-hidden flex-row items-center justify-center gap-2 px-3 py-2 active:opacity-75 ${active ? 'rounded-md bg-primary-tint' : 'rounded-full bg-surface-soft'}`}
            >
              <View
                className={`size-4 items-center justify-center rounded-full border-2 ${active ? 'border-ink' : 'border-muted'}`}
              >
                {active && <View className="size-2 rounded-full bg-ink" />}
              </View>
              <Text className="shrink text-sm font-pinvi-semibold text-ink">{opt.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** 색 점 + 라벨(상태/카테고리 뱃지). */
export function Badge({ label, className }: { label: string; className?: string }) {
  return (
    <View className={`self-start rounded-sm bg-surface-strong px-2 py-0.5 ${className ?? ''}`}>
      <Text className="text-xs font-medium text-body">{label}</Text>
    </View>
  );
}

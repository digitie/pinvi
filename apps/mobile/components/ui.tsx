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
import { colors } from '@pinvi/design-tokens';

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
  return (
    <View className={`rounded-md border border-hairline-soft bg-canvas p-6 ${className ?? ''}`}>
      {children}
    </View>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const BUTTON_BG: Record<ButtonVariant, string> = {
  primary: 'bg-cta',
  secondary: 'bg-surface-strong',
  ghost: 'bg-transparent',
  danger: 'bg-error-bg',
};
const BUTTON_TEXT: Record<ButtonVariant, string> = {
  primary: 'text-white',
  secondary: 'text-ink',
  ghost: 'text-cta',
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
  const foreground = variant === 'primary' ? colors['on-primary'] : palette.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-pressed={Platform.OS === 'web' ? selected : undefined}
      accessibilityState={{ disabled: isOff, busy: loading, selected, expanded }}
      disabled={isOff}
      style={{ minHeight: 48 }}
      android_ripple={{
        color: variant === 'primary' || palette.dark ? '#ffffff35' : '#00000015',
        foreground: true,
      }}
      onPress={onPress}
      className={`overflow-hidden flex-row items-center justify-center gap-2 rounded-full px-4 py-2.5 ${BUTTON_BG[variant]} ${isOff ? 'opacity-50' : 'active:opacity-80'} ${className ?? ''}`}
    >
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : Icon ? (
        <Icon size={18} strokeWidth={2} color={foreground} />
      ) : null}
      <Text
        className={`shrink text-center text-sm font-semibold font-pinvi-semibold ${BUTTON_TEXT[variant]}`}
      >
        {label}
      </Text>
    </Pressable>
  );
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
  const accent = error ? (dark ? '#ffb4ab' : '#b3261e') : dark ? '#ff94af' : '#ac103e';
  const muted = dark ? '#c1bec8' : '#615f68';
  return (
    <View className="gap-1.5">
      <Pressable
        accessible={false}
        onPress={() => input.current?.focus()}
        disabled={props.editable === false}
        style={{ minHeight: 56, backgroundColor: dark ? '#2b2b30' : '#f1f0f4' }}
        className="flex-row items-center gap-3 rounded-xl px-4 py-1.5 overflow-hidden"
      >
        {Icon && <Icon size={20} color={ink} />}
        <View className="flex-1">
          <Text
            accessible={false}
            style={{ color: focused || error ? accent : muted, fontSize: 12 }}
            className="font-pinvi-medium"
          >
            {label}
          </Text>
          <TextInput
            ref={input}
            accessibilityLabel={label}
            placeholderTextColor={muted}
            cursorColor={accent}
            underlineColorAndroid="transparent"
            className={`min-h-[28px] p-0 text-base text-ink ${className ?? ''}`}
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
        {(focused || !!error) && (
          <View
            pointerEvents="none"
            style={{ backgroundColor: accent, height: 2 }}
            className="absolute bottom-0 left-0 right-0"
          />
        )}
      </Pressable>
      {error ? (
        <Text className="text-xs text-error-text" accessibilityLiveRegion="polite">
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
      onPress={() => onToggle(!checked)}
      className="min-h-[48px] flex-row items-start gap-3 py-1.5"
    >
      <View
        className={`mt-0.5 h-5 w-5 items-center justify-center rounded-sm border ${checked ? 'border-cta bg-cta' : 'border-border-strong bg-canvas'}`}
      >
        {checked ? <Text className="text-xs font-bold text-white">✓</Text> : null}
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
  return (
    <View className="gap-1.5">
      {label ? (
        <Text className="text-sm font-medium font-pinvi-medium text-ink">{label}</Text>
      ) : null}
      <View className="flex-row flex-wrap gap-2">
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <Pressable
              key={opt.value}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              android_ripple={{ color: '#88888833' }}
              onPress={() => onChange(opt.value)}
              className={`min-h-[48px] overflow-hidden justify-center rounded-xl px-3 py-2 ${active ? 'bg-ink' : 'bg-surface-soft'}`}
            >
              <Text
                className={`text-sm font-medium font-pinvi-medium ${active ? 'text-canvas' : 'text-body'}`}
              >
                {opt.label}
              </Text>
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

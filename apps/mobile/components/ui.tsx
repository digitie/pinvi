import { Check, CircleAlert, type LucideIcon } from 'lucide-react-native';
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
import { LoadingIndicator } from './LoadingIndicator';
import { FieldUnderline } from './FieldUnderline';
import { MorphPressable } from './MorphPressable';
import { usePalette } from '../lib/theme';
import { spacing } from '@pinvi/design-tokens';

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
  footer,
}: {
  children: ReactNode;
  /** 스크롤과 관계없이 아래에 붙는 저장 단추 자리. */
  footer?: ReactNode;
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
      {footer ? (
        <View className="gap-2 border-t border-hairline bg-canvas px-6 py-3">{footer}</View>
      ) : null}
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
    <Text className={`text-sm font-pinvi-regular text-muted ${className ?? ''}`}>{children}</Text>
  );
}

/** 낱말 가운데에서 줄이 바뀌지 않게 글자 사이를 보이지 않는 문자(U+2060)로 잇는다. */
const keepWords = (text: string) => text.replace(/\S+/g, (word) => Array.from(word).join('\u2060'));

/**
 * 안내 문장. 좁은 화면에서 낱말 단위로 줄을 바꾸고, 화면 읽기에는 원문을 준다. Android의 React Native에는 한글을
 * 낱말 단위로 넘기는 설정이 없다.
 */
export function Sentence({
  children,
  className,
  numberOfLines,
}: {
  children: string;
  className?: string;
  numberOfLines?: number | undefined;
}) {
  return (
    <Text
      accessibilityLabel={children}
      numberOfLines={numberOfLines}
      className={`text-sm font-pinvi-regular text-body ${className ?? ''}`}
    >
      {keepWords(children)}
    </Text>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <View className={`rounded-xl bg-surface-soft p-4 ${className ?? ''}`}>{children}</View>;
}

/** 강조 순서: primary(화면에 하나) → tonal → secondary → ghost. */
type ButtonVariant = 'primary' | 'tonal' | 'secondary' | 'ghost' | 'danger';

const BUTTON_BG: Record<ButtonVariant, string> = {
  primary: 'bg-pv-accent',
  tonal: 'bg-pv-selected',
  secondary: 'bg-canvas',
  ghost: 'bg-transparent',
  danger: 'bg-error-bg',
};
const BUTTON_TEXT: Record<ButtonVariant, string> = {
  primary: 'text-pv-on-accent',
  tonal: 'text-pv-on-selected',
  secondary: 'text-ink',
  ghost: 'text-pv-accent-text',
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
  compact = false,
  large = false,
  accessibilityLabel = label,
  className,
}: {
  label: string;
  /** 같은 단추가 여러 줄에 있을 때 대상을 함께 적은 이름. */
  accessibilityLabel?: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: LucideIcon;
  expanded?: boolean;
  disabled?: boolean;
  loading?: boolean;
  selected?: boolean;
  /** 여러 칸으로 나눈 좁은 자리에 쓴다. */
  compact?: boolean;
  /** 화면 아래에 고정한 저장·만들기 단추(56). */
  large?: boolean;
  className?: string;
}) {
  const palette = usePalette();
  const isOff = disabled || loading;
  const inactive = disabled && !loading;
  const primary = variant === 'primary';
  const foreground = {
    primary: palette.onAccent,
    tonal: palette.onSelected,
    secondary: palette.ink,
    ghost: palette.accent,
    danger: palette.danger,
  }[variant];
  const background = inactive ? 'bg-surface-strong' : BUTTON_BG[variant];
  const text = inactive ? 'text-muted' : BUTTON_TEXT[variant];
  const minHeight = large ? 56 : primary ? spacing[12] + spacing[1] : spacing[12];
  return (
    <MorphPressable
      radius={minHeight / 2}
      pressedRadius={spacing[3]}
      outline={variant === 'secondary' && !inactive ? palette.outline : undefined}
      containerClassName={className}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      aria-busy={loading}
      aria-expanded={expanded}
      style={{ minHeight, minWidth: spacing[12] }}
      aria-pressed={Platform.OS === 'web' ? selected : undefined}
      accessibilityState={{ disabled: isOff, busy: loading, selected, expanded }}
      disabled={isOff}
      onPress={onPress}
      className={`flex-row items-center justify-center gap-2 py-2.5 ${background} ${isOff ? '' : 'active:opacity-80'}`}
    >
      <ButtonContent
        label={label}
        icon={Icon}
        foreground={inactive ? palette.muted : foreground}
        loading={loading}
        compact={compact}
        primary={primary}
        text={text}
      />
    </MorphPressable>
  );
}

function ButtonContent({
  label,
  icon: Icon,
  foreground,
  loading,
  compact,
  primary,
  text,
}: {
  label: string;
  icon?: LucideIcon;
  foreground: string;
  loading: boolean;
  compact: boolean;
  primary: boolean;
  text: string;
}) {
  return (
    <View
      className={
        Icon
          ? `shrink flex-row items-center justify-center gap-2 ${compact ? 'px-3' : 'px-4'}`
          : `shrink grow items-stretch justify-center ${compact ? 'px-3' : 'px-7'}`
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
        // 안드로이드가 폭을 재는 규칙과 그리는 규칙이 달라 끝 글자가 잘리는 것을 막는다.
        textBreakStrategy="simple"
        className={`${Icon ? 'shrink ' : ''}text-center font-semibold font-pinvi-semibold ${primary ? 'text-base' : 'text-sm'} ${text}`}
      >
        {label}
      </Text>
    </View>
  );
}

/** 라벨 + TextInput + 오류 메시지(공용 validateForm 결과 결선용). */
export type FieldHandle = ComponentRef<typeof TextInput>;
export const Field = forwardRef<
  FieldHandle,
  TextInputProps & { label: string; error?: string; icon?: LucideIcon; trailing?: ReactNode }
>(function Field(
  { label, error, icon: Icon, trailing, className, onFocus, onBlur, ...props },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const { ink, accent, muted, danger } = usePalette();
  const input = useRef<FieldHandle>(null);
  useImperativeHandle(ref, () => input.current!, []);
  const disabled = props.editable === false || props.readOnly === true;
  const active = focused && !disabled;
  const labelTone = error ? 'text-error-text' : active ? 'text-pv-accent-text' : 'text-muted';
  return (
    <View className="gap-1.5">
      <Pressable
        accessible={false}
        onPress={() => input.current?.focus()}
        disabled={disabled}
        style={{ minHeight: spacing[12] + spacing[2] }}
        className="flex-row items-center gap-3 overflow-hidden rounded-t-checkbox bg-surface-strong px-4 py-2"
      >
        {Icon && <Icon size={20} color={disabled ? muted : ink} />}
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
            className={`min-h-7 p-0 text-base ${disabled ? 'text-muted' : 'text-ink'} ${className ?? ''}`}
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
        {error ? <CircleAlert size={20} color={danger} accessible={false} /> : null}
        {trailing}
        <FieldUnderline active={active} error={!!error} />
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
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  const { onSelected } = usePalette();
  return (
    <View className="items-center gap-2 py-16">
      {Icon ? (
        <View className="mb-2 size-24 items-center justify-center rounded-pv-panel bg-pv-selected">
          <Icon size={40} color={onSelected} strokeWidth={1.75} accessible={false} />
        </View>
      ) : null}
      <Text className="text-center text-xl font-semibold font-pinvi-semibold text-ink">
        {title}
      </Text>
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
      <LoadingIndicator />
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
  const { onAccent } = usePalette();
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
        className={`h-6 w-6 items-center justify-center rounded-sm border ${checked ? 'border-pv-accent bg-pv-accent' : 'border-muted bg-canvas'}`}
      >
        {checked ? <Check size={18} strokeWidth={3} color={onAccent} /> : null}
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
  const { onSelected } = usePalette();
  if (Platform.OS === 'android' && options.length >= 5 && options.some((o) => o.value === value)) {
    return <Choice label={label} value={value} options={options} onChange={onChange} />;
  }
  const web = Platform.OS === 'web';
  return (
    <View className="gap-0.5">
      {label ? (
        <Text className="text-sm font-medium font-pinvi-medium text-ink">{label}</Text>
      ) : null}
      <View
        accessibilityRole={web ? 'none' : 'radiogroup'}
        accessibilityLabel={label}
        className="flex-row flex-wrap gap-x-2"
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
              onPress={() => {
                if (!active) onChange(opt.value);
              }}
              className="max-w-full justify-center active:opacity-75"
            >
              <View
                className={`min-h-8 max-w-full flex-row items-center justify-center gap-2 rounded-sm border px-3 py-1 ${active ? 'border-pv-selected bg-pv-selected' : 'border-border-strong bg-canvas'}`}
              >
                {active && <Check size={18} color={onSelected} accessible={false} />}
                <Text
                  className={`shrink text-sm font-pinvi-semibold ${active ? 'text-pv-on-selected' : 'text-ink'}`}
                >
                  {opt.label}
                </Text>
              </View>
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

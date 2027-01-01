import { Pressable, Text, View } from 'react-native';
import { useHeading } from '../lib/heading';
import { usePalette } from '../lib/theme';
import { HeadingIcon } from './HeadingIcon';
import { mapControl, mapControlClass } from './mapControl';

/** 보는 방향이 보이지 않거나 믿기 어려운 까닭. */
export function useHeadingNotice(active: boolean) {
  const silent = useHeading((state) => state.silent);
  const low = useHeading((state) => state.low);
  if (!active) return null;
  if (silent)
    return '방향을 아직 읽지 못했습니다. 휴대폰을 조금 돌려도 그대로면 방향 센서가 없는 기기입니다.';
  return low ? '방향이 정확하지 않습니다. 휴대폰을 8자로 움직여 주세요.' : null;
}

export function HeadingButton({
  active,
  disabled = false,
  onToggle,
}: {
  active: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  const { ink, onSelected } = usePalette();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel="보는 방향"
      accessibilityState={{ checked: active, disabled }}
      aria-checked={active}
      disabled={disabled}
      onPress={onToggle}
      style={mapControl}
      className={
        active
          ? 'items-center justify-center rounded-full bg-pv-selected active:opacity-80'
          : mapControlClass
      }
    >
      <HeadingIcon active={active} color={active ? onSelected : ink} />
    </Pressable>
  );
}

/** 지도 위의 보는 방향 단추와 그 옆의 짧은 안내. */
export function HeadingControl({
  quiet = false,
  ...props
}: {
  active: boolean;
  disabled?: boolean;
  /** 안내를 다른 자리에 적는 화면에서는 여기에 적지 않는다. */
  quiet?: boolean;
  onToggle: () => void;
}) {
  const notice = useHeadingNotice(props.active && !quiet);
  return (
    <View pointerEvents="box-none" className="flex-row items-center gap-2">
      <View className="rounded-full shadow-md">
        <HeadingButton {...props} />
      </View>
      {notice ? <HeadingNotice text={notice} /> : null}
    </View>
  );
}

export function HeadingNotice({ text }: { text: string }) {
  return (
    <View
      accessibilityLiveRegion="polite"
      className="shrink rounded-pv-option bg-pv-raised px-3 py-2"
    >
      <Text className="text-sm font-pinvi-medium text-ink">{text}</Text>
    </View>
  );
}

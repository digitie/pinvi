import { mapControlClass, mapTonal, mapControl, mapIconSize } from './mapControl';
import { mapStyleOptions } from '@pinvi/domain';
import { Check, ChevronDown, Layers } from 'lucide-react-native';
import { useRef, useState, type ComponentRef } from 'react';
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMapStyle } from '../lib/useMapStyle';
import { usePalette } from '../lib/theme';
import { useOpened } from '../lib/opened';

function StyleOptions({ onSelect }: { onSelect: () => void }) {
  const { choice, setChoice } = useMapStyle();
  const { ink } = usePalette();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="지도 종류">
      {mapStyleOptions.map(({ value, label }) => {
        const selected = choice === value;
        return (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityLabel={label}
            aria-checked={selected}
            onPress={() => {
              setChoice(value);
              onSelect();
            }}
            className={
              'min-h-[48px] flex-row items-center gap-2 rounded-pv-option px-3 active:bg-surface-strong ' +
              (selected ? mapTonal : '')
            }
          >
            <Text className="flex-1 text-sm font-pinvi-medium text-ink">{label}</Text>
            {selected ? <Check color={ink} size={18} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function MapStyleSetting({ onSelect }: { onSelect?: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const { choice } = useMapStyle();
  const { ink } = usePalette();
  const label = mapStyleOptions.find((option) => option.value === choice)?.label;
  return (
    <View className={onSelect ? 'border-b border-hairline py-1' : 'rounded-xl bg-surface-soft'}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="지도 종류"
        accessibilityValue={{ text: label }}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        className="min-h-[48px] flex-row items-center gap-2 px-3 active:bg-surface-strong"
      >
        <Layers color={ink} size={18} />
        <Text className="flex-1 text-sm font-pinvi-semibold text-ink">지도 종류</Text>
        <Text className="shrink text-sm text-muted">{label}</Text>
        <ChevronDown
          size={16}
          color={ink}
          style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}
        />
      </Pressable>
      {expanded ? (
        <View className="p-1">
          <StyleOptions
            onSelect={() => {
              setExpanded(false);
              onSelect?.();
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

export function MapStyleButton() {
  const { ink } = usePalette();
  const button = useRef<ComponentRef<typeof Pressable>>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  useOpened(!!anchor);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const close = () => setAnchor(null);
  const menuWidth = Math.min(204, width - insets.left - insets.right - 24);
  const left = Math.max(
    insets.left + 12,
    Math.min((anchor?.x ?? 0) - menuWidth / 2, width - menuWidth - insets.right - 12),
  );
  const bottom = Math.max(
    insets.bottom + 8,
    Math.min(height - insets.top - 160, height - (anchor?.y ?? height) + 8),
  );
  return (
    <>
      <Pressable
        ref={button}
        accessibilityRole="button"
        accessibilityLabel="지도 종류"
        accessibilityState={{ expanded: !!anchor }}
        onPress={() => button.current?.measureInWindow((x, y, w) => setAnchor({ x: x + w / 2, y }))}
        style={mapControl}
        className={mapControlClass}
      >
        <Layers size={mapIconSize} color={ink} />
      </Pressable>
      {anchor && (
        <Modal transparent visible onRequestClose={close}>
          <View className="flex-1">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="지도 종류 닫기"
              onPress={close}
              className="absolute inset-0"
            />
            <ScrollView
              style={{
                position: 'absolute',
                left,
                bottom,
                width: menuWidth,
                maxHeight: height - bottom - insets.top - 8,
              }}
              className="rounded-xl bg-surface-soft shadow-md"
              contentContainerStyle={{ padding: 6 }}
            >
              <StyleOptions onSelect={close} />
            </ScrollView>
          </View>
        </Modal>
      )}
    </>
  );
}

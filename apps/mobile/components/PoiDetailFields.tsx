import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  MARKER_PALETTE,
  poiIconOptions,
  type MarkerColorKey,
  type PoiDetailForm,
} from '@pinvi/domain';
import { RowGroup } from './DisclosureRow';
import { VisitTimeField } from './VisitTimeField';
import { MarkerIcon } from './MarkerIcon';
import { Button, Field, Muted, Subheading } from './ui';

type Fields = { form: PoiDetailForm; change: (part: Partial<PoiDetailForm>) => void };

export function PoiDetailFields({
  form,
  change,
  currency,
  date,
}: Fields & { currency: string; date?: string | null }) {
  const unit = currency === 'KRW' ? '원' : currency;
  return (
    <>
      <View className="gap-2">
        <Subheading>방문 시간</Subheading>
        <Muted>기기 현지 시각으로 입력하세요. 미정이면 비워 두세요.</Muted>
        <RowGroup>
          <VisitTimeField
            label="도착 예정"
            date={date}
            value={form.arrival}
            onChange={(arrival) => change({ arrival })}
          />
          <VisitTimeField
            label="출발 예정"
            date={form.arrival.slice(0, 10) || date}
            value={form.departure}
            onChange={(departure) => change({ departure })}
          />
        </RowGroup>
      </View>
      <View className="gap-3">
        <Field
          label="메모"
          value={form.note}
          onChangeText={(note) => change({ note })}
          multiline
          numberOfLines={4}
          className="min-h-24"
          placeholder="이 장소에 대한 메모"
        />
        <Field
          label="참고 URL"
          value={form.url}
          onChangeText={(url) => change({ url })}
          autoCapitalize="none"
          keyboardType="url"
          maxLength={2000}
          placeholder="https://"
        />
        <View className="flex-row flex-wrap gap-3">
          <View className="min-w-36 flex-1">
            <Field
              label={'예산 (' + unit + ')'}
              value={form.budget}
              onChangeText={(budget) => change({ budget })}
              keyboardType="decimal-pad"
            />
          </View>
          <View className="min-w-36 flex-1">
            <Field
              label={'실제 비용 (' + unit + ')'}
              value={form.actual}
              onChangeText={(actual) => change({ actual })}
              keyboardType="decimal-pad"
            />
          </View>
        </View>
      </View>
      <MarkerFields form={form} change={change} />
    </>
  );
}

const colors = Object.keys(MARKER_PALETTE) as MarkerColorKey[];
function MarkerFields({ form, change }: Fields) {
  const [expanded, setExpanded] = useState(false);
  const [icons] = useState(() => poiIconOptions(form.icon));
  const color = MARKER_PALETTE[form.color];
  return (
    <View className="gap-3 rounded-pv-card bg-surface-soft p-4">
      <View className="flex-row items-center gap-3">
        <View
          className="size-11 items-center justify-center rounded-full"
          style={{ backgroundColor: color.hex }}
        >
          <MarkerIcon icon={form.icon} color={color.label_color} size={23} />
        </View>
        <Text className="flex-1 text-body">
          {color.name} · {icons.find((option) => option.icon === form.icon)?.label}
        </Text>
        <Button
          label={expanded ? '마커 접기' : '마커 변경'}
          variant="secondary"
          onPress={() => setExpanded(!expanded)}
        />
      </View>
      {expanded && (
        <>
          <Subheading>마커 색</Subheading>
          <View className="flex-row flex-wrap gap-1">
            {colors.map((key) => (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={MARKER_PALETTE[key].name}
                accessibilityState={{ selected: key === form.color }}
                onPress={() => change({ color: key })}
                className="size-[48px] items-center justify-center"
              >
                <View
                  className="size-8 rounded-full"
                  style={{
                    backgroundColor: MARKER_PALETTE[key].hex,
                    borderWidth: key === form.color ? 3 : 0,
                    borderColor: MARKER_PALETTE[key].label_color,
                  }}
                />
              </Pressable>
            ))}
          </View>
          <Subheading>마커 아이콘</Subheading>
          <View className="flex-row flex-wrap gap-2">
            {icons.map(({ icon, label }) => (
              <Pressable
                key={icon}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: icon === form.icon }}
                onPress={() => change({ icon })}
                className="min-h-[48px] flex-row items-center gap-1 rounded-md border px-2"
                style={{ borderColor: icon === form.icon ? color.hex : 'transparent' }}
              >
                <MarkerIcon icon={icon} color={color.hex} size={18} />
                <Text className="text-sm text-body">{label}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

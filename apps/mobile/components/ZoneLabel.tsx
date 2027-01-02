import { HERITAGE_ZONE_LINES } from '@pinvi/domain';
import { Text, View } from 'react-native';

/** 지도의 구역 이름. 누를 것이 없어 손길을 아래 지도로 보낸다. */
export function ZoneLabel({ zone }: { zone: 'designated' | 'buffer' }) {
  const { title, color } = HERITAGE_ZONE_LINES[zone];
  return (
    <View pointerEvents="none" className="pt-0.5">
      <Text
        className="text-xs font-pinvi-semibold"
        style={{
          color,
          textShadowColor: HERITAGE_ZONE_LINES.casing.color,
          textShadowRadius: 4,
        }}
      >
        {title}
      </Text>
    </View>
  );
}

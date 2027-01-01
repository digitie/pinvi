import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/** 북반구에서 본 달 모양. `angle`은 삭 0°, 상현 90°, 보름 180°, 하현 270°다. */
export function MoonPicture({ angle, name, size }: { angle: number; name: string; size: number }) {
  const r = 46;
  const waxing = angle < 180;
  const edge = (r * Math.abs(Math.cos((angle * Math.PI) / 180))).toFixed(2);
  const crescent = angle < 90 || angle > 270;
  // 밝은 쪽 반원을 내려갔다가, 밝고 어두운 경계를 따라 올라온다.
  const outer = waxing ? 1 : 0;
  const inner = crescent === waxing ? 0 : 1;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={name + ' 모양'}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path
          d={`M4 50a${r} ${r} 0 1 0 92 0a${r} ${r} 0 1 0 -92 0Z`}
          fill="#3a4257"
          stroke="#8a93ab"
          strokeWidth={2}
        />
        <Path
          d={`M50 4A${r} ${r} 0 0 ${outer} 50 96A${edge} ${r} 0 0 ${inner} 50 4Z`}
          fill="#f6efd2"
        />
      </Svg>
    </View>
  );
}

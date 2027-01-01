import Svg, { Circle, Path } from 'react-native-svg';
import { mapIconSize } from './mapControl';

const LINE = { strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** 보는 방향. 지도에 그리는 부채꼴과 같은 모양이고 켜지면 속을 채운다. 웹과 같은 그림이다. */
export function HeadingIcon({ active, color }: { active: boolean; color: string }) {
  return (
    <Svg width={mapIconSize} height={mapIconSize} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 18.5L3.5 7.5A13.9 13.9 0 0 1 20.5 7.5Z"
        {...LINE}
        stroke={color}
        fill={active ? color : 'none'}
      />
      <Circle cx={12} cy={18.5} r={3} {...LINE} stroke={color} fill={active ? color : '#ffffff'} />
    </Svg>
  );
}

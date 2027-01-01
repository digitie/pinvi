import { skyDay, visibleArcs, type SkyPosition } from './sky';
import type { SkyBox, SkySpot } from './skyLabels';

const RAD = Math.PI / 180;

/** 하늘 그림의 방위 글자. 북에서 오른쪽으로 90°마다 하나다. */
export const SKY_SIDES = ['북', '동', '남', '서'] as const;

/** 장소에서 본 그림 위의 자리(px). 동그라미의 가장자리가 지평선이고 가운데로 갈수록 높다. `bearing`은 지도가 돌아간 각도다. */
export function ringSpot(
  { azimuth, altitude }: SkyPosition,
  radius: number,
  bearing: number,
): SkySpot {
  const turn = (azimuth - bearing) * RAD;
  const away = radius * Math.cos(altitude * RAD);
  return [away * Math.sin(turn), -away * Math.cos(turn)];
}

/** 그 점을 가운데 둔 상자 */
export const boxAround = (
  [x, y]: SkySpot,
  { width, height }: { width: number; height: number },
): SkyBox => ({ x: x - width / 2, y: y - height / 2, width, height });

/** 하지와 동지에 해가 지나는 길. 한 해 범위의 두 끝이다. */
export const yearEnds = (year: string, lat: number, lon: number) =>
  [
    { label: '6월 21일', date: year + '-06-21' },
    { label: '12월 22일', date: year + '-12-22' },
  ].map(({ label, date }) => ({
    label,
    arc: visibleArcs(skyDay('sun', date, lat, lon))[0] ?? [],
  }));

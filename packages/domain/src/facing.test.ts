import { describe, expect, it } from 'vitest';
import { compassHeading, matrixHeading } from './facing';
import { turnTo } from './sky';

const RAD = Math.PI / 180;
/** 화면을 `turned`만큼 돌려 들고, 화면 위쪽을 `heading` 쪽으로 둔 채 `pitch`만큼 세운 기기의 회전 행렬 */
function held(heading: number, pitch: number, turned: number) {
  const [h, p, t] = [heading * RAD, pitch * RAD, turned * RAD];
  // 화면의 오른쪽, 위쪽, 앞쪽이 향한 쪽(동, 북, 위)
  const right = [Math.cos(h), -Math.sin(h), 0];
  const top = [Math.sin(h) * Math.cos(p), Math.cos(h) * Math.cos(p), Math.sin(p)];
  const front = [-Math.sin(h) * Math.sin(p), -Math.cos(h) * Math.sin(p), Math.cos(p)];
  // 화면이 돌아간 만큼 되돌려 기기의 축으로 바꾼다.
  return [0, 1, 2].flatMap((i) => [
    right[i]! * Math.cos(t) + top[i]! * Math.sin(t),
    top[i]! * Math.cos(t) - right[i]! * Math.sin(t),
    front[i]!,
  ]);
}

describe('휴대폰이 보는 쪽', () => {
  it('눕히든 세우든 젖히든, 화면을 어느 쪽으로 돌려 들든 같은 방위다', () => {
    for (const turned of [0, 90, 180, 270])
      for (const pitch of [0, 45, 89, 91, 120])
        for (const heading of [0, 75, 116, 200, 359])
          expect(
            Math.abs(turnTo(matrixHeading(held(heading, pitch, turned), turned), heading)),
            `${turned} ${pitch} ${heading}`,
          ).toBeLessThan(1e-6);
  });

  it('수직을 지날 때 뒤집히지 않는다', () => {
    for (let pitch = 80; pitch < 110; pitch += 0.5)
      expect(
        Math.abs(
          turnTo(matrixHeading(held(50, pitch, 0), 0), matrixHeading(held(50, pitch + 0.5, 0), 0)),
        ),
      ).toBeLessThan(0.01);
  });

  it('브라우저 각도로 구한 값과 같다', () => {
    for (const pitch of [0, 45, 89, 91, 120])
      expect(compassHeading(360 - 116, pitch, 0, 0)).toBeCloseTo(
        matrixHeading(held(116, pitch, 0), 0),
      );
    // 북쪽을 보며 눕혀 든 채 왼쪽으로 90° 돌리면 기기 위쪽은 서쪽, 화면 위쪽은 그대로 북쪽이다.
    expect(Math.abs(turnTo(compassHeading(90, 0, 0, 90), 0))).toBeLessThan(1e-6);
    expect(Math.abs(turnTo(compassHeading(270, 0, 0, 270), 0))).toBeLessThan(1e-6);
  });
});

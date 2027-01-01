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

type Row = [number, number, number];
const times = (a: Row[], b: Row[]) =>
  a.map((row) => [0, 1, 2].map((j) => row.reduce((sum, v, k) => sum + v * b[k]![j]!, 0)) as Row);
function rotated(alpha: number, beta: number, gamma: number) {
  const [[sa, ca], [sb, cb], [sg, cg]] = [alpha, beta, gamma].map((angle) => [
    Math.sin(angle * RAD),
    Math.cos(angle * RAD),
  ]) as [[number, number], [number, number], [number, number]];
  const z: Row[] = [
    [ca, -sa, 0],
    [sa, ca, 0],
    [0, 0, 1],
  ];
  const x: Row[] = [
    [1, 0, 0],
    [0, cb, -sb],
    [0, sb, cb],
  ];
  const y: Row[] = [
    [cg, 0, sg],
    [0, 1, 0],
    [-sg, 0, cg],
  ];
  return times(times(z, x), y).flat();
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

  it('45° 넘게 세우면 옆으로 기울이거나 가로로 들어도 같은 방위이고, 화면이 돌아갈 때 튀지 않는다', () => {
    // 회전을 잠그면 가로로 들어도(90°) 화면은 그대로다.
    const rolls = [-90, ...Array.from({ length: 19 }, (_, i) => i * 5 - 45), 90];
    for (const turned of [0, 90, 180, 270])
      for (const pitch of [45, 60, 75, 89, 91, 110, 130])
        for (const roll of rolls)
          expect(
            Math.abs(turnTo(matrixHeading(held(116, pitch, turned + roll), turned), 116)),
            `${turned} ${pitch} ${roll}`,
          ).toBeLessThan(1e-6);
  });

  it('눕힌 채 돌리면 돌린 만큼 돌고, 옆으로 기울인 채 세우는 동안 끊기지 않는다', () => {
    for (const roll of [-90, -45, -20, 0, 20, 45, 90]) {
      // `held`는 기기를 왼쪽으로 돌린다.
      expect(Math.abs(turnTo(matrixHeading(held(116, 0, roll), 0), 116 - roll))).toBeLessThan(1e-6);
      for (let pitch = 0; pitch < 130; pitch += 0.25) {
        const [before, after] = [pitch, pitch + 0.25].map((at) =>
          matrixHeading(held(116, at, roll), 0),
        );
        expect(Math.abs(turnTo(before!, after!)), `${roll} ${pitch}`).toBeLessThan(2);
      }
    }
  });

  it('브라우저 각도로 구한 값과 같다', () => {
    for (const pitch of [0, 45, 89, 91, 120])
      expect(compassHeading(360 - 116, pitch, 0, 0)).toBeCloseTo(
        matrixHeading(held(116, pitch, 0), 0),
      );
    // 옆으로 기울인 자세까지 W3C의 회전 순서(Z-X'-Y'')로 만든 행렬과 견준다.
    for (const alpha of [0, 100, 250])
      for (const beta of [-20, 0, 35, 60, 100])
        for (const gamma of [-40, 0, 25, 70])
          for (const turned of [0, 90, 270])
            expect(
              Math.abs(
                turnTo(
                  compassHeading(alpha, beta, gamma, turned),
                  matrixHeading(rotated(alpha, beta, gamma), turned),
                ),
              ),
            ).toBeLessThan(1e-6);
    // 북쪽을 보며 눕혀 든 채 왼쪽으로 90° 돌리면 기기 위쪽은 서쪽, 화면 위쪽은 그대로 북쪽이다.
    expect(Math.abs(turnTo(compassHeading(90, 0, 0, 90), 0))).toBeLessThan(1e-6);
    expect(Math.abs(turnTo(compassHeading(270, 0, 0, 270), 0))).toBeLessThan(1e-6);
  });
});

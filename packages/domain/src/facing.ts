const RAD = Math.PI / 180;

/** 동쪽과 북쪽 성분 */
type Flat = readonly [east: number, north: number];

/**
 * 화면 위쪽과 뒷면이 향한 쪽을 합해 방위를 구한다. 눕혀 들면 화면 위쪽이, 세워 들면 뒷면(카메라 쪽)이 향한 쪽이 되고
 * 그 사이가 끊기지 않는다. 수평에서 120°까지 젖혀도 뒤집히지 않는다.
 */
function facing(right: Flat, top: Flat, back: Flat, turned: number) {
  const [sin, cos] = [Math.sin(turned * RAD), Math.cos(turned * RAD)];
  const east = right[0] * sin + top[0] * cos + back[0];
  const north = right[1] * sin + top[1] * cos + back[1];
  return (Math.atan2(east, north) / RAD + 360) % 360;
}

/**
 * 브라우저가 주는 각도로 방위를 구한다.
 * 각도는 W3C Device Orientation의 Z-X'-Y'' 순서이고 `turned`는 화면이 돌아간 각도다.
 */
export function compassHeading(alpha: number, beta: number, gamma: number, turned: number) {
  const [a, b, g] = [alpha * RAD, beta * RAD, gamma * RAD];
  return facing(
    [
      Math.cos(a) * Math.cos(g) - Math.sin(a) * Math.sin(b) * Math.sin(g),
      Math.sin(a) * Math.cos(g) + Math.cos(a) * Math.sin(b) * Math.sin(g),
    ],
    [-Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b)],
    [
      -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g),
      -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g),
    ],
    turned,
  );
}

/**
 * Android의 회전 행렬(`SensorManager.getRotationMatrix`, 3×3)로 방위를 구한다.
 * 세로줄이 기기의 오른쪽, 위쪽, 화면 앞쪽이고 가로줄이 동, 북, 위다. `turned`는 `Display.rotation`의 각도다.
 */
export function matrixHeading(matrix: readonly number[], turned: number) {
  const [rightEast = 0, topEast = 0, frontEast = 0, rightNorth = 0, topNorth = 0, frontNorth = 0] =
    matrix;
  return facing([rightEast, rightNorth], [topEast, topNorth], [-frontEast, -frontNorth], turned);
}

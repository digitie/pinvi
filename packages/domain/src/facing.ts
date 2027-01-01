const RAD = Math.PI / 180;

/** 동쪽과 북쪽 성분 */
type Flat = readonly [east: number, north: number];

const FLAT = Math.cos(30 * RAD);
const RAISED = Math.cos(45 * RAD);

/**
 * 화면 위쪽과 뒷면이 향한 쪽을 합해 방위를 구한다. 눕혀 들면 화면 위쪽이, 수평에서 45° 넘게 세우면 뒷면(카메라 쪽)만이
 * 향한 쪽이다. 30°와 45° 사이에서 위쪽을 서서히 빼 끊기지 않는다. 세운 자세에서는 옆으로 기울이거나 화면이 가로로 바뀌어도
 * 값이 같다. `up`은 화면이 하늘을 보는 정도(눕히면 1, 세우면 0)다.
 *
 * 두 쪽이 서로 지우는 자세에서는 방위가 정해지지 않는다. 위쪽을 아래로 35°쯤 숙였을 때와 화면이 바로 아래를 볼 때다.
 */
function facing(right: Flat, top: Flat, back: Flat, up: number, turned: number) {
  const [sin, cos] = [Math.sin(turned * RAD), Math.cos(turned * RAD)];
  const share = Math.max(0, Math.min(1, (up - RAISED) / (FLAT - RAISED)));
  const east = share * (right[0] * sin + top[0] * cos) + back[0];
  const north = share * (right[1] * sin + top[1] * cos) + back[1];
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
    Math.cos(b) * Math.cos(g),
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
  return facing(
    [rightEast, rightNorth],
    [topEast, topNorth],
    [-frontEast, -frontNorth],
    matrix[8] ?? 0,
    turned,
  );
}

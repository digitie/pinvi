const RAD = Math.PI / 180;
/** 내 위치 점 바로 밖에서 시작해 44dp까지 펼친다. */
const INNER = 11;
const OUTER = 44;
const HALF = 28;
const BANDS = 10;
const STEP = 4;

/** 방향이 어느 쪽인지 보이는 부채꼴. 바깥으로 갈수록 옅다. 크기는 지도 배율과 상관없이 화면에서 같다. */
export function headingFan([lon, lat]: [number, number], angle: number, zoom: number) {
  // MapLibre의 정수 배율 한 타일은 512dp다.
  const degrees = 360 / (512 * 2 ** zoom);
  const point = (r: number, turn: number): [number, number] => [
    lon + r * Math.sin(turn * RAD) * degrees,
    lat + r * Math.cos(turn * RAD) * degrees * Math.cos(lat * RAD),
  ];
  const arc = (r: number) =>
    Array.from({ length: (2 * HALF) / STEP + 1 }, (_, i) => point(r, angle - HALF + i * STEP));
  const inner = arc(INNER);
  return {
    type: 'FeatureCollection' as const,
    // 안쪽에서 시작하는 부채꼴을 겹쳐 가운데를 짙게 한다. 나란히 이어 붙이면 사이에 틈이 보인다.
    features: Array.from({ length: BANDS }, (_, i) => {
      const outer = INNER + ((OUTER - INNER) * (i + 1)) / BANDS;
      return {
        type: 'Feature' as const,
        properties: { opacity: i === BANDS - 1 ? 0.35 : 0.1 },
        geometry: {
          type: 'Polygon' as const,
          coordinates: [[...inner, ...arc(outer).reverse(), inner[0]!]],
        },
      };
    }),
  };
}

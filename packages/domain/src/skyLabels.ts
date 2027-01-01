/** 그림 안의 자리(px) */
export type SkySpot = [x: number, y: number];
export type SkyBox = { x: number; y: number; width: number; height: number };

/** 글자가 가리면 안 되는 것. 굵은 선은 그 반너비만큼 띄운다. */
export interface SkyObstacles {
  boxes: SkyBox[];
  lines: { from: SkySpot; to: SkySpot; half: number }[];
  discs: { at: SkySpot; r: number }[];
}

const GAP = 3;
// 남중한 자리부터 양쪽 끝으로 가며 찾는다.
const ALONG = [
  0.5, 0.44, 0.56, 0.38, 0.62, 0.32, 0.68, 0.26, 0.74, 0.2, 0.8, 0.14, 0.86, 0.08, 0.92,
];
// 선에 붙은 자리가 없을 때만 조금 떼어 놓는다.
const EXTRA = [0, 10, 20];

const around = ([x, y]: SkySpot, { width, height }: { width: number; height: number }): SkyBox => ({
  x: x - width / 2,
  y: y - height / 2,
  width,
  height,
});
const overlaps = (a: SkyBox, b: SkyBox, gap = GAP) =>
  a.x < b.x + b.width + gap &&
  b.x < a.x + a.width + gap &&
  a.y < b.y + b.height + gap &&
  b.y < a.y + a.height + gap;

/** 선분이 `gap`만큼 넓힌 상자를 지나는가. */
function crosses(from: SkySpot, to: SkySpot, box: SkyBox, gap: number) {
  let enter = 0;
  let leave = 1;
  for (const [start, end, low, high] of [
    [from[0], to[0], box.x - gap, box.x + box.width + gap],
    [from[1], to[1], box.y - gap, box.y + box.height + gap],
  ] as const) {
    const move = end - start;
    if (move === 0) {
      if (start <= low || start >= high) return false;
      continue;
    }
    const [a, b] = [(low - start) / move, (high - start) / move];
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter < leave;
}

const isCovered = (box: SkyBox, { boxes, lines, discs }: SkyObstacles) =>
  boxes.some((other) => overlaps(box, other)) ||
  lines.some(({ from, to, half }) => crosses(from, to, box, half + GAP)) ||
  discs.some(({ at: [x, y], r }) => {
    const dx = Math.max(box.x - x, 0, x - box.x - box.width);
    const dy = Math.max(box.y - y, 0, y - box.y - box.height);
    return Math.hypot(dx, dy) < r + GAP;
  });

/**
 * 한 해 범위의 선마다 날짜 글자를 둘 가운데 점을 고른다. 제 선에 붙여 두되 해, 방향선, 시각과 방위 글자를 비킨다.
 * 비어 있는 자리가 없으면 null이고, 가리느니 적지 않는다.
 */
export function placeCurveLabels(
  curves: readonly (readonly SkySpot[])[],
  size: { width: number; height: number },
  area: SkyBox,
  obstacles: SkyObstacles,
): (SkySpot | null)[] {
  const first = placeInOrder(curves, size, area, obstacles);
  if (first.every(Boolean)) return first;
  // 앞의 글자가 뒤 글자의 자리를 막았을 수 있다.
  const second = placeInOrder([...curves].reverse(), size, area, obstacles).reverse();
  return second.filter(Boolean).length > first.filter(Boolean).length ? second : first;
}

function placeInOrder(
  curves: readonly (readonly SkySpot[])[],
  size: { width: number; height: number },
  area: SkyBox,
  obstacles: SkyObstacles,
): (SkySpot | null)[] {
  const taken: SkyBox[] = [];
  return curves.map((curve, own) => {
    const others = curves.filter((_, i) => i !== own).flat();
    for (const [extra, along] of EXTRA.flatMap((gap) => ALONG.map((at) => [gap, at] as const))) {
      const i = Math.round(along * (curve.length - 1));
      const [before, here, after] = [curve[i - 1], curve[i], curve[i + 1]];
      if (!before || !here || !after) continue;
      const [dx, dy] = [after[0] - before[0], after[1] - before[1]];
      const length = Math.hypot(dx, dy) || 1;
      const [nx, ny] = [-dy / length, dx / length];
      const away = (Math.abs(nx) * size.width + Math.abs(ny) * size.height) / 2 + GAP + extra;
      for (const side of [1, -1]) {
        const spot: SkySpot = [here[0] + nx * away * side, here[1] + ny * away * side];
        const box = around(spot, size);
        const inside =
          box.x >= area.x &&
          box.y >= area.y &&
          box.x + box.width <= area.x + area.width &&
          box.y + box.height <= area.y + area.height;
        if (!inside || taken.some((other) => overlaps(box, other)) || isCovered(box, obstacles))
          continue;
        // 다른 날짜의 선에 걸치면 어느 선의 글자인지 헷갈린다.
        if (others.some(([x, y]) => overlaps(box, { x, y, width: 0, height: 0 }, 0))) continue;
        taken.push(box);
        return spot;
      }
    }
    return null;
  });
}

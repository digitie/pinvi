/**
 * 이어진 단추 묶음의 모서리. 바깥쪽만 둥글고 고른 단추는 모두 둥글다.
 * 바깥은 높이(48·56)의 절반을 적는다. 아주 큰 값을 쓰면 안쪽의 작은 모서리까지 함께 줄어 각져 보인다.
 */
export function connectedShape(selected: boolean, index: number, last: number, tall = false) {
  if (selected || last === 0) return 'rounded-full';
  const left = index > 0 ? 'rounded-l-sm' : tall ? 'rounded-l-pv-panel' : 'rounded-l-pv-group';
  const right = index < last ? 'rounded-r-sm' : tall ? 'rounded-r-pv-panel' : 'rounded-r-pv-group';
  return left + ' ' + right;
}

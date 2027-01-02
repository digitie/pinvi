// WebBrowser owns the OAuth exchange. Do not navigate over the active login
// screen or put a single-use code into router state. A cold start has no
// pending browser session, so restart login through the normal auth guard.
//
// 아이콘이나 최근 앱에서 열면 보던 화면으로 돌아간다(`lib/lastSeen.ts`).
import { resumePath, takeLink } from '../lib/lastSeen';

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (/^pinvi:\/{2,3}oauth\/?(?:[?#]|$)/i.test(path)) {
    return initial ? (resumePath(path) ?? '/login') : '';
  }
  // 차 연결도 열어 둔 브라우저가 받는다. 그 사이 앱이 꺼졌으면 내 차 화면이 이어서 마친다. 값은 연결을 시작한
  // 계정으로만 한 번 쓸 수 있다.
  const car = /^pinvi:\/{2,3}car\/?(?=[?#]|$)/i.exec(path);
  if (car) return initial ? (resumePath(path) ?? '/settings/car' + path.slice(car[0].length)) : '';
  if (!initial) {
    takeLink(path);
    return path;
  }
  return resumePath(path) ?? path;
}

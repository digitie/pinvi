import { readWebSurface } from '@/lib/server/web-surface';

/** 여는 화면의 설정이 잘못되면 서버를 띄우지 않는다. */
export function register() {
  readWebSurface();
}

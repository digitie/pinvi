import { readWebSurface } from './web-surface';

/** Next는 `register`가 던져도 프로세스를 끝내지 않고 요청마다 500을 준다. 직접 끝낸다. */
export function requireWebSurface(): void {
  try {
    readWebSurface();
  } catch (error) {
    console.error(error instanceof Error ? error.message : '웹 화면 설정을 읽지 못했습니다.');
    process.exit(1);
  }
}

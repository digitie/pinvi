/** 여는 화면의 설정이 잘못되면 서버를 띄우지 않는다. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { requireWebSurface } = await import('@/lib/server/require-web-surface');
    requireWebSurface();
  }
}

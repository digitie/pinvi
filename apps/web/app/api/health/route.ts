import { readWebSurface } from '@/lib/server/web-surface';

export const dynamic = 'force-dynamic';

/** 웹 서버의 상태 점검. 로그인, 계정 저장소, API에는 닿지 않는다. */
export function GET() {
  return Response.json(
    { status: 'ok', surface: readWebSurface().surface },
    { headers: { 'cache-control': 'no-store' } },
  );
}

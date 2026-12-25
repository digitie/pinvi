import { NextResponse, type NextRequest } from 'next/server';
import { adminPageGate } from '@/lib/server/admin-auth';
import { readWebSurface, routeForSurface } from '@/lib/server/web-surface';

const missing = () =>
  new NextResponse('페이지를 찾을 수 없습니다.', {
    status: 404,
    headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' },
  });

function moved(origin: string, pathname: string, search = '') {
  // `new URL(pathname, origin)`은 `//`로 시작하는 경로를 다른 주소로 읽는다.
  const target = new URL(origin);
  target.pathname = pathname;
  target.search = search;
  return new NextResponse(null, {
    status: 307,
    headers: { 'cache-control': 'no-store', location: target.href },
  });
}

/** 이 서버가 여는 화면인지 보고, 관리 화면과 관리 API는 로그인도 확인한다. */
export async function proxy(request: NextRequest) {
  const { surface, adminOrigin } = readWebSurface();
  const { pathname, search } = request.nextUrl;
  const page = request.method === 'GET' || request.method === 'HEAD';
  switch (routeForSurface(surface, pathname)) {
    case 'gate':
      return (await adminPageGate(request)) ?? NextResponse.next();
    case 'admin-home':
      // Next는 전체 주소만 받고, 같은 주소의 이동은 상대 경로로 바꿔 보낸다.
      return page
        ? NextResponse.redirect(new URL('/admin', request.url), {
            status: 307,
            headers: { 'cache-control': 'no-store' },
          })
        : missing();
    case 'moved':
      return page && adminOrigin ? moved(adminOrigin, pathname, search) : missing();
    case 'missing':
      return missing();
    case 'open':
      return NextResponse.next();
  }
}

// 정적 파일은 거치지 않는다. `public`에 폴더나 파일을 더하면 여기에도 적는다(`tests/webSurface.test.ts`).
export const config = {
  matcher: [
    '/((?!_next/|discovery/|fuel-brands/|icons/|landing/|maplibre/|apple-touch-icon\\.png$|favicon\\.ico$|favicon\\.svg$|site\\.webmanifest$).*)',
  ],
};

import { NextResponse, type NextRequest } from 'next/server';
import { adminPageGate } from '@/lib/server/admin-auth';

/** 관리 화면과 관리 API의 진입 검사. 일반 사용자 화면은 거치지 않는다. */
export async function proxy(request: NextRequest) {
  return (await adminPageGate(request)) ?? NextResponse.next();
}

// 로그인과 로그아웃은 스스로 출처를 확인한다. 로그아웃은 세션이 끝난 뒤에도 된다.
export const config = {
  matcher: [
    '/admin/:path*',
    '/api/admin-proxy/:path*',
    '/api/auth/accounts',
    '/api/auth/password',
    '/api/auth/session',
  ],
};

import { vi } from 'vitest';

type Calls = { me: () => unknown; logout?: () => unknown };

/** 관리 화면의 세션 읽기와 로그아웃 응답만 바꾼다. 나머지 요청은 원래 fetch로 넘긴다. */
export function stubAdminSession({ me, logout }: Calls) {
  const rest = globalThis.fetch;
  const failed = (error: unknown) =>
    new Response(null, { status: (error as { status?: number }).status ?? 503 });
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(input), 'http://localhost');
    try {
      if (pathname === '/api/auth/session') {
        const body = (await me()) as object;
        return Response.json({ user_id: 'a', username: 'admin', ...body });
      }
      if (pathname === '/api/auth/logout' && logout) {
        await logout();
        return Response.json({ ok: true });
      }
    } catch (error) {
      return failed(error);
    }
    return rest(input, init);
  });
}

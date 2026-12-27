import { describe, it, expect, vi } from 'vitest';
import { ApiClient, tripApi } from '@pinvi/api-client';

function service() {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const list = init?.method === 'GET' && url.endsWith('/join-invites');
    const data = list ? { invites: [], requests: [] } : url.includes('?') ? [] : null;
    return data ? Response.json({ data }) : new Response(null, { status: 204 });
  });
  const api = tripApi(
    new ApiClient({ baseUrl: 'https://api.example.com', fetcher: fetcher as typeof fetch }),
  );
  return { api, fetcher };
}
describe('동행 초대 클라이언트', () => {
  it('단체 주소에 이메일을 묶거나 공동 소유자 권한을 부여할 수 없다', () => {
    const { api, fetcher } = service();
    const group = { mode: 'group', role: 'viewer', max_uses: 5, expires_in_days: 7 } as const;
    expect(() => api.createJoinInvite('t', { ...group, email: 'member@example.com' })).toThrow();
    expect(() => api.createJoinInvite('t', { ...group, max_uses: 1 })).toThrow();
    expect(() => api.createJoinInvite('t', { ...group, role: 'co_owner' as never })).toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('관리 요청은 결정, 역할, 탈퇴 대상을 따로 전달한다', async () => {
    const { api, fetcher } = service();
    await api.listJoinInvites('t');
    await api.decideJoinRequest('t', 'r', 'approve');
    await api.updateMemberRole('t', 'm', 'viewer');
    await api.leaveTrip('t');
    expect(
      fetcher.mock.calls.map(([url, init]) => [init?.method, new URL(url).pathname, init?.body]),
    ).toEqual([
      ['GET', '/trips/t/join-invites', undefined],
      ['POST', '/trips/t/join-requests/r', JSON.stringify({ decision: 'approve' })],
      ['PATCH', '/trips/t/members/m', JSON.stringify({ role: 'viewer' })],
      ['DELETE', '/trips/t/members/me', undefined],
    ]);
  });
  it('동행 목록은 별도 범위로 요청하고 휴지통은 소유 여행으로 한정한다', async () => {
    const { api, fetcher } = service();
    await api.listPage({ scope: 'joined' });
    await api.listPage({ scope: 'all', trashed: true });
    expect(fetcher.mock.calls.map(([url]) => new URL(url).search)).toEqual([
      '?scope=joined',
      '?trashed=true',
    ]);
  });
});

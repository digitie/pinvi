import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADMIN_ROLES_ISSUE_PATH,
  reportAdminRolesIssue,
  resetAdminRolesIssueReportsForTest,
} from '@/lib/admin-roles-issue-report';
import { API_BASE_URL } from '@/lib/api';

const ENDPOINT = API_BASE_URL.replace(/\/+$/, '') + ADMIN_ROLES_ISSUE_PATH;

async function blobText(blob: unknown): Promise<string> {
  return (blob as Blob).text();
}

describe('reportAdminRolesIssue', () => {
  const sendBeacon = vi.fn<(url: string, data?: BodyInit | null) => boolean>();
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    resetAdminRolesIssueReportsForTest();
    sendBeacon.mockReset().mockReturnValue(true);
    fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: sendBeacon });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('오류 종류만 text/plain beacon으로 API에 보낸다', async () => {
    reportAdminRolesIssue({ status: 'malformed', issues: ['unknown-role'], dropped: 2 });
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    const [url, body] = sendBeacon.mock.calls[0] ?? [];
    expect(url).toBe(ENDPOINT);
    expect((body as Blob).type).toBe('text/plain;charset=utf-8');
    // 상태·버린 개수·역할 값은 싣지 않는다.
    expect(JSON.parse(await blobText(body))).toEqual({ issues: ['unknown-role'] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('같은 문서에서 같은 묶음은 한 번만 보낸다(순서·중복 무관)', () => {
    reportAdminRolesIssue({ status: 'malformed', issues: ['too-many', 'unknown-role'], dropped: 0 });
    reportAdminRolesIssue({
      status: 'malformed',
      issues: ['unknown-role', 'too-many', 'unknown-role'],
      dropped: 0,
    });
    reportAdminRolesIssue({ status: 'malformed', issues: ['missing'], dropped: 0 });
    expect(sendBeacon).toHaveBeenCalledTimes(2);
  });

  it('빈 목록은 보내지 않는다', () => {
    reportAdminRolesIssue({ status: 'partial', issues: [], dropped: 0 });
    expect(sendBeacon).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('beacon이 거절되거나 예외면 cookie를 싣는 keepalive fetch로 보낸다', () => {
    sendBeacon.mockReturnValueOnce(false);
    reportAdminRolesIssue({ status: 'malformed', issues: ['not-array'], dropped: 0 });
    sendBeacon.mockImplementationOnce(() => {
      throw new TypeError('blocked');
    });
    reportAdminRolesIssue({ status: 'malformed', issues: ['invalid-entry'], dropped: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(ENDPOINT);
    expect(init).toMatchObject({
      method: 'POST',
      body: JSON.stringify({ issues: ['not-array'] }),
      keepalive: true,
      credentials: 'include',
      headers: { 'content-type': 'text/plain;charset=UTF-8' },
    });
  });

  it('보내기 실패는 던지지 않는다', () => {
    sendBeacon.mockReturnValue(false);
    fetchMock.mockRejectedValue(new TypeError('offline'));
    expect(() =>
      reportAdminRolesIssue({ status: 'malformed', issues: ['missing'], dropped: 0 }),
    ).not.toThrow();
  });
});

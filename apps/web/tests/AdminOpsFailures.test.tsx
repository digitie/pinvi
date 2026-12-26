import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { stubAdminSession } from './fixtures/adminSession';
import OverviewPage from '../app/(admin)/admin/ops/page';
import SchedulesPage from '../app/(admin)/admin/ops/schedules/page';
import AdminLayout from '../app/(admin)/admin/layout';
import FailuresPage from '../app/(admin)/admin/ops/failures/page';
import FailurePage from '../app/(admin)/admin/ops/failures/[signature]/page';

const route = vi.hoisted(() => ({
  pathname: '/admin/ops/failures',
  signature: 'v1%3Aabc',
  me: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => route.pathname,
  useParams: () => ({ signature: route.signature }),
  useRouter: () => ({ replace: vi.fn() }),
  redirect: vi.fn(),
}));

const signature = 'v1:abc';
const target = { kind: 'signature', id: signature };
const operator = { user_id: 'alice', roles: ['operator'], username: 'alice' };
const ack = { action: 'failure.ack', tier: 0 };
const mute = { action: 'failure.mute', tier: 2 };
const unmute = { action: 'failure.unmute', tier: 0 };
const now = '2026-12-14T09:00:00Z';
const item = {
  signature,
  state: 'open',
  job_keys: ['load'],
  reason: 'STEP_FAILURE',
  first_seen_at: now,
  last_seen_at: now,
  count_24h: 1,
  count_total: 1,
  sample_message: '실패 표본',
  step_key: null,
  error_class: null,
  sqlstate: null,
  upstream: null,
  ack: null,
  mute_until: null,
  delivery: null,
  last_run_id: 'run-123',
  allowed_actions: [ack, mute],
};
const grants = {
  capabilities: ['failures', 'live'],
  actions: [ack.action, mute.action, unmute.action],
  topics: [] as string[],
};
const fetcher = vi.fn<typeof fetch>();
const snapshots = vi.fn();
const command = vi.fn();

function response(data: unknown, cursor = '10', ledger = 'L1') {
  return Response.json({
    data,
    meta: {
      request_id: 'req-' + fetcher.mock.calls.length,
      duration_ms: 1,
      generated_at: now,
      ledger_id: ledger,
      live_cursor: cursor,
      sources: [{ name: 'postgres', status: 'ok', checked_at: now }],
    },
  });
}

class Socket {
  static sockets: Socket[] = [];
  onclose?: (event: { code: number }) => void;
  onmessage?: (event: { data: string }) => void;
  send = vi.fn();
  close = vi.fn();
  constructor() {
    Socket.sockets.push(this);
  }
  receive(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) });
  }
}

beforeEach(() => {
  route.pathname = '/admin/ops/failures';
  route.signature = 'v1%3Aabc';
  route.me.mockReset().mockResolvedValue(operator);
  Socket.sockets = [];
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('fetch', fetcher);
  stubAdminSession(route);
  snapshots
    .mockReset()
    .mockImplementation((detail: boolean) => response(detail ? item : { items: [item] }));
  command.mockReset().mockImplementation(() => response({ result: 'accepted' }));
  fetcher.mockReset().mockImplementation(async (url, init) => {
    const { pathname, search } = new URL(
      String(url).replace('/api/admin-proxy', ''),
      'http://localhost',
    );
    switch (pathname) {
      case '/admin/ops/capabilities':
        return response(grants);
      case '/admin/ops/overview':
        return response({
          provided: ['open_signatures'],
          open_signatures: { count: 1, items: [item] },
        });
      case '/admin/ops/dagster/schedules':
        return response({ items: [] });
      case '/admin/ops/failures':
        if (search !== '?page_size=50') throw Error(search);
        return snapshots(false);
      case '/admin/ops/failures/v1%3Aabc':
        return snapshots(true);
      case '/admin/ops/live/events':
        return response({
          ledger_id: 'L1',
          events: [],
          resets: [],
          delivered_through: {},
        });
      case '/admin/ops/live/ticket':
        return response({ ticket: 'kt1.fake' });
      case '/admin/ops/actions':
        return command(
          JSON.parse(String(init?.body)),
          new Headers(init?.headers).get('Idempotency-Key'),
        );
      default:
        throw Error(pathname);
    }
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function open(detail = false) {
  if (detail) route.pathname += '/' + route.signature;
  return render(<AdminLayout>{detail ? <FailurePage /> : <FailuresPage />}</AdminLayout>);
}

test('실패 목록은 50건씩 이동하고 취소 필터를 바꾸면 첫 쪽을 조회한다', async () => {
  const previous = fetcher.getMockImplementation()!;
  const searches: string[] = [];
  fetcher.mockImplementation(async (url, init) => {
    const { pathname, search } = new URL(
      String(url).replace('/api/admin-proxy', ''),
      'http://localhost',
    );
    if (pathname !== '/admin/ops/failures') return previous(url, init);
    searches.push(search);
    const body = await response({ items: [item] }).json();
    body.meta.page = { page_size: 50, next_cursor: 'a+b' };
    return Response.json(body);
  });
  open();
  fireEvent.click(await screen.findByRole('button', { name: '다음' }));
  await waitFor(() => expect(searches.at(-1)).toBe('?page_size=50&cursor=a%2Bb'));
  fireEvent.click(await screen.findByLabelText('사람이 한 취소 포함'));
  await waitFor(() => expect(searches.at(-1)).toBe('?page_size=50&include_canceled=true'));
  expect(await screen.findByRole('button', { name: '처음' })).toBeDisabled();
});

test('목록에서 서명 상세로 연결하고 메모와 함께 확인한 뒤 새로 조회한다', async () => {
  open();
  expect(await screen.findByRole('link', { name: signature })).toHaveAttribute(
    'href',
    '/admin/ops/failures/v1%3Aabc',
  );
  fireEvent.change(screen.getByLabelText('확인 메모(선택)'), {
    target: { value: '  원인 조사  ' },
  });
  fireEvent.click(screen.getByRole('button', { name: '확인 처리' }));
  await waitFor(() =>
    expect(command).toHaveBeenCalledWith(
      { action: ack.action, target, params: { memo: '원인 조사' } },
      expect.any(String),
    ),
  );
  await waitFor(() => expect(snapshots).toHaveBeenCalledTimes(2));
});

test('상세에서 음소거 사유와 시간을 전송하고 변경 없음도 갱신해 해제한다', async () => {
  snapshots
    .mockImplementationOnce(() => response(item))
    .mockImplementation(() =>
      response({
        ...item,
        state: 'muted',
        allowed_actions: [unmute],
      }),
    );
  command.mockImplementationOnce(() => response({ result: 'unchanged' }));
  open(true);
  fireEvent.change(await screen.findByLabelText('음소거 시간'), { target: { value: '168' } });
  fireEvent.click(screen.getByRole('button', { name: '음소거' }));
  const dialog = within(await screen.findByRole('alertdialog'));
  const submit = dialog.getByRole('button', { name: '음소거' });
  expect(submit).toBeDisabled();
  fireEvent.change(dialog.getByLabelText(/사유/), { target: { value: '  점검 작업 중  ' } });
  fireEvent.click(submit);
  fireEvent.click(await screen.findByRole('button', { name: '음소거 해제' }));
  await waitFor(() => expect(command).toHaveBeenCalledTimes(2));
  expect(command.mock.calls[0]?.[0]).toEqual({
    target,
    action: mute.action,
    params: { hours: 168 },
    reason: '점검 작업 중',
  });
  expect(command.mock.calls[1]?.[0]).toEqual({ target, action: unmute.action });
  expect(command.mock.calls[1]?.[1]).not.toBe(command.mock.calls[0]?.[1]);
});

test.each([false, true])('서버 허용·비활성·권한 제외 동작을 구분한다 (상세 %s)', async (detail) => {
  fetcher.mockImplementationOnce(async () =>
    response({ ...grants, actions: [ack.action, 'run.cancel'] }),
  );
  const restricted = {
    ...item,
    allowed_actions: [
      { ...ack, disabled_reason: 'ALREADY_ACKED' },
      mute,
      { action: 'run.cancel', tier: 1 },
    ],
  };
  snapshots.mockImplementation(() => response(detail ? restricted : { items: [restricted] }));
  open(detail);
  expect(await screen.findByRole('button', { name: '확인 처리' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: '음소거' })).toBeNull();
  expect(screen.queryByRole('button', { name: '실행 취소' })).toBeNull();
  expect(command).not.toHaveBeenCalled();
});

test('다른 서명의 응답은 표시하지 않는다', async () => {
  snapshots.mockImplementation(() => response({ ...item, signature: 'v1:other' }));
  open(true);
  await screen.findByText(/실패 알림 상세를 불러오지 못했습니다/);
  expect(screen.queryByText('실패 표본')).toBeNull();
  expect(screen.queryByRole('button', { name: '확인 처리' })).toBeNull();
});

test('명령 직전 세션이 바뀌면 다른 사용자의 요청을 보내지 않는다', async () => {
  open(true);
  const button = await screen.findByRole('button', { name: '확인 처리' });
  route.me.mockResolvedValue({ ...operator, user_id: 'bob' });
  fireEvent.click(button);
  await screen.findByText(/세션 또는 권한을 확인할 수 없습니다/);
  expect(screen.queryByText('실패 표본')).toBeNull();
  expect(command).not.toHaveBeenCalled();
});

test('다른 탭 로그아웃 후 도착한 세션 확인은 전송하지 않고 초안을 지운다', async () => {
  open();
  const input = await screen.findByLabelText('확인 메모(선택)');
  fireEvent.change(input, { target: { value: '이전 초안' } });
  let done!: (user: typeof operator) => void;
  route.me.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        done = resolve;
      }),
  );
  fireEvent.click(screen.getByRole('button', { name: '확인 처리' }));
  await waitFor(() => expect(done).toBeDefined());
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'pinvi.admin.logout' }));
  });
  await screen.findByText(/세션 또는 권한을 확인할 수 없습니다/);
  await act(async () => done(operator));
  expect(screen.queryByDisplayValue('이전 초안')).toBeNull();
  expect(command).not.toHaveBeenCalled();
});

const hello = {
  type: 'hello',
  ledger_id: 'L1',
  hb_interval_ms: 15000,
  topics_allowed: ['failure.signature'],
};

test('원장 교체 후 조회 실패를 재시도하고 새 위치만 구독한다. 거절되면 내용을 비운다', async () => {
  fetcher.mockImplementationOnce(async () =>
    response({ ...grants, topics: ['failure.signature'] }),
  );
  snapshots
    .mockImplementationOnce(() => response(item))
    .mockRejectedValueOnce(Error('offline'))
    .mockImplementation(() => response({ ...item, sample_message: '새 표본' }, '31', 'L2'));
  open(true);
  await waitFor(() => expect(Socket.sockets).toHaveLength(1));
  const socket = Socket.sockets[0]!;
  act(() => socket.receive({ ...hello, ledger_id: 'L2' }));
  fireEvent.click(await screen.findByRole('button', { name: '다시 불러오기' }));
  await screen.findByText('새 표본');
  expect(socket.send).toHaveBeenCalledOnce();
  const frame = JSON.parse(socket.send.mock.calls[0]![0]);
  expect(frame).toMatchObject({
    type: 'subscribe',
    subs: [{ topic: 'failure.signature', since: '31' }],
  });
  act(() => socket.receive({ type: 'error', id: frame.id, code: 'SCOPE_DENIED' }));
  await screen.findByText(/세션 또는 권한을 확인할 수 없습니다/);
  expect(screen.queryByText('새 표본')).toBeNull();
  expect(socket.close).toHaveBeenCalled();
});

test('웹소켓 연결 실패가 누적되면 실패함의 원장 위치로 폴링한다', async () => {
  fetcher.mockImplementationOnce(async () =>
    response({ ...grants, topics: ['failure.signature'] }),
  );
  open();
  await waitFor(() => expect(Socket.sockets).toHaveLength(1));
  vi.useFakeTimers();
  for (let n = 0; n < 3; n++) {
    await act(async () => {
      Socket.sockets[n]!.onclose?.({ code: 1006 });
      await vi.advanceTimersByTimeAsync(2100);
    });
  }
  const poll = fetcher.mock.calls.find(([url]) => String(url).includes('/live/events?'));
  const subs = new URL(String(poll?.[0]), 'http://localhost').searchParams.get('subs')!;
  expect(JSON.parse(Buffer.from(subs, 'base64url').toString())).toMatchObject([
    { topic: 'failure.signature', since: '10' },
  ]);
  expect(document.querySelector('[data-slot="ops-live-badge"]')).toHaveAttribute(
    'data-state',
    'polling',
  );
});

test('브라우저 기록으로 복귀하면 초안과 확인창을 버리고 권한 축소를 확인한다', async () => {
  open(true);
  fireEvent.change(await screen.findByLabelText('확인 메모(선택)'), {
    target: { value: '이전 초안' },
  });
  fireEvent.click(screen.getByRole('button', { name: '음소거' }));
  await screen.findByRole('alertdialog');
  act(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
  });
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(screen.queryByDisplayValue('이전 초안')).toBeNull();
  route.me.mockResolvedValue({ ...operator, roles: ['cpo'] });
  act(() => {
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await screen.findByText(/운영 콘솔 조회 권한이 없습니다/);
  expect(snapshots).toHaveBeenCalledOnce();
  expect(command).not.toHaveBeenCalled();
});

test.each([
  [403, 'FORBIDDEN'],
  [404, 'RESOURCE_NOT_FOUND'],
] as const)('명령 뒤 재조회에서 %i 거부 시 이전 응답을 폐기한다', async (status, code) => {
  snapshots
    .mockImplementationOnce(() => response(item))
    .mockImplementationOnce(() =>
      Response.json({ error: { code, message: 'denied' } }, { status }),
    );
  open(true);
  fireEvent.click(await screen.findByRole('button', { name: '확인 처리' }));
  await screen.findByText(/세션 또는 권한을 확인할 수 없습니다/);
  expect(screen.queryByText('실패 표본')).toBeNull();
  expect(screen.queryByRole('button', { name: '확인 처리' })).toBeNull();
});

test('확인 직전에 서버 허용 목록에서 빠진 동작은 전송하지 않는다', async () => {
  open();
  const button = await screen.findByRole('button', { name: '확인 처리' });
  fetcher.mockImplementationOnce(async () => response({ ...grants, actions: [] }));
  fireEvent.click(button);
  await waitFor(() => expect(snapshots).toHaveBeenCalledTimes(2));
  await screen.findByText('실패 표본');
  expect(screen.queryByRole('button', { name: '확인 처리' })).toBeNull();
  expect(command).not.toHaveBeenCalled();
});

test.each([
  ['/admin/ops', OverviewPage, 'dagster.run'],
  ['/admin/ops/schedules', SchedulesPage, 'dagster.sensor'],
] as const)('%s에서 허용된 실시간 토픽만 구독한다', async (path, Page, topic) => {
  route.pathname = path;
  fetcher.mockImplementationOnce(async () =>
    response({
      ...grants,
      capabilities: ['overview', 'dagster', 'live', 'failures'],
      topics: [topic, 'log.tail'],
    }),
  );
  render(
    <AdminLayout>
      <Page />
    </AdminLayout>,
  );
  await waitFor(() => expect(Socket.sockets).toHaveLength(1));
  const socket = Socket.sockets[0]!;
  act(() => socket.receive({ ...hello, topics_allowed: [topic] }));
  const { subs } = JSON.parse(socket.send.mock.calls[0]![0]);
  expect(subs).toMatchObject([{ topic, since: '10' }]);
  if (path === '/admin/ops') {
    expect(screen.getByRole('link', { name: 'load' })).toHaveAttribute(
      'href',
      '/admin/ops/failures/v1%3Aabc',
    );
  }
});

test.each([
  [false, '실패 알림을 불러오지 못했습니다.'],
  [true, '실패 알림 상세를 불러오지 못했습니다.'],
])('조회가 실패하면 요청 번호를 함께 보인다 (상세 %s)', async (detail, message) => {
  snapshots.mockImplementation(() =>
    Response.json(
      { error: { code: 'INTERNAL_ERROR', message: '서버 문장', request_id: 'req-failed' } },
      { status: 500 },
    ),
  );
  open(detail);
  expect((await screen.findAllByText(new RegExp(message)))[0]).toBeInTheDocument();
  expect(screen.getAllByText(/req-failed/)[0]).toBeInTheDocument();
});

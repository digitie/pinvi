// @vitest-environment node
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashAdminPassword } from '@kor-travel/ui/admin-password';
import { initializePasswordStore } from '@kor-travel/ui/admin-password-rotation';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const ORIGIN = 'https://pinvi.example.test';
const PASSWORD = 'example-pass-123';
const SECRET = randomBytes(32).toString('hex');
let hash = '';
let directory = '';
/** API가 받은 요청. `status`는 계정 목록을 보낼 때의 응답이다. */
let api: { path: string; method: string; headers: Headers; body: string }[] = [];
let status = 204;

beforeAll(async () => {
  hash = await hashAdminPassword(PASSWORD, 100_000);
});
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'pinvi-admin-'));
  api = [];
  status = 204;
  vi.resetModules();
  // 새로 뜬 서버와 같게 한다.
  delete (globalThis as { pinviAdminSync?: unknown }).pinviAdminSync;
  vi.stubGlobal('fetch', async (input: URL | string, init: RequestInit = {}) => {
    const url = new URL(String(input));
    expect(url.origin).toBe('http://api.internal:8000');
    api.push({
      path: url.pathname + url.search,
      method: init.method ?? 'GET',
      headers: new Headers(init.headers),
      body: typeof init.body === 'string' ? init.body : '',
    });
    if (url.pathname === '/admin/internal/accounts') return new Response(null, { status });
    if (url.pathname === '/admin/internal/auth-events') return new Response(null, { status: 204 });
    return Response.json({ data: 'ok' });
  });
  const path = join(directory, 'password.sqlite');
  initializePasswordStore(path, 'root');
  configure({
    PINVI_API_INTERNAL_URL: 'http://api.internal:8000',
    PINVI_ADMIN_UI_USERNAME: 'root',
    PINVI_ADMIN_UI_PASSWORD_HASH: hash,
    PINVI_ADMIN_UI_PASSWORD_DB: path,
    PINVI_ADMIN_UI_SESSION_SECRET: randomBytes(32).toString('hex'),
    PINVI_ADMIN_UI_PUBLIC_ORIGINS: ORIGIN,
    PINVI_ADMIN_UI_TRUSTED_PROXY_HOPS: '',
    PINVI_ADMIN_PROXY_SECRET: SECRET,
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

function configure(values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
}
const server = () => import('@/lib/server/admin-auth');
type Server = Awaited<ReturnType<typeof server>>;

function request(
  path: string,
  { body, cookie, ...init }: RequestInit & { body?: string; cookie?: string } = {},
) {
  return new Request(ORIGIN + path, {
    ...init,
    body,
    headers: {
      origin: ORIGIN,
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
  });
}
function login(auth: Server, password = PASSWORD) {
  return auth.handleLogin(
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'root', password, next: '/admin/users' }),
    }),
  );
}
async function signIn(auth: Server) {
  const response = await login(auth);
  expect(response.status).toBe(200);
  return response.headers.get('set-cookie')!.split(';')[0]!;
}
/** route가 catch-all 경로를 나눠 넘기는 것과 같게 부른다. */
function proxyRequest(auth: Server, request: Request) {
  const path = new URL(request.url).pathname.split('/').slice(3).map(decodeURIComponent);
  return auth.handleAdminProxy(request, path);
}
const users = (cookie?: string) => request('/api/admin-proxy/admin/users?limit=5', { cookie });

it('로그인한 관리자의 요청에만 내부 비밀과 계정 ID를 붙이고 쿠키는 넘기지 않는다', async () => {
  const auth = await server();
  const response = await login(auth);
  expect(response.headers.get('set-cookie')).toMatch(/^pinvi_admin_session=.*HttpOnly/i);
  expect(response.headers.get('set-cookie')).toMatch(/;\s*Secure/i);
  const cookie = response.headers.get('set-cookie')!.split(';')[0]!;

  const session = await (await auth.handleSession(request('/api/auth/session', { cookie }))).json();
  expect(session).toEqual({
    user_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    username: 'root',
    roles: ['admin', 'operator', 'cpo'],
  });
  expect((await proxyRequest(auth, users(cookie))).status).toBe(200);
  const [call] = api.filter(({ path }) => path === '/admin/users?limit=5');
  expect(call!.headers.get('x-pinvi-admin-proxy-secret')).toBe(SECRET);
  expect(call!.headers.get('x-pinvi-actor')).toBe(session.user_id);
  expect(call!.headers.get('x-pinvi-admin-id')).toBe(session.user_id);
  expect(call!.headers.get('cookie')).toBeNull();
});

it('브라우저가 붙인 계정 헤더는 버리고 로그인한 계정의 값만 넘긴다', async () => {
  const auth = await server();
  const cookie = await signIn(auth);
  const { user_id: account } = await (
    await auth.handleSession(request('/api/auth/session', { cookie }))
  ).json();
  api = [];
  const sent = users(cookie);
  for (const name of ['x-pinvi-actor', 'x-pinvi-admin-id']) sent.headers.set(name, 'someone-else');
  expect((await proxyRequest(auth, sent)).status).toBe(200);
  const [call] = api.filter(({ path }) => path === '/admin/users?limit=5');
  expect(call!.headers.get('x-pinvi-actor')).toBe(account);
  expect(call!.headers.get('x-pinvi-admin-id')).toBe(account);
});

it('일반 사용자의 쿠키로는 관리 API와 관리 화면을 열지 못한다', async () => {
  const auth = await server();
  const cookie = 'pinvi_access=user-token; pinvi_refresh=user-token';
  expect((await proxyRequest(auth, users(cookie))).status).toBe(401);
  expect((await auth.handleSession(request('/api/auth/session', { cookie }))).status).toBe(401);
  const page = await auth.adminPageGate(request('/admin/users', { cookie }));
  expect(page?.headers.get('location')).toContain('/admin/login');
  expect(api).toEqual([]);
});

it('계정 ID가 비면 로그인한 관리자의 요청도 API로 넘기지 않는다', async () => {
  const auth = await server();
  const cookie = await signIn(auth);
  const account = auth.accounts.current('root')!;
  vi.spyOn(auth.accounts, 'current').mockReturnValue({ ...account, id: '' });
  api = [];
  expect((await proxyRequest(auth, users(cookie))).status).toBe(503);
  expect((await auth.handleSession(request('/api/auth/session', { cookie }))).status).toBe(503);
  expect(api).toEqual([]);
});

it('관리 API가 아닌 경로는 넘기지 않는다', async () => {
  const auth = await server();
  const cookie = await signIn(auth);
  api = [];
  for (const path of [
    '/users/me',
    '/admin/../users/me',
    '/admin/%2e%2e/users/me',
    '/admin/internal/../../trips',
  ]) {
    const response = await proxyRequest(auth, request('/api/admin-proxy' + path, { cookie }));
    expect(response.status, path).toBeGreaterThanOrEqual(400);
  }
  expect(api.filter(({ path }) => !path.startsWith('/admin/'))).toEqual([]);
});

it('API가 계정 목록을 받지 못하면 관리 요청을 넘기지 않고, 받은 뒤에는 다시 보내지 않는다', async () => {
  const auth = await server();
  const cookie = await signIn(auth);
  // 다시 뜬 서버는 API가 어떤 목록을 갖고 있는지 모른다.
  vi.resetModules();
  delete (globalThis as { pinviAdminSync?: unknown }).pinviAdminSync;
  const restarted = await server();
  status = 503;
  api = [];
  expect((await proxyRequest(restarted, users(cookie))).status).toBe(503);
  expect(api.map(({ path }) => path)).toEqual(['/admin/internal/accounts']);
  status = 204;
  api = [];
  expect((await proxyRequest(restarted, users(cookie))).status).toBe(200);
  expect((await proxyRequest(restarted, users(cookie))).status).toBe(200);
  expect(api.map(({ path }) => path)).toEqual([
    '/admin/internal/accounts',
    '/admin/users?limit=5',
    '/admin/users?limit=5',
  ]);
  expect(JSON.parse(api[0]!.body)).toMatchObject({
    listed_at: expect.any(String),
    accounts: [{ username: 'root', roles: ['admin', 'operator', 'cpo'], active: true }],
  });
});

it('관리자가 자기 계정에 개인정보 보호책임자를 줄 수 있고, 누가 누구를 바꿨는지 남는다', async () => {
  const auth = await server();
  const cookie = await signIn(auth);
  const accounts = (body?: object) =>
    auth.handleAccounts(
      request('/api/auth/accounts', {
        method: body ? 'POST' : 'GET',
        body: body && JSON.stringify({ ...body, current_password: PASSWORD }),
        cookie,
      }),
    );
  const changes = [
    { action: 'set_roles', username: 'root', roles: ['admin'] },
    { action: 'set_roles', username: 'root', roles: ['admin', 'cpo'] },
    { action: 'create', username: 'minsu', roles: ['cpo'] },
  ];
  for (const change of changes) expect((await accounts(change)).status).toBe(200);

  const { events } = await (await accounts()).json();
  expect(events.reverse()).toMatchObject(
    changes.map(({ action, username }) => ({ actor: 'root', target: username, action })),
  );
  // 어떤 권한을 주었는지도 남는다.
  expect(
    events.map((event: Record<string, unknown>) => [event.roles_before, event.roles_after]),
  ).toEqual([
    [['admin', 'operator', 'cpo'], ['admin']],
    [['admin'], ['admin', 'cpo']],
    [[], ['cpo']],
  ]);
  // API도 바뀐 권한을 받는다.
  const synced = api.filter(({ path }) => path === '/admin/internal/accounts');
  expect(JSON.parse(synced.at(-1)!.body).accounts).toMatchObject([
    { username: 'root', roles: ['admin', 'cpo'] },
    { username: 'minsu', roles: ['cpo'] },
  ]);
});

it('틀린 비밀번호와 다른 출처는 거절하고 기록을 API에 남긴다', async () => {
  const auth = await server();
  expect((await login(auth, 'wrong-pass-123')).status).toBe(401);
  const other = request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'root', password: PASSWORD }),
  });
  other.headers.set('origin', 'https://other.example.test');
  expect((await auth.handleLogin(other)).status).toBe(403);
  const events = api.filter(({ path }) => path === '/admin/internal/auth-events');
  expect(events.length).toBeGreaterThan(0);
  for (const { body } of events) expect(body).not.toContain('wrong-pass-123');
});

it.each([
  ['저장소 경로', 'PINVI_ADMIN_UI_PASSWORD_DB'],
  ['서명 키', 'PINVI_ADMIN_UI_SESSION_SECRET'],
  ['처음 비밀번호', 'PINVI_ADMIN_UI_PASSWORD_HASH'],
])('%s가 비면 관리자 로그인만 막히고 서버는 답한다', async (_label, name) => {
  configure({ [name]: '' });
  const auth = await server();
  const response = await login(auth);
  expect(response.status).toBeGreaterThanOrEqual(400);
  expect(response.headers.get('set-cookie')).toBeNull();
  expect((await proxyRequest(auth, users())).status).toBeGreaterThanOrEqual(400);
  expect((await auth.adminPageGate(request('/admin/login')))?.status ?? 200).toBeLessThan(500);
  expect(api.filter(({ path }) => path.startsWith('/admin/users'))).toEqual([]);
});

it.each([
  [null, '/admin'],
  ['/admin/users?q=1', '/admin/users?q=1'],
  ['/trips', '/admin'],
  ['/administrator', '/admin'],
  ['//other.example.test/admin', '/admin'],
  ['/admin/login?next=/admin', '/admin'],
])('로그인 뒤 %s 요청은 %s로 간다', async (next, expected) => {
  const { sanitizeNext } = await server();
  expect(sanitizeNext(next)).toBe(expected);
});

it('역할 오류 보고는 관리 화면의 같은 출처와 세션만 통과하고 원래 출처와 검증한 계정만 넘긴다', async () => {
  const auth = await server();
  const { proxy } = await import('@/proxy');
  const { NextRequest } = await import('next/server');
  const path = '/api/admin-proxy/admin/roles-issues';
  const report = (origin?: string, cookie?: string) =>
    new NextRequest(ORIGIN + path, {
      method: 'POST',
      headers: {
        ...(origin ? { origin } : {}),
        ...(cookie ? { cookie } : {}),
        'content-type': 'application/json',
        'x-pinvi-actor': 'forged',
        'x-pinvi-admin-id': 'forged',
        authorization: 'Bearer unrelated',
      },
      body: JSON.stringify({ issues: ['missing'] }),
    });

  const { routeForSurface } = await import('@/lib/server/web-surface');
  expect(routeForSurface('public', path)).toBe('missing');
  vi.stubEnv('PINVI_WEB_SURFACE', 'admin');
  for (const origin of [undefined, 'null', 'https://other.example.test']) {
    expect((await proxy(report(origin))).status).toBe(403);
  }
  expect((await proxy(report(ORIGIN))).status).toBe(401);
  expect(api).toEqual([]);

  const cookie = await signIn(auth);
  const session = await (await auth.handleSession(request('/api/auth/session', { cookie }))).json();
  expect((await proxy(report(undefined, cookie))).status).toBe(403);
  expect((await proxy(report('https://other.example.test', cookie))).status).toBe(403);
  const accepted = report(ORIGIN, cookie);
  expect((await proxy(accepted)).headers.get('x-middleware-next')).toBe('1');
  await proxyRequest(auth, accepted);
  const sent = api.filter((call) => call.path === '/admin/roles-issues');
  expect(sent).toHaveLength(1);
  expect(sent[0]!.method).toBe('POST');
  expect(sent[0]!.headers.get('origin')).toBe(ORIGIN);
  expect(sent[0]!.headers.get('x-pinvi-actor')).toBe(session.user_id);
  expect(sent[0]!.headers.get('x-pinvi-admin-id')).toBe(session.user_id);
  expect(sent[0]!.headers.get('cookie')).toBeNull();
  expect(sent[0]!.headers.get('authorization')).toBeNull();
});

function withStore<T>(work: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(join(directory, 'password.sqlite'));
  try {
    return work(db);
  } finally {
    db.close();
  }
}

async function rotate(auth: Server, cookie: string, current: string, next: string) {
  const version = await auth.handlePassword(request('/api/auth/password', { cookie }));
  expect(version.status).toBe(200);
  const { version: expected_version } = await version.json();
  return auth.handlePassword(
    request('/api/auth/password', {
      method: 'POST',
      cookie,
      body: JSON.stringify({ current_password: current, new_password: next, expected_version }),
    }),
  );
}

it('감사 갱신 실패 시 자격도 롤백하고 재시도 후 새 자격과 감사만 확정한다', async () => {
  const auth = await server();
  const cookie = await signIn(auth);
  const next = randomBytes(24).toString('hex');
  const audit = () =>
    withStore((db) => db.prepare('SELECT actor, outcome FROM audit ORDER BY id').all());
  withStore((db) =>
    db.exec(`CREATE TRIGGER fail_audit BEFORE UPDATE ON audit WHEN NEW.outcome='changed'
      BEGIN SELECT RAISE(ABORT, 'test-only failure'); END`),
  );
  expect((await rotate(auth, cookie, PASSWORD, next)).status).toBe(503);
  expect((await login(auth, next)).status).toBe(401);
  expect((await login(auth)).status).toBe(200);
  expect(audit()).toEqual([{ actor: 'root', outcome: 'pending' }]);
  withStore((db) => db.exec('DROP TRIGGER fail_audit'));
  expect((await rotate(auth, cookie, PASSWORD, next)).status).toBe(200);
  expect((await login(auth)).status).toBe(401);
  expect((await login(auth, next)).status).toBe(200);
  expect(audit()).toEqual([
    { actor: 'root', outcome: 'pending' },
    { actor: 'root', outcome: 'changed' },
  ]);
  const records = JSON.stringify([withStore((db) => db.prepare('SELECT * FROM audit').all()), api]);
  expect([PASSWORD, next].some((secret) => records.includes(secret))).toBe(false);
});

it('운영자와 개인정보 보호책임자는 본인 임시 자격만 교체하고 계정을 관리할 수 없다', async () => {
  const auth = await server();
  const admin = await signIn(auth);
  for (const role of ['operator', 'cpo']) {
    const username = 'example-' + role;
    const create = await auth.handleAccounts(
      request('/api/auth/accounts', {
        method: 'POST',
        cookie: admin,
        body: JSON.stringify({
          action: 'create',
          username,
          roles: [role],
          current_password: PASSWORD,
        }),
      }),
    );
    expect(create.status).toBe(200);
    const { temporary } = await create.json();
    const enter = (password: string) =>
      auth.handleLogin(
        request('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password, next: '/admin' }),
        }),
      );
    const temp = await enter(temporary);
    expect(temp.status).toBe(200);
    const next = randomBytes(24).toString('hex');
    const cookieOf = (response: Response) => response.headers.get('set-cookie')!.split(';')[0]!;
    expect(
      (await auth.handleSession(request('/api/auth/session', { cookie: cookieOf(temp) }))).status,
    ).toBe(403);
    expect((await rotate(auth, cookieOf(temp), temporary, next)).status).toBe(200);
    expect((await enter(temporary)).status).toBe(401);
    const active = await enter(next);
    expect(active.status).toBe(200);
    const cookie = cookieOf(active);
    const session = await auth.handleSession(request('/api/auth/session', { cookie }));
    expect((await session.json()).roles).toEqual([role]);
    expect((await auth.handleAccounts(request('/api/auth/accounts', { cookie }))).status).toBe(403);
    const elevate = await auth.handleAccounts(
      request('/api/auth/accounts', {
        method: 'POST',
        cookie,
        body: JSON.stringify({
          action: 'set_roles',
          username,
          roles: ['admin'],
          current_password: next,
        }),
      }),
    );
    expect(elevate.status).toBe(403);
    const snapshot = withStore((db) => ({
      events: db
        .prepare('SELECT target, actor, action FROM account_event WHERE target=?')
        .all(username),
      audit: db.prepare('SELECT actor, outcome FROM audit WHERE actor=?').all(username),
    }));
    expect(snapshot.events).toEqual([{ target: username, actor: 'root', action: 'create' }]);
    expect(snapshot.audit).toEqual([{ actor: username, outcome: 'changed' }]);
  }
});

it('계정 버전이 바뀌면 이전 세션과 오래된 교체 요청이 새 자격을 덮지 않는다', async () => {
  const auth = await server();
  const cookie = await signIn(auth);
  const previous = await auth.handlePassword(request('/api/auth/password', { cookie }));
  const { version } = await previous.json();
  const next = randomBytes(24).toString('hex');
  expect((await rotate(auth, cookie, PASSWORD, next)).status).toBe(200);
  expect((await auth.handleSession(request('/api/auth/session', { cookie }))).status).toBe(401);
  const active = await login(auth, next);
  const stale = await auth.handlePassword(
    request('/api/auth/password', {
      method: 'POST',
      cookie: active.headers.get('set-cookie')!.split(';')[0]!,
      body: JSON.stringify({
        current_password: next,
        new_password: randomBytes(24).toString('hex'),
        expected_version: version,
      }),
    }),
  );
  expect(stale.status).toBe(409);
  expect((await login(auth, next)).status).toBe(200);
  const events = withStore((db) => db.prepare('SELECT outcome FROM audit ORDER BY id').all());
  expect(events).toEqual([{ outcome: 'changed' }, { outcome: 'conflict' }]);
});

it('프로세스의 서명 설정을 바꾸면 이전 쿠키를 거절하고 새 로그인으로 복구한다', async () => {
  const auth = await server();
  const check = async (cookie: string) =>
    (await auth.handleSession(request('/api/auth/session', { cookie }))).status;
  const first = await signIn(auth);
  expect(await check(first)).toBe(200);
  vi.stubEnv('PINVI_ADMIN_UI_SESSION_SECRET', randomBytes(32).toString('hex'));
  expect(await check(first)).toBe(401);
  expect(await check(await signIn(auth))).toBe(200);
});

// @vitest-environment node
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { config, proxy } from '@/proxy';
import { readWebSurface, routeForSurface } from '@/lib/server/web-surface';

const PUBLIC = 'https://pinvi.example.test';
const ADMIN = 'https://admin.example.test';

afterEach(() => vi.unstubAllEnvs());

function open(surface: string, path: string, init: { method?: string; origin?: string } = {}) {
  vi.stubEnv('PINVI_WEB_SURFACE', surface);
  vi.stubEnv('PINVI_ADMIN_WEB_ORIGIN', init.origin ?? '');
  return proxy(new NextRequest(PUBLIC + path, { method: init.method }));
}
const passed = (response: Response) => response.headers.get('x-middleware-next') === '1';

it('설정이 없으면 지금처럼 모든 화면을 연다', async () => {
  expect(readWebSurface({})).toEqual({ surface: 'all', adminOrigin: '' });
  for (const path of ['/', '/trips/1', '/admin/login', '/api/auth/login', '/api/health']) {
    expect(passed(await open('', path)), path).toBe(true);
  }
  const page = await open('', '/admin/users?q=a');
  expect(page.status).toBe(307);
  expect(page.headers.get('location')).toContain('/admin/login?next=');
  expect((await open('', '/api/admin-proxy/admin/users')).status).toBe(401);
});

it('공개 웹은 관리 화면과 관리 API를 열지 않는다', async () => {
  for (const path of ['/', '/trips/1', '/login', '/administrator', '/api/health']) {
    expect(passed(await open('public', path)), path).toBe(true);
  }
  for (const path of [
    '/admin',
    '/admin/login',
    '/%61dmin/users',
    '//admin/users',
    '/api/admin-proxy/admin/users',
    '/api/auth/login',
    '/api/auth/session',
  ]) {
    expect((await open('public', path)).status, path).toBe(404);
  }
});

it('공개 웹은 옛 관리 화면 주소를 새 주소의 같은 화면으로 보낸다', async () => {
  const response = await open('public', '/admin/users/1?tab=a%20b', { origin: ADMIN });
  expect(response.status).toBe(307);
  expect(response.headers.get('location')).toBe(`${ADMIN}/admin/users/1?tab=a%20b`);
  expect(response.headers.get('cache-control')).toBe('no-store');

  const other = await open('public', '//admin/../admin//x.example.test', { origin: ADMIN });
  expect(new URL(other.headers.get('location')!).origin).toBe(ADMIN);
  // 관리 API와 보내는 요청은 옮기지 않는다.
  expect((await open('public', '/api/auth/login', { origin: ADMIN })).status).toBe(404);
  expect((await open('public', '/admin', { origin: ADMIN, method: 'POST' })).status).toBe(404);
});

it('관리 웹은 관리 화면만 연다', async () => {
  const home = await open('admin', '/');
  expect([home.status, home.headers.get('location')]).toEqual([307, `${PUBLIC}/admin`]);
  for (const path of ['/admin/login', '/api/auth/login', '/api/health']) {
    expect(passed(await open('admin', path)), path).toBe(true);
  }
  expect((await open('admin', '/admin')).headers.get('location')).toContain('/admin/login');
  for (const path of ['/login', '/trips', '/shared/1/token', '/administrator', '/%E0%A4%A']) {
    expect((await open('admin', path)).status, path).toBe(404);
  }
});

it.each<[Record<string, string>, string]>([
  [{ PINVI_WEB_SURFACE: 'Public' }, 'PINVI_WEB_SURFACE'],
  [{ PINVI_ADMIN_WEB_ORIGIN: 'admin.example.test' }, 'PINVI_ADMIN_WEB_ORIGIN'],
  [{ PINVI_ADMIN_WEB_ORIGIN: `${ADMIN}/admin` }, 'PINVI_ADMIN_WEB_ORIGIN'],
  ...[
    'PINVI_ADMIN_UI_PASSWORD_DB',
    'PINVI_ADMIN_UI_PASSWORD_HASH',
    'PINVI_ADMIN_UI_SESSION_SECRET',
    'PINVI_ADMIN_PROXY_SECRET',
  ].map((name): [Record<string, string>, string] => [
    { PINVI_WEB_SURFACE: 'public', [name]: 'do-not-print' },
    name,
  ]),
])('잘못된 설정은 이름만 밝히고 거절한다 (%#)', (env, name) => {
  expect(() => readWebSurface(env)).toThrow(name);
  expect(() => readWebSurface(env)).not.toThrow('do-not-print');
});

it('로그인과 로그아웃을 뺀 관리 경로는 모두 로그인을 확인한다', () => {
  for (const surface of ['all', 'admin'] as const) {
    for (const path of ['/admin', '/admin/x', '/api/admin-proxy/admin/x', '/api/auth/accounts']) {
      expect(routeForSurface(surface, path), path).toBe('gate');
    }
    expect(routeForSurface(surface, '/api/auth/logout')).toBe('open');
  }
});

it('public의 파일은 어느 웹에서나 열린다', () => {
  const matcher = new RegExp(`^${config.matcher[0]}$`);
  const names = readdirSync(join(import.meta.dirname, '../public'), { withFileTypes: true });
  for (const entry of names.filter(({ name }) => !name.startsWith('.'))) {
    const path = entry.isDirectory() ? `/${entry.name}/file` : `/${entry.name}`;
    expect(matcher.test(path), path).toBe(false);
  }
  for (const path of ['/', '/admin', '/api/auth/login', '/iconsets']) {
    expect(matcher.test(path), path).toBe(true);
  }
});

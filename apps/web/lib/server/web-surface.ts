/**
 * 이 웹 서버가 여는 화면 — `docs/architecture/admin-login.md` §8. 같은 이미지를 공개 웹과 관리 웹으로 띄운다.
 */
const SURFACES = ['all', 'public', 'admin'] as const;
export type WebSurface = (typeof SURFACES)[number];

/** 관리자 로그인과 관리 API에 쓰는 값. 공개 웹에는 두지 않는다. */
const ADMIN_ONLY = [
  'PINVI_ADMIN_UI_PASSWORD_DB',
  'PINVI_ADMIN_UI_PASSWORD_HASH',
  'PINVI_ADMIN_UI_SESSION_SECRET',
  'PINVI_ADMIN_PROXY_SECRET',
];

type Env = Record<string, string | undefined>;

function isOrigin(value: string): boolean {
  const url = URL.parse(value);
  return url !== null && /^https?:$/.test(url.protocol) && url.origin === value;
}

/**
 * 설정을 읽는다. 잘못된 설정은 던진다. `instrumentation.ts`가 시작할 때 불러 서버를 띄우지 않는다.
 * 계정 저장소는 한 서버만 연다. 그래서 공개 웹에 관리자 값이 남아 있으면 거절한다.
 */
export function readWebSurface(env: Env = process.env): {
  surface: WebSurface;
  adminOrigin: string;
} {
  const value = (name: string) => env[name]?.trim() ?? '';
  const name = value('PINVI_WEB_SURFACE') || 'all';
  const surface = SURFACES.find((item) => item === name);
  if (!surface) throw new Error(`PINVI_WEB_SURFACE는 ${SURFACES.join(', ')} 중 하나여야 합니다.`);
  const adminOrigin = value('PINVI_ADMIN_WEB_ORIGIN');
  if (adminOrigin && !isOrigin(adminOrigin)) {
    throw new Error('PINVI_ADMIN_WEB_ORIGIN은 경로 없는 http(s) 주소여야 합니다.');
  }
  const left = surface === 'public' ? ADMIN_ONLY.filter(value) : [];
  if (left.length > 0) {
    throw new Error(`PINVI_WEB_SURFACE=public인 서버에서는 ${left.join(', ')}를 빼야 합니다.`);
  }
  return { surface, adminOrigin };
}

const under = (path: string, ...roots: string[]) =>
  roots.some((root) => path === root || path.startsWith(`${root}/`));

/** 로그인과 로그아웃은 스스로 출처를 확인한다. 로그아웃은 세션이 끝난 뒤에도 된다. */
const SELF_CHECKED = ['/api/auth/login', '/api/auth/logout'];

export type SurfaceRoute = 'open' | 'gate' | 'admin-home' | 'moved' | 'missing';

/** 요청 경로를 이 서버가 어떻게 다루는가. `gate`는 관리자 로그인을 확인한다. */
export function routeForSurface(surface: WebSurface, pathname: string): SurfaceRoute {
  let path: string;
  try {
    path = decodeURIComponent(pathname).replace(/\/{2,}/g, '/');
  } catch {
    return 'missing';
  }
  const adminPage = under(path, '/admin');
  if (adminPage || under(path, '/api/admin-proxy', '/api/auth')) {
    if (surface === 'public') return adminPage ? 'moved' : 'missing';
    return SELF_CHECKED.includes(path) ? 'open' : 'gate';
  }
  if (surface !== 'admin' || path === '/api/health') return 'open';
  return path === '/' ? 'admin-home' : 'missing';
}

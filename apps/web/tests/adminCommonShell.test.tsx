import GeneralSettings from '@/app/(admin)/admin/general-settings/page';
import AdminLayout from '@/app/(admin)/admin/layout';
import { AdminPage } from '@/components/admin/AdminPage';
import { useQueryClient } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { useEffect } from 'react';
import userEvent from '@testing-library/user-event';
import { adminOpsSession } from '@/lib/admin-ops-session';
import { stubAdminSession } from './fixtures/adminSession';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  pathname: '/admin/users/detail',
  replace: vi.fn(),
  me: vi.fn(),
  logout: vi.fn(),
  reportIssue: vi.fn(),
}));
// 역할 형식 오류 지표 보고는 layout 한 곳에서만 연결된다 — 여기서는 호출만 센다(전송은 adminRolesIssueReport.test.ts).
vi.mock('@/lib/admin-roles-issue-report', () => ({ reportAdminRolesIssue: mocks.reportIssue }));
vi.mock('next/navigation', () => ({
  redirect: (href: string) => mocks.replace(href),
  usePathname: () => mocks.pathname,
  useRouter: () => ({ replace: mocks.replace }),
}));
vi.mock('@pinvi/api-client', () => ({
  ApiClient: class {},
  ApiError: class extends Error {
    constructor(
      readonly code: string,
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  },
  queryKeys: { admin: { me: () => ['admin', 'me'] } },
}));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.pathname = '/admin/users/detail';
  mocks.me.mockResolvedValue({ username: 'admin', roles: ['admin'] });
  mocks.logout.mockResolvedValue(undefined);
  stubAdminSession(mocks);
});
afterEach(() => vi.unstubAllGlobals());
async function open() {
  render(
    <AdminLayout>
      <h1>사용자 관리</h1>
    </AdminLayout>,
  );
  return screen.findByRole('navigation', { name: '관리자 주요 메뉴' });
}
describe('PinVi 공통 관리자 셸', () => {
  it('기존 메뉴와 공통 운영 메뉴와 document 링크를 보존하고 최장 경로 하나만 활성화한다', async () => {
    const nav = await open();
    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(35);
    expect(links[0]).toHaveAttribute('href', '/admin');
    expect(links.at(-1)).toHaveAttribute('href', '/admin/mcp-tokens');
    expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(within(nav).getByRole('link', { name: '사용자' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: '본문으로 건너뛰기' })).toHaveAttribute(
      'href',
      '#admin-main-content',
    );
    expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1');
  });
  it('탭 제목을 "영역 - 페이지"로 맞춘다', async () => {
    await open();
    expect(document.title).toMatch(/^\S.* - \S.*$/);
  });
  it('기존 "1"/"0" 저장값을 읽고 같은 형식으로 접힘을 저장한다', async () => {
    localStorage.setItem('pinvi.admin.sidebar.collapsed', '0');
    await open();
    const rail = document.querySelector('[data-slot="admin-shell-rail"]');
    const brand = screen.getByRole('link', { name: 'Pinvi Admin' });
    expect(brand).toHaveAttribute('data-slot', 'admin-brand-link');
    expect(brand).toHaveAttribute('href', '/admin');
    expect(brand).toHaveTextContent(/^Pinvi Admin$/);
    const identity = screen.getByTestId('admin-me');
    expect(identity).toHaveAttribute('data-slot', 'admin-identity');
    expect(identity).toHaveTextContent('admin');
    expect(identity).toHaveTextContent('관리자');
    expect(rail).toHaveAttribute('data-tone', 'brand');
    expect(rail).not.toHaveAttribute('data-collapsed');
    await userEvent.click(screen.getByRole('button', { name: '관리 메뉴 접기' }));
    expect(rail).toHaveAttribute('data-collapsed', 'true');
    const compact = screen.getByRole('link', { name: 'pv — Pinvi Admin' });
    expect(compact).toHaveTextContent('pv');
    expect(compact).toHaveAttribute('title', 'Pinvi Admin');
    expect(compact).toHaveAttribute('href', '/admin');
    expect(screen.getByRole('button', { name: '로그아웃' })).toHaveAttribute(
      'data-slot',
      'admin-logout-button',
    );
    expect(localStorage.getItem('pinvi.admin.sidebar.collapsed')).toBe('1');
    expect(screen.getByRole('link', { name: '사용자' })).toHaveAttribute('aria-label', '사용자');
    await userEvent.click(screen.getByRole('button', { name: '관리 메뉴 펼치기' }));
    expect(localStorage.getItem('pinvi.admin.sidebar.collapsed')).toBe('0');
  });
  it('저장된 "1"이면 접힌 rail로 시작한다', async () => {
    localStorage.setItem('pinvi.admin.sidebar.collapsed', '1');
    await open();
    expect(document.querySelector('[data-slot="admin-shell-rail"]')).toHaveAttribute(
      'data-collapsed',
      'true',
    );
    expect(screen.getByRole('button', { name: '관리 메뉴 펼치기' })).toBeInTheDocument();
  });
  it('상단 바 한 줄에 "영역 - 페이지" 제목만 두고 페이지 설명은 작게 둔다', async () => {
    mocks.pathname = '/admin/users';
    render(
      <AdminLayout>
        <AdminPage title="사용자" description="운영 계정 조회와 상태 관리">
          본문
        </AdminPage>
      </AdminLayout>,
    );
    const heading = await screen.findByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('사용자·권한 - 사용자');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const header = heading.closest('[data-slot="admin-shell-header"]');
    expect(header).not.toBeNull();
    expect(header?.querySelector('[data-slot="admin-shell-description"]')).toHaveTextContent(
      '운영 계정 조회와 상태 관리',
    );
    expect(screen.getByRole('main')).not.toHaveTextContent('운영 계정 조회와 상태 관리');
    expect(screen.getByRole('button', { name: '관리 메뉴 열기' })).toBeInTheDocument();
  });
  it('같은 로그 주소에서도 사용자나 권한이 바뀌면 기존 조회 상태를 폐기한다', async () => {
    mocks.pathname = '/admin/debug/logs';
    const user = { user_id: 'a', username: 'admin', roles: ['admin'] };
    mocks.me.mockResolvedValue(user);
    function Filter() {
      const client = useQueryClient();
      return (
        <>
          <input aria-label="로그 검색" />
          <button onClick={() => client.setQueryData(['admin', 'me'], { ...user, user_id: 'b' })}>
            사용자 변경
          </button>
          <button
            onClick={() =>
              client.setQueryData(['admin', 'me'], { ...user, user_id: 'b', roles: ['operator'] })
            }
          >
            역할 변경
          </button>
        </>
      );
    }
    render(
      <AdminLayout>
        <Filter />
      </AdminLayout>,
    );
    for (const name of ['사용자 변경', '역할 변경']) {
      const input = await screen.findByLabelText('로그 검색');
      await userEvent.type(input, '이전 검색어');
      await userEvent.click(screen.getByRole('button', { name }));
      await waitFor(() => expect(screen.getByLabelText('로그 검색')).toHaveValue(''));
    }
  });
  it('하위 경로는 가장 가까운 메뉴 그룹을 영역으로 쓴다', async () => {
    mocks.pathname = '/admin/debug/request/abc';
    render(
      <AdminLayout>
        <AdminPage title="Request timeline">본문</AdminPage>
      </AdminLayout>,
    );
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      '모니터링 - Request timeline',
    );
  });
  it('로그아웃 대기 중에는 재요청하지 않고 성공한 뒤에만 다른 탭에 알린다', async () => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    mocks.logout.mockReturnValueOnce(pending);
    await open();
    const button = screen.getByRole('button', { name: '로그아웃' });
    await userEvent.click(button);
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(mocks.logout).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('pinvi.admin.logout')).toBeNull();
    expect(mocks.replace).not.toHaveBeenCalled();
    await act(async () => {
      finish();
      await pending;
    });
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/admin/login'));
    expect(localStorage.getItem('pinvi.admin.logout')).not.toBeNull();
  });
  it('로그아웃 실패 시 이동하지 않고 재시도 성공 후 로그인으로 이동한다', async () => {
    mocks.logout.mockRejectedValueOnce(new Error('내부 오류 원문'));
    await open();
    await userEvent.click(screen.getByRole('button', { name: '로그아웃' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('로그아웃하지 못했습니다.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('내부 오류 원문');
    expect(screen.getByRole('button', { name: '로그아웃' })).toHaveAttribute(
      'aria-disabled',
      'false',
    );
    expect(localStorage.getItem('pinvi.admin.logout')).toBeNull();
    expect(mocks.replace).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: '로그아웃' }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/admin/login'));
  });
  it('공통 메뉴 순서(홈 → 도메인 → 운영 → 시스템)와 한국어 그룹 이름을 쓴다', async () => {
    const nav = await open();
    const groups = Array.from(nav.querySelectorAll('[data-slot="app-menu-group-label"]')).map(
      (el) => el.textContent,
    );
    expect(groups).toEqual([
      '사용자·권한',
      '여행·콘텐츠',
      '신뢰·안전',
      '지도 연동',
      '수집 파이프라인',
      '모니터링',
      '시스템',
      '보안·감사',
    ]);
    const labels = within(nav)
      .getAllByRole('link')
      .map((link) => link.getAttribute('aria-label') ?? link.textContent);
    expect(labels.slice(0, 3)).toEqual(['홈', '사용자', '역할']);
    expect(labels.slice(-8)).toEqual([
      '시스템 상태',
      '파일 관리',
      '백업',
      '보존 정책',
      '설정',
      '로그인·관리자 감사',
      '비밀번호·키',
      'MCP 토큰',
    ]);
    for (const old of [
      'RBAC',
      'Incidents',
      'Abuse',
      'DSR',
      'Moderation',
      'Dedup review',
      'Backup',
      'Retention',
      '대시보드',
      'ETL',
      '시드 (개발용)',
    ])
      expect(within(nav).queryByRole('link', { name: old })).not.toBeInTheDocument();
  });
  it('rail 하단에 역할 키 대신 한국어 권한 라벨을 보인다', async () => {
    mocks.me.mockResolvedValue({ username: 'privacy', roles: ['cpo', 'operator'] });
    await open();
    const identity = screen.getByTestId('admin-me');
    expect(identity).toHaveTextContent('privacy');
    expect(identity).toHaveTextContent('운영자, 개인정보 보호책임자');
    expect(identity).not.toHaveTextContent('operator');
  });
  it('로그인 페이지는 권한 조회와 메뉴를 렌더하지 않는다', () => {
    mocks.pathname = '/admin/login';
    render(<AdminLayout>로그인</AdminLayout>);
    expect(mocks.me).not.toHaveBeenCalled();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
  it.each([
    ['역할 없음', { user_id: 'a', username: 'admin' }, 'missing'],
    ['배열 아님', { user_id: 'a', username: 'admin', roles: 'admin' }, 'not-array'],
    ['모르는 역할뿐', { user_id: 'a', username: 'admin', roles: ['superuser'] }, 'unknown-role'],
  ])(
    '역할 응답 형식 오류(%s)는 최소 권한 + 안내로 셸을 유지한다(AC-17)',
    async (_name, body, issue) => {
      mocks.me.mockResolvedValue(body);
      render(<AdminLayout>보호된 본문</AdminLayout>);
      const notice = await screen.findByTestId('admin-roles-notice');
      // 지표 보고는 layout 한 곳에서 한 번, 오류 종류만.
      await waitFor(() => expect(mocks.reportIssue).toHaveBeenCalledTimes(1));
      expect(mocks.reportIssue.mock.calls[0]?.[0]).toMatchObject({ issues: [issue] });
      expect(notice).toHaveAttribute('role', 'alert');
      expect(notice).toHaveTextContent('권한 정보를 받지 못했습니다');
      expect(mocks.replace).not.toHaveBeenCalled();
      expect(screen.queryByText('보호된 본문')).not.toBeInTheDocument();
      const nav = screen.getByRole('navigation', { name: '관리자 주요 메뉴' });
      expect(
        within(nav)
          .getAllByRole('link')
          .map((link) => link.getAttribute('href')),
      ).toEqual(['/admin']);
      expect(screen.getByTestId('admin-me')).toHaveTextContent('권한 확인 불가');
      expect(screen.getByRole('button', { name: '로그아웃' })).toBeInTheDocument();
      mocks.me.mockResolvedValue({ username: 'admin', roles: ['admin'] });
      await userEvent.click(within(notice).getByRole('button', { name: '다시 시도' }));
      expect(await screen.findByText('보호된 본문')).toBeInTheDocument();
      expect(screen.queryByTestId('admin-roles-notice')).not.toBeInTheDocument();
    },
  );
  it('역할 응답 형식 오류여도 읽기 전용 홈(/admin) 본문은 그리고 메뉴는 홈만 남긴다(AC-17)', async () => {
    mocks.pathname = '/admin';
    mocks.me.mockResolvedValue({ user_id: 'a', username: 'admin', roles: 'admin' });
    render(<AdminLayout>홈 본문</AdminLayout>);
    expect(await screen.findByTestId('admin-roles-notice')).toBeInTheDocument();
    expect(screen.getByText('홈 본문')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: '관리자 주요 메뉴' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/admin']);
    expect(screen.queryByRole('link', { name: /운영 개요/ })).not.toBeInTheDocument();
  });
  it('관리자 역할이 없는 사용자의 메뉴 노출을 차단한다', async () => {
    mocks.me.mockResolvedValue({ username: 'user', roles: [] });
    render(<AdminLayout>보호된 본문</AdminLayout>);
    expect(await screen.findByRole('alert')).toHaveTextContent('관리 화면을 볼 권한이 없습니다');
    // 세션이 살아 있어 로그인 화면으로 보내면 다시 돌아온다. 이 화면에서 로그아웃하게 한다.
    expect(mocks.replace).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: '로그아웃' }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/admin/login'));
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByText('보호된 본문')).not.toBeInTheDocument();
    expect(mocks.reportIssue).not.toHaveBeenCalled();
  });
  it('역할 조회 자체가 실패하면(5xx·연결 실패) 형식 오류 지표로 세지 않고, 다시 확인이 성공하면 센다', async () => {
    mocks.me.mockRejectedValue(new Error('upstream down'));
    render(<AdminLayout>보호된 본문</AdminLayout>);
    // 화면은 기존 처리 그대로("권한을 확인하지 못했습니다" + 다시 확인)이고, 요청 실패는 역할 형식 결함이 아니다
    // (공용 parser는 이때 본문 없음을 `missing`으로 읽는다).
    const failureText = await screen.findByText(/권한을 확인하지 못했습니다/);
    const failure = failureText.closest<HTMLElement>('[role="alert"]') ?? failureText;
    await act(async () => {});
    expect(mocks.reportIssue).not.toHaveBeenCalled();
    // 다시 확인이 성공했는데 본문에 정말 역할이 없으면(공용 해석 결과는 실패 때와 같은 `missing`) 그때는 센다.
    mocks.me.mockResolvedValue({ user_id: 'a', username: 'admin' });
    await userEvent.click(within(failure).getByRole('button', { name: '다시 확인' }));
    expect(await screen.findByTestId('admin-roles-notice')).toBeInTheDocument();
    await waitFor(() => expect(mocks.reportIssue).toHaveBeenCalledTimes(1));
    expect(mocks.reportIssue.mock.calls[0]?.[0]).toMatchObject({ issues: ['missing'] });
  });
});

it.each([
  ['/admin/ops', '운영 개요'],
  ['/admin/etl/runs/abc', 'Dagster 카탈로그'],
  ['/admin/ops/failures', '실패 알림'],
  ['/admin/ops/failures/v1%3Aabc', '실패 알림'],
  ['/admin/ops/schedules', '스케줄·센서'],
  ['/admin/ops/collections', '수집 일정'],
  ['/admin/ops/collections/load', '수집 일정'],
  ['/admin/ops/collections/kasi_special_days_job_schedule', '수집 일정'],
  ['/admin/ops/resources', '자원·실시간 지표'],
  ['/admin/api-calls', 'API 호출'],
  ['/admin/debug/request/abc', '로그·요청 타임라인'],
])('운영자가 %s 주소로 들어오면 %s만 활성화한다', async (path, label) => {
  mocks.me.mockResolvedValue({ roles: ['operator'] });
  mocks.pathname = path;
  const nav = await open();
  expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  expect(within(nav).getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page');
});

it.each([
  '/admin/ops',
  '/admin/ops/resources',
  '/admin/ops/failures/v1%3Aabc',
  '/admin/etl/runs/abc',
])('CPO 단독 역할에는 운영 메뉴와 %s 본문을 노출하지 않는다', async (path) => {
  mocks.me.mockResolvedValue({ roles: ['cpo'] });
  mocks.pathname = path;
  const nav = await open();
  expect(within(nav).queryByRole('link', { name: '자원·실시간 지표' })).not.toBeInTheDocument();
  expect(within(nav).queryByRole('link', { name: '운영 개요' })).not.toBeInTheDocument();
  expect(screen.queryByText('사용자 관리')).not.toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('조회 권한이 없습니다');
});

it.each([
  '/admin/debug/logs',
  '/admin/api-calls',
  '/admin/ops/resources',
  '/admin/ops',
  '/admin/ops/dagster',
  '/admin/ops/failures',
  '/admin/ops/failures/v1%3Aabc',
  '/admin/ops/schedules',
  '/admin/ops/collections',
  '/admin/etl/runs/abc',
])('다른 탭에서 로그아웃하면 %s의 상세도 비운다', async (pathname) => {
  mocks.pathname = pathname;
  await open();
  await screen.findByRole('heading', { name: '사용자 관리' });
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'pinvi.admin.logout' }));
  });
  await waitFor(() => expect(screen.queryByRole('heading', { name: '사용자 관리' })).toBeNull());
  expect(await screen.findByText(/세션 또는 권한을 확인할 수 없습니다/)).toBeVisible();
});

it('일반 관리자 화면에서 API가 거부하면 본문을 다시 만들지 않고 안내에서 멈춘다', async () => {
  let mounts = 0;
  function Denied() {
    useEffect(() => {
      mounts += 1;
      // 첫 화면과 '다시 확인' 뒤 모두 거부되는 조회.
      adminOpsSession.invalidate();
    }, []);
    return <p>본문</p>;
  }
  render(
    <AdminLayout>
      <Denied />
    </AdminLayout>,
  );
  const retry = await screen.findByRole('button', { name: '세션 다시 확인' });
  await waitFor(() => expect(mocks.me).toHaveBeenCalledTimes(2));
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
  expect(mounts).toBe(1);
  expect(mocks.me).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('본문')).toBeNull();
  expect(screen.getByRole('navigation', { name: '관리자 주요 메뉴' })).toBeInTheDocument();
  await userEvent.click(retry);
  await waitFor(() => expect(mounts).toBe(2));
  expect(await screen.findByText('세션 또는 권한을 확인할 수 없습니다.')).toBeInTheDocument();
});

it('거부 뒤 다시 확인한 권한이 바뀌었으면 새 권한으로 연다', async () => {
  await open();
  mocks.me.mockResolvedValue({ username: 'admin', roles: ['cpo'] });
  act(() => adminOpsSession.invalidate());
  expect(await screen.findByRole('heading', { name: '사용자 관리' })).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByTestId('admin-me')).toHaveTextContent('개인정보 보호책임자'),
  );
  expect(screen.queryByRole('button', { name: '세션 다시 확인' })).toBeNull();
});

it('일반 관리자 화면도 다른 탭에서 로그아웃하면 캐시 만료 전에 권한을 재확인한다', async () => {
  await open();
  let finish!: (value: unknown) => void;
  mocks.me.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'pinvi.admin.logout' }));
  });
  await waitFor(() => expect(screen.queryByRole('heading', { name: '사용자 관리' })).toBeNull());
  finish({ roles: [] });
  expect(await screen.findByRole('alert')).toHaveTextContent('관리 화면을 볼 권한이 없습니다');
  expect(mocks.logout).not.toHaveBeenCalled();
  expect(localStorage.getItem('pinvi.admin.logout')).toBeNull();
});

const OPS_MENU = [
  '/admin/ai-places',
  '/admin/ops',
  '/admin/ops/dagster',
  '/admin/ops/failures',
  '/admin/ops/schedules',
  '/admin/ops/collections',
  '/admin/ops/resources',
  '/admin/api-calls',
  '/admin/debug/logs',
];
const COMMON_MENU = [
  '/admin',
  '/admin/users',
  '/admin/rbac',
  '/admin/emails',
  '/admin/trips',
  '/admin/pois',
  '/admin/notice-plans',
  '/admin/feature-requests',
  '/admin/incidents',
  '/admin/abuse',
  '/admin/moderation',
  '/admin/dsr',
  '/admin/features',
  '/admin/dedup-review',
  '/admin/integrity',
  '/admin/category-mapping',
  '/admin/feature-reference-reconciliations',
  '/admin/provider-sync',
  '/admin/system',
  '/admin/files',
  '/admin/backup',
  '/admin/retention',
  '/admin/general-settings',
  '/admin/audit',
  '/admin/settings',
  '/admin/mcp-tokens',
];

it.each([
  [['admin'], true],
  [['operator'], true],
  [['cpo', 'operator'], true],
  [['cpo'], false],
])('%j 역할이 볼 수 있는 메뉴 주소는 정해 둔 목록과 같다', async (roles, ops) => {
  mocks.me.mockResolvedValue({ roles });
  const nav = await open();
  const hrefs = within(nav)
    .getAllByRole('link')
    .map((link) => link.getAttribute('href'));
  expect([...hrefs].sort()).toEqual([...COMMON_MENU, ...(ops ? OPS_MENU : [])].sort());
});

it('메뉴에 없는 주소에서는 홈을 선택하지 않는다', async () => {
  mocks.pathname = '/admin/no-such-page';
  const nav = await open();
  expect(nav.querySelector('[aria-current="page"]')).toBeNull();
});

it('Grafana 화면은 시스템 상태 메뉴를 선택하고 그 영역 이름을 쓴다', async () => {
  mocks.pathname = '/admin/grafana';
  render(
    <AdminLayout>
      <AdminPage title="Grafana">본문</AdminPage>
    </AdminLayout>,
  );
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('시스템 - Grafana');
  const nav = screen.getByRole('navigation', { name: '관리자 주요 메뉴' });
  expect(within(nav).getByRole('link', { name: '시스템 상태' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
});

it.each([
  ['development', true],
  ['production', false],
  ['', false],
])('환경이 "%s"이면 개발용 메뉴 표시가 %s다', async (environment, visible) => {
  vi.stubEnv('NEXT_PUBLIC_PINVI_ENV', environment);
  vi.resetModules();
  try {
    const { default: Layout } = await import('@/app/(admin)/admin/layout');
    render(<Layout>본문</Layout>);
    const nav = await screen.findByRole('navigation', { name: '관리자 주요 메뉴' });
    for (const name of ['시드 (개발용)', '리셋 (개발용)'])
      expect(within(nav).queryAllByRole('link', { name })).toHaveLength(visible ? 1 : 0);
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});

it('옛 ETL 주소는 운영 개요로 보내고 실행 상세 주소는 건드리지 않는다', async () => {
  const { default: config } = await vi.importActual<{
    default: { redirects: () => Promise<unknown> };
  }>('../next.config.mjs');
  expect(await config.redirects()).toEqual([
    { source: '/admin/etl', destination: '/admin/ops', permanent: false },
  ]);
});

describe('시스템의 일반 설정', () => {
  async function openSettings() {
    mocks.pathname = '/admin/general-settings';
    const result = render(
      <AdminLayout>
        <GeneralSettings />
      </AdminLayout>,
    );
    await screen.findByRole('table', { name: '표 보기 예시' });
    return result;
  }

  it('일반 설정만 선택하며 자격 관리·감사와 경로가 겹치지 않는다', async () => {
    await openSettings();
    const nav = within(screen.getByRole('navigation', { name: '관리자 주요 메뉴' }));
    const general = nav.getByRole('link', { name: '설정' });
    expect(general).toHaveAttribute('aria-current', 'page');
    expect(general).toHaveAttribute('href', '/admin/general-settings');
    expect(nav.getByRole('link', { name: '비밀번호·키' })).toHaveAttribute(
      'href',
      '/admin/settings',
    );
    expect(nav.getByRole('link', { name: '로그인·관리자 감사' })).toHaveAttribute(
      'href',
      '/admin/audit',
    );
    expect(screen.getByRole('region', { name: '일반 설정' })).toContainElement(
      screen.getByRole('table'),
    );
    expect(screen.queryByRole('region', { name: '관리자 계정' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('시스템 - 설정');
  });

  it('두 옵션을 독립적으로 저장하고 화면을 다시 열거나 다른 탭에서 지우면 실제 표시와 동기화한다', async () => {
    const user = userEvent.setup();
    const key = 'pinvi.admin.tableView';
    localStorage.setItem(key, 'invalid');
    const page = await openSettings();
    const large = () => screen.getByRole('checkbox', { name: '표 기본 글자 크게 보기' });
    const lines = () => screen.getByRole('checkbox', { name: '열 구분선 표시' });
    expect(large()).not.toBeChecked();
    expect(lines()).not.toBeChecked();
    large().focus();
    await user.keyboard(' ');
    expect(large()).toHaveFocus();
    expect(large()).toBeChecked();
    expect(screen.getByRole('cell', { name: '크게' })).toBeInTheDocument();
    await user.click(lines());
    page.unmount();
    await openSettings();
    expect(large()).toBeChecked();
    expect(lines()).toBeChecked();
    await user.click(large());
    expect(lines()).toBeChecked();
    expect(large()).not.toBeChecked();
    act(() => {
      localStorage.removeItem(key);
      window.dispatchEvent(new StorageEvent('storage', { key }));
    });
    expect(lines()).not.toBeChecked();
    await user.click(lines());
    await user.click(lines());
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('저장 실패 때 기존 표시를 유지하고 다시 저장할 수 있다', async () => {
    await openSettings();
    const user = userEvent.setup();
    const large = screen.getByRole('checkbox', { name: '표 기본 글자 크게 보기' });
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new Error('storage denied');
    });
    try {
      await user.click(large);
      expect(screen.getByRole('alert')).toHaveTextContent('저장하지 못했습니다');
      expect(large).not.toBeChecked();
      await user.click(large);
      expect(large).toBeChecked();
      expect(screen.queryByText(/저장하지 못했습니다/)).not.toBeInTheDocument();
    } finally {
      write.mockRestore();
    }
  });

  it('권한 형식이 잘못되면 직접 접근해도 설정과 메뉴를 노출하지 않는다', async () => {
    mocks.pathname = '/admin/general-settings';
    mocks.me.mockResolvedValue({ username: 'test', roles: 'admin' });
    render(
      <AdminLayout>
        <GeneralSettings />
      </AdminLayout>,
    );
    await screen.findByTestId('admin-roles-notice');
    expect(screen.queryByRole('link', { name: '설정' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});

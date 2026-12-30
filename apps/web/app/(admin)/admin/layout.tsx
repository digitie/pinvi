'use client';

import { useAdminTablePreferences } from '@/lib/admin-table-preferences';
import tableView from './table-view.module.css';
import { OPS_ROUTES, OPS_GROUPS, opsItem } from '@/lib/admin-ops-menu';
import {
  adminIdentityQuery,
  canEnterAdmin,
  canReadOps,
  parsePinviAdminIdentity,
  useAdminIdentity,
  type AdminIdentityBody,
} from '@/lib/admin-identity';
import { AdminQueryProvider } from '@/components/admin/AdminQueryProvider';
import {
  AdminShell,
  AppMenu,
  type AdminShellSlotState,
  type AppMenuGroup,
  type AppMenuLinkItem,
  type AppMenuLinkProps,
} from '@kor-travel/ui';
import { AdminIdentity, adminIdentityRoles } from '@kor-travel/ui/admin-identity';
import { AdminRolesNotice } from '@kor-travel/ui/admin-roles-notice';
import { adminHomeItem, buildAdminMenu } from '@kor-travel/ui/admin-menu';
import { AdminBrandLink, AdminLogoutButton } from '@kor-travel/ui/admin-shell';
import { ApiError } from '@pinvi/api-client';
import { useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  ClipboardCheck,
  Gavel,
  Database,
  FileCheck,
  GitCompareArrows,
  Lightbulb,
  ListChecks,
  Mail,
  MapPin,
  Newspaper,
  RotateCcw,
  Route,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  Tags,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { redirect, usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { adminOpsSession, finishAdminLogout, requestAdminLogout } from '@/lib/admin-ops-session';
import { ADMIN_BRAND, ADMIN_RAIL_SERVICE } from '@/lib/admin-brand';
import { reportAdminRolesIssue } from '@/lib/admin-roles-issue-report';
import { OpsSessionBoundary } from '@kor-travel/ui/ops';
// 좌측 메뉴 이동 중 RSC/client transition 실패가 Next 기본 오류 화면으로 새지 않도록
// document navigation으로 이동한다 (kor-travel-geo T-278 이식).
import { Button } from '@/components/admin/ui/button';
import { DocumentNavLink } from '@/components/navigation/DocumentNavLink';
import { pendingProps } from '@kor-travel/ui/pending';

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/**
 * 공통 관리자 메뉴 규칙(kor-travel-common `docs/standards/admin-console.md` AC-1~AC-5)의 PinVi 구성.
 * 홈(이름 없음) → 앱 도메인 그룹 → 수집 파이프라인 → 모니터링 → 앱 전용 링크 그룹 → 시스템 순이며
 * `buildAdminMenu`가 순서를 맞춘다. 라벨은 한국어(고유명사 POI·Feature·MCP·Grafana만 영어)이고 href는 그대로다.
 */
const DOMAIN_GROUPS: { id: string; title: string; items: NavItem[] }[] = [
  {
    id: 'users',
    title: '사용자·권한',
    items: [
      { href: '/admin/users', label: '사용자', icon: Users },
      { href: '/admin/rbac', label: '역할', icon: Shield },
      { href: '/admin/emails', label: '이메일 발송', icon: Mail },
    ],
  },
  {
    id: 'content',
    title: '여행·콘텐츠',
    items: [
      { href: '/admin/trips', label: '여행', icon: Route },
      { href: '/admin/pois', label: 'POI', icon: MapPin },
      { href: '/admin/notice-plans', label: '추천 여행', icon: Newspaper },
      { href: '/admin/feature-requests', label: 'Feature 제안', icon: Lightbulb },
    ],
  },
  {
    id: 'trust',
    title: '신뢰·안전',
    items: [
      { href: '/admin/incidents', label: '보안 사고', icon: ShieldAlert },
      { href: '/admin/abuse', label: '어뷰징', icon: Ban },
      { href: '/admin/moderation', label: '모더레이션', icon: Gavel },
      { href: '/admin/dsr', label: '정보주체 요청', icon: ClipboardCheck },
    ],
  },
  {
    // Map 관리 화면의 `Feature 관리`·`지도 데이터`와 다르다. 여기는 PinVi가 Map에서 받아 쓰는 것만 본다.
    id: 'map-data',
    title: '지도 연동',
    items: [
      { href: '/admin/features', label: 'Feature 목록', icon: Database },
      { href: '/admin/ai-places', label: 'AI 추가 정보', icon: FileCheck },
      { href: '/admin/dedup-review', label: '중복 검토', icon: GitCompareArrows },
      { href: '/admin/integrity', label: '정합성 점검', icon: ShieldCheck },
      { href: '/admin/category-mapping', label: '카테고리 매핑', icon: Tags },
      {
        href: '/admin/feature-reference-reconciliations',
        label: 'Feature 변경 반영',
        icon: FileCheck,
      },
      { href: '/admin/provider-sync', label: '지도 수집 상태', icon: ListChecks },
    ],
  },
];
/** 개발 전용 도구(AC-3: 맨 끝). 운영 서버에는 이 API가 없으므로 개발 환경으로 만든 화면에서만 보인다. */
const SYSTEM_EXTRA: NavItem[] =
  process.env.NEXT_PUBLIC_PINVI_ENV === 'development'
    ? [
        { href: '/admin/seed', label: '시드 (개발용)', icon: Sprout },
        { href: '/admin/reset', label: '리셋 (개발용)', icon: RotateCcw },
      ]
    : [];

/** 표준 항목. 이름과 아이콘은 공통 메뉴가 채워 앱끼리 같게 보인다. */
function standardItem(href: string) {
  return { id: href, href };
}

function menuItem({ href, label, icon: Icon }: NavItem): AppMenuLinkItem {
  return { id: href, href, label, icon: <Icon className="size-4" aria-hidden="true" /> };
}

function adminMenu(withOps: boolean): AppMenuGroup[] {
  return buildAdminMenu({
    home: [adminHomeItem(standardItem('/admin'))],
    domains: DOMAIN_GROUPS.map((group) => ({
      id: group.id,
      label: group.title,
      items: group.items
        .filter((item) => withOps || item.href !== '/admin/ai-places')
        .map(menuItem),
    })),
    ops: withOps ? OPS_GROUPS : [],
    security: {
      audit: standardItem('/admin/audit'),
      credentials: standardItem('/admin/settings'),
      mcp: standardItem('/admin/mcp-tokens'),
    },
    system: {
      status: standardItem('/admin/system'),
      retention: standardItem('/admin/retention'),
      files: standardItem('/admin/files'),
      backup: standardItem('/admin/backup'),
      settings: standardItem('/admin/general-settings'),
      extra: SYSTEM_EXTRA.map(menuItem),
    },
  });
}

const MENU_WITHOUT_OPS = adminMenu(false);
const MENU_WITH_OPS = adminMenu(true);
/** 역할 응답 형식 오류(AC-17)일 때는 홈만 남기고 다른 메뉴는 숨긴다. */
const MENU_HOME_ONLY = MENU_WITHOUT_OPS.filter((group) =>
  group.items.every((item) => item.href === '/admin'),
);
/** PinVi 고유 역할 라벨(AC-11). */
const PINVI_ROLE_LABELS = { cpo: '개인정보 보호책임자' };
// 공통 AdminShell skip link(`본문으로 건너뛰기`)의 대상 `<main>` id. e2e·단위 시험이 이 값을 본다.
const ADMIN_MAIN_CONTENT_ID = 'admin-main-content';
/** 접힘 상태 저장 키. 공통 셸이 기존 "1"/"0" 저장값을 그대로 읽고 같은 형식으로 쓴다. */
const SIDEBAR_COLLAPSED_STORAGE_KEY = 'pinvi.admin.sidebar.collapsed';
const ADMIN_AREA_FALLBACK = 'Pinvi 관리';
const ADMIN_SHELL_LABELS = {
  openMenu: '관리 메뉴 열기',
  closeMenu: '관리 메뉴 닫기',
  menu: '관리 메뉴',
  collapseRail: '관리 메뉴 접기',
  expandRail: '관리 메뉴 펼치기',
};

/** 메뉴에 없는 화면과 그 화면을 여는 메뉴. 제목의 영역과 선택 표시는 여는 메뉴를 따른다. */
const OPENED_FROM: Record<string, string> = { '/admin/grafana': '/admin/system' };

function menuPath(pathname: string) {
  return OPENED_FROM[pathname] ?? pathname;
}

function adminSection(pathname: string) {
  return pathname.split('/').slice(0, 3).join('/');
}

/**
 * 상단 바 기본 제목("영역 - 페이지")을 nav 정본에서 고른다. 영역은 메뉴 그룹, 페이지는 메뉴 라벨이다.
 * 하위 경로(상세 등)는 가장 긴 href 접두사를, 그것도 없으면 같은 `/admin/<구역>`의 항목을 쓴다.
 * 페이지가 `AdminPage`로 더 구체적인 제목을 주면 그 값이 덮어쓴다.
 */
function adminNavTitle(pathname: string): { area: string; title?: string } {
  let best: { area: string; title: string; score: number } | null = null;
  for (const group of MENU_WITHOUT_OPS) {
    for (const item of group.items) {
      if (!item.href) continue;
      const exact = pathname === item.href;
      const nested = item.href !== '/admin' && pathname.startsWith(`${item.href}/`);
      const sameSection =
        item.href !== '/admin' && adminSection(item.href) === adminSection(pathname);
      const score = exact || nested ? item.href.length + 1000 : sameSection ? item.href.length : -1;
      if (score >= 0 && (!best || score > best.score))
        best = { area: group.label ?? ADMIN_AREA_FALLBACK, title: item.label, score };
    }
  }
  return best ? { area: best.area, title: best.title } : { area: ADMIN_AREA_FALLBACK };
}

function CommonDocumentLink({ href, children, ...props }: AppMenuLinkProps) {
  return (
    <a href={href} {...props} data-testid={`admin-nav-${href.replace(/[^a-z0-9]+/gi, '-')}`}>
      {children}
    </a>
  );
}

/** 권한 가드 + 사이드바 — Query provider 내부에서 me()를 useQuery로 확인한다. */
function AdminGuard(...args: Parameters<typeof useAdminGuardModel>) {
  const viewModel = useAdminGuardModel(...args);
  if (viewModel.renderBranch === 'render0') return viewModel.children;
  if (viewModel.renderBranch === 'render1') return <AdminGuardView1 />;
  if (viewModel.renderBranch === 'render2') return <AdminGuardView2 viewModel={viewModel} />;
  if (viewModel.renderBranch === 'render3') return <AdminGuardView3 viewModel={viewModel} />;
  if (viewModel.renderBranch === 'render4') return <AdminGuardView4 viewModel={viewModel} />;
  return null;
}

function identityScope(identity: AdminIdentityBody) {
  const roles = parsePinviAdminIdentity(identity);
  return JSON.stringify([identity.user_id, roles.status, [...roles.roles].sort()]);
}

function useAdminScopeChange(
  identity: AdminIdentityBody | null,
  renew: (identity?: AdminIdentityBody) => void,
) {
  const client = useQueryClient();
  const scope = identity && identityScope(identity);
  const [initialScope, setInitialScope] = useState(scope);
  if (scope && !initialScope) setInitialScope(scope);

  useEffect(() => {
    if (!initialScope) return;
    const key = adminIdentityQuery().queryKey;
    const cache = client.getQueryCache();
    // 일반 재조회와 운영 화면의 fetchQuery 모두 같은 인증 캐시에 성공을 기록한다.
    const checkIdentity = () => {
      const state = client.getQueryState<AdminIdentityBody>(key);
      if (state?.status !== 'success' || !state.data || identityScope(state.data) === initialScope)
        return;
      client.clear();
      renew(state.data);
    };
    const unsubscribe = cache.subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return;
      if (event.query === cache.find({ queryKey: key, exact: true })) checkIdentity();
    });
    // 첫 렌더와 구독 사이에 완료한 조회도 놓치지 않는다.
    checkIdentity();
    return unsubscribe;
  }, [client, initialScope, renew]);

  // 구독 처리 전에도 이전 계정의 본문은 열지 않는다.
  return !!scope && !!initialScope && scope !== initialScope;
}

function useAdminGuardModel({
  children,
  renew,
}: {
  children: ReactNode;
  renew: (identity?: AdminIdentityBody) => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const pathname = usePathname();
  // 로그인과 임시 비밀번호 변경 화면은 셸 없이 그린다.
  const isLoginPage = pathname === '/admin/login' || pathname === '/admin/password';

  // 역할은 응답을 직접 읽지 않고 공용 해석(useAdminRoles + hasAdminRole, AC-17)으로 정한다.
  // 형식 오류 종류는 여기 한 곳에서만 지표(`pinvi_web_admin_roles_issues_total{issue}`)로 보낸다.
  const {
    query: meQuery,
    identity: me,
    roles,
  } = useAdminIdentity({
    enabled: !isLoginPage,
    onIssue: reportAdminRolesIssue,
  });
  const changed = useAdminScopeChange(meQuery.isSuccess ? me : null, renew);

  const [deniedPath, setDeniedPath] = useState<string | null>(null);
  const logoutPhase = useRef<'idle' | 'request' | 'confirmed'>('idle');
  useEffect(() => {
    if (isLoginPage) return;
    return adminOpsSession.subscribe(() => {
      // 요청 중에는 다른 탭의 알림을 처리한다. 직접 성공을 알릴 때만 중복 재조회를 생략한다.
      if (logoutPhase.current === 'confirmed') return;
      const identity = { queryKey: adminIdentityQuery().queryKey, exact: true };
      const known = queryClient.getQueryData(identity.queryKey) !== undefined;
      const denied = adminOpsSession.isDenial();
      if (known && (denied || opsItem(pathname))) {
        // 거부된 본문을 바로 다시 만들면 같은 요청이 또 거부되어 끝없이 되풀이된다. 안내에서 멈추고
        // 로그인만 한 번 다시 확인한다. 계정이나 권한이 바뀌었으면 useAdminScopeChange가 새로 연다.
        // 운영 메뉴 화면의 안내는 OpsSessionBoundary가, 나머지는 AdminShellBody가 맡는다.
        if (denied) setDeniedPath(pathname);
        const current = queryClient.getQueryCache().find(identity);
        queryClient.removeQueries({ predicate: (query) => query !== current });
        queryClient.getMutationCache().clear();
        void queryClient.invalidateQueries(identity);
      } else {
        // 이전 계정의 목록과 늦게 완료되는 요청은 새 세션의 캐시에 연결하지 않는다.
        queryClient.clear();
        renew();
      }
    });
  }, [isLoginPage, pathname, queryClient, renew]);

  const rolesMalformed = roles.status === 'malformed';
  const hasAdmin = me ? canEnterAdmin(roles) : false;

  // 진입 검사는 `proxy.ts`가 한다. 화면을 연 뒤에 세션이 끝났으면 여기서 보낸다.
  if (!isLoginPage && meQuery.error instanceof ApiError && meQuery.error.status === 401) {
    redirect('/admin/login');
  }

  async function logout() {
    if (logoutPhase.current !== 'idle') return;
    logoutPhase.current = 'request';
    setLoggingOut(true);
    setLogoutError(null);
    try {
      await requestAdminLogout();
      logoutPhase.current = 'confirmed';
      finishAdminLogout(queryClient);
      router.replace('/admin/login');
    } catch {
      setLogoutError('로그아웃하지 못했습니다. 다시 시도해 주세요.');
      logoutPhase.current = 'idle';
      setLoggingOut(false);
    }
  }

  if (isLoginPage) {
    return { renderBranch: 'render0' as const, children };
  }
  if (meQuery.isPending || changed) {
    return { renderBranch: 'render1' as const };
  }
  if (meQuery.isError) {
    return { renderBranch: 'render2' as const, meQuery };
  }
  // 역할 형식 오류는 접근을 거부하지 않고 셸 안에서 안내한다.
  if (!me || !(hasAdmin || rolesMalformed)) {
    return { renderBranch: 'render3' as const, loggingOut, logout, logoutError };
  }

  return {
    renderBranch: 'render4' as const,
    children,
    loggingOut,
    logout,
    logoutError,
    me,
    roles,
    rolesMalformed,
    denied: deniedPath === pathname,
    reopen: () => {
      queryClient.clear();
      renew();
    },
    refetchMe: () => void meQuery.refetch(),
    refetchingMe: meQuery.isFetching,
    pathname,
  };
}

function AdminGuardView1() {
  return (
    <div className="flex min-h-dvh items-center justify-center text-sm text-muted">
      권한 확인 중…
    </div>
  );
}

type AdminGuardView2Model = Extract<
  ReturnType<typeof useAdminGuardModel>,
  { renderBranch: 'render2' }
>;
function AdminGuardView2({ viewModel }: { viewModel: AdminGuardView2Model }) {
  const { meQuery } = viewModel;
  return (
    <div className="p-8" role="alert">
      권한을 확인하지 못했습니다.
      <button type="button" onClick={() => void meQuery.refetch()} className="ml-3 underline">
        다시 확인
      </button>
    </div>
  );
}

type AdminGuardView3Model = Extract<
  ReturnType<typeof useAdminGuardModel>,
  { renderBranch: 'render3' }
>;
function AdminGuardView3({ viewModel }: { viewModel: AdminGuardView3Model }) {
  return (
    <div className="p-8" role="alert">
      <p>이 계정에는 관리 화면을 볼 권한이 없습니다.</p>
      <button
        type="button"
        {...pendingProps(viewModel.loggingOut)}
        onClick={() => void viewModel.logout()}
        className="mt-3 underline"
      >
        로그아웃
      </button>
      {viewModel.logoutError ? <p>{viewModel.logoutError}</p> : null}
    </div>
  );
}

type AdminGuardView4Model = Extract<
  ReturnType<typeof useAdminGuardModel>,
  { renderBranch: 'render4' }
>;
function AdminGuardView4({ viewModel }: { viewModel: AdminGuardView4Model }) {
  const {
    children,
    loggingOut,
    logout,
    logoutError,
    me,
    roles,
    rolesMalformed,
    denied,
    reopen,
    refetchMe,
    refetchingMe,
    pathname,
  } = viewModel;
  const table = useAdminTablePreferences();
  const permitted = !rolesMalformed && canReadOps(roles);
  const selected = opsItem(pathname);
  const navTitle = permitted && selected ? selected : adminNavTitle(menuPath(pathname));
  // 공통 AdminShell(@kor-travel/ui 0.2.3): lg 이상은 좌측 rail(접힘 4rem), 미만은 상단 바 메뉴
  // 버튼으로 여는 좌측 drawer다. 맨 위 한 줄은 "영역 - 페이지" 제목과 작은 설명만 둔다 — 페이지는
  // `AdminPage`가 `AdminPageTitle`로 제목·설명을 덮어쓴다. 셸 안 AppMenu에는 orientation을 주지 않는다
  // (rail·drawer가 배치를 알린다). 두 메뉴의 색과 대비는 공용 서비스 프로필에서 정한다.
  return (
    <AdminShell
      testId="admin-shell"
      area={navTitle.area}
      title={navTitle.title}
      navigationKey={pathname}
      collapsedStorageKey={SIDEBAR_COLLAPSED_STORAGE_KEY}
      mainId={ADMIN_MAIN_CONTENT_ID}
      mainClassName={[
        'overflow-x-clip px-4 py-6 sm:px-6 lg:px-8',
        table.large && tableView.large,
        table.lines && tableView.lines,
      ]
        .filter(Boolean)
        .join(' ')}
      labels={ADMIN_SHELL_LABELS}
      railTone="brand"
      railService={ADMIN_RAIL_SERVICE}
      brand={AdminBrand}
      railFooter={(state) => (
        <AdminRailFooter
          state={state}
          username={me.username}
          roles={roles.roles}
          rolesStatus={roles.status === 'pending' ? undefined : roles.status}
          loggingOut={loggingOut}
          logout={logout}
          logoutError={logoutError}
        />
      )}
      menu={
        <AppMenu
          groups={shellMenuGroups(rolesMalformed, permitted)}
          activeItemId={permitted ? selected?.id : undefined}
          selection="solid"
          pathname={menuPath(pathname)}
          linkComponent={CommonDocumentLink}
          label="관리자 주요 메뉴"
          testId="admin-common-menu"
        />
      }
    >
      {/* 역할 응답 형식 오류(AC-17): 최소 권한 + 안내. 셸·로그아웃·읽기 전용 홈(`/admin`)만 남기고 다른 본문은 그리지 않는다.
          안내는 늘 두어(형식 오류가 아니면 아무것도 그리지 않는다) 다시 시도로 풀릴 때 초점을 본문으로 옮긴다. */}
      <AdminRolesNotice
        status={roles.status}
        onRetry={refetchMe}
        retrying={refetchingMe}
        testId="admin-roles-notice"
      />
      {permitted && pathname === '/admin' && <OpsHomeLink />}
      <AdminShellBody
        pathname={pathname}
        hidden={rolesMalformed && pathname !== '/admin'}
        ops={selected !== undefined}
        permitted={permitted}
        denied={denied}
        reopen={reopen}
        scopeKey={JSON.stringify([me.user_id, roles.roles])}
      >
        {children}
      </AdminShellBody>
    </AdminShell>
  );
}

/** 형식 오류(AC-17)는 홈만, 운영 조회 권한이 있으면 운영 메뉴까지. */
function shellMenuGroups(rolesMalformed: boolean, permitted: boolean) {
  if (rolesMalformed) return MENU_HOME_ONLY;
  return permitted ? MENU_WITH_OPS : MENU_WITHOUT_OPS;
}

/** 운영 화면 세션 재확인 — 다시 받은 identity를 같은 공용 해석으로 읽는다. */
function useOpsVerify() {
  const client = useQueryClient();
  return useCallback(
    async (signal: AbortSignal) => {
      const current = await client.fetchQuery({
        ...adminIdentityQuery(),
        staleTime: 0,
        retry: false,
      });
      signal.throwIfAborted();
      const parsed = parsePinviAdminIdentity(current);
      return current && canReadOps(parsed) ? JSON.stringify([current.user_id, parsed.roles]) : null;
    },
    [client],
  );
}

function AdminShellBody({
  pathname,
  hidden,
  ops,
  permitted,
  denied,
  reopen,
  scopeKey,
  children,
}: {
  pathname: string;
  hidden: boolean;
  ops: boolean;
  permitted: boolean;
  denied: boolean;
  reopen: () => void;
  scopeKey: string;
  children: ReactNode;
}) {
  const verify = useOpsVerify();
  if (hidden) return null;
  if (!ops && denied)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert">세션 또는 권한을 확인할 수 없습니다.</p>
        <Button variant="outline" onClick={reopen}>
          세션 다시 확인
        </Button>
      </div>
    );
  if (!ops) return children;
  if (!permitted) return <p role="alert">운영 콘솔 조회 권한이 없습니다.</p>;
  return (
    <OpsSessionBoundary
      key={pathname}
      scopeKey={scopeKey}
      verify={verify}
      subscribe={adminOpsSession.subscribe}
    >
      {children}
    </OpsSessionBoundary>
  );
}

function AdminBrand({ collapsed }: AdminShellSlotState) {
  return (
    <AdminBrandLink
      collapsed={collapsed}
      href="/admin"
      ariaLabel={ADMIN_BRAND}
      className="text-kt-text-primary"
      compact="pv"
      brand={ADMIN_BRAND}
    />
  );
}

function AdminRailFooter({
  state,
  username,
  roles,
  rolesStatus,
  loggingOut,
  logout,
  logoutError,
}: {
  state: AdminShellSlotState;
  username: string;
  roles: readonly string[];
  rolesStatus?: 'ok' | 'partial' | 'malformed';
  loggingOut: boolean;
  logout: () => Promise<void>;
  logoutError: string | null;
}) {
  const { collapsed } = state;
  // 공통 계정·권한 표시(AC-6). 역할 키 원문 대신 라벨을 보인다.
  return (
    <div className="flex flex-col gap-1">
      <AdminIdentity
        testId="admin-me"
        collapsed={collapsed}
        name={username}
        roles={adminIdentityRoles(roles, PINVI_ROLE_LABELS)}
        rolesStatus={rolesStatus}
      />
      <AdminLogoutButton
        collapsed={collapsed}
        onLogout={logout}
        pending={loggingOut}
        error={logoutError}
        title="로그아웃"
        className="lg:min-h-9"
      />
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<{ generation: number; identity?: AdminIdentityBody }>({
    generation: 0,
  });
  const renew = useCallback((identity?: AdminIdentityBody) => {
    setSession((current) => ({ generation: current.generation + 1, identity }));
  }, []);
  return (
    <AdminQueryProvider key={session.generation} initialIdentity={session.identity}>
      <AdminGuard renew={renew}>{children}</AdminGuard>
    </AdminQueryProvider>
  );
}

function OpsHomeLink() {
  const entry = opsItem(OPS_ROUTES.overview);
  return entry?.href ? (
    <DocumentNavLink
      href={entry.href}
      className="mb-3 inline-flex min-h-11 items-center font-medium underline underline-offset-4"
    >
      {entry.title}
    </DocumentNavLink>
  ) : null;
}

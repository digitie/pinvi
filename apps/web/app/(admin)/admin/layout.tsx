'use client';

import { OPS_ROUTES, OPS_GROUPS, opsItem } from '@/lib/admin-ops-menu';
import {
  adminIdentityQuery,
  canEnterAdmin,
  canReadOps,
  parsePinviAdminIdentity,
  useAdminIdentity,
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
import { buildAdminMenu, type AdminSystemMenuItem } from '@kor-travel/ui/admin-menu';
import { AdminBrandLink, AdminLogoutButton } from '@kor-travel/ui/admin-shell';
import { ApiClient, ApiError, authApi } from '@pinvi/api-client';
import type { AdminIdentityBody } from '@pinvi/schemas';
import { useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Ban,
  BarChart3,
  ClipboardCheck,
  Gavel,
  GitCompare,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  Lightbulb,
  Mail,
  MapPin,
  Newspaper,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Route,
  ScrollText,
  Search,
  ServerCog,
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
import { adminOpsSession, finishAdminLogout } from '@/lib/admin-ops-session';
import { reportAdminRolesIssue } from '@/lib/admin-roles-issue-report';
import { OpsSessionBoundary } from '@kor-travel/ui/ops';
// 좌측 메뉴 이동 중 RSC/client transition 실패가 Next 기본 오류 화면으로 새지 않도록
// document navigation으로 이동한다 (kor-travel-geo T-278 이식).
import { DocumentNavLink } from '@/components/navigation/DocumentNavLink';

const apiClient = new ApiClient({
  baseUrl: process.env.NEXT_PUBLIC_PINVI_API_URL ?? 'http://localhost:12801',
});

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
const HOME_ITEMS: NavItem[] = [{ href: '/admin', label: '대시보드', icon: LayoutDashboard }];
const DOMAIN_GROUPS: { id: string; title: string; items: NavItem[] }[] = [
  {
    id: 'users',
    title: '사용자·권한',
    items: [
      { href: '/admin/users', label: '사용자', icon: Users },
      { href: '/admin/rbac', label: '역할', icon: Shield },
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
    id: 'map-data',
    title: '지도 데이터',
    items: [
      { href: '/admin/features', label: 'Feature 목록', icon: Search },
      { href: '/admin/dedup-review', label: '중복 검토', icon: GitCompare },
      { href: '/admin/provider-sync', label: '공급원 동기화', icon: RefreshCw },
      { href: '/admin/integrity', label: '정합성 점검', icon: ShieldCheck },
      { href: '/admin/category-mapping', label: '카테고리 매핑', icon: Tags },
      {
        href: '/admin/feature-reference-reconciliations',
        label: '참조 조정 증거',
        icon: GitCompare,
      },
    ],
  },
];
/** 표준 밖 시스템 항목. 개발 전용 도구(시드·리셋)는 맨 끝에 둔다. */
const SYSTEM_EXTRA: NavItem[] = [
  { href: '/admin/emails', label: '이메일 큐', icon: Mail },
  { href: '/admin/grafana', label: 'Grafana', icon: BarChart3 },
  { href: '/admin/seed', label: '시드 (개발용)', icon: Sprout },
  { href: '/admin/reset', label: '리셋 (개발용)', icon: RotateCcw },
];

/** 라벨 없는 메뉴 링크. 시스템 표준 항목은 라벨을 공통 `ADMIN_SYSTEM_MENU_LABELS`가 채운다. */
function systemItem(href: string, Icon: LucideIcon): AdminSystemMenuItem {
  return { id: href, href, icon: <Icon className="size-4" aria-hidden="true" /> };
}

function menuItem(item: NavItem): AppMenuLinkItem {
  return { ...systemItem(item.href, item.icon), label: item.label, exact: item.href === '/admin' };
}

function adminMenu(withOps: boolean): AppMenuGroup[] {
  return buildAdminMenu({
    home: HOME_ITEMS.map(menuItem),
    domains: DOMAIN_GROUPS.map((group) => ({
      id: group.id,
      label: group.title,
      items: group.items.map(menuItem),
    })),
    ops: withOps ? OPS_GROUPS : [],
    security: {
      audit: systemItem('/admin/audit', ScrollText),
      mcp: systemItem('/admin/mcp-tokens', KeyRound),
    },
    system: {
      status: systemItem('/admin/system', ServerCog),
      retention: systemItem('/admin/retention', Archive),
      files: systemItem('/admin/files', Paperclip),
      backup: systemItem('/admin/backup', HardDrive),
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
/** PinVi 고유 역할 라벨. `user`는 관리자 화면 역할이 아니라 표시하지 않는다(AC-11). */
const PINVI_ROLE_LABELS = { cpo: '개인정보 보호책임자' };
// 공통 AdminShell skip link(`본문으로 건너뛰기`)의 대상 `<main>` id. e2e·단위 시험이 이 값을 본다.
const ADMIN_MAIN_CONTENT_ID = 'admin-main-content';
/** 접힘 상태 저장 키. 공통 셸이 기존 "1"/"0" 저장값을 그대로 읽고 같은 형식으로 쓴다. */
const SIDEBAR_COLLAPSED_STORAGE_KEY = 'pinvi.admin.sidebar.collapsed';
const ADMIN_AREA_FALLBACK = 'Pinvi 관리';
const ADMIN_SHELL_LABELS = {
  openMenu: 'Admin 메뉴 열기',
  closeMenu: 'Admin 메뉴 닫기',
  menu: 'Admin 메뉴',
  collapseRail: 'Admin 메뉴 접기',
  expandRail: 'Admin 메뉴 펼치기',
};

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
  if (viewModel.renderBranch === 'render3') return <AdminGuardView3 />;
  if (viewModel.renderBranch === 'render4') return <AdminGuardView4 viewModel={viewModel} />;
  return null;
}

function adminLoginDestination(
  isLoginPage: boolean,
  query: { isError: boolean; isSuccess: boolean; error: unknown },
  hasMe: boolean,
  hasAdmin: boolean,
) {
  if (isLoginPage) return null;
  if (
    query.isError &&
    query.error instanceof ApiError &&
    (query.error.status === 401 || query.error.status === 404)
  )
    return '/admin/login';
  if (query.isSuccess && hasMe && !hasAdmin) return '/admin/login?reason=forbidden';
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
    const key = adminIdentityQuery(apiClient).queryKey;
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
  // login 페이지 자체는 가드 적용 X (무한 redirect 방지)
  const isLoginPage = pathname === '/admin/login';

  // 역할은 응답을 직접 읽지 않고 공용 해석(useAdminRoles + hasAdminRole, AC-17)으로 정한다.
  // 형식 오류 종류는 여기 한 곳에서만 지표(`pinvi_web_admin_roles_issues_total{issue}`)로 보낸다.
  const { query: meQuery, identity: me, roles } = useAdminIdentity(apiClient, {
    enabled: !isLoginPage,
    onIssue: reportAdminRolesIssue,
  });
  const changed = useAdminScopeChange(meQuery.isSuccess ? me : null, renew);

  const logoutPhase = useRef<'idle' | 'request' | 'confirmed'>('idle');
  useEffect(() => {
    if (isLoginPage) return;
    return adminOpsSession.subscribe(() => {
      // 요청 중에는 다른 탭의 알림을 처리한다. 직접 성공을 알릴 때만 중복 재조회를 생략한다.
      if (logoutPhase.current === 'confirmed') return;
      // 운영 화면의 거부 상태는 유지하고, 일반 관리자 화면도 만료된 권한을 다시 확인한다.
      const identity = { queryKey: adminIdentityQuery(apiClient).queryKey, exact: true };
      if (opsItem(pathname) && queryClient.getQueryData(identity.queryKey) !== undefined) {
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

  // 역할 형식 오류는 접근 거부(로그인 화면)로 보내지 않고 셸 안에서 안내한다.
  const destination = adminLoginDestination(
    isLoginPage,
    meQuery,
    Boolean(me),
    hasAdmin || rolesMalformed,
  );
  if (destination) redirect(destination);

  async function logout() {
    if (logoutPhase.current !== 'idle') return;
    logoutPhase.current = 'request';
    setLoggingOut(true);
    setLogoutError(null);
    try {
      await authApi(apiClient).logout();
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
  if (!me || !(hasAdmin || rolesMalformed)) return { renderBranch: 'render3' as const };

  return {
    renderBranch: 'render4' as const,
    children,
    loggingOut,
    logout,
    logoutError,
    me,
    roles,
    rolesMalformed,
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
function AdminGuardView3() {
  return null;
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
    refetchMe,
    refetchingMe,
    pathname,
  } = viewModel;
  const permitted = !rolesMalformed && canReadOps(roles);
  const selected = opsItem(pathname);
  const navTitle = permitted && selected ? selected : adminNavTitle(pathname);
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
      mainClassName="overflow-x-clip px-4 py-6 sm:px-6 lg:px-8"
      labels={ADMIN_SHELL_LABELS}
      railTone="brand"
      railService="pinvi-admin"
      brand={AdminBrand}
      railFooter={(state) => (
        <AdminRailFooter
          state={state}
          email={me.email}
          roles={roles.roles.filter((role) => role !== 'user')}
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
          pathname={pathname}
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
        ...adminIdentityQuery(apiClient),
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
  scopeKey,
  children,
}: {
  pathname: string;
  hidden: boolean;
  ops: boolean;
  permitted: boolean;
  scopeKey: string;
  children: ReactNode;
}) {
  const verify = useOpsVerify();
  if (hidden) return null;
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
      ariaLabel="Pinvi Admin"
      className="text-kt-text-primary"
      compact="pv"
      brand={
        <span className="inline-flex items-baseline gap-2">
          <span>Pinvi</span>
          <span className="text-xs text-kt-text-secondary">admin</span>
        </span>
      }
    />
  );
}

function AdminRailFooter({
  state,
  email,
  roles,
  rolesStatus,
  loggingOut,
  logout,
  logoutError,
}: {
  state: AdminShellSlotState;
  email: string;
  roles: readonly string[];
  rolesStatus?: 'ok' | 'partial' | 'malformed';
  loggingOut: boolean;
  logout: () => Promise<void>;
  logoutError: string | null;
}) {
  const { collapsed } = state;
  // 공통 계정·권한 표시(AC-6). 관리자 계정은 이메일로 식별하므로 이메일을 그대로 보이고,
  // 역할 키 원문 대신 라벨을 보인다. `user`는 관리자 화면 역할이 아니다.
  return (
    <div className="flex flex-col gap-1">
      <AdminIdentity
        testId="admin-me"
        collapsed={collapsed}
        email={email}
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

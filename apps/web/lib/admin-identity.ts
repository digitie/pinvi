import {
  hasAdminRole,
  parseAdminIdentity,
  type AdminRolesInput,
  type AdminRolesIssueEvent,
} from '@kor-travel/ui/admin-identity';
import { useAdminRoles } from '@kor-travel/ui/admin-roles-notice';
import type { AdminRoleOption } from '@kor-travel/ui/settings-accounts';
import { ApiError, queryKeys } from '@pinvi/api-client';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

/**
 * 로그인한 관리자(`GET /api/auth/session`)를 공용 역할 해석(AC-17)으로 읽는다. 일반 사용자의 `/auth/me`와 관계없다.
 *
 * 관리자 셸은 역할 형식 오류를 "최소 권한 + 안내"로 다루므로 `roles`는 형식을 검사하지 않고 받는다. 해석은
 * `useAdminRoles`/`parseAdminIdentity` + `hasAdminRole`이 한다. 응답의 `roles`를 직접 읽지 않는다.
 */
const adminIdentitySchema = z.object({
  user_id: z.string(),
  username: z.string(),
  roles: z.unknown().optional(),
});
export type AdminIdentityBody = z.infer<typeof adminIdentitySchema>;

async function readAdminIdentity(): Promise<AdminIdentityBody> {
  const response = await fetch('/api/auth/session', {
    cache: 'no-store',
    credentials: 'same-origin',
  });
  if (!response.ok) {
    throw new ApiError('ADMIN_SESSION', '로그인 상태를 확인하지 못했습니다.', response.status);
  }
  return adminIdentitySchema.parse(await response.json());
}

/** 관리자 계정에 줄 수 있는 권한. 서버(`lib/server/admin-auth`)의 권한과 같아야 한다. */
export const ADMIN_ROLE_OPTIONS: readonly AdminRoleOption[] = [
  { id: 'admin', label: '관리자', description: '관리 화면의 모든 일과 계정 관리' },
  { id: 'operator', label: '운영자', description: '운영 화면과 콘텐츠 조회' },
  { id: 'cpo', label: '개인정보 보호책임자', description: '개인정보 열람 요청과 감사 기록' },
];

/** PinVi 고유 역할(기준 역할 viewer·operator·admin 밖). 빠뜨리면 그 역할만 가진 계정이 형식 오류 안내를 본다. */
export const PINVI_APP_ROLES = ['cpo'] as const;

export function adminIdentityQuery() {
  return {
    queryKey: queryKeys.admin.me(),
    queryFn: readAdminIdentity,
  };
}

/**
 * `onIssue`(앱 지표 훅)는 셸(layout) 한 곳에서만 넘긴다 — 여러 화면이 같은 응답을 해석하므로 각자 넘기면 같은 형식 오류가
 * 여러 번 집계된다. layout은 `reportAdminRolesIssue`(`lib/admin-roles-issue-report`, API 지표
 * `pinvi_web_admin_roles_issues_total{issue}`)를 넘긴다.
 *
 * `onIssue`는 세션 응답이 **성공(2xx)한 본문**을 해석했을 때만 부른다. 401·403·5xx·연결 실패에서는 `query.data`가
 * 없고 `pending`도 false라 공용 parser가 `missing`으로 읽는데, 그건 역할 형식 결함이 아니라 요청 실패다(공용 계약도
 * 실패 응답은 이 훅에 넘기지 않는다고 한다 — 화면 처리는 기존 그대로 두고 집계에서만 뺀다).
 *
 * 실패 뒤 성공한 본문도 같은 missing일 수 있다. 공용 훅이 보고 허용 전환을 따로 관찰하고,
 * 보고기는 문서 안에서 같은 묶음을 한 번만 보낸다.
 */
export function useAdminIdentity({
  enabled = true,
  onIssue,
}: { enabled?: boolean; onIssue?: (event: AdminRolesIssueEvent) => void } = {}) {
  const query = useQuery({
    ...adminIdentityQuery(),
    enabled,
    retry: false,
    staleTime: 60_000,
  });
  const roles = useAdminRoles(query.data, {
    appRoles: PINVI_APP_ROLES,
    pending: query.isPending,
    reportEnabled: query.isSuccess,
    onIssue,
  });
  return { query, identity: query.data ?? null, roles };
}

/** 같은 규칙으로 한 번 읽는다(세션 재확인처럼 hook 밖에서 받은 응답). */
export function parsePinviAdminIdentity(body: unknown) {
  return parseAdminIdentity(body, { appRoles: PINVI_APP_ROLES });
}

/** 관리자 화면에 들어올 수 있는 역할 — admin·operator(위계)와 PinVi `cpo`. */
export function canEnterAdmin(roles: AdminRolesInput) {
  return hasAdminRole(roles, 'operator') || hasAdminRole(roles, 'cpo');
}

/** 서버 ops_user·ETL과 같은 역할(admin·operator)만 공용 운영 메뉴를 조회한다. */
export function canReadOps(roles: AdminRolesInput) {
  return hasAdminRole(roles, 'operator');
}

export function isAdmin(roles: AdminRolesInput) {
  return hasAdminRole(roles, 'admin');
}

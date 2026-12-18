import {
  hasAdminRole,
  parseAdminIdentity,
  type AdminRolesInput,
  type AdminRolesIssueEvent,
} from '@kor-travel/ui/admin-identity';
import { useAdminRoles } from '@kor-travel/ui/admin-roles-notice';
import { queryKeys, type ApiClient } from '@pinvi/api-client';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

/**
 * 관리자 identity(`GET /auth/me`)를 공용 역할 해석(AC-17)으로 읽는다.
 *
 * `authApi.me()`는 `roles`를 enum 배열로 엄격히 검사해 형식이 틀리면 응답 전체를 오류로 던진다. 관리자 셸은 역할
 * 형식 오류를 "최소 권한 + 안내"로 다뤄야 하므로 역할 값만 `unknown`으로 받고, 해석은 client에서
 * `useAdminRoles`/`parseAdminIdentity` + `hasAdminRole`이 한다. 응답의 `roles`를 직접 읽지 않는다.
 */

/** PinVi 고유 역할(기준 역할 viewer·operator·admin 밖). 빠뜨리면 그 역할만 가진 계정이 형식 오류 안내를 본다. */
export const PINVI_APP_ROLES = ['user', 'cpo'] as const;

const AdminIdentityBodySchema = z.object({
  user_id: z.string(),
  email: z.string(),
  roles: z.unknown(),
});
export type AdminIdentityBody = z.infer<typeof AdminIdentityBodySchema>;

export function adminIdentityQuery(client: ApiClient) {
  return {
    queryKey: queryKeys.admin.me(),
    queryFn: () => client.request('/auth/me', { method: 'GET', schema: AdminIdentityBodySchema }),
  };
}

/** 형식 오류·모르는 역할 관측. 응답 내용(역할 문자열)은 담지 않는다. */
function reportRolesIssue(event: AdminRolesIssueEvent) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('pinvi:admin-roles-issue', { detail: event }));
}

export function useAdminIdentity(
  client: ApiClient,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const query = useQuery({
    ...adminIdentityQuery(client),
    enabled,
    retry: false,
    staleTime: 60_000,
  });
  const roles = useAdminRoles(query.data, {
    appRoles: PINVI_APP_ROLES,
    pending: query.isPending,
    onIssue: reportRolesIssue,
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

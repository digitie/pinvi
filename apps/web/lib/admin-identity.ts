import {
  hasAdminRole,
  parseAdminIdentity,
  type AdminRolesInput,
  type AdminRolesIssueEvent,
} from '@kor-travel/ui/admin-identity';
import { useAdminRoles } from '@kor-travel/ui/admin-roles-notice';
import { authApi, queryKeys, type ApiClient } from '@pinvi/api-client';
import { useQuery } from '@tanstack/react-query';

/**
 * 관리자 identity(`GET /auth/me`)를 공용 역할 해석(AC-17)으로 읽는다.
 *
 * `authApi.me()`는 `roles`를 enum 배열로 엄격히 검사해 형식이 틀리면 응답 전체를 오류로 던진다. 관리자 셸은 역할
 * 형식 오류를 "최소 권한 + 안내"로 다뤄야 하므로 역할 값만 `unknown`으로 받는 `authApi.adminIdentity()`를 쓰고, 해석은 client에서
 * `useAdminRoles`/`parseAdminIdentity` + `hasAdminRole`이 한다. 응답의 `roles`를 직접 읽지 않는다.
 */

/** PinVi 고유 역할(기준 역할 viewer·operator·admin 밖). 빠뜨리면 그 역할만 가진 계정이 형식 오류 안내를 본다. */
export const PINVI_APP_ROLES = ['user', 'cpo'] as const;

export function adminIdentityQuery(client: ApiClient) {
  return {
    queryKey: queryKeys.admin.me(),
    queryFn: () => authApi(client).adminIdentity(),
  };
}

/**
 * `onIssue`(앱 지표 훅)는 셸(layout) 한 곳에서만 넘긴다 — 여러 화면이 같은 응답을 해석하므로 각자 넘기면 같은 형식 오류가
 * 여러 번 집계된다. layout은 `reportAdminRolesIssue`(`lib/admin-roles-issue-report`, API 지표
 * `pinvi_web_admin_roles_issues_total{issue}`)를 넘긴다.
 *
 * `onIssue`는 `/auth/me`가 **성공(2xx)한 본문**을 해석했을 때만 부른다. 401·403·5xx·연결 실패에서는 `query.data`가
 * 없고 `pending`도 false라 공용 parser가 `missing`으로 읽는데, 그건 역할 형식 결함이 아니라 요청 실패다(공용 계약도
 * 실패 응답은 이 훅에 넘기지 않는다고 한다 — 화면 처리는 기존 그대로 두고 집계에서만 뺀다).
 *
 * 화면용 해석과 별도로 보고용 해석을 하나 더 둔다: 공용 훅은 해석 결과(`status:issues:dropped`)가 바뀔 때만 `onIssue`를
 * 부르므로, 화면용 해석에 그대로 넘기면 실패(`missing`으로 읽힘) 뒤 다시 확인이 성공했는데 본문도 정말 `roles`가 없을 때 결과가
 * 같아 알리지 않는다. 보고용 해석은 성공 본문이 아니면 `pending`이라, 성공하는 순간 결과가 바뀌어 알린다. 같은 문서의
 * 중복은 보고기(`reportAdminRolesIssue`)가 묶음별 1회로 거른다.
 */
export function useAdminIdentity(
  client: ApiClient,
  {
    enabled = true,
    onIssue,
  }: { enabled?: boolean; onIssue?: (event: AdminRolesIssueEvent) => void } = {},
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
  });
  useAdminRoles(query.isSuccess ? query.data : undefined, {
    appRoles: PINVI_APP_ROLES,
    pending: !query.isSuccess,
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

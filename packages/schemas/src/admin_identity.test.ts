import { describe, expect, it } from 'vitest';
import { AdminIdentityBodySchema } from './auth';

// 관리자 셸 identity는 역할 값을 검사하지 않는다 — 형식 오류는 common `useAdminRoles`가 "최소 권한 + 안내"로 다룬다(AC-17).
describe('AdminIdentityBodySchema', () => {
  it.each([
    ['역할 없음', {}],
    ['배열 아님', { roles: 'admin' }],
    ['모르는 역할', { roles: ['superuser'] }],
    ['정상', { roles: ['admin'] }],
  ])('역할 형식과 무관하게 받는다(%s)', (_name, extra) => {
    const parsed = AdminIdentityBodySchema.parse({ user_id: 'u', email: 'a@example.com', ...extra });
    expect(parsed.roles).toEqual((extra as { roles?: unknown }).roles);
  });

  it('식별 필드(user_id·email)는 여전히 필수다', () => {
    expect(AdminIdentityBodySchema.safeParse({ email: 'a@example.com', roles: [] }).success).toBe(
      false,
    );
    expect(AdminIdentityBodySchema.safeParse({ user_id: 'u', roles: [] }).success).toBe(false);
  });
});

'use client';

import {
  AdminLoginPage as CommonAdminLoginPage,
  type AdminLoginResult,
  type LoginSubmission,
} from '@kor-travel/ui/login-form';
import { ApiClient, ApiError, authApi } from '@pinvi/api-client';
import { validateForm } from '@pinvi/domain';
import { LoginRequestSchema } from '@pinvi/schemas';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { canEnterAdmin, parsePinviAdminIdentity } from '@/lib/admin-identity';
import { Suspense } from 'react';

const apiClient = new ApiClient({
  baseUrl: process.env.NEXT_PUBLIC_PINVI_API_URL ?? 'http://localhost:12801',
});

export default function AdminLoginPage() {
  return (
    <Suspense fallback={null}>
      <AdminLoginForm />
    </Suspense>
  );
}

function AdminLoginForm() {
  const queryClient = useQueryClient();
  const search = useSearchParams();

  async function authenticate({ credentials }: LoginSubmission): Promise<AdminLoginResult> {
    const result = validateForm(LoginRequestSchema, {
      email: credentials.username,
      password: credentials.password,
    });
    if (!result.success || !result.data) {
      return {
        ok: false,
        message: Object.values(result.fieldErrors).join(' '),
        field: result.firstField === 'password' ? 'password' : 'username',
      };
    }
    const auth = authApi(apiClient);
    try {
      const user = await auth.login(result.data);
      if (!canEnterAdmin(parsePinviAdminIdentity(user))) {
        await auth.logout().catch(() => undefined);
        queryClient.clear();
        return { ok: false, reason: 'forbidden' };
      }
      return { ok: true };
    } catch (err) {
      if (!(err instanceof ApiError)) return { ok: false };
      if (err.code === 'RESPONSE_SHAPE_INVALID') {
        // 로그인은 됐지만 계정·역할 응답 형식이 틀렸다 — 최소 권한(AC-17): 세션을 남기지 않고 권한 없음으로 끝낸다.
        await auth.logout().catch(() => undefined);
        queryClient.clear();
        return { ok: false, reason: 'forbidden' };
      }
      if (err.code === 'AUTH_INVALID_CREDENTIALS') return { ok: false, reason: 'invalid' };
      if (err.code === 'EMAIL_NOT_VERIFIED') return { ok: false, reason: 'unverified' };
      return { ok: false, status: err.status };
    }
  }

  return (
    <div data-testid="admin-login">
      <CommonAdminLoginPage
        brand="Pinvi Admin"
        surfaceClassName="bg-surface-soft"
        usernameLabel="이메일 또는 아이디"
        description="관리자/운영자/CPO 계정으로 로그인하세요."
        authenticate={authenticate}
        initialError={search.get('reason') === 'forbidden' ? '관리자 권한이 필요합니다.' : undefined}
        onAuthenticated={() => {
          queryClient.clear();
          window.location.replace('/admin');
        }}
        testId="admin-login-form"
      />
    </div>
  );
}

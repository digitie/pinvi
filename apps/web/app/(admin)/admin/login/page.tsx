'use client';

import { AdminLoginPage as CommonAdminLoginPage } from '@kor-travel/ui/login-form';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { ADMIN_BRAND, ADMIN_LOGIN_SURFACE, ADMIN_RAIL_SERVICE } from '@/lib/admin-brand';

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

  return (
    <div data-testid="admin-login">
      <CommonAdminLoginPage
        brand={ADMIN_BRAND}
        railService={ADMIN_RAIL_SERVICE}
        surfaceClassName={ADMIN_LOGIN_SURFACE}
        description="관리자 전용 계정으로 로그인하세요."
        nextPath={search.get('next') ?? undefined}
        onAuthenticated={(next) => {
          queryClient.clear();
          window.location.replace(next);
        }}
        testId="admin-login-form"
      />
    </div>
  );
}

'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { authApi } from '@pinvi/api-client';
import { apiClient } from '@/lib/api';
import { forgetMapSession } from '@/lib/mapSession';
import { pendingProps, useSingleRun } from '@kor-travel/ui/pending';

/** 서버 세션을 종료한 뒤 인증 화면으로 이동한다. */
export function LogoutButton() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  // 로그아웃한 뒤 로그인 화면으로 넘어갈 때까지 진행 중으로 둔다.
  const [leaving, setLeaving] = useState(false);
  const [logout, loggingOut] = useSingleRun(async () => {
    setError(null);
    try {
      await authApi(apiClient).logout();
      forgetMapSession();
      setLeaving(true);
      router.replace('/login');
      router.refresh();
    } catch (err) {
      setError(publicErrorText(err, '로그아웃하지 못했습니다. 다시 시도해 주세요.'));
    }
  });
  const pending = loggingOut || leaving;
  return (
    <div className="space-y-2">
      <button
        type="button"
        {...pendingProps(pending)}
        className="focus-ring min-h-12 rounded-sm border border-(--input-border,var(--color-hairline)) bg-canvas px-4 text-sm font-semibold"
        onClick={() => void logout()}
      >
        {pending ? '로그아웃 중…' : '로그아웃'}
      </button>
      {error && (
        <p role="alert" className="text-sm text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}
    </div>
  );
}

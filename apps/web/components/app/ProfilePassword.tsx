'use client';

import { type SubmitEvent, useState } from 'react';
import { useSingleRun } from '@kor-travel/ui/pending';
import { ErrorText } from '@kor-travel/ui/request-id-note';
import { ApiError } from '@pinvi/api-client';
import { AuthUserSchema, type AuthUser } from '@pinvi/schemas';
import { z } from 'zod';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { UnsavedInput } from '@/components/ui/useDiscardGuard';
import { apiClient } from '@/lib/api';
import { publicFixedErrorText } from '@/lib/errorText';

const resetAccepted = z.object({ accepted: z.literal(true) });

// 메일의 주소로 이동하지 않고 같은 사이트의 재설정 링크에서 일회용 값만 꺼낸다.
function readResetToken(link: string) {
  const url = URL.parse(link);
  if (url?.origin !== window.location.origin || url.pathname !== '/reset-password') return null;
  const token = url.searchParams.get('token');
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

interface ProfilePasswordProps {
  user: AuthUser;
  onReset: (user: AuthUser) => void;
}

export function ProfilePassword({ user, onReset }: ProfilePasswordProps) {
  const [typed, setTyped] = useState(false);
  const [step, setStep] = useState<'request' | 'confirm' | 'done'>('request');
  const [error, setError] = useState<string | null>(null);
  const [requestReset, requesting] = useSingleRun(async () => {
    setError(null);
    try {
      await apiClient.request('/auth/me/password/reset-request', {
        method: 'POST',
        body: JSON.stringify({ email: user.email }),
        schema: resetAccepted,
      });
      setTyped(false);
      setStep('confirm');
    } catch (err) {
      setError(
        publicFixedErrorText(
          err,
          '메일을 요청하지 못했습니다. 페이지를 새로고침하고 로그인 계정을 확인해 주세요.',
        ),
      );
    }
  });

  const [reset, saving] = useSingleRun(async (form: HTMLFormElement) => {
    const fields = new FormData(form);
    const token = readResetToken(String(fields.get('link')));
    const password = String(fields.get('password'));
    if (!token) {
      setError('메일에 있는 비밀번호 재설정 링크를 확인해 주세요.');
      return;
    }
    if (password.length < 8 || password.length > 200) {
      setError('비밀번호는 8~200자로 입력해 주세요.');
      return;
    }
    if (password !== fields.get('confirmation')) {
      setError('새 비밀번호가 일치하지 않습니다.');
      return;
    }
    setError(null);
    try {
      const account = await apiClient.request('/auth/me/password/reset', {
        method: 'POST',
        body: JSON.stringify({ expected_user_id: user.user_id, token, new_password: password }),
        schema: AuthUserSchema,
      });
      form.reset();
      setStep('done');
      onReset(account);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ACCOUNT_CHANGED') {
        form.reset();
        setStep('request');
        setError('로그인 계정이 변경되었습니다. 페이지를 새로고침하고 계정을 확인해 주세요.');
        return;
      }
      setError(
        publicFixedErrorText(
          err,
          '현재 계정의 재설정 링크인지 확인해 주세요. 링크가 만료됐다면 메일을 다시 요청해 주세요.',
        ),
      );
    }
  });

  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    void reset(event.currentTarget);
  }

  return (
    <section
      id="password"
      tabIndex={-1}
      aria-labelledby="password-heading"
      className="scroll-mt-6 space-y-3 border-t border-hairline pt-6"
    >
      <h2 id="password-heading" className="text-lg font-semibold text-ink">
        {user.has_password ? '비밀번호 변경' : '비밀번호 설정'}
      </h2>
      {!user.email_verified_at ? (
        <p className="text-sm text-muted">이메일 인증을 마친 뒤 비밀번호를 설정할 수 있습니다.</p>
      ) : step === 'confirm' ? (
        <form
          method="post"
          className="space-y-2"
          onSubmit={onSubmit}
          onInput={(event) => {
            const fields = [...new FormData(event.currentTarget).values()];
            setTyped(fields.some((value) => value !== ''));
          }}
        >
          <UnsavedInput unsaved={typed} busy={saving} />
          <p role="status" className="text-sm text-muted wrap-anywhere">
            {user.email}에서 직접 요청한 메일을 열고 ‘비밀번호 재설정’ 버튼의 링크 주소를 복사해
            붙여 넣으세요. 다른 사람이 보낸 링크는 사용하지 마세요.
          </p>
          <FormField
            id="profile-reset-link"
            name="link"
            label="재설정 링크"
            type="password"
            autoComplete="off"
            required
          />
          <FormField
            id="profile-new-password"
            name="password"
            label="새 비밀번호"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={200}
            hint="8~200자"
            required
          />
          <FormField
            id="profile-password-confirmation"
            name="confirmation"
            label="새 비밀번호 확인"
            type="password"
            autoComplete="new-password"
            required
          />
          <p className="text-sm text-muted">저장하면 다른 기기에서 로그아웃됩니다.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" loading={saving}>
              비밀번호 저장
            </Button>
            <Button
              variant="secondary"
              size="sm"
              aria-disabled={saving}
              onClick={() => {
                if (saving) return;
                setError(null);
                setStep('request');
              }}
            >
              취소
            </Button>
          </div>
        </form>
      ) : (
        <>
          {step === 'done' ? (
            <p role="status" className="text-sm text-success-text">
              새 비밀번호를 저장했습니다.
            </p>
          ) : (
            <p className="text-sm text-muted wrap-anywhere">
              {user.email}로 받은 링크로 새 비밀번호를 설정할 수 있습니다.
            </p>
          )}
          <Button
            size="sm"
            variant="secondary"
            className="max-w-full whitespace-normal! wrap-anywhere"
            loading={requesting}
            onClick={() => void requestReset()}
          >
            비밀번호 재설정 메일 받기
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}
    </section>
  );
}

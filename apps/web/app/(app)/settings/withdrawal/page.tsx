'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useSingleRun } from '@kor-travel/ui/pending';
import { ErrorText } from '@kor-travel/ui/request-id-note';
import { ApiError, authApi, userApi } from '@pinvi/api-client';
import type { AuthUser } from '@pinvi/schemas';
import { FormField } from '@/components/forms/FormField';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { apiClient } from '@/lib/api';
import { publicFixedErrorText } from '@/lib/errorText';
import { legalDocHref } from '@/lib/legalDocLinks';
import { forgetMapSession } from '@/lib/mapSession';

import {
  withdrawalPhrase as confirmation,
  withdrawalFailure,
  sameWithdrawalAccount,
} from '@pinvi/domain';

function withdrawalError(error: unknown) {
  if (error instanceof ApiError && (error.status === 403 || error.status === 409))
    return withdrawalFailure(error.status);
  return publicFixedErrorText(error, withdrawalFailure());
}

export default function WithdrawalPage() {
  const router = useRouter();
  const trigger = useRef<HTMLButtonElement>(null);
  const [phrase, setPhrase] = useState('');
  const [account, setAccount] = useState<Pick<AuthUser, 'user_id' | 'email'> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const matches = phrase === confirmation;

  const [review, checking] = useSingleRun(async () => {
    if (!matches || account || completed) return;
    setError(null);
    try {
      const { user_id, email } = await authApi(apiClient).me();
      setAccount({ user_id, email });
    } catch (err) {
      setError(publicFixedErrorText(err, '탈퇴할 계정을 확인하지 못했습니다. 다시 시도해 주세요.'));
    }
  });

  const [withdraw, withdrawing] = useSingleRun(async () => {
    if (!matches || !account || completed) return;
    let current: AuthUser;
    try {
      current = await authApi(apiClient).me();
    } catch (err) {
      setAccount(null);
      setError(publicFixedErrorText(err, '계정을 다시 확인하지 못해 탈퇴 신청을 중단했습니다.'));
      return;
    }
    // 다른 탭에서 로그인 계정이 바뀌었다면 새 계정으로 탈퇴를 이어 가지 않는다.
    if (!sameWithdrawalAccount(account, current)) {
      setAccount(null);
      setPhrase('');
      setError('로그인 계정이 변경되었습니다. 내 정보에서 계정을 다시 확인해 주세요.');
      return;
    }
    try {
      await userApi(apiClient).deleteMe();
    } catch (err) {
      setAccount(null);
      setError(withdrawalError(err));
      return;
    }
    // 탈퇴 응답에서 세션 쿠키를 지우므로 로그아웃 요청을 추가로 보내지 않는다.
    setCompleted(true);
    forgetMapSession();
    router.replace('/login');
    router.refresh();
  });

  if (completed) {
    return (
      <div className="space-y-4">
        <p role="status" className="text-2xl font-bold text-ink">
          회원 탈퇴 신청이 접수되었습니다.
        </p>
        <ButtonLink href="/login" variant="secondary">
          로그인 화면으로 이동
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-ink">회원 탈퇴 신청</h1>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-ink">탈퇴 전에 확인해 주세요</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-body">
          <li>
            신청 즉시 모든 기기에서 로그아웃되고 다시 로그인할 수 없습니다. Telegram 알림 연결도
            삭제됩니다.
          </li>
          <li>
            30일의 복구 유예 기간이 지나면 계정 정보를 삭제하거나 개인을 알아볼 수 없도록
            처리합니다.
          </li>
          <li>
            유예 기간이 끝나면 내가 소유한 여행은 가입을 마친 동행에게 넘어갑니다. 동행이 없는
            여행은 휴지통으로 옮겨집니다.
          </li>
        </ul>
        <Link
          className="focus-ring inline-flex min-h-12 items-center text-sm font-semibold text-ink underline underline-offset-4"
          href={legalDocHref('privacy-policy')}
        >
          개인정보 보관 및 파기 기준 보기
        </Link>
      </section>
      <div className="space-y-3 border-t border-hairline pt-6">
        <FormField
          id="withdrawal-confirmation"
          label="탈퇴 확인 문구"
          hint={`계속하려면 띄어쓰기를 포함해 ‘${confirmation}’를 입력해 주세요.`}
          autoComplete="off"
          spellCheck={false}
          value={phrase}
          readOnly={checking || account !== null}
          onChange={(event) => {
            setPhrase(event.target.value);
            setError(null);
          }}
        />
        {error && (
          <p role="alert" className="text-sm text-error-text">
            <ErrorText>{error}</ErrorText>
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/settings" variant="secondary">
            내 정보로 돌아가기
          </ButtonLink>
          <Button
            ref={trigger}
            variant="danger"
            disabled={!matches}
            loading={checking}
            onClick={() => void review()}
          >
            탈퇴 신청 계속하기
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={account !== null}
        tone="danger"
        title="회원 탈퇴를 신청할까요?"
        description={
          <>
            <span className="mb-2 block font-semibold text-ink wrap-anywhere">
              탈퇴할 계정 · {account?.email}
            </span>
            신청하면 모든 기기에서 즉시 로그아웃되고 Telegram 알림 연결이 삭제됩니다.
          </>
        }
        confirmLabel="회원 탈퇴 신청 확정"
        cancelLabel="취소"
        busy={withdrawing}
        onCancel={() => setAccount(null)}
        onConfirm={() => void withdraw()}
        returnFocusRef={trigger}
        testId="withdrawal-confirm"
      />
    </div>
  );
}

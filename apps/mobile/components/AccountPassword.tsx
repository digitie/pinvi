import { useEffect, useState, useRef, type RefObject } from 'react';
import { ApiError } from '@pinvi/api-client';
import { accountPasswordError, accountProfileApi, accountResetToken } from '@pinvi/domain';
import { z } from 'zod';
import { AuthUserSchema, RegisterRequestSchema, type AuthUser } from '@pinvi/schemas';
import { apiClient, sharedApiClient } from '../lib/api';
import { accountWebOrigin } from '../lib/accountWeb';
import { useAuth } from '../lib/auth';
import { useAuthStore } from '../lib/stores';
import { useBack, useDiscard, useDiscardPage } from '../lib/useBack';
import { Button, Card, ErrorBanner, Field, Muted, Subheading } from './ui';
import { ResendVerification } from './ResendVerification';

type PasswordProps =
  | { user: AuthUser; initialEmail?: never; onReturn?: never; stepRef?: never }
  | {
      user?: never;
      initialEmail: string;
      onReturn: () => void;
      /** 창 안에서 쓸 때, 그 창의 뒤로가 부를 되돌리기. */
      stepRef?: RefObject<(() => void) | null>;
    };

function usePasswordReset(user: AuthUser | undefined, initialEmail = '') {
  const [email, setEmail] = useState(initialEmail);
  const [field, setField] = useState<'email' | ResetField>();

  const [sent, setSent] = useState(false);
  const [saved, setSaved] = useState(false);
  const [fields, setFields] = useState(emptyFields);
  function edit(patch: Partial<typeof emptyFields>) {
    setFields((current) => ({ ...current, ...patch }));
    setError(null);
  }
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const current = () =>
    user
      ? useAuthStore.getState().authenticatedUserId === user.user_id
      : !useAuthStore.getState().authenticatedUserId;
  async function submit(request: boolean) {
    if (locked.current || !current()) return;
    setField(undefined);
    if (request && !user && !RegisterRequestSchema.shape.email.safeParse(email.trim()).success) {
      setField('email');
      setError('올바른 이메일 주소를 입력해 주세요.');
      return;
    }
    locked.current = true;
    setBusy(true);
    setError(null);
    try {
      if (request) {
        await requestReset(user, email.trim());
        setFields(emptyFields);
        setSent(true);
        return;
      }
      const result = validateReset(fields);
      if ('error' in result) {
        setField(result.field);
        setError(result.error);
        return;
      }
      const account = await savePassword(user, result.token, fields.password);
      setFields(emptyFields);
      if (current() && (!user || account.user_id === user.user_id)) setSaved(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ACCOUNT_CHANGED') {
        setFields(emptyFields);
        setSent(false);
        setError('로그인 계정이 변경되었습니다. 계정을 확인해 주세요.');
      } else
        setError(
          request
            ? '메일을 요청하지 못했습니다. 다시 시도해 주세요.'
            : '현재 계정의 링크를 확인해 주세요. 만료됐다면 메일을 다시 요청해 주세요.',
        );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function changeEmail(value: string) {
    setEmail(value);
    setSent(false);
    setFields(emptyFields);
    setError(null);
  }
  return {
    email,
    changeEmail,
    field,
    error,
    setError,
    sent,
    saved,
    fields,
    edit,
    busy,
    current,
    submit,
  };
}

export function AccountPassword({ user, initialEmail, onReturn, stepRef }: PasswordProps) {
  const { logout } = useAuth();
  const reset = usePasswordReset(user, initialEmail);
  const { field, error, setError, saved, busy, current } = reset;
  const draft = { dirty: Object.values(reset.fields).some(Boolean), busy };
  const guard = useDiscard(draft);
  const back = () => {
    if (onReturn) guard(onReturn);
  };
  useBack(!!onReturn && !stepRef, back);
  useDiscardPage(onReturn ? { dirty: false } : draft);
  useEffect(() => {
    if (!stepRef) return;
    stepRef.current = back;
    return () => {
      stepRef.current = null;
    };
  });
  return (
    <Card className="gap-3 rounded-pv-group!">
      {user && <Subheading>{user.has_password ? '비밀번호 변경' : '비밀번호 설정'}</Subheading>}
      <ErrorBanner message={field ? null : error} />
      {user && !user.email_verified_at ? (
        <>
          <Muted>이메일 인증을 먼저 완료해 주세요.</Muted>
          <ResendVerification email={user.email} />
        </>
      ) : saved ? (
        <>
          <Muted>비밀번호를 저장했습니다. 새 비밀번호로 다시 로그인해 주세요.</Muted>
          <Button
            label="다시 로그인"
            onPress={() => {
              if (onReturn) return onReturn();
              if (current())
                void logout().catch(() => setError('로그아웃하지 못했습니다. 다시 시도해 주세요.'));
            }}
          />
        </>
      ) : (
        <ResetRequest user={user} reset={reset} />
      )}
      {onReturn && !saved && (
        // 저장하는 동안에는 `back`이 스스로 아무 일도 하지 않는다.
        <Button label="로그인으로 돌아가기" variant="ghost" onPress={back} />
      )}
    </Card>
  );
}

const emptyFields = { link: '', password: '', confirmation: '' };
type ResetField = keyof typeof emptyFields;

function validateReset({
  link,
  password,
  confirmation,
}: typeof emptyFields): { token: string } | { field: ResetField; error: string } {
  const token = accountResetToken(link, accountWebOrigin());
  if (!token) return { field: 'link', error: '메일에 있는 비밀번호 재설정 링크를 확인해 주세요.' };
  const error = accountPasswordError(password, confirmation);
  if (error)
    return { field: accountPasswordError(password, password) ? 'password' : 'confirmation', error };
  return { token };
}

function requestReset(user: AuthUser | undefined, email: string) {
  if (user) return accountProfileApi(apiClient).requestPassword(user.email);
  return sharedApiClient.request('/auth/password/reset-request', {
    method: 'POST',
    body: JSON.stringify({ email }),
    schema: z.object({ accepted: z.literal(true) }),
  });
}

function savePassword(user: AuthUser | undefined, token: string, password: string) {
  if (user) return accountProfileApi(apiClient).resetPassword(user.user_id, token, password);
  return sharedApiClient.request('/auth/password/reset', {
    method: 'POST',
    body: JSON.stringify({ token, new_password: password }),
    schema: AuthUserSchema,
  });
}

function ResetFields({
  email,
  fields,
  edit,
  busy,
  field,
  error,
  save,
}: {
  email: string;
  fields: typeof emptyFields;
  edit: (patch: Partial<typeof emptyFields>) => void;
  busy: boolean;
  field: ResetField | 'email' | undefined;
  error: string | null;
  save: () => void;
}) {
  const input = (name: ResetField) => ({
    value: fields[name],
    onChangeText: (value: string) => edit({ [name]: value }),
    error: field === name ? (error ?? undefined) : undefined,
    secureTextEntry: true,
    editable: !busy,
  });
  return (
    <>
      <Muted>
        등록된 주소라면 {email}에서 메일을 확인하고 비밀번호 재설정 링크를 복사해 붙여 넣어 주세요.
      </Muted>
      <Field
        label="비밀번호 재설정 링크"
        {...input('link')}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
      />
      <Field label="새 비밀번호" {...input('password')} autoComplete="new-password" />
      <Field label="새 비밀번호 확인" {...input('confirmation')} autoComplete="new-password" />
      <Muted className="rounded-pv-control bg-success-bg p-3 text-success-text!">
        저장하면 모든 기존 기기 세션이 종료됩니다.
      </Muted>
      <Button label="비밀번호 저장" onPress={save} disabled={busy} />
    </>
  );
}

function ResetRequest({
  user,
  reset,
}: {
  user: AuthUser | undefined;
  reset: ReturnType<typeof usePasswordReset>;
}) {
  const { email, changeEmail, field, error, sent, fields, edit, busy, submit } = reset;
  return (
    <>
      {!user && (
        <Field
          label="이메일"
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
          value={email}
          editable={!busy}
          error={field === 'email' ? (error ?? undefined) : undefined}
          onChangeText={changeEmail}
        />
      )}
      {sent && (
        <ResetFields
          email={user?.email ?? email.trim()}
          fields={fields}
          edit={edit}
          busy={busy}
          field={field}
          error={error}
          save={() => submit(false)}
        />
      )}
      <Button
        label={sent ? '재설정 메일 다시 보내기' : '비밀번호 재설정 메일 받기'}
        onPress={() => submit(true)}
        variant={sent || user ? 'secondary' : 'primary'}
        disabled={busy}
      />
    </>
  );
}

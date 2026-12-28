import { useState, useRef } from 'react';
import { ApiError } from '@pinvi/api-client';
import { accountPasswordError, accountProfileApi, accountResetToken } from '@pinvi/domain';
import type { AuthUser } from '@pinvi/schemas';
import { apiClient } from '../lib/api';
import { accountWebOrigin } from '../lib/accountWeb';
import { useAuth } from '../lib/auth';
import { useAuthStore } from '../lib/stores';
import { Button, Card, ErrorBanner, Field, Muted, Subheading } from './ui';
import { ResendVerification } from './ResendVerification';

export function AccountPassword({ user }: { user: AuthUser }) {
  const { logout } = useAuth();
  const [sent, setSent] = useState(false);
  const [saved, setSaved] = useState(false);
  const [link, setLink] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const current = () => useAuthStore.getState().authenticatedUserId === user.user_id;
  function clear() {
    setLink('');
    setPassword('');
    setConfirmation('');
  }
  async function submit(request: boolean) {
    if (locked.current || !current()) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    try {
      const service = accountProfileApi(apiClient);
      if (request) {
        await service.requestPassword(user.email);
        clear();
        setSent(true);
        return;
      }
      const token = accountResetToken(link, accountWebOrigin());
      if (!token) {
        setError('메일에 있는 비밀번호 재설정 링크를 확인해 주세요.');
        return;
      }
      const problem = accountPasswordError(password, confirmation);
      if (problem) {
        setError(problem);
        return;
      }
      const account = await service.resetPassword(user.user_id, token, password);
      clear();
      if (current() && account.user_id === user.user_id) setSaved(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ACCOUNT_CHANGED') {
        clear();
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
  return (
    <Card className="gap-3">
      <Subheading>{user.has_password ? '비밀번호 변경' : '비밀번호 설정'}</Subheading>
      <ErrorBanner message={error} />
      {!user.email_verified_at ? (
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
              if (current())
                void logout().catch(() => setError('로그아웃하지 못했습니다. 다시 시도해 주세요.'));
            }}
          />
        </>
      ) : (
        <>
          {sent && (
            <>
              <Muted>
                {user.email}에서 요청한 메일의 비밀번호 재설정 링크를 복사해 붙여 넣어 주세요.
              </Muted>
              <Field
                label="비밀번호 재설정 링크"
                value={link}
                onChangeText={setLink}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                editable={!busy}
              />
              <Field
                label="새 비밀번호"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete="new-password"
                editable={!busy}
              />
              <Field
                label="새 비밀번호 확인"
                value={confirmation}
                onChangeText={setConfirmation}
                secureTextEntry
                editable={!busy}
              />
              <Muted>저장하면 모든 기존 기기 세션이 종료됩니다.</Muted>
              <Button label="비밀번호 저장" onPress={() => submit(false)} disabled={busy} />
            </>
          )}
          <Button
            label={sent ? '재설정 메일 다시 보내기' : '비밀번호 재설정 메일 받기'}
            onPress={() => submit(true)}
            variant="secondary"
            disabled={busy}
          />
        </>
      )}
    </Card>
  );
}

import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { ApiError } from '@pinvi/api-client';
import { accountProviders, safeExternalUrl } from '@pinvi/domain';
import type { AuthUser, OAuthProvider } from '@pinvi/schemas';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAuthStore } from '../lib/stores';
import { useBack } from '../lib/useBack';
import { Badge, Body, Button, Card, ErrorBanner, Muted, Subheading } from './ui';

type Provider = OAuthProvider['provider'];
export function AccountConnections({ user }: { user: AuthUser }) {
  const { refreshUser } = useAuth();
  const providers = useQuery({
    queryKey: ['profile-providers', user.user_id],
    queryFn: () => api.auth.oauthProviders(),
    retry: false,
  });
  const [confirm, setConfirm] = useState<Provider | null>(null);
  useBack(confirm !== null, () => setConfirm(null));
  const [checking, setChecking] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const current = () => useAuthStore.getState().authenticatedUserId === user.user_id;
  async function change(provider: Provider, action: 'link' | 'unlink' | 'check') {
    if (!current() || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    setConfirm(null);
    try {
      if (action === 'unlink') {
        await api.auth.unlinkOAuth(provider);
      } else {
        if (action === 'link') {
          const result = await api.auth.linkOAuth(provider, { return_to: '/profile' });
          const url = safeExternalUrl(result.authorize_url);
          if (!url || !url.startsWith('https://')) throw new Error('Invalid OAuth URL');
          if (!current()) return;
          setChecking(provider);
          // Android returns immediately. Verify through /auth/me, never via the login exchange.
          const opened = await WebBrowser.openBrowserAsync(url);
          if (opened.type === 'opened') return;
        }
        if (!current()) return;
        const me = await api.auth.me();
        if (!current() || me.user_id !== user.user_id) return;
        if (!me.oauth_identities.some((i) => i.provider === provider)) {
          setError('연결을 확인하지 못했습니다. 브라우저에서 인증을 마친 뒤 다시 확인해 주세요.');
          return;
        }
        setChecking(null);
      }
      if (current()) await refreshUser();
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === 'OAUTH_UNLINK_LAST_CREDENTIAL'
          ? '마지막 로그인 수단은 해제할 수 없습니다. 비밀번호를 먼저 설정해 주세요.'
          : '소셜 계정 연결 상태를 변경하지 못했습니다. 다시 시도해 주세요.',
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <Card className="gap-3 rounded-pv-group!">
      <Subheading>연결 계정</Subheading>
      <ErrorBanner message={error} />
      {providers.isError && (
        <Button
          variant="secondary"
          label="연결 가능한 계정 다시 불러오기"
          onPress={() => void providers.refetch()}
        />
      )}
      {accountProviders(providers.data?.providers ?? [], user.oauth_identities).map(
        ({ provider, label, enabled, identity }) => {
          if (identity)
            return (
              <View key={provider} className="gap-2">
                <View className="flex-row items-center gap-2">
                  <Body className="flex-1">
                    {[label, identity.provider_email ?? identity.display_name]
                      .filter(Boolean)
                      .join(' · ')}
                  </Body>
                  <Badge label="연결됨" className="rounded-full! bg-primary-tint! px-3! py-1!" />
                </View>
                {!user.has_password ? (
                  <Muted className="rounded-pv-control bg-success-bg p-3 text-success-text!">
                    비밀번호를 먼저 설정해야 {label} 연결을 해제할 수 있습니다.
                  </Muted>
                ) : confirm === provider ? (
                  <>
                    <Muted>{label} 계정 연결을 해제할까요?</Muted>
                    <Button
                      label="연결 해제 확인"
                      variant="danger"
                      onPress={() => change(provider, 'unlink')}
                    />
                    <Button label="취소" variant="secondary" onPress={() => setConfirm(null)} />
                  </>
                ) : (
                  <Button
                    label={label + ' 연결 해제'}
                    disabled={busy}
                    variant="secondary"
                    onPress={() => setConfirm(provider)}
                  />
                )}
              </View>
            );
          if (!enabled) return null;
          return (
            <View key={provider} className="gap-2">
              <Button
                label={label + ' 연결'}
                variant="secondary"
                disabled={busy}
                onPress={() => change(provider, 'link')}
              />
              {checking === provider && (
                <Button
                  label={label + ' 연결 상태 확인'}
                  variant="tonal"
                  disabled={busy}
                  onPress={() => change(provider, 'check')}
                />
              )}
            </View>
          );
        },
      )}
      {providers.isSuccess &&
        !providers.data.providers.some((p) => p.enabled) &&
        !user.oauth_identities.length && <Muted>연결 가능한 소셜 계정이 없습니다.</Muted>}
    </Card>
  );
}

import { KeyRound } from 'lucide-react-native';
import { Select } from '../../../components/settings/Select';
import { LegalLinks } from '../../../components/settings/LegalLinks';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Alert } from '../../../lib/alert';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { McpToken } from '@pinvi/schemas';
import { friendlyErrorText } from '@pinvi/domain';
import { api } from '../../../lib/api';
import { useDiscardPage } from '../../../lib/useBack';
import { useOnceVisible } from '../../../lib/useOnceVisible';
import { confirmDestructive } from '../../../lib/confirm';
import {
  Badge,
  Body,
  Button,
  Card,
  ErrorView,
  Field,
  Loading,
  Muted,
  Screen,
  Subheading,
} from '../../../components/ui';

const MCP_KEY = ['mcp-tokens'] as const;

const EXPIRY_OPTIONS = [
  { value: '30', label: '30일' },
  { value: '7', label: '7일' },
  { value: '90', label: '90일' },
  { value: 'never', label: '무기한' },
] as const;
type ExpiryValue = (typeof EXPIRY_OPTIONS)[number]['value'];

function addDays(days: number): string {
  const expires = new Date();
  expires.setDate(expires.getDate() + days);
  return expires.toISOString();
}

function tokenStatus(token: McpToken): string {
  if (token.revoked_at) return '회수됨';
  if (token.expires_at && new Date(token.expires_at).getTime() <= Date.now()) return '만료됨';
  return '사용 중';
}

/** MCP 토큰 — 웹 `(app)/settings/mcp-tokens` 대응. 발급(원문 1회 표시) + 회수. */
export default function McpTokensSettingsScreen() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('Claude Desktop');
  const [expiry, setExpiry] = useState<ExpiryValue>('30');
  const [issued, setIssued] = useState<string | null>(null);
  const { draft, guard, copied, copy } = useOnceVisible(issued, '토큰');
  useDiscardPage(draft);

  const tokensQuery = useQuery({ queryKey: MCP_KEY, queryFn: () => api.user.listMcpTokens() });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: MCP_KEY });

  const issueMutation = useMutation({
    gcTime: 0,
    mutationFn: () =>
      api.user.issueMcpToken(
        expiry === 'never'
          ? { name, expires_at: null }
          : { name, expires_at: addDays(Number(expiry)) },
      ),
    onSuccess: (created) => {
      setIssued(created.token);
      void invalidate();
    },
    onError: (err) => Alert.alert('발급 실패', friendlyErrorText(err)),
  });

  const revokeMutation = useMutation({
    mutationFn: (tokenId: string) => api.user.revokeMcpToken(tokenId),
    onSuccess: () => invalidate(),
    onError: (err) => Alert.alert('회수 실패', friendlyErrorText(err)),
  });

  const onRevoke = (token: McpToken) => {
    confirmDestructive({
      title: 'MCP 토큰 회수',
      message: `"${token.name}" 토큰을 회수할까요? 이 토큰을 쓰는 MCP 클라이언트는 즉시 연결이 끊기며 되돌릴 수 없습니다.`,
      confirmLabel: '회수',
      onConfirm: () => revokeMutation.mutate(token.token_id),
    });
  };

  return (
    <Screen hasHeader>
      <View className="gap-5 py-2">
        <View className="gap-4">
          <Field label="토큰 이름" value={name} onChangeText={setName} maxLength={120} />
          <Select label="만료" options={EXPIRY_OPTIONS} value={expiry} onChange={setExpiry} />
          <Button
            icon={KeyRound}
            label="토큰 발급"
            disabled={!name.trim()}
            onPress={() => guard(() => issueMutation.mutate())}
            loading={issueMutation.isPending}
          />

          {issued ? (
            <View className="gap-1.5 rounded-pv-group bg-success-bg p-4">
              <Body className="text-success-text">발급된 토큰 (지금만 표시됩니다):</Body>
              <Text selectable className="font-mono text-sm text-success-text">
                {issued}
              </Text>
              <Button label={copied ? '복사됨' : '토큰 복사'} onPress={copy} variant="secondary" />
              <Button
                label="토큰 원문 숨기기"
                onPress={() =>
                  guard(() => {
                    setIssued(null);
                    issueMutation.reset();
                  })
                }
                variant="secondary"
              />
            </View>
          ) : null}
        </View>
        <Muted className="rounded-pv-control bg-primary-tint p-4 text-ink!">
          토큰 원문은 다른 사람과 공유하지 마세요.
        </Muted>
        <Subheading className="pt-2">발급한 토큰</Subheading>

        {tokensQuery.isPending ? (
          <Loading />
        ) : tokensQuery.isError ? (
          <ErrorView
            message={friendlyErrorText(tokensQuery.error)}
            onRetry={() => tokensQuery.refetch()}
          />
        ) : tokensQuery.data.length === 0 ? (
          <Muted>발급한 토큰이 없습니다. 위에서 이름을 입력해 새 토큰을 만들 수 있습니다.</Muted>
        ) : (
          <View className="gap-3">
            {tokensQuery.data.map((token) => {
              const revoked = Boolean(token.revoked_at);
              return (
                <Card key={token.token_id} className="gap-2 rounded-pv-group!">
                  <View className="flex-row items-center gap-2">
                    <Subheading className="flex-1">{token.name}</Subheading>
                    <Badge
                      label={tokenStatus(token)}
                      className="rounded-full! bg-primary-tint! px-3! py-1!"
                    />
                  </View>

                  <View className="flex-row flex-wrap items-center justify-between gap-2">
                    <Muted>
                      만료일 · {token.expires_at ? token.expires_at.slice(0, 10) : '무기한'}
                    </Muted>
                    {!revoked ? (
                      <Button
                        label="회수"
                        variant="danger"
                        loading={
                          revokeMutation.isPending && revokeMutation.variables === token.token_id
                        }
                        disabled={revokeMutation.isPending}
                        onPress={() => onRevoke(token)}
                      />
                    ) : null}
                  </View>
                </Card>
              );
            })}
          </View>
        )}
      </View>
      <LegalLinks />
    </Screen>
  );
}

import { Send, UserRound, X } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { useRecentInviteEmails } from '@pinvi/hooks';
import { useAuth } from '../lib/auth';
import { PeriodField } from './PeriodField';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Alert } from '../lib/alert';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import type { TripView, TripShareLinkVisibility, TripCompanionRole } from '@pinvi/schemas';
import {
  friendlyErrorText,
  SHARE_VISIBILITY_LABEL,
  SHARE_STATUS_LABEL,
  shareLinkStatus,
  tripShareExpiry,
  tripInviteError,
} from '@pinvi/domain';
import { api } from '../lib/api';
import { useDiscardPage } from '../lib/useBack';
import { useOnceVisible } from '../lib/useOnceVisible';
import { roleLabels } from '../lib/invites';
import { TripInvites } from './TripInvites';
import { Button, Card, ChipGroup, ErrorBanner, Field, Muted, Subheading } from './ui';

async function inviteStorage() {
  return (await import('@react-native-async-storage/async-storage')).default;
}

export function OwnerSharing({
  tripId,
  view,
  section,
}: {
  section?: 'invite' | 'share';
  tripId: string;
  view: TripView;
}) {
  const { share_links, companions } = view;
  const [tab, setTab] = useState<'share' | 'invite'>('share');
  const queryClient = useQueryClient();
  // url/token은 생성 시 1회만 내려온다(share_links 목록엔 없음) → 화면에 보존.
  const [visibility, setVisibility] = useState<TripShareLinkVisibility>('view_only');
  const [date, setDate] = useState('');
  const expiry = tripShareExpiry(date);
  const [issuedShareUrl, setIssuedShareUrl] = useState<string | null>(null);
  const { draft, guard, copied, copy, share } = useOnceVisible(issuedShareUrl, '링크');
  useDiscardPage(draft);
  const createShareMutation = useMutation({
    gcTime: 0,
    mutationFn: () => {
      const result = tripShareExpiry(date);
      if (result.error) throw new Error(result.error);
      return api.trips.createShareToken(tripId, { visibility, expires_at: result.expires_at });
    },
    onSuccess: (link) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
      setIssuedShareUrl(link.url);
      setDate('');
    },
    onError: (err) => Alert.alert('생성 실패', friendlyErrorText(err)),
  });
  useDiscardPage({ dirty: !!date, busy: createShareMutation.isPending });

  const revokeShareMutation = useMutation({
    mutationFn: (shareId: string) => api.trips.revokeShareToken(tripId, shareId),
    onSuccess: () => {
      setIssuedShareUrl(null);
      return queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
    },
    onError: (err) => Alert.alert('해제 실패', friendlyErrorText(err)),
  });

  // 파괴적 동작 — 해제 전 확인.
  function confirmRevoke(shareId: string) {
    Alert.alert(
      '공유 링크 해제',
      '이 공유 링크를 해제하면 더 이상 접근할 수 없습니다. 계속할까요?',
      [
        { text: '취소', style: 'cancel' },
        { text: '해제', style: 'destructive', onPress: () => revokeShareMutation.mutate(shareId) },
      ],
    );
  }

  return (
    <>
      {!section && (
        <ChipGroup
          label="공유"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'share', label: '보기 링크' },
            { value: 'invite', label: '동행 초대' },
          ]}
        />
      )}
      {(section ?? tab) === 'invite' ? (
        <>
          <EmailInvite tripId={tripId} companions={companions} />
          <TripInvites tripId={tripId} companions={companions} />
        </>
      ) : (
        <Card className="gap-3">
          <Subheading>공유 링크</Subheading>
          <Muted>
            링크를 받은 사람은 설정한 권한으로 여행을 열 수 있어요. 동행으로 추가하려면 동행 초대를
            이용하세요.
          </Muted>
          <ChipGroup<TripShareLinkVisibility>
            label="공유 권한"
            value={visibility}
            onChange={setVisibility}
            options={(['view_only', 'comment', 'edit'] as const).map((value) => ({
              value,
              label: SHARE_VISIBILITY_LABEL[value],
            }))}
          />
          <PeriodField
            label="만료일 (선택, 한국 시간)"
            value={date}
            onChangeText={setDate}
            error={expiry.error ?? undefined}
          />
          <Button
            label="공유 링크 만들기"
            disabled={!!expiry.error || revokeShareMutation.isPending}
            onPress={() => {
              guard(() => {
                setIssuedShareUrl(null);
                createShareMutation.mutate();
              });
            }}
            loading={createShareMutation.isPending}
          />
          <Subheading>
            공유 링크 관리 · 사용 중{' '}
            {share_links.filter((link) => shareLinkStatus(link) === 'active').length}개
          </Subheading>
          {share_links.length === 0 ? (
            <Muted>아직 공유 링크가 없습니다.</Muted>
          ) : (
            share_links.map((link) => {
              const state = shareLinkStatus(link);
              return (
                <View
                  key={link.share_id}
                  className="flex-row items-center gap-2 rounded-pv-control bg-canvas p-3"
                >
                  <View className="flex-1">
                    <Text className="text-sm text-ink">
                      {SHARE_VISIBILITY_LABEL[link.visibility] ?? link.visibility}
                    </Text>
                    <Muted>
                      {state !== 'active'
                        ? SHARE_STATUS_LABEL[state]
                        : link.expires_at
                          ? `만료 ${new Date(link.expires_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}`
                          : '무기한'}
                    </Muted>
                  </View>
                  {state === 'active' ? (
                    <Button
                      label="해제"
                      disabled={revokeShareMutation.isPending || createShareMutation.isPending}
                      variant="secondary"
                      loading={
                        revokeShareMutation.isPending &&
                        revokeShareMutation.variables === link.share_id
                      }
                      onPress={() => confirmRevoke(link.share_id)}
                    />
                  ) : null}
                </View>
              );
            })
          )}
          {issuedShareUrl ? (
            <View className="gap-2 rounded-md bg-surface-strong p-3">
              <Subheading>새 공유 링크</Subheading>
              <Text selectable className="text-sm text-ink">
                {issuedShareUrl}
              </Text>
              <Muted>이 링크는 지금만 표시됩니다. 복사해 안전한 곳에 보관하세요.</Muted>
              <Button label={copied ? '복사됨' : '링크 복사'} variant="secondary" onPress={copy} />
              <Button
                label="링크 공유"
                variant="secondary"
                onPress={() => void share().catch(() => Alert.alert('링크를 공유하지 못했습니다.'))}
              />
              <Button
                label="숨기기"
                variant="ghost"
                onPress={() => guard(() => setIssuedShareUrl(null))}
              />
            </View>
          ) : null}
        </Card>
      )}
    </>
  );
}

function EmailInvite({
  tripId,
  companions,
}: {
  tripId: string;
  companions: TripView['companions'];
}) {
  const client = useQueryClient();
  const { ink } = usePalette();
  const recent = useRecentInviteEmails(useAuth().user?.user_id, inviteStorage);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TripCompanionRole>('viewer');
  const invalid = tripInviteError(email, role, companions);
  const send = useMutation({
    mutationFn: async (address: string) => {
      await api.trips.inviteMember(tripId, { email: address, role });
      recent.remember(address);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) }),
  });
  useDiscardPage({ dirty: !!email.trim(), busy: send.isPending });
  return (
    <View className="gap-4 py-2">
      <Subheading className="text-2xl!">함께 갈 사람</Subheading>
      <Field
        label="이메일"
        value={email}
        editable={!send.isPending}
        onChangeText={(text) => {
          send.reset();
          setEmail(text);
        }}
        autoCapitalize="none"
        keyboardType="email-address"
        autoCorrect={false}
        maxLength={320}
        error={email ? (invalid ?? undefined) : undefined}
      />
      {recent.emails.length > 0 && (
        <View>
          <View className="flex-row items-center justify-between">
            <Subheading>최근 초대한 사람</Subheading>
            <Button variant="ghost" label="전체 삭제" onPress={recent.clear} />
          </View>
          <View className="overflow-hidden rounded-pv-group gap-0.5">
            {recent.emails.map((address) => (
              <View key={address} className="flex-row items-center gap-2 bg-surface-soft pl-3">
                <Pressable
                  accessibilityRole="button"
                  disabled={send.isPending}
                  className="min-h-15 flex-1 flex-row items-center gap-3"
                  onPress={() => {
                    send.reset();
                    setEmail(address);
                  }}
                >
                  <View className="size-9 rounded-full bg-primary-tint items-center justify-center">
                    <UserRound color={ink} size={20} />
                  </View>
                  <Text className="flex-1 text-ink">{address}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={address + ' 삭제'}
                  className="min-h-12 min-w-12 items-center justify-center"
                  onPress={() => recent.remove(address)}
                >
                  <X size={18} color={ink} />
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      )}
      <ChipGroup<TripCompanionRole>
        label="초대 권한"
        value={role}
        options={(['viewer', 'editor', 'co_owner'] as const).map((value) => ({
          value,
          label: roleLabels[value],
        }))}
        onChange={(value) => {
          if (!send.isPending) {
            send.reset();
            setRole(value);
          }
        }}
      />
      {send.isError && <ErrorBanner message={friendlyErrorText(send.error)} />}
      {send.isSuccess && <Muted>초대 이메일을 발송했습니다.</Muted>}
      <Button
        icon={Send}
        label="초대 이메일 보내기"
        loading={send.isPending}
        disabled={!!invalid}
        onPress={() => send.mutate(email.trim(), { onSuccess: () => setEmail('') })}
      />
    </View>
  );
}

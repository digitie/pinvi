import { DialogAction, DialogFrame } from './DialogFrame';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  queryKeys,
  type JoinInvite,
  type JoinInviteInput,
  type InviteRole,
} from '@pinvi/api-client';
import type { TripCompanionResponse } from '@pinvi/schemas';
import { friendlyErrorText } from '@pinvi/domain';
import { z } from 'zod';
import { api } from '../lib/api';
import { roleLabels } from '../lib/invites';
import { useDiscardPage } from '../lib/useBack';
import { useOnceVisible } from '../lib/useOnceVisible';
import { TabPanel } from './TabPanel';
import {
  Body,
  Button,
  Card,
  ChipGroup,
  ErrorBanner,
  ErrorView,
  Field,
  Loading,
  Muted,
  Subheading,
} from './ui';

type Props = { tripId: string; companions: TripCompanionResponse[] };

function validateInvite({
  email,
  days,
  limit,
  required,
  group,
}: {
  email: string;
  days: string;
  limit: string;
  required: boolean;
  group: boolean;
}) {
  const address = group ? '' : email.trim();
  const invalidDays = !/^\d+$/.test(days) || +days < 1 || +days > 30;
  const invalidLimit = group && (!/^\d+$/.test(limit) || +limit < 2 || +limit > 50);
  const invalidEmail = (required || !!address) && !z.email().safeParse(address).success;

  return {
    address,
    invalidDays,
    invalidLimit,
    invalidEmail,
    valid: !invalidDays && !invalidLimit && !invalidEmail,
  };
}

function InviteForm({
  previous,
  onIssue,
  busy,
  failed,
}: {
  previous?: JoinInvite;
  onIssue: (input: JoinInviteInput) => void;
  busy: boolean;
  failed: boolean;
}) {
  const [role, setRole] = useState<InviteRole>(previous?.role ?? 'viewer');
  const [mode, setMode] = useState<JoinInviteInput['mode']>(previous?.mode ?? 'single');
  const [days, setDays] = useState('7');
  const [limit, setLimit] = useState(previous?.mode === 'group' ? String(previous.max_uses) : '5');
  const [email, setEmail] = useState('');
  const required = previous?.email_bound === true;
  const group = mode === 'group';
  // 이미 링크로 만든 주소는 버릴 것이 아니다.
  const [issued, setIssued] = useState('');
  useDiscardPage({ dirty: !!email.trim() && (failed || email !== issued), busy });
  const { address, invalidDays, invalidLimit, invalidEmail, valid } = validateInvite({
    email,
    days,
    limit,
    required,
    group,
  });

  return (
    <View className="gap-3">
      <ChipGroup
        label="참여 권한"
        value={role}
        onChange={setRole}
        options={[
          { value: 'viewer', label: roleLabels.viewer },
          { value: 'editor', label: roleLabels.editor },
        ]}
      />
      {required ? (
        <Muted>이메일 제한 초대입니다. 받는 사람의 주소를 다시 입력해 주세요.</Muted>
      ) : (
        <ChipGroup
          label="초대 방식"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'single', label: '한 명' },
            { value: 'group', label: '단체 · 승인 필요' },
          ]}
        />
      )}
      {group ? (
        <>
          <Field
            label="모집 인원"
            value={limit}
            onChangeText={setLimit}
            keyboardType="number-pad"
            error={invalidLimit ? '2~50명을 입력해 주세요.' : undefined}
          />
          <Muted>신청한 사람을 승인하면 동행으로 추가됩니다.</Muted>
        </>
      ) : (
        <InviteEmailField
          email={email}
          setEmail={setEmail}
          required={required}
          invalidEmail={invalidEmail}
        />
      )}
      <Field
        label="유효기간 (일)"
        value={days}
        onChangeText={setDays}
        keyboardType="number-pad"
        error={invalidDays ? '1~30일을 입력해 주세요.' : undefined}
      />
      <Button
        label={previous ? '새 링크 발급' : '동행 초대 링크 만들기'}
        disabled={busy || !valid}
        onPress={() => {
          setIssued(email);
          onIssue({
            role,
            mode,
            max_uses: group ? +limit : 1,
            expires_in_days: +days,
            ...(address ? { email: address } : {}),
          });
        }}
      />
    </View>
  );
}

function InviteEmailField({
  email,
  setEmail,
  required,
  invalidEmail,
}: {
  email: string;
  setEmail: (value: string) => void;
  required: boolean;
  invalidEmail: boolean;
}) {
  return (
    <>
      <Field
        label={required ? '인증 이메일 재입력 (필수)' : '인증 이메일 지정 (선택)'}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        error={invalidEmail ? '이메일 주소를 확인해 주세요.' : undefined}
      />
      {!required ? (
        <Muted>이메일을 비워 두면 링크를 받은 사람 중 먼저 수락한 한 명이 참여합니다.</Muted>
      ) : null}
    </>
  );
}

type Change = { prompt: string; success?: string; run: () => Promise<void> };

function Members({
  companions,
  tripId,
  confirm,
  busy,
}: Props & {
  confirm: (change: Change) => void;
  busy: boolean;
}) {
  return (
    <>
      <Subheading>동행 관리</Subheading>
      {companions.length === 0 ? <Muted>아직 동행이 없습니다.</Muted> : null}
      {companions.map((m) => {
        const name = m.invited_nickname || m.invited_email || '동행';

        const id = m.companion_id;
        const remove = m.joined_at ? '동행 제외' : '이메일 초대 취소';
        const email = m.invited_email;
        return (
          <View key={id} className="gap-2">
            <Body>
              {name} · {roleLabels[m.role]}
              {m.joined_at ? '' : ' · 수락 대기'}
            </Body>
            {email && m.invited_nickname ? <Muted>{email}</Muted> : null}
            {m.joined_at
              ? (['viewer', 'editor'] as const)
                  .filter((role) => role !== m.role)
                  .map((next) => (
                    <Button
                      key={next}
                      variant="secondary"
                      label={roleLabels[next] + '으로 변경'}
                      disabled={busy}
                      onPress={() =>
                        confirm({
                          prompt:
                            name +
                            '님의 역할을 ' +
                            roleLabels[next] +
                            '으로 변경할까요?' +
                            (m.role === 'co_owner' ? ' 공동 소유자 권한이 사라집니다.' : ''),
                          run: () => api.trips.updateMemberRole(tripId, id, next),
                        })
                      }
                    />
                  ))
              : null}
            {!m.joined_at && email ? (
              <Button
                label="초대 이메일 재발송"
                disabled={busy}
                onPress={() =>
                  confirm({
                    prompt: email + ' 주소로 초대 이메일을 다시 보낼까요?',
                    run: () => api.trips.reissueEmailInvite(tripId, id),
                    success: '초대 이메일 재발송을 요청했습니다.',
                  })
                }
              />
            ) : null}
            <Button
              variant="danger"
              label={remove}
              disabled={busy}
              onPress={() =>
                confirm({
                  prompt: name + ' · ' + remove + ' 작업을 진행할까요?',
                  run: () => api.trips.removeMember(tripId, id),
                })
              }
            />
          </View>
        );
      })}
    </>
  );
}

type InviteTab = 'requests' | 'people' | 'links';

function useInviteManagement(tripId: string) {
  const client = useQueryClient();
  const [previous, setPrevious] = useState<JoinInvite | null>(null);
  const [change, setChange] = useState<Change | null>(null);
  const [shareFailed, setShareFailed] = useState(false);
  const list = useQuery({
    queryKey: [...queryKeys.trips.detail(tripId), 'invites'],
    queryFn: () => api.trips.listJoinInvites(tripId),
    staleTime: 0,
    gcTime: 0,
  });
  const refresh = () => client.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
  const create = useMutation({
    mutationFn: (input: JoinInviteInput) => api.trips.createJoinInvite(tripId, input),
    gcTime: 0,
    onSuccess: () => {
      setPrevious(null);
      setShareFailed(false);
      void list.refetch();
    },
  });
  const update = useMutation({
    mutationFn: (operation: Change) => operation.run(),
    onSettled: () => {
      setChange(null);
      return refresh();
    },
  });
  const busy = create.isPending || update.isPending;
  const issued = create.data;
  const error = create.error || update.error;
  return {
    previous,
    setPrevious,
    change,
    setChange,
    shareFailed,
    setShareFailed,
    list,
    refresh,
    create,
    update,
    busy,
    issued,
    error,
  };
}

type InviteManagement = ReturnType<typeof useInviteManagement>;

function IssuedLink({ state }: { state: InviteManagement }) {
  const { issued, create, shareFailed, setShareFailed } = state;
  const { guard, copied, copy, share } = useOnceVisible(issued?.url, '링크');
  if (!issued) return null;
  const close = () => guard(() => create.reset());
  return (
    <DialogFrame
      title="새 동행 초대 링크"
      onDismiss={close}
      actions={
        <>
          <DialogAction label="숨기기" onPress={close} />
          <DialogAction label={copied ? '복사됨' : '링크 복사'} onPress={copy} />
          <DialogAction
            label="초대 링크 공유"
            onPress={() => {
              void share().catch(() => setShareFailed(true));
            }}
          />
        </>
      }
    >
      <Body>
        {roleLabels[issued.role]} · {issued.email || issued.max_uses + '명'}
      </Body>
      <Text selectable className="text-sm text-ink">
        {issued.url}
      </Text>
      <Muted>지금만 표시됩니다. 복사하거나 공유해 주세요.</Muted>
      {shareFailed ? <Muted>공유할 수 없습니다. 주소를 복사해 주세요.</Muted> : null}
    </DialogFrame>
  );
}

function InviteLists({
  tab,
  tripId,
  state,
}: {
  tab: InviteTab;
  tripId: string;
  state: InviteManagement;
}) {
  const { list, busy, setChange, previous, setPrevious, issued, create } = state;
  if (list.isPending) return <Loading />;
  if (list.isError) return <ErrorView message={friendlyErrorText(list.error)} />;
  return (
    <>
      {tab === 'requests' && (
        <>
          <Subheading>참여 신청 {list.data.requests.length}건</Subheading>
          {list.data.requests.map((r) => (
            <View key={r.request_id} className="gap-2 rounded-pv-control bg-canvas p-4">
              <Body>
                {r.nickname} · {roleLabels[r.role]}
              </Body>
              <Muted>{new Date(r.created_at).toLocaleString('ko-KR')}</Muted>
              <View className="flex-row flex-wrap gap-2">
                {(['approve', 'decline'] as const).map((decision) => {
                  const label = decision === 'approve' ? '승인' : '거절';
                  return (
                    <Button
                      key={decision}
                      label={label}
                      disabled={busy}
                      variant={decision === 'approve' ? 'primary' : 'secondary'}
                      onPress={() =>
                        setChange({
                          prompt: r.nickname + '님의 참여 신청을 ' + label + '할까요?',
                          run: () => api.trips.decideJoinRequest(tripId, r.request_id, decision),
                        })
                      }
                    />
                  );
                })}
              </View>
            </View>
          ))}
        </>
      )}
      {(tab === 'links' || previous) && (
        <TabPanel visible={tab === 'links'} className="gap-4">
          <Subheading>발급한 초대 링크</Subheading>
          <Muted>링크를 닫아도 이미 참여한 동행은 그대로 남습니다.</Muted>
          {list.data.invites.map((i) => {
            const closed = i.revoked_at
              ? '철회됨'
              : Date.parse(i.expires_at) <= Date.now()
                ? '만료됨'
                : i.used_count >= i.max_uses
                  ? '모집 완료'
                  : null;
            return (
              <View key={i.invite_id} className="gap-2 rounded-pv-control bg-canvas p-4">
                <Body>
                  {i.email ||
                    (i.email_bound ? '이메일 제한' : i.mode === 'group' ? '단체' : '개인')}{' '}
                  · {roleLabels[i.role]}
                </Body>
                <Muted>
                  {closed ?? '남은 인원 ' + (i.max_uses - i.used_count) + '명'} · 만료{' '}
                  {new Date(i.expires_at).toLocaleString('ko-KR')}
                </Muted>
                {closed ? (
                  previous?.invite_id === i.invite_id ? (
                    <>
                      <Muted>
                        새 링크를 발급해도 이전 링크는 다시 열리지 않아요. 이미 참여한 동행은
                        유지됩니다.
                      </Muted>
                      <InviteForm
                        previous={i}
                        onIssue={create.mutate}
                        busy={busy}
                        failed={create.isError}
                      />
                      <Button
                        label="재발급 취소"
                        variant="ghost"
                        onPress={() => setPrevious(null)}
                      />
                    </>
                  ) : (
                    <Button
                      label="재발급 설정"
                      variant="secondary"
                      disabled={busy}
                      onPress={() => setPrevious(i)}
                    />
                  )
                ) : (
                  <Button
                    label="초대 링크 닫기"
                    variant="danger"
                    disabled={busy}
                    onPress={() =>
                      setChange({
                        prompt: '초대 링크를 닫을까요? 기존 동행은 유지됩니다.',
                        run: async () => {
                          await api.trips.revokeJoinInvite(tripId, i.invite_id);
                          if (issued?.invite_id === i.invite_id) create.reset();
                        },
                      })
                    }
                  />
                )}
              </View>
            );
          })}
        </TabPanel>
      )}
    </>
  );
}

export function TripInvites({ tripId, companions }: Props) {
  const state = useInviteManagement(tripId);
  const { previous, change, setChange, list, refresh, create, update, busy, error } = state;
  const [tab, setTab] = useState<InviteTab>('links');
  return (
    <Card className="gap-4">
      <Subheading>동행 초대</Subheading>
      <ChipGroup
        value={tab}
        onChange={(next) => {
          if (!busy) setTab(next);
        }}
        options={[
          { value: 'requests', label: list.data ? '신청 ' + list.data.requests.length : '신청' },
          { value: 'people', label: '동행 ' + companions.length },
          { value: 'links', label: '초대 링크' },
        ]}
      />
      {!list.data?.invites.some((i) => i.invite_id === previous?.invite_id) && (
        <TabPanel visible={tab === 'links'}>
          <InviteForm onIssue={create.mutate} busy={busy} failed={create.isError} />
        </TabPanel>
      )}
      <IssuedLink state={state} />
      <ErrorBanner message={error ? friendlyErrorText(error) : null} />
      {update.isSuccess && update.variables.success ? (
        <Body>{update.variables.success}</Body>
      ) : null}
      <Button
        label="신청 및 링크 새로고침"
        variant="secondary"
        onPress={() => void refresh()}
        disabled={busy || list.isFetching}
      />
      <InviteLists tab={tab} tripId={tripId} state={state} />
      {tab === 'people' && (
        <Members companions={companions} tripId={tripId} confirm={setChange} busy={busy} />
      )}
      {change ? (
        <DialogFrame
          title="변경 확인"
          onDismiss={() => {
            if (!busy) setChange(null);
          }}
          actions={
            <>
              <DialogAction label="취소" disabled={busy} onPress={() => setChange(null)} />
              <DialogAction label="확인" disabled={busy} onPress={() => update.mutate(change)} />
            </>
          }
        >
          <Body>{change.prompt}</Body>
        </DialogFrame>
      ) : null}
    </Card>
  );
}

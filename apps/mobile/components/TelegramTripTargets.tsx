import { address, chatName } from './TelegramTargetLabel';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@pinvi/api-client';
import { canReceive, tripTargetLimit } from '@pinvi/domain';
import type { TelegramTarget } from '@pinvi/schemas';
import { api } from '../lib/api';
import { useBack } from '../lib/useBack';
import { Body, Button, ErrorBanner, ErrorView, Loading, Muted, Subheading } from './ui';

type Props = { userId: string; tripId: string };
type Change = { action: 'link' | 'unlink'; id: string };

/** 소유한 여행 선택 후 표시한다. 계정이나 여행이 바뀌면 이전 확인 화면을 폐기한다. */
export function TelegramTripTargets(props: Props) {
  return <TargetEditor key={JSON.stringify([props.userId, props.tripId])} {...props} />;
}

function useTargetEditor({ userId, tripId }: Props) {
  const client = useQueryClient();
  const key = ['telegram', userId, 'tripTargets', tripId] as const;
  const all = useQuery({
    queryKey: ['telegram', userId, 'settings', 'targets'],
    queryFn: () => api.telegram.listTargets(),
    staleTime: 0,
  });
  const linked = useQuery({
    queryKey: key,
    queryFn: () => api.telegram.listTripTargets(tripId),
    staleTime: 0,
  });
  const [choice, setChoice] = useState<Change | null>(null);
  const locked = useRef(false);
  const change = useMutation({
    retry: false,
    networkMode: 'always',
    mutationFn: async ({ action, id }: Change) => {
      if (action === 'link') await api.telegram.linkTripTarget(tripId, id);
      else await api.telegram.unlinkTripTarget(tripId, id);
    },
    // 응답 유실이나 동시 변경도 있으므로 실패한 경우에도 서버 상태를 다시 확인한다.
    onSettled: () => client.invalidateQueries({ queryKey: key, exact: true }),
  });

  function choose(next: Change) {
    change.reset();
    setChoice(next);
  }
  async function apply() {
    if (!choice || locked.current) return;
    locked.current = true;
    setChoice(null);
    try {
      await change.mutateAsync(choice);
    } catch {
      /* 오류는 아래 change.error에서 표시한다. */
    } finally {
      locked.current = false;
    }
  }
  return { all, linked, choice, choose, cancel: () => setChoice(null), apply, change };
}

function changeError(error: Error | null) {
  if (!error) return null;
  return error instanceof ApiError && error.code === 'MAX_TARGETS_REACHED'
    ? '여행당 최대 ' + tripTargetLimit + '개 대화방까지 연결할 수 있습니다.'
    : '연결을 변경하지 못했습니다. 목록을 확인하고 다시 시도해 주세요.';
}

function TargetEditor(props: Props) {
  const { all, linked, choice, choose, cancel, apply, change } = useTargetEditor(props);
  useBack(!!choice, cancel);
  if (all.isError || linked.isError)
    return (
      <ErrorView
        message="대화방 목록을 불러오지 못했습니다."
        onRetry={() => {
          void all.refetch();
          void linked.refetch();
        }}
      />
    );
  if (all.isPending || linked.isPending) return <Loading />;
  const busy = change.isPending || linked.isFetching || all.isFetching;
  const atLimit = linked.data.length >= tripTargetLimit;
  const connected = new Set(linked.data.map((t) => t.id));
  const available = atLimit ? [] : all.data.filter((t) => canReceive(t) && !connected.has(t.id));
  const selected = (choice?.action === 'link' ? available : linked.data).find(
    (t) => t.id === choice?.id,
  );
  return (
    <View className="gap-3">
      <Subheading>
        받는 대화방 {linked.data.length} / {tripTargetLimit}
      </Subheading>
      <Muted>
        이 여행의 자동 알림에도 적용됩니다. 대화방의 모든 참여자가 일정과 메모를 볼 수 있습니다.
      </Muted>
      <TargetRows linked={linked.data} available={available} busy={busy} choose={choose} />
      {choice && selected && (
        <View className="gap-2 rounded-pv-group bg-primary-tint p-4">
          <Body>
            {address(selected)} ·{' '}
            {choice.action === 'link'
              ? '이 여행의 알림을 받을까요?'
              : '이 여행에서만 연결을 해제할까요?'}
          </Body>
          <Button
            label={choice.action === 'link' ? '연결 확인' : '연결 해제 확인'}
            disabled={busy}
            onPress={apply}
          />
          <Button label="취소" variant="secondary" onPress={cancel} />
        </View>
      )}
      {change.isPending && <Muted>대화방 연결 상태를 변경하고 있습니다.</Muted>}
      <ErrorBanner message={changeError(change.error)} />
    </View>
  );
}

function TargetRows({
  linked,
  available,
  busy,
  choose,
}: {
  linked: TelegramTarget[];
  available: TelegramTarget[];
  busy: boolean;
  choose: (next: Change) => void;
}) {
  function row(target: TelegramTarget, action: Change['action']) {
    return (
      <View
        key={target.id}
        className={
          action === 'unlink' && canReceive(target)
            ? 'gap-2 rounded-pv-card bg-success-bg p-4'
            : 'gap-2 rounded-pv-card bg-surface-soft p-4'
        }
      >
        <Body className="font-pinvi-semibold">{address(target)}</Body>
        {target.is_default && <Muted>계정 기본 대화방</Muted>}
        {!canReceive(target) && <Muted>현재 수신할 수 없는 대화방입니다.</Muted>}
        <Button
          label={chatName(target) + (action === 'link' ? ' 연결' : ' 연결 해제')}
          variant="secondary"
          disabled={busy}
          onPress={() => choose({ action, id: target.id })}
        />
      </View>
    );
  }
  return (
    <>
      {linked.length > 0 && <Subheading>이 여행에 연결됨</Subheading>}
      {linked.map((target) => row(target, 'unlink'))}
      {linked.length >= tripTargetLimit ? (
        <Muted>여행당 최대 {tripTargetLimit}개 대화방까지 연결할 수 있습니다.</Muted>
      ) : available.length > 0 ? (
        <>
          <Subheading>연결 가능한 대화방</Subheading>
          {available.map((target) => row(target, 'link'))}
        </>
      ) : (
        <Muted>
          추가로 연결할 대화방이 없습니다. 알림 설정에서 대화방을 등록하고 검증해 주세요.
        </Muted>
      )}
    </>
  );
}

import type { LucideIcon } from 'lucide-react-native';
import { DisclosureRow } from './DisclosureRow';
import { useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { friendlyErrorText } from '@pinvi/domain';
import type { TripAttachmentResponse } from '@pinvi/schemas';
import { useAuth } from '../lib/auth';
import { askStopUpload, useBack, useDiscardPage } from '../lib/useBack';
import {
  type AttachmentScope,
  attachmentActions,
  attachmentUrl,
  AttachmentError,
  uploadAttachment,
} from '../lib/tripAttachments';
import { Body, Button, Card, ErrorBanner, ErrorView, Loading, Muted } from './ui';

export type TripAttachmentsProps = AttachmentScope & {
  initiallyExpanded?: boolean;
  readOnly?: boolean;
  knownCount?: number | null;
  title?: string;
  icon?: LucideIcon;
  onChanged?: () => void;
  /** 창 안에 둘 때 올리는 중인지 알린다. 창을 닫기 전에 묻는다. */
  onUpload?: (tripId: string, draft: UploadDraft) => void;
};
export type UploadDraft = { dirty: boolean; busy: boolean };

export function TripAttachments(props: TripAttachmentsProps) {
  const { user } = useAuth();
  if (!user) return null;
  const key = JSON.stringify([
    user.user_id,
    props.tripId,
    props.dayIndex,
    props.poiId,
    !!props.readOnly,
  ]);
  return <AttachmentPanel key={key} {...props} userId={user.user_id} />;
}

type Action = { kind: 'upload' } | { kind: 'open' | 'remove'; id: string };

function useAttachmentActions(props: TripAttachmentsProps & { userId: string }) {
  const client = useQueryClient();
  const { userId, tripId, dayIndex, poiId, knownCount, readOnly, onChanged } = props;
  const actions = attachmentActions(props);
  const [expanded, setExpanded] = useState(!!props.initiallyExpanded);
  const [confirm, setConfirm] = useState<string>();
  const [upload, setUpload] = useState<AbortController | null>(null);
  const [saving, setSaving] = useState(false);
  const session = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    session.current = controller;
    return () => {
      controller.abort();
      session.current = null;
    };
  }, []);
  const key = ['trip-attachments', userId, tripId, dayIndex ?? null, poiId ?? null] as const;
  const list = useQuery({
    queryKey: [...key, knownCount ?? null],
    queryFn: actions.list,
    enabled: expanded,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const action = useMutation({
    mutationFn: async (request: Action) => {
      const signal = session.current?.signal;
      if (!signal || signal.aborted) return false;
      if (request.kind === 'open') {
        const response = await actions.download(request.id);
        const href = attachmentUrl(response.download_url, response.expires_at, 'downloads');
        if (!href)
          throw new AttachmentError('다운로드 주소가 유효하지 않습니다. 다시 시도해 주세요.');
        if (!signal.aborted) await Linking.openURL(href);
        return false;
      }
      if (readOnly) return false;
      if (request.kind === 'upload') {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        signal.addEventListener('abort', cancel);
        setUpload(controller);
        try {
          const changed = await uploadAttachment(
            {
              ...actions,
              create: (body) => {
                setSaving(true);
                return actions.create(body);
              },
            },
            controller.signal,
          );
          return changed;
        } catch (error) {
          if (controller.signal.aborted) return false;
          throw error;
        } finally {
          signal.removeEventListener('abort', cancel);
          setUpload(null);
          setSaving(false);
        }
      }
      if (request.id !== confirm) return false;
      await actions.remove(request.id);
      return true;
    },
    networkMode: 'always',
    retry: false,
    onSuccess: async (changed) => {
      if (!changed) return;
      setConfirm(undefined);
      await Promise.all([
        client.invalidateQueries({ queryKey: key }),
        client.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId), exact: true }),
        client.invalidateQueries({ queryKey: ['my-files', userId] }),
      ]);
      if (session.current) onChanged?.();
    },
  });
  return { expanded, setExpanded, confirm, setConfirm, list, action, upload, saving };
}

function AttachmentPanel(props: TripAttachmentsProps & { userId: string }) {
  const { expanded, setExpanded, confirm, setConfirm, list, action, upload, saving } =
    useAttachmentActions(props);
  const count = list.data?.length ?? props.knownCount;
  const title = props.title ?? '첨부 파일';
  const busy = action.isPending;
  const { onUpload, tripId } = props;
  const uploading = !!upload;
  // 떠나면 올리기가 중단된다. 첨부를 저장하는 짧은 동안에는 나가지 않는다.
  useDiscardPage({ dirty: uploading, busy: saving, ask: askStopUpload });
  useEffect(() => {
    onUpload?.(tripId, { dirty: uploading, busy: saving });
  }, [onUpload, tripId, uploading, saving]);
  useBack(!!confirm && !busy, () => setConfirm(undefined));
  // 날짜 줄의 파일 단추로 다시 오면 그 날짜를 펼친다.
  const [wanted, setWanted] = useState(!!props.initiallyExpanded);
  if (wanted !== !!props.initiallyExpanded) {
    setWanted(!wanted);
    if (!wanted) setExpanded(true);
  }
  return (
    <DisclosureRow
      label={title}
      icon={props.icon}
      count={count == null ? undefined : count + '개'}
      expanded={expanded}
      disabled={busy}
      onPress={() => {
        setConfirm(undefined);
        action.reset();
        setExpanded(!expanded);
      }}
    >
      {expanded && (
        <>
          {!props.readOnly && (
            <Button
              label="파일 추가"
              variant="tonal"
              disabled={busy}
              loading={busy && action.variables?.kind === 'upload'}
              onPress={() => {
                setConfirm(undefined);
                action.mutate({ kind: 'upload' });
              }}
            />
          )}
          {upload && (
            <View
              className="gap-2 rounded-pv-control bg-pv-selected p-4"
              accessibilityLiveRegion="polite"
            >
              <Body>
                {title} · {saving ? '첨부 저장 중' : '파일 업로드 중'}
              </Body>
              {!saving && (
                <Button label="업로드 취소" variant="secondary" onPress={() => upload.abort()} />
              )}
            </View>
          )}
          {action.error && (
            <ErrorBanner
              message={
                action.error instanceof AttachmentError
                  ? action.error.message
                  : friendlyErrorText(action.error)
              }
            />
          )}
          <AttachmentList
            list={list}
            renderItem={(item) => (
              <AttachmentRow
                key={item.attachment_id}
                item={item}
                busy={busy}
                readOnly={props.readOnly}
                confirming={confirm === item.attachment_id}
                setConfirm={setConfirm}
                perform={action.mutate}
              />
            )}
          />
        </>
      )}
    </DisclosureRow>
  );
}

function AttachmentList({
  list,
  renderItem,
}: {
  list: ReturnType<typeof useAttachmentActions>['list'];
  renderItem: (item: TripAttachmentResponse) => React.ReactNode;
}) {
  if (list.isPending) return <Loading />;
  if (list.isError)
    return (
      <ErrorView message={friendlyErrorText(list.error)} onRetry={() => void list.refetch()} />
    );
  if (!list.data.length) return <Muted>첨부 파일이 없습니다.</Muted>;
  return <>{list.data.map(renderItem)}</>;
}

function AttachmentRow({
  item,
  busy,
  readOnly,
  confirming,
  setConfirm,
  perform,
}: {
  item: TripAttachmentResponse;
  busy: boolean;
  initiallyExpanded?: boolean;
  readOnly?: boolean;
  confirming: boolean;
  setConfirm: (id?: string) => void;
  perform: (action: Action) => void;
}) {
  const id = item.attachment_id;
  const [more, setMore] = useState(false);
  return (
    <Card className="gap-2 rounded-pv-label! bg-canvas!">
      <Body>{item.original_filename}</Body>
      <Muted>
        {item.content_type} · {item.byte_size.toLocaleString('ko-KR')} B
      </Muted>
      {confirming && <Body>이 첨부 파일을 삭제할까요?</Body>}
      <View className="flex-row gap-2">
        {confirming ? (
          <>
            <Button
              className="flex-1"
              variant="secondary"
              label="취소"
              disabled={busy}
              onPress={() => setConfirm()}
            />
            <Button
              className="flex-1"
              variant="danger"
              label="삭제 확정"
              disabled={busy}
              onPress={() => perform({ kind: 'remove', id })}
            />
          </>
        ) : (
          <>
            <Button
              className="flex-1"
              variant="secondary"
              label="열기"
              disabled={busy}
              onPress={() => perform({ kind: 'open', id })}
            />
            {!readOnly && (
              <Button
                className="flex-1"
                variant="ghost"
                label="더보기"
                expanded={more}
                disabled={busy}
                onPress={() => setMore(!more)}
              />
            )}
          </>
        )}
      </View>
      {!readOnly && more && !confirming && (
        <Button label="삭제" variant="secondary" disabled={busy} onPress={() => setConfirm(id)} />
      )}
    </Card>
  );
}

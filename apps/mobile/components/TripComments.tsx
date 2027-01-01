import { useState } from 'react';
import { View } from 'react-native';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { ApiError, queryKeys, tripApi } from '@pinvi/api-client';
import { canDeleteComment, friendlyErrorText } from '@pinvi/domain';
import { api, sharedApiClient } from '../lib/api';
import { confirmDestructive } from '../lib/confirm';
import { useDiscardPage } from '../lib/useBack';
import { TabPanel } from './TabPanel';
import {
  Button,
  Body,
  Card,
  ErrorBanner,
  ErrorView,
  Field,
  Loading,
  Muted,
  Subheading,
} from './ui';

type Props = { tripId: string; owner: string; viewer: string | null; token?: string };

type Panel = Props & {
  inline?: boolean;
  /** 다른 탭에 가려진 동안 새로 받지 않는다. */
  hidden?: boolean;
};

export function TripComments(props: Panel) {
  return (
    <CommentPanel key={JSON.stringify([props.tripId, props.viewer, props.token])} {...props} />
  );
}
function CommentPanel(props: Panel) {
  const [expanded, setOpen] = useState<boolean | null>(null);
  if (props.inline) return <Comments {...props} />;
  const open = expanded ?? !!props.token;
  // 접어도 적던 댓글은 남긴다.
  const mounted = expanded !== null || !!props.token;
  return (
    <Card className="gap-3">
      <Subheading>여행 댓글</Subheading>
      <Button
        variant="secondary"
        label={open ? '댓글 접기' : '댓글 보기'}
        onPress={() => setOpen(!open)}
      />
      {mounted && (
        <TabPanel visible={open} className="gap-3">
          <Comments {...props} hidden={!open} />
        </TabPanel>
      )}
    </Card>
  );
}

function Comments({ tripId, owner, viewer, token, hidden = false }: Panel) {
  const client = useQueryClient();
  const [text, setText] = useState('');
  const queryKey = token
    ? ['shared-comments', tripId, token, viewer]
    : [...queryKeys.trips.comments(tripId), viewer];
  const comments = useQuery({
    queryKey,
    queryFn: () =>
      token
        ? tripApi(sharedApiClient).listSharedComments(tripId, token)
        : api.trips.listComments(tripId),
    enabled: !hidden,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchInterval: token ? 30000 : false,
  });
  const refresh = () => client.invalidateQueries({ queryKey, exact: true });
  const change = useMutation({
    retry: false,
    networkMode: 'always',
    gcTime: 0,
    mutationFn: async (action: { id: string } | { body: string }) => {
      if (!viewer) throw new Error('로그인이 필요합니다.');
      if ('id' in action) {
        if (token) await api.trips.deleteSharedComment(tripId, token, action.id);
        else await api.trips.deleteComment(tripId, action.id);
      } else {
        const body = { body: action.body, target_type: 'trip' as const };
        if (token) await api.trips.createSharedComment(tripId, token, body);
        else await api.trips.createComment(tripId, body);
      }
    },
    onSuccess: refresh,
    onError: async (error) => {
      if (error instanceof ApiError && [401, 403, 404, 410].includes(error.status)) {
        await client.cancelQueries({ queryKey, exact: true });
        client.setQueryData(queryKey, []);
        await refresh();
      }
    },
  });
  useDiscardPage({ dirty: !!text.trim(), busy: change.isPending });
  if (comments.isPending) return <Loading />;
  // 권한이 회수된 뒤 이전 응답이 남아 있어도 재조회 성공 전에는 노출하지 않는다.
  if (comments.isError)
    return (
      <ErrorView
        message={friendlyErrorText(comments.error)}
        onRetry={() => void comments.refetch()}
      />
    );
  const failed = change.isError && 'body' in change.variables;
  return (
    <>
      {viewer && (
        <>
          <Field
            label="댓글"
            value={text}
            multiline
            maxLength={2000}
            editable={!change.isPending}
            onChangeText={(value) => {
              if (failed) change.reset();
              setText(value);
            }}
          />
          <Button
            label={failed ? '다시 보내기' : '댓글 등록'}
            loading={change.isPending && 'body' in change.variables}
            disabled={!text.trim() || change.isPending}
            onPress={() => change.mutate({ body: text.trim() }, { onSuccess: () => setText('') })}
          />
        </>
      )}
      {change.isError && (
        <ErrorBanner message={(failed ? '전송 실패 · ' : '') + friendlyErrorText(change.error)} />
      )}
      <Button
        variant="ghost"
        label="댓글 새로고침"
        loading={comments.isFetching}
        onPress={() => void comments.refetch()}
      />
      {!comments.data.length && <Muted>아직 댓글이 없습니다.</Muted>}
      {comments.data.map((comment) => (
        <View
          key={comment.comment_id}
          className={
            viewer && comment.author_user_id === viewer
              ? 'gap-1 rounded-pv-control bg-primary-tint p-3'
              : 'gap-1 rounded-pv-control bg-surface-soft p-3'
          }
        >
          <Muted>
            {viewer && comment.author_user_id === viewer
              ? '나'
              : comment.author_user_id === owner
                ? '여행 소유자'
                : '참여자'}
          </Muted>
          <Body>{comment.body}</Body>
          <Muted>{new Date(comment.created_at).toLocaleString('ko-KR')}</Muted>
          {canDeleteComment(comment, viewer, owner) && (
            <Button
              label="댓글 삭제"
              variant="ghost"
              disabled={change.isPending}
              onPress={() =>
                confirmDestructive({
                  title: '댓글 삭제',
                  message: '이 댓글을 삭제할까요?',
                  confirmLabel: '삭제',
                  onConfirm: () => change.mutate({ id: comment.comment_id }),
                })
              }
            />
          )}
        </View>
      ))}
    </>
  );
}

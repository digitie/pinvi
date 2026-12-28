import { useState } from 'react';
import { View } from 'react-native';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { queryKeys, tripApi } from '@pinvi/api-client';
import { canDeleteComment, friendlyErrorText } from '@pinvi/domain';
import { api, sharedApiClient } from '../lib/api';
import { confirmDestructive } from '../lib/confirm';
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

export function TripComments(props: Props & { inline?: boolean }) {
  const [expanded, setOpen] = useState<boolean | null>(null);
  if (props.inline) return <Comments {...props} />;
  const open = expanded ?? !!props.token;
  return (
    <Card className="gap-3">
      <Subheading>여행 댓글</Subheading>
      <Button
        variant="secondary"
        label={open ? '댓글 접기' : '댓글 보기'}
        onPress={() => setOpen(!open)}
      />
      {open && <Comments {...props} />}
    </Card>
  );
}

function Comments({ tripId, owner, viewer, token }: Props) {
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
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchInterval: token ? 30000 : false,
  });
  const refresh = () => client.invalidateQueries({ queryKey, exact: true });
  const change = useMutation({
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
  });
  if (comments.isPending) return <Loading />;
  if (comments.isError)
    return (
      <ErrorView
        message={friendlyErrorText(comments.error)}
        onRetry={() => void comments.refetch()}
      />
    );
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
            onChangeText={setText}
          />
          <Button
            label="댓글 등록"
            disabled={!text.trim() || change.isPending}
            onPress={() => change.mutate({ body: text.trim() }, { onSuccess: () => setText('') })}
          />
        </>
      )}
      {change.isError && <ErrorBanner message={friendlyErrorText(change.error)} />}
      <Button
        variant="ghost"
        label="댓글 새로고침"
        loading={comments.isFetching}
        onPress={() => void comments.refetch()}
      />
      {!comments.data.length && <Muted>아직 댓글이 없습니다.</Muted>}
      {comments.data.map((comment) => (
        <View key={comment.comment_id} className="gap-1 border-t border-hairline py-2">
          <Body>{comment.body}</Body>
          <Muted>{new Date(comment.created_at).toLocaleString('ko-KR')}</Muted>
          {canDeleteComment(comment, viewer, owner) && (
            <Button
              label="댓글 삭제"
              variant="danger"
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

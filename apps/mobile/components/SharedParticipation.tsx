import { lazy, Suspense, useRef, useState } from 'react';
import { Modal, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys, ApiError } from '@pinvi/api-client';
import { sharedTripPatch, friendlyErrorText } from '@pinvi/domain';
import type { TripResponse, TripSharedView } from '@pinvi/schemas';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { confirmReload } from '../lib/confirm';
import { useDiscardPage } from '../lib/useBack';
import { TripComments } from './TripComments';
import { ScreenArea } from './ScreenArea';
import { Button, Card, ErrorBanner, Field, Loading, Muted, Subheading } from './ui';

// 공유 토큰을 로그인 경로나 복귀 주소에 복사하지 않고 같은 화면에서 로그인한다.
const Login = lazy(() => import('../app/(auth)/login'));
type Props = {
  trip: TripResponse;
  token: string;
  editable: boolean;
  reload: () => Promise<void>;
  loading?: boolean;
};

export default function SharedParticipation(props: Props) {
  const { user, status } = useAuth();
  const [login, setLogin] = useState(false);
  // 비밀번호 재설정 단계가 열려 있으면 그 단계부터 닫는다.
  const step = useRef<(() => void) | null>(null);
  const closeLogin = () => (step.current ? step.current() : setLogin(false));
  const viewer = status === 'authenticated' ? (user?.user_id ?? null) : null;
  const { trip, token, editable } = props;
  return (
    <View className="gap-3" key={JSON.stringify([trip.trip_id, token, viewer])}>
      <View className="gap-1 rounded-pv-control bg-primary-tint p-4">
        <Subheading>{editable ? '편집 가능한 공유 링크' : '댓글 가능한 공유 링크'}</Subheading>
        <Muted>링크로 열어 본 여행입니다. 동행으로 참여하려면 별도 초대가 필요해요.</Muted>
      </View>
      {!viewer && status !== 'loading' && (
        <>
          <Muted>
            {editable
              ? '여행 정보를 편집하거나 댓글을 쓰려면 로그인하세요.'
              : '댓글을 쓰려면 로그인하세요.'}
          </Muted>
          <Button label="로그인" onPress={() => setLogin(true)} />
          {login && (
            <Modal visible onRequestClose={closeLogin}>
              <ScreenArea>
                <Button label="닫기" variant="ghost" onPress={closeLogin} />
                <Suspense fallback={<Loading />}>
                  <Login stepRef={step} />
                </Suspense>
              </ScreenArea>
            </Modal>
          )}
        </>
      )}
      {viewer && editable && <SharedEditor {...props} />}
      <TripComments
        tripId={trip.trip_id}
        viewer={viewer}
        owner={trip.owner_user_id}
        token={token}
      />
    </View>
  );
}

function SharedEditor({ trip, token, reload, loading = false }: Props) {
  const client = useQueryClient();
  // 첫 입력 시 기준 버전을 고정한다. 다른 사람이 저장해도 내 초안의 버전은 바뀌지 않는다.
  const [draft, setDraft] = useState<{
    base: TripResponse;
    title: string;
    description: string;
    region: string;
  } | null>(null);
  const { base, title, description, region } = draft ?? {
    base: trip,
    title: trip.title,
    description: trip.description ?? '',
    region: trip.region_hint ?? '',
  };
  const patch = sharedTripPatch(base, { title, description, region_hint: region });
  function edit(change: { title?: string; description?: string; region?: string }) {
    setDraft({ base, title, description, region, ...change });
    if (save.isSuccess) save.reset();
  }
  const save = useMutation({
    gcTime: 0,
    mutationFn: () => api.trips.updateShared(trip.trip_id, token, base.version, patch),
    onSuccess: async (updated) => {
      // 이미 닫힌 공유 화면의 토큰 캐시는 다시 만들지 않는다.
      client.setQueriesData<TripSharedView>(
        { queryKey: ['shared', trip.trip_id, token], exact: true },
        (view) =>
          view && view.trip.version <= updated.version ? { ...view, trip: updated } : view,
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.trips.detail(trip.trip_id) }),
        client.invalidateQueries({ queryKey: ['trips', 'list'] }),
      ]);
    },
  });
  const conflict = save.error instanceof ApiError && save.error.status === 409;
  const [reloadError, setReloadError] = useState<string | null>(null);
  const reloadId = useRef(0);
  async function discard() {
    const id = ++reloadId.current;
    setReloadError(null);
    try {
      await reload();
      if (id !== reloadId.current) return;
      setDraft(null);
      save.reset();
    } catch (error) {
      if (id === reloadId.current) setReloadError(friendlyErrorText(error));
    }
  }
  const busy = save.isPending || loading;
  useDiscardPage({ dirty: Object.keys(patch).length > 0 && !save.isSuccess, busy: save.isPending });
  return (
    <Card className="gap-3">
      <Subheading>여행 정보 편집</Subheading>
      <Field
        label="여행 제목"
        value={title}
        editable={!busy}
        maxLength={200}
        onChangeText={(title) => edit({ title })}
      />
      <Field
        label="여행 설명"
        value={description}
        editable={!busy}
        multiline
        onChangeText={(description) => edit({ description })}
      />
      <Field
        label="지역"
        value={region}
        maxLength={120}
        editable={!busy}
        onChangeText={(region) => edit({ region })}
      />
      {save.isError && (
        <ErrorBanner
          message={
            conflict
              ? '다른 사람이 먼저 수정했습니다. 최신 내용으로 다시 시작하세요.'
              : friendlyErrorText(save.error)
          }
        />
      )}
      <ErrorBanner message={reloadError} />
      {conflict && (
        <Button
          label="최신 내용 불러오기"
          loading={loading}
          onPress={() => confirmReload(() => void discard())}
        />
      )}
      <Button
        label="여행 정보 저장"
        disabled={busy || conflict || !title.trim() || !Object.keys(patch).length}
        loading={save.isPending}
        onPress={() => save.mutate(undefined, { onSuccess: () => setDraft(null) })}
      />
      {save.isSuccess && !Object.keys(patch).length && <Muted>여행 정보를 저장했습니다.</Muted>}
    </Card>
  );
}

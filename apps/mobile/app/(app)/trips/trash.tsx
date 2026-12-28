import { History } from 'lucide-react-native';
import { colors } from '@pinvi/design-tokens';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { friendlyErrorText } from '@pinvi/domain';
import type { TripResponse } from '@pinvi/schemas';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import {
  Heading,
  Button,
  EmptyState,
  ErrorBanner,
  ErrorView,
  Loading,
  Screen,
} from '../../../components/ui';

const trashKey = (userId: string, cursor?: string) =>
  [...queryKeys.trips.all(), 'trash', userId, cursor ?? null] as const;

export default function TripTrashScreen() {
  const { user, status } = useAuth();
  if (status === 'loading') return <Loading />;
  if (!user?.user_id) return <EmptyState title="로그인 후 휴지통을 확인하세요." />;
  return (
    <Screen hasHeader contentClassName="px-4!">
      <View className="gap-3">
        <Heading className="text-pv-title">삭제한 여행</Heading>
        <Text className="text-sm leading-5 text-muted">
          삭제한 여행은 30일 동안 초안으로 복원할 수 있습니다. 기한 이후 정리 작업에서 영구
          삭제됩니다. 복원하면 기존 공개 범위와 아직 유효한 공유 링크도 다시 적용됩니다.
        </Text>
        <Text className="text-sm leading-5 text-muted">
          휴지통의 첨부도 저장 용량에 포함됩니다. 복원해도 사용 용량은 늘어나지 않습니다.
        </Text>
        <TrashPages key={user.user_id} userId={user.user_id} />
      </View>
    </Screen>
  );
}

function TrashPages({ userId }: { userId: string }) {
  const client = useQueryClient();
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const page = useQuery({
    queryKey: trashKey(userId, cursor),
    queryFn: () =>
      api.trips.listPage({ bucket: 'all', scope: 'owned', trashed: true, limit: 20, cursor }),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const restore = useMutation({
    mutationFn: (trip: TripResponse) => api.trips.restore(trip.trip_id),
    retry: false,
    onSuccess: async (_, trip) => {
      setCursors([]);
      // 복원 후 이전 커서는 무효다. 첫 페이지와 이 사용자의 여행 관련 조회만 갱신한다.
      await Promise.all([
        client.invalidateQueries({ queryKey: trashKey(userId) }),
        client.invalidateQueries({
          queryKey: [...queryKeys.trips.list({ bucket: 'all' }), userId],
        }),
        client.invalidateQueries({ queryKey: queryKeys.trips.detail(trip.trip_id) }),
        client.invalidateQueries({ queryKey: ['personal-home', userId] }),
        client.invalidateQueries({ queryKey: ['telegram', userId, 'ownedTrips'] }),
      ]);
    },
  });
  const next = page.data?.has_more ? page.data.cursor : null;
  const busy = restore.isPending || page.isFetching;
  function move(path: string[]) {
    restore.reset();
    setCursors(path);
  }
  return (
    <>
      {restore.isSuccess && (
        <Text
          accessibilityLiveRegion="polite"
          className="text-sm text-ink"
        >{`“${restore.variables.title}” 여행을 초안으로 복원했습니다.`}</Text>
      )}
      {restore.isError && <ErrorBanner message={friendlyErrorText(restore.error)} />}
      {page.isPending ? (
        <Loading />
      ) : page.isError ? (
        <ErrorView message={friendlyErrorText(page.error)} onRetry={() => void page.refetch()} />
      ) : (
        <TrashItems
          items={page.data.items}
          userId={userId}
          busy={busy}
          restoring={restore.isPending ? restore.variables.trip_id : undefined}
          onRestore={(trip) => restore.mutate(trip)}
        />
      )}
      <View className="flex-row items-center gap-2">
        <Button
          className="flex-1"
          variant="secondary"
          label="이전"
          disabled={busy || !cursors.length}
          onPress={() => move(cursors.slice(0, -1))}
        />
        <Text className="text-sm leading-5 text-muted">{cursors.length + 1}페이지</Text>
        <Button
          className="flex-1"
          variant="secondary"
          label="다음"
          disabled={busy || page.isError || !next || cursors.includes(next)}
          onPress={() => {
            if (next) move([...cursors, next]);
          }}
        />
      </View>
    </>
  );
}

function TrashItems({
  items,
  userId,
  busy,
  restoring,
  onRestore,
}: {
  items: TripResponse[];
  userId: string;
  busy: boolean;
  restoring?: string;
  onRestore: (trip: TripResponse) => void;
}) {
  const owned = items.filter((trip) => trip.owner_user_id === userId);
  if (!owned.length) return <EmptyState title="휴지통에 여행이 없습니다." />;
  return (
    <>
      {owned.map((trip, index) => {
        const pending = restoring === trip.trip_id;
        const disabled = busy || trip.can_restore === false;
        return (
          <View
            key={trip.trip_id}
            className={
              index === 0
                ? 'gap-4 rounded-pv-panel bg-surface-soft p-5'
                : 'flex-row items-center gap-3 rounded-lg bg-surface-soft p-4'
            }
          >
            <View className={index === 0 ? 'gap-1' : 'min-w-0 flex-1 gap-1'}>
              <Text className="font-semibold text-base leading-6 text-ink">{trip.title}</Text>
              {trip.can_restore === false ? (
                <Text className="text-sm leading-5 text-muted">
                  보관 기한 만료 또는 정리 중 · 복원 불가
                </Text>
              ) : (
                trip.trash_expires_at && (
                  <Text className="text-sm leading-5 text-muted">
                    {new Date(trip.trash_expires_at).toLocaleString('ko-KR', {
                      timeZone: 'Asia/Seoul',
                    })}{' '}
                    (KST)까지 복원 가능
                  </Text>
                )
              )}
              <Text className="text-sm leading-5 text-muted">
                {trip.start_date ?? '날짜 미정'}
                {trip.end_date ? ' ~ ' + trip.end_date : ''}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={trip.title + ' 복원'}
              accessibilityState={{ disabled, busy: pending }}
              disabled={disabled}
              className={`min-h-[48px] flex-row gap-2 px-4 items-center justify-center rounded-full ${index === 0 ? 'bg-cta' : 'bg-primary-tint'} ${disabled ? 'opacity-50' : 'active:opacity-60'}`}
              onPress={() => onRestore(trip)}
            >
              {index === 0 && <History size={18} color={colors['on-primary']} />}
              <Text
                className={index === 0 ? 'font-semibold text-on-primary' : 'font-semibold text-ink'}
              >
                {pending ? '복원 중…' : '복원'}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </>
  );
}

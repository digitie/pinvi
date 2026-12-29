import { Copy, Sparkles } from 'lucide-react-native';
import { TripToolButton, TripToolCell } from './TripToolButton';
import { useRef, useState } from 'react';
import { Modal, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { aiBackfillNotice, friendlyErrorText } from '@pinvi/domain';
import { api } from '../lib/api';
import type { tripAccess } from '../lib/invites';
import { Body, Button, Card, ErrorBanner, Subheading } from './ui';

type Props = { tripId: string; userId: string; access: ReturnType<typeof tripAccess> };

export function TripActions({ tripId, userId, access }: Props) {
  if (!access.owner && !access.mine) return null;
  // 여행이나 계정이 바뀌면 이전 조회 건수와 유료 확인 창을 함께 버린다.
  return (
    <View key={tripId + ':' + userId} className="flex-row flex-wrap gap-2">
      <CopyTrip tripId={tripId} userId={userId} />
      {access.owner && <BackfillPlaces tripId={tripId} />}
    </View>
  );
}

function CopyTrip({ tripId, userId }: Pick<Props, 'tripId' | 'userId'>) {
  const router = useRouter();
  const client = useQueryClient();
  const busy = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const copy = useMutation({
    retry: false,
    networkMode: 'always',
    mutationFn: () => api.trips.copy(tripId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.trips.list({}) });
      void client.invalidateQueries({ queryKey: ['personal-home', userId] });
      void client.invalidateQueries({ queryKey: ['telegram', userId, 'ownedTrips'] });
    },
    onSettled: () => {
      busy.current = false;
    },
  });
  function submit() {
    if (busy.current) return;
    busy.current = true;
    setConfirming(false);
    copy.mutate(undefined, {
      onSuccess: ({ trip }) => router.push('/trips/' + trip.trip_id),
    });
  }
  return (
    <TripToolCell>
      <TripToolButton
        icon={Copy}
        label="여행 복사"
        loading={copy.isPending}
        onPress={() => setConfirming(true)}
      />
      {confirming && (
        <Modal transparent onRequestClose={() => setConfirming(false)}>
          <View className="flex-1 justify-center bg-scrim-sheet px-5" accessibilityViewIsModal>
            <Card className="gap-4 rounded-pv-panel">
              <Subheading>여행을 복사할까요?</Subheading>
              <Body>
                새 여행을 만들고 복사한 일정으로 이동합니다. 원래 여행은 그대로 유지됩니다.
              </Body>
              <Button label="복사하기" onPress={submit} />
              <Button variant="secondary" label="취소" onPress={() => setConfirming(false)} />
            </Card>
          </View>
        </Modal>
      )}
      {copy.isError && <ErrorBanner message={friendlyErrorText(copy.error)} />}
    </TripToolCell>
  );
}

function BackfillPlaces({ tripId }: { tripId: string }) {
  const busy = useRef(false);
  const [notice, setNotice] = useState<ReturnType<typeof aiBackfillNotice> | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dismiss = () => setNotice(null);

  // 접수는 자동 재시도하지 않는다. 실패하거나 대상 수가 바뀌면 다시 조회해 확인받는다.
  async function request(maximum?: number) {
    if (busy.current) return;
    busy.current = true;
    setChecking(true);
    setError(null);
    dismiss();
    try {
      const result = await api.pois.aiBackfill(tripId, maximum);
      setNotice(aiBackfillNotice(result.count, maximum !== undefined));
    } catch (err) {
      setError(friendlyErrorText(err));
    } finally {
      busy.current = false;
      setChecking(false);
    }
  }
  return (
    <TripToolCell>
      <TripToolButton
        icon={Sparkles}
        label="장소 AI 일괄 보강"
        loading={checking}
        onPress={() => request()}
      />
      <ErrorBanner message={error} />
      {notice && (
        <Modal transparent onRequestClose={dismiss}>
          <View className="flex-1 justify-center bg-scrim-sheet px-5">
            <Card className="gap-4">
              <Subheading>장소 AI 일괄 보강</Subheading>
              <Body>
                {notice.maximum === null
                  ? notice.message
                  : `보강 대상 ${notice.maximum}곳을 확인합니다. 중복을 제외하고 실패 시 1회 재시도까지 최대 ${notice.maximum * 2}회의 유료 검색이 발생합니다.`}
              </Body>
              <Body>
                월 2,000회 한도입니다. 일반 장소는 메모와 카테고리를 활용합니다. 개인 핀은 메모를
                제외하며 작성자가 장소 상세에서 동의 후 개별 보강할 수 있습니다.
              </Body>
              {notice.maximum === null ? (
                <Button label="확인" onPress={dismiss} />
              ) : (
                <PaidConfirmation maximum={notice.maximum} cancel={dismiss} start={request} />
              )}
            </Card>
          </View>
        </Modal>
      )}
    </TripToolCell>
  );
}

function PaidConfirmation({
  maximum,
  cancel,
  start,
}: {
  maximum: number;
  cancel: () => void;
  start: (maximum: number) => void;
}) {
  return (
    <View className="flex-row gap-2">
      <Button label="취소" className="flex-1" variant="secondary" onPress={cancel} />
      <Button label="보강 시작" className="flex-1" onPress={() => start(maximum)} />
    </View>
  );
}

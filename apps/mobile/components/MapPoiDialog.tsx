import { useReducedMotion } from 'react-native-reanimated';
import { useState } from 'react';
import { Modal, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { friendlyErrorText } from '@pinvi/domain';
import type { Coord } from '@pinvi/schemas';
import { api } from '../lib/api';
import { tripAccess } from '../lib/invites';
import { TripPicker } from './AddMapPlace';
import { ManualForm } from './ManualPoi';
import { isManualDraft, type ManualDraft } from '../lib/manualDraft';
import { useDiscard } from '../lib/useBack';
import { useSteps } from '../lib/useSteps';
import type { PoiTarget } from './PoiMapSurface';
import { Button, ErrorView, Heading, Loading, Muted, Screen } from './ui';
import { useOpened } from '../lib/opened';

type Props = { target: PoiTarget; coord: Coord; close: () => void };

export default function MapPoiDialog({ target, coord, close }: Props) {
  if ('tripId' in target) return <ManualForm {...target} initialCoord={coord} close={close} />;
  return <ExplorePoi userId={target.userId} coord={coord} close={close} />;
}

function ExplorePoi({ userId, coord, close }: { userId: string; coord: Coord; close: () => void }) {
  useOpened();
  const reduced = useReducedMotion();
  const { step: tripId, go: choose, back } = useSteps<string | undefined>(undefined);
  const [draft, setDraft] = useState<ManualDraft>();
  const guard = useDiscard({ dirty: !!draft && isManualDraft(draft, coord) });
  const cancel = () => guard(close);
  const detail = useTripDetail(userId, tripId);
  const view = detail.data;
  const changeTrip = () => choose(undefined);
  const editable = view && tripAccess(view, userId).editable;
  if (tripId && view && editable && view.days.length && !detail.isError) {
    return (
      <ManualForm
        userId={userId}
        tripId={tripId}
        tripTitle={view.trip.title}
        days={view.days}
        initialCoord={coord}
        close={close}
        draft={draft}
        changeTrip={(next) => {
          setDraft(next);
          changeTrip();
        }}
        onBack={(next) => {
          setDraft(next);
          back?.();
        }}
      />
    );
  }
  return (
    <Modal animationType={reduced ? 'none' : 'slide'} onRequestClose={back ?? cancel}>
      <Screen scroll={false}>
        <View className="flex-1 gap-4 py-3">
          <View className="gap-1 rounded-lg bg-surface-soft p-4">
            <Heading>지도에서 장소 추가</Heading>
            <Muted>선택한 위치를 담을 여행을 고르세요.</Muted>
          </View>
          {!tripId ? (
            <TripPicker userId={userId} choose={choose} />
          ) : (
            <>
              <TripBlocked detail={detail} editable={!!editable} />
              <Button label="다른 여행 선택" variant="secondary" onPress={changeTrip} />
            </>
          )}
          <Button label="취소" variant="secondary" onPress={cancel} />
        </View>
      </Screen>
    </Modal>
  );
}

function useTripDetail(userId: string, tripId: string | undefined) {
  return useQuery({
    queryKey: ['map-place-trip', userId, tripId],
    enabled: !!tripId,
    queryFn: () => api.trips.get(tripId!),
    gcTime: 0,
    staleTime: 0,
  });
}

/** 고른 여행에 바로 담을 수 없는 까닭. */
function TripBlocked({
  detail,
  editable,
}: {
  detail: ReturnType<typeof useTripDetail>;
  editable: boolean;
}) {
  if (detail.isError)
    return (
      <ErrorView message={friendlyErrorText(detail.error)} onRetry={() => void detail.refetch()} />
    );
  if (!detail.data) return <Loading />;
  return (
    <Muted>{editable ? '추가할 일차가 없습니다.' : '이 여행을 편집할 권한이 없습니다.'}</Muted>
  );
}

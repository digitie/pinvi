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
import type { PoiTarget } from './PoiMapSurface';
import { Button, ErrorView, Heading, Loading, Muted, Screen } from './ui';

type Props = { target: PoiTarget; coord: Coord; close: () => void };

export default function MapPoiDialog({ target, coord, close }: Props) {
  if ('tripId' in target) return <ManualForm {...target} initialCoord={coord} close={close} />;
  return <ExplorePoi userId={target.userId} coord={coord} close={close} />;
}

function ExplorePoi({ userId, coord, close }: { userId: string; coord: Coord; close: () => void }) {
  const reduced = useReducedMotion();
  const [tripId, choose] = useState<string>();
  const detail = useQuery({
    queryKey: ['map-place-trip', userId, tripId],
    enabled: !!tripId,
    queryFn: () => api.trips.get(tripId!),
    gcTime: 0,
    staleTime: 0,
  });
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
        changeTrip={changeTrip}
      />
    );
  }
  return (
    <Modal animationType={reduced ? 'none' : 'slide'} onRequestClose={close}>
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
              {detail.isError ? (
                <ErrorView
                  message={friendlyErrorText(detail.error)}
                  onRetry={() => void detail.refetch()}
                />
              ) : !view ? (
                <Loading />
              ) : (
                <Muted>
                  {editable ? '추가할 일차가 없습니다.' : '이 여행을 편집할 권한이 없습니다.'}
                </Muted>
              )}
              <Button label="다른 여행 선택" variant="secondary" onPress={changeTrip} />
            </>
          )}
          <Button label="취소" variant="secondary" onPress={close} />
        </View>
      </Screen>
    </Modal>
  );
}

import { useReducedMotion } from 'react-native-reanimated';
import { useLayoutEffect, useRef, useState } from 'react';
import { Modal, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { geoApi, queryKeys } from '@pinvi/api-client';
import { buildManualPoiCreate, friendlyErrorText, geoCandidateAddressLabel } from '@pinvi/domain';
import { CoordSchema, type Coord, type TripViewDay } from '@pinvi/schemas';
import { api, apiClient } from '../lib/api';
import { tripAccess } from '../lib/invites';
import { Button, ChipGroup, ErrorBanner, Field, Heading, Muted, Screen } from './ui';

type Props = { tripId: string; userId: string; days: TripViewDay[] };
export function ManualPoi(props: Props) {
  const [open, setOpen] = useState(false);
  if (!props.days.length) return null;
  return (
    <>
      <Button label="장소 직접 추가" variant="secondary" onPress={() => setOpen(true)} />
      {open && <ManualForm {...props} close={() => setOpen(false)} />}
    </>
  );
}

export function ManualForm({
  tripId,
  userId,
  days,
  close,
  initialCoord,
  initialDay,
  tripTitle,
  changeTrip,
}: Props & {
  close: () => void;
  initialCoord?: Coord;
  initialDay?: number;
  tripTitle?: string;
  changeTrip?: () => void;
}) {
  const [chosenDay, setDay] = useState<number | undefined>(initialDay);
  const day = chosenDay ?? days[0]!.day_index;
  const [title, setTitle] = useState('');
  const reduced = useReducedMotion();
  const location = useManualLocation(userId, initialCoord);
  const { coord, label, candidate, address } = location;
  const name = title.trim() || label;
  const active = days.some((item) => item.day_index === day);
  const { save, submit } = useCreatePoi(tripId, userId, close);
  const cancel = () => {
    if (!save.isPending) close();
  };
  return (
    <Modal onRequestClose={cancel} animationType={reduced ? 'none' : 'slide'}>
      <Screen>
        <View className="gap-4 py-3">
          <View className="gap-1 rounded-lg bg-surface-soft p-4">
            <Heading>장소 직접 추가</Heading>
            {tripTitle && <Muted>{tripTitle}</Muted>}
          </View>
          {changeTrip && (
            <Button
              label="다른 여행 선택"
              variant="secondary"
              disabled={save.isPending}
              onPress={changeTrip}
            />
          )}
          <ChipGroup
            label="추가할 일차"
            value={String(day)}
            onChange={(value) => setDay(Number(value))}
            options={days.map((item) => ({
              value: String(item.day_index),
              label: item.day_index + '일차',
            }))}
          />
          <Field
            label="장소 이름"
            value={title}
            onChangeText={setTitle}
            maxLength={200}
            placeholder={label ?? '장소 이름을 입력하세요'}
          />
          <LocationFields location={location} saving={save.isPending} />
          {save.isError && <ErrorBanner message={friendlyErrorText(save.error)} />}
          <Button
            label="장소 추가"
            loading={save.isPending}
            disabled={!name || !coord || !active || address.isFetching}
            onPress={() => {
              if (coord && name && active)
                submit({ day, input: { title: name, coord, addressLabel: label, candidate } });
            }}
          />
          <Button label="취소" disabled={save.isPending} variant="secondary" onPress={cancel} />
        </View>
      </Screen>
    </Modal>
  );
}

function useManualLocation(userId: string, initial?: Coord) {
  const [latitude, setLatitude] = useState(() => initial?.lat.toString() ?? '');
  const [longitude, setLongitude] = useState(() => initial?.lon.toString() ?? '');
  const valid = /^\d+(?:\.\d+)?$/;
  const coord = CoordSchema.safeParse({
    lon: valid.test(longitude.trim()) ? Number(longitude) : null,
    lat: valid.test(latitude.trim()) ? Number(latitude) : null,
  }).data;
  const address = useQuery({
    queryKey: ['manual-address', userId, coord],
    enabled: !!initial && coord?.lat === initial.lat && coord.lon === initial.lon,
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      if (!coord) return null;
      const result = await geoApi(apiClient).reverse(
        { ...coord, radiusM: 200, coordSource: 'map_pick' },
        { signal },
      );
      return result.candidates[0] ?? null;
    },
  });
  const candidate = address.data ?? null;
  const label = geoCandidateAddressLabel(candidate);
  return { latitude, longitude, setLatitude, setLongitude, coord, address, label, candidate };
}

function LocationFields({
  location,
  saving,
}: {
  location: ReturnType<typeof useManualLocation>;
  saving: boolean;
}) {
  const { latitude, longitude, setLatitude, setLongitude, coord, address, label } = location;
  return (
    <>
      <Field
        label="위도"
        value={latitude}
        onChangeText={setLatitude}
        keyboardType="decimal-pad"
        placeholder="예: 37.5665"
      />
      <Field
        label="경도"
        value={longitude}
        onChangeText={setLongitude}
        keyboardType="decimal-pad"
        placeholder="예: 126.9780"
      />
      {!coord && <Muted>위도 33~43, 경도 124~132 사이의 좌표를 입력하세요.</Muted>}
      <Button
        label="주소 확인"
        variant="secondary"
        disabled={!coord || saving}
        loading={address.isFetching}
        onPress={() => void address.refetch()}
      />
      {label && <Muted>{label} · 이름을 비우면 이 주소로 저장합니다.</Muted>}
      {address.isError && <Muted>주소를 조회하지 못했습니다. 이름을 직접 입력해도 됩니다.</Muted>}
      {address.isSuccess && !label && <Muted>이 좌표에 해당하는 주소가 없습니다.</Muted>}
    </>
  );
}

type Request = { day: number; input: Parameters<typeof buildManualPoiCreate>[0] };
function useCreatePoi(tripId: string, userId: string, close: () => void) {
  const client = useQueryClient();
  const busy = useRef(false);
  useLayoutEffect(
    () => () => {
      busy.current = false;
    },
    [],
  );
  const save = useMutation({
    retry: false,
    mutationFn: async ({ day, input }: Request) => {
      const current = await api.trips.get(tripId);
      if (!busy.current || !tripAccess(current, userId).editable)
        throw new Error('여행을 편집할 권한이 없습니다.');
      const target = current.days.find((item) => item.day_index === day);
      if (!target) throw new Error('선택한 일차가 없어졌습니다. 일정을 다시 확인하세요.');
      const body = buildManualPoiCreate(input, day, target.pois.at(-1)?.sort_order ?? null);
      return api.pois.create(tripId, body);
    },
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) }),
        client.invalidateQueries({ queryKey: queryKeys.trips.list({}) }),
        client.invalidateQueries({ queryKey: ['personal-home', userId] }),
        client.invalidateQueries({ queryKey: ['map-place-trip', userId, tripId] }),
        client.invalidateQueries({ queryKey: ['telegram', userId, 'preview', tripId] }),
      ]),
    onError: () => {
      busy.current = false;
    },
  });
  const submit = (request: Request) => {
    if (busy.current) return;
    busy.current = true;
    save.mutate(request, { onSuccess: close });
  };
  return { save, submit };
}

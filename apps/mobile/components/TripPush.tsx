import { View } from 'react-native';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '../lib/api';
import { Subheading, Button, Body, Muted, ErrorBanner, ChipGroup } from './ui';

export function TripPush({ tripId, days }: { tripId: string; days: { day_index: number }[] }) {
  const [scope, setScope] = useState('all');
  return (
    <View className="gap-3 rounded-pv-group bg-surface-soft p-4">
      <Subheading>내 기기에 일정 보내기</Subheading>
      <Muted>보낼 범위를 고르고 내용과 기기 수를 확인하세요.</Muted>
      <ChipGroup
        value={scope}
        onChange={setScope}
        options={[
          { value: 'all', label: '전체 일정' },
          ...days.map((d) => ({ value: String(d.day_index), label: d.day_index + '일차' })),
        ]}
      />
      <Preview
        key={tripId + ':' + scope}
        tripId={tripId}
        day_index={scope === 'all' ? null : Number(scope)}
      />
    </View>
  );
}

function Preview({ tripId, day_index }: { tripId: string; day_index: number | null }) {
  const preview = useMutation({
    mutationFn: async () => {
      const [data, { randomUUID }] = await Promise.all([
        api.trips.previewNotification(tripId, { day_index }),
        import('expo-crypto'),
      ]);
      return { ...data, request_id: randomUUID() };
    },
  });
  const send = useMutation({
    mutationFn: ({ fingerprint, request_id }: { fingerprint: string; request_id: string }) =>
      api.trips.sendNotification(tripId, { day_index, fingerprint, request_id }),
  });
  const data = preview.data;
  return (
    <>
      <Button
        label="앱 알림 미리보기"
        variant="secondary"
        disabled={send.isPending}
        loading={preview.isPending}
        onPress={() => {
          send.reset();
          preview.mutate();
        }}
      />
      {preview.isError && <ErrorBanner message="미리보기를 만들지 못했어요." />}
      {data && (
        <>
          <View className="rounded-pv-card bg-canvas gap-2 p-4">
            <Subheading>내 Android 기기 {data.device_count}대</Subheading>
            <Body>{data.text}</Body>
          </View>
          {!data.device_count ? (
            <Muted>여행 알림 설정에서 기기를 등록해 주세요.</Muted>
          ) : send.isSuccess ? (
            <Body>발송을 요청했어요.</Body>
          ) : (
            <Button
              label="내 기기에 보내기"
              loading={send.isPending}
              onPress={() => send.mutate(data)}
            />
          )}
          {send.isError && (
            <ErrorBanner message="발송 결과를 확인하지 못했어요. 일정이나 기기가 바뀌었다면 다시 미리 보세요." />
          )}
        </>
      )}
    </>
  );
}

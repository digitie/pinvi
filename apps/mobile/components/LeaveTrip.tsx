import { useState } from 'react';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { friendlyErrorText } from '@pinvi/domain';
import { api } from '../lib/api';
import { Body, Button, Card, ErrorBanner } from './ui';

export function LeaveTrip({ tripId }: { tripId: string }) {
  const client = useQueryClient();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const leave = useMutation({
    mutationFn: () => api.trips.leaveTrip(tripId),
    onSuccess: () => {
      client.removeQueries({ queryKey: queryKeys.trips.detail(tripId) });
      void client.invalidateQueries({ queryKey: queryKeys.trips.all() });
      router.replace('/trips');
    },
  });
  return confirm ? (
    <Card className="gap-3">
      <Body>동행에서 나가면 이 여행을 다시 열려면 새 초대가 필요합니다.</Body>
      <ErrorBanner message={leave.error ? friendlyErrorText(leave.error) : null} />
      <Button
        label="나가기 확인"
        variant="danger"
        loading={leave.isPending}
        onPress={() => leave.mutate()}
      />
      <Button
        label="취소"
        disabled={leave.isPending}
        variant="secondary"
        onPress={() => setConfirm(false)}
      />
    </Card>
  ) : (
    <Button label="동행 나가기" variant="danger" onPress={() => setConfirm(true)} />
  );
}

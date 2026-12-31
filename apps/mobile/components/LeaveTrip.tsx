import { useState } from 'react';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { friendlyErrorText } from '@pinvi/domain';
import { api } from '../lib/api';
import { DialogAction, DialogFrame } from './DialogFrame';
import { Body, Button, ErrorBanner } from './ui';

export function LeaveTrip({ tripId }: { tripId: string }) {
  const client = useQueryClient();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const leave = useMutation({
    mutationFn: () => api.trips.leaveTrip(tripId),
    onSuccess: () => {
      client.removeQueries({ queryKey: queryKeys.trips.detail(tripId) });
      void client.invalidateQueries({ queryKey: queryKeys.trips.all() });
      router.dismissTo('/trips');
    },
  });
  return confirm ? (
    <DialogFrame
      title="여행에서 나갈까요?"
      onDismiss={() => {
        if (!leave.isPending) setConfirm(false);
      }}
      actions={
        <>
          <DialogAction label="취소" disabled={leave.isPending} onPress={() => setConfirm(false)} />
          <DialogAction
            destructive
            label="나가기 확인"
            disabled={leave.isPending}
            onPress={() => leave.mutate()}
          />
        </>
      }
    >
      <Body>다시 참여하려면 새 초대가 필요해요. 다른 동행의 여행은 유지됩니다.</Body>
      <ErrorBanner message={leave.error ? friendlyErrorText(leave.error) : null} />
    </DialogFrame>
  ) : (
    <Button
      label="동행 나가기"
      variant="secondary"
      onPress={() => {
        leave.reset();
        setConfirm(true);
      }}
    />
  );
}

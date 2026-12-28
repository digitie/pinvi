import { Modal, View } from 'react-native';
import { useState } from 'react';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { friendlyErrorText } from '@pinvi/domain';
import { api } from '../lib/api';
import { Body, Button, Card, ErrorBanner, Subheading } from './ui';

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
    <Modal
      transparent
      onRequestClose={() => {
        if (!leave.isPending) setConfirm(false);
      }}
    >
      <View accessibilityViewIsModal className="flex-1 justify-center bg-scrim-sheet px-5">
        <Card className="gap-3 rounded-pv-panel">
          <Subheading>여행에서 나갈까요?</Subheading>
          <Body>다시 참여하려면 새 초대가 필요해요. 다른 동행의 여행은 유지됩니다.</Body>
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
      </View>
    </Modal>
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

import { TripPeriod } from '../../../components/TripPeriod';
import { useState } from 'react';
import { MapPin, Check } from 'lucide-react-native';

import { SegmentedChoice } from '../../../components/SegmentedChoice';
import { KeyboardAvoidingView, ScrollView, View, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import type { TripVisibility } from '@pinvi/schemas';
import {
  VISIBILITY_LABEL,
  friendlyErrorText,
  validateTripDateRange,
  type TripDateRangeError,
} from '@pinvi/domain';
import { api } from '../../../lib/api';
import { useDiscardPage } from '../../../lib/useBack';
import { Button, Heading, ErrorBanner, Screen, Field } from '../../../components/ui';

const VISIBILITY_OPTIONS = (Object.keys(VISIBILITY_LABEL) as TripVisibility[]).map((v) => ({
  value: v,
  label: VISIBILITY_LABEL[v],
}));

/** 새 여행 만들기 — 웹 `(app)/trips` 생성 흐름 대응. `tripApi.create`. */
export default function NewTripScreen() {
  const router = useRouter();
  const [headerHeight, setHeaderHeight] = useState(0);
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [regionHint, setRegionHint] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [visibility, setVisibility] = useState<TripVisibility>('private');
  const [error, setError] = useState<string | null>(null);
  // 날짜 검증(웹 TripDashboard.validateDateRange 대응) — 형식/함께 입력/순서. 필드에 붙여 표시.
  const [dateError, setDateError] = useState<TripDateRangeError | null>(null);

  const createMutation = useMutation({
    mutationFn: () =>
      api.trips.create({
        title: title.trim(),
        region_hint: regionHint.trim() || null,
        start_date: startDate.trim() || null,
        end_date: endDate.trim() || null,
        visibility,
        companions: [],
      }),
    onSuccess: (trip) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all() });
      leave(() => router.replace(`/trips/${trip.trip_id}`));
    },
    onError: (err) => setError(friendlyErrorText(err)),
  });

  const leave = useDiscardPage({
    dirty:
      !createMutation.isSuccess &&
      (!!(title || regionHint || startDate || endDate) || visibility !== 'private'),
    busy: createMutation.isPending,
  });

  const onSubmit = () => {
    if (!title.trim()) {
      setError('제목을 입력해 주세요.');
      return;
    }
    const nextDateError = validateTripDateRange(startDate, endDate);
    setDateError(nextDateError);
    if (nextDateError) {
      setError(null);
      return;
    }
    setError(null);
    createMutation.mutate();
  };

  return (
    <Screen hasHeader scroll={false} contentClassName="px-0! py-0!">
      <View
        style={{ flex: 1 }}
        onLayout={({ currentTarget }) =>
          typeof currentTarget !== 'number' &&
          currentTarget.measureInWindow((_x, y) => setHeaderHeight(y))
        }
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior="padding"
          keyboardVerticalOffset={headerHeight}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 18, gap: 12 }}
          >
            <Heading className="text-pv-title">어디로 떠나세요?</Heading>
            <Text className="mb-1 text-sm leading-5 text-body">
              제목만 입력해도 여행을 만들 수 있어요.
            </Text>
            <Field maxLength={200} label="여행 제목 · 필수" value={title} onChangeText={setTitle} />
            <Field
              icon={MapPin}
              maxLength={120}
              label="지역 · 선택"
              value={regionHint}
              onChangeText={setRegionHint}
            />
            <TripPeriod
              start={startDate}
              end={endDate}
              onChange={(start, end) => {
                setStartDate(start);
                setEndDate(end);
                setDateError(null);
              }}
            />
            <View className="mt-2 gap-3">
              <Text className="text-base font-semibold text-ink">공개 범위</Text>
              <SegmentedChoice
                value={visibility}
                options={VISIBILITY_OPTIONS}
                onChange={setVisibility}
              />
              <Text accessibilityLiveRegion="polite" className="text-sm text-muted">
                {
                  {
                    private: '나만 볼 수 있습니다.',
                    unlisted: '링크를 가진 사람이 볼 수 있습니다.',
                    public: '누구나 볼 수 있습니다.',
                  }[visibility]
                }
              </Text>
            </View>
          </ScrollView>
          <View className="gap-2 px-5 py-3">
            <ErrorBanner message={dateError?.message ?? error} />
            <Button
              large
              label="여행 만들기"
              icon={Check}
              disabled={!title.trim()}
              onPress={onSubmit}
              loading={createMutation.isPending}
            />
          </View>
        </KeyboardAvoidingView>
      </View>
    </Screen>
  );
}

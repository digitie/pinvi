import { TripPeriod } from '../../../components/TripPeriod';
import { useState } from 'react';
import { MapPin, Check } from 'lucide-react-native';
import { usePalette } from '../../../lib/theme';
import { SegmentedChoice } from '../../../components/SegmentedChoice';
import { KeyboardAvoidingView, ScrollView, View, Text, TextInput } from 'react-native';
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
import { Button, ErrorBanner, Screen } from '../../../components/ui';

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
      router.replace(`/trips/${trip.trip_id}`);
    },
    onError: (err) => setError(friendlyErrorText(err)),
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
            contentContainerStyle={{ padding: 18, gap: 18 }}
          >
            <Text className="text-base leading-6 text-body">
              제목만 입력해도 여행을 만들 수 있어요.
            </Text>
            <TripInput label="여행 제목 · 필수" value={title} onChangeText={setTitle} />
            <TripInput region label="지역 · 선택" value={regionHint} onChangeText={setRegionHint} />
            <TripPeriod
              start={startDate}
              end={endDate}
              onChange={(start, end) => {
                setStartDate(start);
                setEndDate(end);
                setDateError(null);
              }}
            />

            <View className="gap-3">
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

function TripInput({
  label,
  value,
  onChangeText,
  region = false,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  region?: boolean;
}) {
  const { ink } = usePalette();
  const [focused, setFocused] = useState(false);
  return (
    <View
      className={`min-h-[58px] flex-row items-center gap-3 rounded-md border px-4 ${focused ? 'border-cta' : 'border-muted'}`}
    >
      {region && <MapPin size={20} color={ink} />}
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        maxLength={region ? 120 : 200}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="min-h-14 flex-1 text-base text-ink"
      />
      <Text
        pointerEvents="none"
        accessible={false}
        className={`absolute left-3 -top-2 bg-canvas px-1 text-xs ${focused ? 'text-cta' : 'text-muted'}`}
      >
        {label}
      </Text>
    </View>
  );
}

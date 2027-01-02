import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  BatteryMedium,
  ChevronDown,
  Gauge,
  MapPinOff,
  RefreshCw,
  TriangleAlert,
  Unlink,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CAR_BATTERY_LOW,
  CAR_FUEL_LABELS,
  CAR_NOT_CONNECTED,
  carBatteryText,
  carChargingText,
  carConnectedText,
  carDisconnectText,
  carHasBattery,
  carKm,
  carListText,
  carNoRangeText,
  carReadInFull,
  carReadingTime,
  carUsesFuel,
  carWarningText,
} from '@pinvi/domain';
import { CarFuelTypeSchema, type CarFuelType, type CarVehicle, type MyCar } from '@pinvi/schemas';
import { OptionSheet } from '../../../components/OptionSheet';
import {
  Body,
  Button,
  ErrorBanner,
  ErrorView,
  Heading,
  Loading,
  Screen,
  Sentence,
  Subheading,
} from '../../../components/ui';
import { Alert } from '../../../lib/alert';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { carErrorText, connectCar, finishCarLink } from '../../../lib/carLink';
import { confirmDestructive } from '../../../lib/confirm';
import { useCarQuery, useCarStore, useMinute, type CarKey } from '../../../lib/myCar';
import { showSnackbar } from '../../../lib/snackbar';
import { usePalette } from '../../../lib/theme';

const READS: [LucideIcon, string][] = [
  [Gauge, '주행 가능 거리와 누적 주행 거리'],
  [BatteryMedium, '배터리 잔량과 충전 상태(전기차)'],
  [TriangleAlert, '경고등'],
];
const FUEL_OPTIONS = [
  { value: '' as const, label: '고르지 않음' },
  ...CarFuelTypeSchema.options.map((value) => ({ value, label: CAR_FUEL_LABELS[value] })),
];

function ReadRow({
  icon: Icon,
  children,
  on = true,
}: {
  icon: LucideIcon;
  children: string;
  on?: boolean;
}) {
  const { accent, muted } = usePalette();
  return (
    <View className="min-h-12 flex-row items-center gap-3">
      <Icon size={22} color={on ? accent : muted} accessible={false} />
      <Text className="flex-1 text-base font-pinvi-regular text-ink">{children}</Text>
    </View>
  );
}

function ConnectIntro({ busy, onConnect }: { busy: boolean; onConnect: () => void }) {
  return (
    <View className="gap-2 py-2">
      <Heading>블루링크에 등록한 차를 연결하세요</Heading>
      <Sentence className="text-base">
        여행하는 날 주행 가능 거리를 보고, 충전소와 주유소를 바로 찾을 수 있습니다.
      </Sentence>
      <View className="mt-2 rounded-pv-panel bg-surface-soft px-5 py-4">
        <Subheading>읽는 정보</Subheading>
        {READS.map(([icon, label]) => (
          <ReadRow key={label} icon={icon}>
            {label}
          </ReadRow>
        ))}
        <Subheading className="pt-3">읽지 않는 정보</Subheading>
        <ReadRow icon={MapPinOff} on={false}>
          차의 위치와 운행 기록
        </ReadRow>
      </View>
      <Sentence className="py-2 text-muted">
        차가 시동을 끌 때 보낸 값입니다. 달리는 동안에는 바뀌지 않습니다.
      </Sentence>
      <Button label="현대자동차 계정으로 연결" large loading={busy} onPress={onConnect} />
      <Sentence className="text-center text-muted">
        언제든 연결을 끊을 수 있습니다. 끊으면 차 정보도 지웁니다.
      </Sentence>
    </View>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="min-h-10 flex-row flex-wrap items-center justify-between gap-x-4">
      <Body>{label}</Body>
      {children}
    </View>
  );
}

function Value({ children, tone = 'text-ink' }: { children: string; tone?: string }) {
  return (
    <Text className={`shrink text-right text-sm font-pinvi-semibold ${tone}`}>{children}</Text>
  );
}

function FuelSelect({
  car,
  disabled,
  onChange,
}: {
  car: CarVehicle;
  disabled: boolean;
  onChange: (fuel: CarFuelType | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const { ink } = usePalette();
  const label = car.fuel_type ? CAR_FUEL_LABELS[car.fuel_type] : '고르기';
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${car.name} 기름 종류`}
        accessibilityValue={{ text: label }}
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        className="min-h-12 flex-row items-center gap-1 pl-4 active:opacity-60"
      >
        <Value>{label}</Value>
        <ChevronDown size={18} color={ink} />
      </Pressable>
      {open && (
        <OptionSheet
          title="기름 종류"
          value={car.fuel_type ?? ''}
          options={FUEL_OPTIONS}
          onSelect={(value) => onChange(value || null)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function CarHeader({
  car,
  disabled,
  onPrimary,
}: {
  car: CarVehicle;
  disabled: boolean;
  onPrimary: () => void;
}) {
  return (
    <View className="min-h-12 flex-row items-center justify-between gap-3">
      <Text accessibilityRole="header" className="flex-1 text-base font-pinvi-bold text-ink">
        {car.name}
      </Text>
      {car.is_primary ? (
        <View className="rounded-full bg-pv-selected px-3 py-1">
          <Text className="text-xs font-pinvi-bold text-pv-on-selected">대표 차</Text>
        </View>
      ) : (
        <Button
          label="대표 차로"
          accessibilityLabel={`${car.name} 대표 차로`}
          variant="ghost"
          compact
          disabled={disabled}
          onPress={onPrimary}
        />
      )}
    </View>
  );
}

function CarCard({
  car,
  now,
  disabled,
  onPrimary,
  onFuel,
}: {
  car: CarVehicle;
  now: number;
  disabled: boolean;
  onPrimary: () => void;
  onFuel: (fuel: CarFuelType | null) => void;
}) {
  const warning = carWarningText(car.warnings);
  const noRange = carNoRangeText(car);
  const shownAt = car.range?.at;
  /** 값마다 보낸 시각이 다르면 그 시각을 이름 옆에 적는다. */
  const named = (label: string, at: string | null) =>
    at === shownAt ? label : `${label}, ${carReadingTime(at, now)}`;
  return (
    <View testID="car-card" className="rounded-pv-panel bg-surface-soft px-5 py-4">
      <CarHeader car={car} disabled={disabled} onPrimary={onPrimary} />
      {car.range ? (
        <>
          <Text className="text-pv-title font-pinvi-bold text-ink">{carKm(car.range.km)}</Text>
          <Body>{`주행 가능 거리, ${carReadingTime(car.range.at, now)}`}</Body>
        </>
      ) : (
        <>
          <Text className="text-xl font-pinvi-bold text-muted">{noRange.title}</Text>
          <Sentence className="pt-1">{noRange.text}</Sentence>
        </>
      )}
      <View className="pt-3">
        {!car.range && car.odometer && (
          <Fact label={named('누적 주행 거리', car.odometer.at)}>
            <Value>{carKm(car.odometer.km)}</Value>
          </Fact>
        )}
        {carHasBattery(car.kind) && <BatteryFacts car={car} named={named} />}
        {carUsesFuel(car.kind) && (
          <Fact label="기름 종류">
            <FuelSelect car={car} disabled={disabled} onChange={onFuel} />
          </Fact>
        )}
        <Fact label="경고등">
          <Value
            tone={{ on: 'text-warning-text', off: 'text-ink', unknown: 'text-muted' }[warning.tone]}
          >
            {warning.text}
          </Value>
        </Fact>
      </View>
    </View>
  );
}

function BatteryFacts({
  car,
  named,
}: {
  car: CarVehicle;
  named: (label: string, at: string | null) => string;
}) {
  const { battery } = car;
  return (
    <>
      <Fact label={battery ? named('배터리', battery.at) : '배터리'}>
        <Value tone={battery ? 'text-ink' : 'text-muted'}>{carBatteryText(car)}</Value>
      </Fact>
      {battery && (
        <View
          accessible={false}
          className="-mt-1 mb-3 h-2 overflow-hidden rounded-full bg-surface-strong"
        >
          <View
            className={`h-2 rounded-full ${battery.percent <= CAR_BATTERY_LOW ? 'bg-warning-text' : 'bg-success-text'}`}
            style={{ width: `${battery.percent}%` }}
          />
        </View>
      )}
      <Fact label={car.charging ? named('충전', car.charging.at) : '충전'}>
        <Value tone={car.charging ? 'text-ink' : 'text-muted'}>{carChargingText(car)}</Value>
      </Fact>
    </>
  );
}

function Expired({ busy, onConnect }: { busy: boolean; onConnect: () => void }) {
  return (
    <View testID="car-expired" className="gap-2 rounded-pv-panel bg-warning-bg p-5">
      <Subheading>연결이 끊겼습니다</Subheading>
      <Sentence>현대자동차 로그인이 만료됐습니다. 다시 연결하면 이어서 볼 수 있습니다.</Sentence>
      <Button label="다시 연결" large loading={busy} onPress={onConnect} className="mt-2" />
    </View>
  );
}

type Change = { id: string; body: { is_primary: true } | { fuel_type: CarFuelType | null } };

/** 내 차 상태와 동작. 동작은 한 번에 하나만 한다. */
function useMyCar(enabled: boolean) {
  const query = useCarQuery({ enabled });
  const client = useQueryClient();
  const { takeSlot, ...store } = useCarStore();
  const save = async (key: CarKey, next: MyCar) => {
    if (await takeSlot(key)) client.setQueryData(key, next);
  };
  const link = useMutation({
    ...store,
    gcTime: 0,
    mutationFn: (back: Parameters<typeof finishCarLink>[0] | null) =>
      back ? finishCarLink(back) : connectCar(),
    onSuccess: async (next, _, key) => {
      if (!next) return;
      await save(key, next);
      tell(next.previous_revoked, carConnectedText(next.previous_revoked));
    },
  });
  const refresh = useMutation({
    ...store,
    mutationFn: () => api.car.refresh(),
    onSuccess: async (next, _, key) => {
      await save(key, next);
      if (carReadInFull(next)) showSnackbar({ text: '다시 읽었습니다.' });
    },
  });
  const update = useMutation({
    ...store,
    mutationFn: ({ id, body }: Change) => api.car.updateVehicle(id, body),
    onSuccess: (next, _, key) => save(key, next),
  });
  const disconnect = useMutation({
    ...store,
    mutationFn: () => api.car.disconnect(),
    onSuccess: async ({ revoked }, _, key) => {
      await save(key, CAR_NOT_CONNECTED);
      tell(revoked, carDisconnectText(revoked));
    },
  });
  const all = [link, refresh, update, disconnect];
  const busy = all.some((item) => item.isPending);
  const failed = all.find((item) => item.isError);
  /** 앞 동작의 오류 문구를 지우고 시작한다. */
  const start = (run: () => void) => {
    if (busy) return;
    for (const item of all) item.reset();
    run();
  };
  return { query, link, refresh, update, disconnect, busy, error: failed?.error ?? null, start };
}

/** 현대자동차 쪽 연결이 남았을 수 있으면 놓치지 않게 창으로 알린다. */
const tell = (revoked: boolean, text: string) =>
  revoked ? showSnackbar({ text }) : Alert.alert('현대자동차 쪽 연결을 끊지 못했습니다', text);

function MyCarScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ connect?: string; connect_error?: string }>();
  const now = useMinute();
  const car = useMyCar(true);
  const { query, start } = car;
  const taken = useRef(false);
  const takeReturn = useEffectEvent(() => {
    const { connect, connect_error: error } = params;
    if (taken.current || (!connect && !error)) return;
    taken.current = true;
    // 한 번만 쓰는 값이라 화면 주소에서 바로 지운다.
    router.setParams({ connect: undefined, connect_error: undefined });
    start(() => car.link.mutate({ connect, error }));
  });
  useEffect(() => takeReturn(), []);

  const state = query.data;
  if (state === null) return <Redirect href="/settings" />;
  const message = state ? carListText(state) : null;
  const connect = () => start(() => car.link.mutate(null));
  const change = (next: Change) => start(() => car.update.mutate(next));
  return (
    <Screen hasHeader contentClassName="gap-3">
      <ErrorBanner message={car.error ? carErrorText(car.error) : null} />
      {!state ? (
        query.isError ? (
          <ErrorView message={carErrorText(query.error)} onRetry={() => query.refetch()} />
        ) : (
          <Loading />
        )
      ) : state.state === 'not_connected' ? (
        <ConnectIntro busy={car.link.isPending} onConnect={connect} />
      ) : (
        <>
          {state.state === 'expired' ? (
            <Expired busy={car.link.isPending} onConnect={connect} />
          ) : (
            <>
              {message?.warning && (
                <View className="rounded-pv-control bg-warning-bg px-4 py-3">
                  <Sentence className="text-warning-text">{message.text}</Sentence>
                </View>
              )}
              {state.cars.map((item) => (
                <CarCard
                  key={item.vehicle_id}
                  car={item}
                  now={now}
                  disabled={car.busy}
                  onPrimary={() => change({ id: item.vehicle_id, body: { is_primary: true } })}
                  onFuel={(fuel) => change({ id: item.vehicle_id, body: { fuel_type: fuel } })}
                />
              ))}
              {message && !message.warning && <Sentence>{message.text}</Sentence>}
            </>
          )}
          <View className="flex-row gap-2 pt-1">
            {state.state === 'active' && (
              <Button
                icon={RefreshCw}
                label="다시 읽기"
                variant="tonal"
                large
                className="flex-1"
                loading={car.refresh.isPending}
                disabled={car.busy}
                onPress={() => start(() => car.refresh.mutate())}
              />
            )}
            <Button
              icon={Unlink}
              label="연결 끊기"
              variant="danger"
              large
              className="flex-1"
              loading={car.disconnect.isPending}
              disabled={car.busy}
              onPress={() =>
                confirmDestructive({
                  title: '연결을 끊을까요?',
                  message: '현대자동차 연결을 끊고 차 정보를 모두 지웁니다.',
                  confirmLabel: '연결 끊기',
                  onConfirm: () => start(() => car.disconnect.mutate()),
                })
              }
            />
          </View>
        </>
      )}
    </Screen>
  );
}

/** 내 차. 허용하지 않은 계정에는 없는 화면이다. */
export default function MyCarSettings() {
  const { user } = useAuth();
  return user?.my_car ? <MyCarScreen /> : <Redirect href="/settings" />;
}

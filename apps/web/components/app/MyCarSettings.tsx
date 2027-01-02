'use client';

import { pendingProps } from '@kor-travel/ui/pending';
import { ErrorText } from '@kor-travel/ui/request-id-note';
import { ApiError, authApi, myCarApi } from '@pinvi/api-client';
import {
  CAR_BATTERY_LOW,
  CAR_FUEL_LABELS,
  CAR_NOT_CONNECTED,
  CAR_READING_POLL_MS,
  carBatteryText,
  carChargingText,
  carConnectedText,
  carConnectErrorText,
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
import {
  BatteryMedium,
  ChevronDown,
  Gauge,
  MapPinOff,
  RefreshCw,
  TriangleAlert,
  Unlink,
  type LucideIcon,
} from 'lucide-react';
import { notFound } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode, type RefObject } from 'react';
import { LoadFailure } from '@/components/app/LoadFailure';
import { PendingIcon } from '@/components/PendingIcon';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { buttonClassName } from '@/components/ui/button-styles';
import { apiClient, sharedApiClient } from '@/lib/api';
import { publicErrorText } from '@/lib/errorText';
import { useNowTick } from '@/lib/useNowTick';

const READS: [LucideIcon, string][] = [
  [Gauge, '주행 가능 거리와 누적 주행 거리'],
  [BatteryMedium, '배터리 잔량과 충전 상태(전기차)'],
  [TriangleAlert, '경고등'],
];

type Action = 'connect' | 'refresh' | 'disconnect' | 'update';

/** 현대자동차에서 돌아온 주소의 값. 한 번만 쓰므로 읽는 즉시 주소에서 지운다. */
function takeReturn() {
  const params = new URLSearchParams(window.location.search);
  const connect = params.get('connect');
  const error = params.get('connect_error');
  if (connect != null || error != null)
    window.history.replaceState(null, '', window.location.pathname);
  return { connect, error };
}

/** 다른 탭에서 로그아웃했거나 계정을 바꾸고 이 화면으로 돌아오면 앞 사람의 차를 지운다. */
function useAccountChange(userId: RefObject<string | null>, onChange: () => void) {
  const check = useEffectEvent(async () => {
    if (document.visibilityState !== 'visible' || userId.current === null) return;
    try {
      const me = await authApi(sharedApiClient).me();
      if (me.user_id === userId.current && me.my_car) return;
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) return;
    }
    onChange();
  });
  useEffect(() => {
    const listen = () => void check();
    document.addEventListener('visibilitychange', listen);
    window.addEventListener('pageshow', listen);
    return () => {
      document.removeEventListener('visibilitychange', listen);
      window.removeEventListener('pageshow', listen);
    };
  }, []);
}

function useMyCar() {
  const [state, setState] = useState<MyCar | null>(null);
  /** 허용한 계정인지. 알기 전에는 화면 이름도 보이지 않는다. */
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [action, setAction] = useState<Action | null>(null);
  /** 연결을 끊을지 묻는 창. */
  const [confirming, setConfirming] = useState(false);
  const started = useRef(false);
  const userId = useRef<string | null>(null);
  /** 마지막에 시작한 일의 번호. 늦게 온 앞 요청의 답과 오류는 버린다. */
  const turn = useRef(0);
  const begin = () => {
    const mine = ++turn.current;
    return () => mine === turn.current;
  };

  const load = async () => {
    const current = begin();
    try {
      const me = await authApi(apiClient).me();
      if (!current()) return;
      userId.current = me.user_id;
      setAllowed(me.my_car === true);
      if (!me.my_car) return;
      const { connect, error: code } = takeReturn();
      if (code) setError(carConnectErrorText(code));
      if (connect) {
        try {
          const next = await myCarApi(apiClient).complete(connect);
          if (!current()) return;
          setState(next);
          setNotice(carConnectedText(next.previous_revoked));
          setLoadError(null);
          return;
        } catch (err) {
          if (!current()) return;
          setError(publicErrorText(err, '차를 연결하지 못했습니다. 다시 연결해 주세요.'));
        }
      }
      const next = await myCarApi(apiClient).get();
      if (!current()) return;
      setState(next);
      setLoadError(null);
    } catch (err) {
      if (!current()) return;
      if (err instanceof ApiError && err.status === 404) setAllowed(false);
      else setLoadError(publicErrorText(err, '화면을 불러오지 못했습니다.'));
    }
  };
  const loadOnce = useEffectEvent(load);
  useEffect(() => {
    // 돌아온 값은 한 번만 쓸 수 있어 개발 모드의 두 번째 실행은 건너뛴다.
    if (started.current) return;
    started.current = true;
    void (async () => {
      await loadOnce();
    })();
  }, []);

  const api = myCarApi(apiClient);
  // 다른 탭이나 기기가 읽는 중이면 끝날 때까지 새 값을 다시 묻는다.
  const reading = state?.reading === true && !action;
  const follow = useEffectEvent(async () => {
    const mine = turn.current;
    const next = await api.get().catch(() => null);
    if (next && mine === turn.current) setState(next);
  });
  useEffect(() => {
    if (!reading) return;
    const timer = setInterval(() => void follow(), CAR_READING_POLL_MS);
    return () => clearInterval(timer);
  }, [reading]);
  /** 보이던 차와 창을 지우고 처음부터 다시 읽는다. 하던 일의 답은 버린다. */
  const restart = () => {
    setState(null);
    setNotice('');
    setError(null);
    setAction(null);
    setConfirming(false);
    return load();
  };
  useAccountChange(userId, () => void restart());

  /** 한 번에 하나만 한다. `work`는 새 상태와 알릴 말을 준다. 보일 것이 없으면 null. */
  const run = async (
    name: Action,
    work: () => Promise<{ next: MyCar; notice?: string } | null>,
    failed: string,
  ) => {
    if (action) return;
    const current = begin();
    setAction(name);
    setError(null);
    setNotice('');
    try {
      const done = await work();
      if (!current()) return;
      if (done) {
        setState(done.next);
        setNotice(done.notice ?? '');
      }
    } catch (err) {
      if (!current()) return;
      const status = err instanceof ApiError ? err.status : 0;
      // 그 사이 계정이나 연결이 바뀌었다.
      if (status === 404) {
        const reading = restart();
        setError(publicErrorText(err, failed));
        return void (await reading);
      }
      setError(publicErrorText(err, failed));
      // 다른 곳에서 방금 읽었다. 그 값을 가져온다.
      if (status === 429) {
        const next = await api.get().catch(() => null);
        if (!current()) return;
        if (next) setState(next);
      }
    }
    setAction(null);
  };
  return {
    state,
    allowed,
    loadError,
    error,
    notice,
    action,
    confirming,
    setConfirming,
    load,
    connect: () =>
      run(
        'connect',
        async () => {
          const startedBy = turn.current;
          const { authorize_url } = await api.connect('web');
          if (startedBy === turn.current) window.location.assign(authorize_url);
          return null;
        },
        '현대자동차 화면을 열지 못했습니다.',
      ),
    refresh: () =>
      run(
        'refresh',
        async () => {
          const next = await api.refresh();
          return { next, notice: carReadInFull(next) ? '다시 읽었습니다.' : '' };
        },
        '차 정보를 다시 읽지 못했습니다.',
      ),
    update: (id: string, body: { is_primary: true } | { fuel_type: CarFuelType | null }) =>
      run(
        'update',
        async () => ({ next: await api.updateVehicle(id, body) }),
        '바꾸지 못했습니다.',
      ),
    disconnect: () =>
      run(
        'disconnect',
        async () => {
          const { revoked } = await api.disconnect();
          return {
            next: CAR_NOT_CONNECTED,
            notice: carDisconnectText(revoked),
          };
        },
        '연결을 끊지 못했습니다.',
      ).then(() => setConfirming(false)),
  };
}

function ConnectIntro({ busy, onConnect }: { busy: boolean; onConnect: () => void }) {
  return (
    <div className="max-w-xl" data-testid="car-intro">
      <h2 className="text-xl font-bold break-keep text-ink">블루링크에 등록한 차를 연결하세요</h2>
      <p className="mt-2 break-keep text-body">
        여행하는 날 주행 가능 거리를 보고, 충전소와 주유소를 바로 찾을 수 있습니다.
      </p>
      <h3 className="mt-6 text-sm font-semibold text-ink">읽는 정보</h3>
      <ul role="list" className="m-0 mt-1 list-none p-0">
        {READS.map(([Icon, label]) => (
          <li key={label} className="flex min-h-12 items-center gap-3 text-ink">
            <Icon className="size-5 shrink-0 text-cta" aria-hidden />
            {label}
          </li>
        ))}
      </ul>
      <h3 className="mt-4 text-sm font-semibold text-ink">읽지 않는 정보</h3>
      <p className="m-0 flex min-h-12 items-center gap-3 text-ink">
        <MapPinOff className="size-5 shrink-0 text-muted" aria-hidden />
        차의 위치와 운행 기록
      </p>
      <p className="mt-3 text-sm break-keep text-muted">
        차가 시동을 끌 때 보낸 값입니다. 달리는 동안에는 바뀌지 않습니다.
      </p>
      <button
        type="button"
        onClick={onConnect}
        {...pendingProps(busy)}
        className={buttonClassName({ size: 'lg', fullWidth: true, className: 'mt-8' })}
      >
        {busy ? '연결하는 중…' : '현대자동차 계정으로 연결'}
      </button>
      <p className="mt-3 text-center text-sm break-keep text-muted">
        언제든 연결을 끊을 수 있습니다. 끊으면 차 정보도 지웁니다.
      </p>
    </div>
  );
}

function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4">
      <dt className="text-sm text-body">{label}</dt>
      <dd className="m-0 ml-auto text-right text-sm font-semibold text-ink">{children}</dd>
    </div>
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
  return (
    <span className="relative inline-flex items-center">
      <select
        aria-label={`${car.name} 기름 종류`}
        value={car.fuel_type ?? ''}
        disabled={disabled}
        onChange={(event) => onChange(CarFuelTypeSchema.safeParse(event.target.value).data ?? null)}
        className="focus-ring min-h-12 cursor-pointer appearance-none rounded-sm bg-transparent pr-6 pl-3 text-right text-sm font-semibold text-ink"
      >
        <option value="">고르기</option>
        {CarFuelTypeSchema.options.map((fuel) => (
          <option key={fuel} value={fuel}>
            {CAR_FUEL_LABELS[fuel]}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-0 size-4" aria-hidden />
    </span>
  );
}

/** 값마다 보낸 시각이 다르면 그 시각을 이름 옆에 적는다. */
function factLabel(
  label: string,
  at: string | null,
  shownAt: string | null | undefined,
  now: number,
) {
  return at === shownAt ? label : `${label}, ${carReadingTime(at, now)}`;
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
  return (
    <article
      aria-label={car.name}
      data-testid="car-card"
      className="rounded-lg border border-hairline bg-canvas px-5 py-4"
    >
      <div className="flex min-h-12 items-center justify-between gap-3">
        <h2 className="min-w-0 text-base font-bold wrap-anywhere text-ink">{car.name}</h2>
        {car.is_primary ? (
          <span className="shrink-0 rounded-sm bg-primary-tint px-2 py-1 text-xs font-bold text-cta">
            대표 차
          </span>
        ) : (
          <button
            type="button"
            aria-label={`${car.name} 대표 차로`}
            disabled={disabled}
            onClick={onPrimary}
            className="focus-ring min-h-12 shrink-0 rounded-sm px-1 text-sm text-body underline underline-offset-2"
          >
            대표 차로
          </button>
        )}
      </div>
      {car.range ? (
        <>
          <p className="m-0 text-3xl font-bold text-ink">{carKm(car.range.km)}</p>
          <p className="mt-1 text-sm text-body">
            주행 가능 거리, {carReadingTime(car.range.at, now)}
          </p>
        </>
      ) : (
        <>
          <p className="m-0 text-xl font-bold break-keep text-muted">{noRange.title}</p>
          <p className="mt-1 text-sm break-keep text-body">{noRange.text}</p>
        </>
      )}
      <dl className="mt-3">
        {!car.range && car.odometer && (
          <Fact label={factLabel('누적 주행 거리', car.odometer.at, undefined, now)}>
            {carKm(car.odometer.km)}
          </Fact>
        )}
        {carHasBattery(car.kind) && (
          <>
            <Fact
              label={car.battery ? factLabel('배터리', car.battery.at, shownAt, now) : '배터리'}
            >
              <span className={car.battery ? '' : 'font-normal text-muted'}>
                {carBatteryText(car)}
              </span>
            </Fact>
            {car.battery && (
              <div className="mb-2 h-2 overflow-hidden rounded-full bg-surface-strong" aria-hidden>
                <div
                  className={`h-full rounded-full ${car.battery.percent <= CAR_BATTERY_LOW ? 'bg-warning-text' : 'bg-success-text'}`}
                  style={{ width: `${car.battery.percent}%` }}
                />
              </div>
            )}
            <Fact label={car.charging ? factLabel('충전', car.charging.at, shownAt, now) : '충전'}>
              <span className={car.charging ? '' : 'font-normal text-muted'}>
                {carChargingText(car)}
              </span>
            </Fact>
          </>
        )}
        {carUsesFuel(car.kind) && (
          <Fact label="기름 종류">
            <FuelSelect car={car} disabled={disabled} onChange={onFuel} />
          </Fact>
        )}
        <Fact label="경고등">
          <span
            className={
              { on: 'text-warning-text', off: '', unknown: 'font-normal text-muted' }[warning.tone]
            }
          >
            {warning.text}
          </span>
        </Fact>
      </dl>
    </article>
  );
}

function Expired({ busy, onConnect }: { busy: boolean; onConnect: () => void }) {
  return (
    <section
      aria-labelledby="car-expired"
      data-testid="car-expired"
      className="rounded-lg bg-warning-bg px-5 py-5"
    >
      <h2 id="car-expired" className="text-base font-bold text-ink">
        연결이 끊겼습니다
      </h2>
      <p className="mt-1 text-sm break-keep text-body">
        현대자동차 로그인이 만료됐습니다. 다시 연결하면 이어서 볼 수 있습니다.
      </p>
      <button
        type="button"
        onClick={onConnect}
        {...pendingProps(busy)}
        className={buttonClassName({ className: 'mt-4' })}
      >
        {busy ? '연결하는 중…' : '다시 연결'}
      </button>
    </section>
  );
}

type Car = ReturnType<typeof useMyCar>;

/** 연결한 차의 카드. */
function CarList({ car, state }: { car: Car; state: MyCar }) {
  const now = useNowTick(60_000);
  const message = carListText(state);
  return (
    <>
      {message && (
        <p
          className={
            message.warning
              ? 'rounded-sm bg-warning-bg p-3 text-sm break-keep text-warning-text'
              : 'text-sm text-body'
          }
        >
          {message.text}
        </p>
      )}
      {state.cars.map((item) => (
        <CarCard
          key={item.vehicle_id}
          car={item}
          now={now}
          disabled={car.action !== null}
          onPrimary={() => void car.update(item.vehicle_id, { is_primary: true })}
          onFuel={(fuel) => void car.update(item.vehicle_id, { fuel_type: fuel })}
        />
      ))}
    </>
  );
}

/** 연결이 있는 계정의 화면. 끊기 전에는 먼저 묻는다. */
function Connected({
  car,
  state,
  onDisconnect,
}: {
  car: Car;
  state: MyCar;
  onDisconnect: () => void;
}) {
  const { action } = car;
  const active = state.state === 'active';
  return (
    <div className="max-w-xl space-y-3">
      {active ? (
        <CarList car={car} state={state} />
      ) : (
        <Expired busy={action === 'connect'} onConnect={() => void car.connect()} />
      )}
      <div className="flex flex-wrap gap-2 pt-2">
        {active && (
          <button
            type="button"
            onClick={() => void car.refresh()}
            {...pendingProps(action === 'refresh')}
            className={buttonClassName({ variant: 'secondary', className: 'flex-1' })}
          >
            <PendingIcon
              pending={action === 'refresh'}
              icon={RefreshCw}
              className="size-5 shrink-0"
            />
            다시 읽기
          </button>
        )}
        <button
          type="button"
          disabled={action !== null}
          onClick={onDisconnect}
          className={buttonClassName({
            variant: 'secondary',
            className: 'flex-1 traveler:enabled:text-error-text',
          })}
        >
          <Unlink className="size-5" aria-hidden />
          연결 끊기
        </button>
      </div>
    </div>
  );
}

function CarBody({ car, onDisconnect }: { car: Car; onDisconnect: () => void }) {
  const { state, loadError } = car;
  if (loadError) return <LoadFailure message={loadError} onRetry={car.load} />;
  if (!state)
    return (
      <p role="status" className="text-sm text-muted">
        불러오는 중…
      </p>
    );
  if (state.state === 'not_connected')
    return <ConnectIntro busy={car.action === 'connect'} onConnect={() => void car.connect()} />;
  return <Connected car={car} state={state} onDisconnect={onDisconnect} />;
}

/** 내 차 — 연결 전, 연결 뒤, 값 없음, 연결 만료. 허용하지 않은 계정에는 없는 화면이다. */
export function MyCarSettings() {
  const car = useMyCar();
  const { confirming, setConfirming } = car;
  if (car.allowed === false) notFound();
  return (
    <div className="space-y-5">
      {car.allowed && <h1 className="text-2xl font-bold text-ink">내 차</h1>}
      {car.error && (
        <p
          role="alert"
          data-testid="car-error"
          className="rounded-sm bg-error-bg p-3 text-sm text-error-text"
        >
          <ErrorText>{car.error}</ErrorText>
        </p>
      )}
      <p role="status" className="text-sm text-ink empty:hidden">
        {car.notice}
      </p>
      <CarBody car={car} onDisconnect={() => setConfirming(true)} />
      <ConfirmDialog
        open={confirming}
        title="연결을 끊을까요?"
        description="현대자동차 연결을 끊고 차 정보를 모두 지웁니다."
        confirmLabel="연결 끊기"
        tone="danger"
        busy={car.action === 'disconnect'}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void car.disconnect()}
      />
    </div>
  );
}

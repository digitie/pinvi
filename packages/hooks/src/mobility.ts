import { ApiError, type ApiClient, transportApi } from '@pinvi/api-client';
import {
  matchParkingLot,
  type FeatureDetailCard,
  type Parking,
  type Shelter,
  type EvStation,
  type SmallFerry,
  type MobilityDataset,
  type MobilityPage,
} from '@pinvi/schemas';
import { useState, useEffect, useLayoutEffect } from 'react';

export type Place = Extract<FeatureDetailCard, { kind: 'place' }>;
export const searches = {
  parking: '주차장',
  'parking-live': '주차 여유',
  ev: '전기차 충전소',
  'small-ferry': '유람선·도선',
} as const;
export type Search = keyof typeof searches;

type SubscribeResume = (check: () => void) => () => void;

/** 남은 자리를 받은 지 이만큼 지나면 보이지 않는다. 제공기관이 한 시간마다 준다. */
const SPACES_LIFE_MS = 90 * 60_000;

function expiresAt(row: Parking) {
  return Date.parse(row.availability_collected_at ?? '') + SPACES_LIFE_MS;
}

function freshParking(page: MobilityPage, now: number) {
  if (page.dataset !== 'parking-live' && page.dataset !== 'parking') return page;
  const items = page.items.map((row) =>
    row.availability_collected_at == null || expiresAt(row) > now
      ? row
      : { ...row, available_spaces: null, availability_collected_at: null },
  );
  return items.every((row, i) => row === page.items[i]) ? page : { ...page, items };
}

// Recompute the remaining delay from wall time when a suspended app returns.
function onParkingExpiry(
  next: number,
  subscribeResume: SubscribeResume | undefined,
  expire: (now: number) => void,
) {
  let timer: ReturnType<typeof setTimeout>;
  const check = () => {
    clearTimeout(timer);
    const now = Date.now();
    if (next > now) {
      timer = setTimeout(check, Math.min(next - now, 600_000));
      return;
    }
    expire(now);
  };
  check();
  const unsubscribe = subscribeResume?.(check);
  return () => {
    clearTimeout(timer);
    unsubscribe?.();
  };
}

export function useMobility(
  apiClient: ApiClient,
  dataset: MobilityDataset | null,
  q = '',
  offset = 0,
  limit = 20,
  subscribeResume?: SubscribeResume,
) {
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify([dataset, q, offset, retry, limit]);
  const [result, setResult] = useState<{
    key: string;
    page: MobilityPage | null;
    unpublished?: boolean;
  }>();
  useEffect(() => {
    if (!dataset) return;
    const controller = new AbortController();
    let pending = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const load = () => {
      if (pending) return;
      pending = true;
      void transportApi(apiClient)
        .mobility(
          dataset,
          { q, limit: dataset === 'shelters' ? 500 : limit, offset },
          { signal: controller.signal },
        )
        .then((page) => {
          if (!controller.signal.aborted) setResult({ key, page: freshParking(page, Date.now()) });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const unpublished =
            dataset === 'parking-live' &&
            error instanceof ApiError &&
            error.status === 503 &&
            error.code === 'TRANSPORT_EXPORT_UNAVAILABLE' &&
            error.details?.reason === 'no_history';
          if (unpublished) clearInterval(timer);
          setResult({ key, page: null, unpublished });
        })
        .finally(() => {
          pending = false;
        });
    };
    load();
    if (dataset !== 'parking-live' && dataset !== 'ev') return () => controller.abort();
    timer = setInterval(load, 60000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [apiClient, dataset, q, offset, key, limit]);
  const page = result?.key === key ? result.page : undefined;
  // Arm expiry before a concurrent commit can yield to a foreground event.
  useLayoutEffect(() => {
    if (page?.dataset !== 'parking-live' && page?.dataset !== 'parking') return;
    const next = Math.min(
      ...page.items.filter((row) => row.availability_collected_at != null).map(expiresAt),
    );
    if (!Number.isFinite(next)) return;
    return onParkingExpiry(next, subscribeResume, (now) => {
      setResult((current) =>
        current?.page === page ? { key, page: freshParking(page, now) } : current,
      );
    });
  }, [key, page, subscribeResume]);
  return {
    page,
    unpublished: result?.key === key && result.unpublished === true,
    reload: () => setRetry((n) => n + 1),
  };
}

export function useParking(apiClient: ApiClient, place: Place, subscribeResume: SubscribeResume) {
  const name = place.name?.trim() ?? '';
  const enabled =
    place.facility_type !== 'rest_area' &&
    !!place.parking_lot &&
    !!place.address_line?.trim() &&
    name.length > 0 &&
    name.length <= 100;
  const { page } = useMobility(
    apiClient,
    enabled ? 'parking-live' : null,
    name,
    0,
    100,
    subscribeResume,
  );
  return page?.dataset === 'parking-live' ? matchParkingLot(page, place, 0) : null;
}
/** 다른 화면에 다녀와도 이어서 보여 줄 검색 상태. */
export type SearchSaved = {
  dataset: Search;
  draft: string;
  q: string;
  offset: number;
  snapshot?: string | undefined;
  selectedId: string | null;
};
export function useSearch(
  apiClient: ApiClient,
  subscribeResume: SubscribeResume,
  initial?: SearchSaved,
) {
  const [dataset, select] = useState<Search>(initial?.dataset ?? 'parking');
  const [draft, edit] = useState(initial?.draft ?? '');
  const [q, submit] = useState(initial?.q ?? '');
  const [{ offset, snapshot, notice }, navigate] = useState<{
    offset: number;
    snapshot?: string | undefined;
    notice?: string;
  }>({ offset: initial?.offset ?? 0, snapshot: initial?.snapshot });
  const { page, reload, unpublished } = useMobility(
    apiClient,
    dataset,
    q,
    offset,
    20,
    subscribeResume,
  );
  // Compare before rendering a later page, including poll and retry responses.
  if (offset > 0 && page && snapshot !== page.collected_at) {
    navigate({ offset: 0, notice: '정보가 갱신되어 첫 쪽으로 돌아왔습니다.' });
  }
  // 항목 사본을 보관하면 폴링·주차 여유 만료 뒤에도 옛 수치가 남는다.
  const [selectedId, selectResult] = useState<string | null>(initial?.selectedId ?? null);
  const results = page ? resultRows(page) : [];
  const selected = results.find((item) => item.id === selectedId);
  if (selectedId !== null && !selected && page !== undefined) selectResult(null);
  const move = (next: number) => {
    selectResult(null);
    navigate({ offset: next, snapshot: page?.collected_at });
  };
  const search = () => {
    submit(draft.trim());
    move(0);
    if (q === draft.trim() && !offset) reload();
  };
  return {
    saved: { dataset, draft, q, offset, snapshot, selectedId } satisfies SearchSaved,
    dataset,
    results,
    selected,
    selectResult,
    draft,
    edit,
    offset,
    notice,
    move,
    page,
    reload,
    unpublished,
    search,
    change: (d: Search) => {
      select(d);
      move(0);
      submit(draft.trim());
    },
  };
}
export type MobilityDetail = {
  id: string;
  name: string;
  category: string;
  address: string | null;
  coord: { lat: number; lon: number } | null;
  facts: string[];
  collected: string;
};

function ferryFacts(r: SmallFerry) {
  return [
    join(
      [r.departure_name, r.arrival_name].filter(Boolean).join(' → '),
      r.distance_km != null && r.distance_km > 0 && r.distance_km + 'km',
    ),
    r.reference_date && '기준일 ' + r.reference_date,
  ].filter(Boolean);
}

function describe(
  row: Parking | EvStation | Shelter | SmallFerry,
  page: MobilityPage,
): MobilityDetail {
  const { latitude: lat, longitude: lon } = row;
  const shelter = 'facility_type' in row;
  if ('departure_name' in row)
    return {
      id: page.dataset + ':' + row.provider_id,
      name: row.name.trim() || '유람선·도선',
      category: '유람선·도선',
      address: row.departure_address,
      coord: null,
      facts: ferryFacts(row).filter((fact): fact is string => !!fact),
      collected: stamp(page.collected_at),
    };
  const category = shelter ? '졸음쉼터' : 'chargers' in row ? '전기차 충전소' : '주차장';
  const facts = shelter
    ? shelterFacts(row)
    : 'chargers' in row
      ? stationFacts(row)
      : parkingFacts(row);
  return {
    id: page.dataset + ':' + row.provider_id,
    name: row.name?.trim() || category,
    category,
    address: shelter ? row.road_address || row.lot_address : row.address,
    coord:
      lat != null && lon != null && lat >= 32 && lat <= 40 && lon >= 124 && lon <= 132
        ? { lat, lon }
        : null,
    facts: (page.dataset === 'parking-live' ? facts.reverse() : facts).filter(
      (fact): fact is string => !!fact,
    ),
    collected: stamp(page.collected_at),
  };
}

// 같은 문구가 여러 번 와도 각 충전기 행을 유지한다.
export function detailLines(facts: string[]) {
  const counts = new Map<string, number>();
  return facts.map((text) => {
    const n = counts.get(text) ?? 0;
    counts.set(text, n + 1);
    return { key: n + ':' + text, text };
  });
}

export function resultRows(page: MobilityPage) {
  return rows(page)
    .filter((row) => !('facility_type' in row))
    .map((row) => describe(row, page));
}
function join(...values: (string | null | undefined | false)[]) {
  return [...new Set(values.filter(Boolean))].join(' · ');
}
export function stamp(value: string) {
  const ms = Date.parse(value);
  return Number.isFinite(ms)
    ? new Date(ms + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ') + ' KST'
    : value;
}
export function parkingFacts(p: Parking | null, base?: Place['parking_lot']) {
  const capacity = base?.capacity ?? p?.capacity;
  return [
    join(
      base?.classification,
      capacity != null && '총 ' + capacity + '면',
      base?.fee && '요금 ' + base.fee,
      p?.free_minutes != null && p.free_minutes > 0 && p.free_minutes + '분 무료',
    ),
    // 0은 만차인지 알 수 없다. 받은 적이 없거나 오래된 값이면 줄을 만들지 않는다.
    p?.availability_collected_at && expiresAt(p) > Date.now()
      ? join(
          p.available_spaces
            ? '남은 자리 ' + p.available_spaces + '면'
            : '남은 자리를 알 수 없어요',
          stamp(p.availability_collected_at).slice(11, 16) + ' 수집',
        )
      : null,
  ].filter(Boolean);
}
export function shelterFacts(s: Place['shelter']) {
  if (!s) return [];
  return [
    join(s.route_no, s.route_name, s.direction),
    join(
      s.parking_spaces != null && '주차 ' + s.parking_spaces + '면',
      s.has_toilet != null && (s.has_toilet ? '화장실 있음' : '화장실 없음'),
      s.cctv_count != null && 'CCTV ' + s.cctv_count + '대',
    ),
    s.amenities,
    s.reference_date && '기준일 ' + s.reference_date,
  ].filter(Boolean);
}
export function placeFacts(card: Place, p: Parking | null) {
  if (card.facility_type === 'rest_area') return shelterFacts(card.shelter);
  return card.parking_lot ? parkingFacts(p, card.parking_lot) : [];
}
export function facility(card: Place) {
  return card.facility_type === 'rest_area'
    ? '졸음쉼터'
    : card.facility_type === 'service_area'
      ? '휴게소'
      : null;
}
export function rows(page: MobilityPage) {
  return [
    ...new Map<string, Parking | EvStation | Shelter | SmallFerry>(
      page.items.map((row) => [row.provider_id, row]),
    ).values(),
  ];
}
export function inBounds(page: MobilityPage | undefined | null, bbox: string | null) {
  if (!bbox || page?.dataset !== 'shelters') return [];
  const [w, s, e, n] = bbox.split(',').map(Number);
  return rows(page).filter(
    (r): r is Shelter & { latitude: number; longitude: number } =>
      'facility_type' in r &&
      r.longitude != null &&
      r.latitude != null &&
      r.longitude >= w! &&
      r.longitude <= e! &&
      r.latitude >= s! &&
      r.latitude <= n!,
  );
}
function updated(value: string) {
  return value.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/, '$1-$2-$3 $4:$5:$6');
}
export function stationFacts(r: EvStation) {
  return [
    join(
      '사용 가능 ' + r.available + ' / ' + r.total + '기',
      r.max_kw != null && '최대 ' + r.max_kw + ' kW',
    ),
    join(r.operator, r.hours),
    ...r.chargers.map((c) =>
      join(
        c.id + '번',
        c.kind && '유형 ' + c.kind,
        c.kw != null && c.kw + ' kW',
        c.status &&
          '상태 ' +
            ({ '2': '사용 가능', '3': '충전 중', '4': '운영 중지', '5': '점검 중' }[c.status] ??
              c.status),
        c.updated && '갱신 ' + updated(c.updated),
      ),
    ),
  ].filter(Boolean);
}
/** 다른 화면에 다녀와도 이어서 보여 줄 졸음쉼터 선택. */
export type SheltersSaved = { enabled: boolean; id: string | null };
export function useShelters(
  apiClient: ApiClient,
  visible: boolean,
  bbox: string | null,
  initial?: SheltersSaved,
) {
  const [enabled, setEnabled] = useState(initial?.enabled ?? false);
  const [id, select] = useState<string | null>(initial?.id ?? null);
  const active = enabled && visible;
  // 지도에서 사라진 선택이 다시 보일 때 저절로 열리지 않게 한다. 처음부터 안 보였으면 이어 받은 선택을 둔다.
  const [wasVisible, setWasVisible] = useState(visible);
  if (wasVisible !== visible) {
    setWasVisible(visible);
    if (!visible) select(null);
  }
  const { page, reload } = useMobility(apiClient, active ? 'shelters' : null);
  const sites = inBounds(page, bbox);
  const selected = sites.find((site) => 'shelters:' + site.provider_id === id);
  // 화면 밖으로 나간 선택이 지도 이동 후 저절로 다시 열리지 않게 한다.
  if (id !== null && !selected && page !== undefined) select(null);
  const status = shelterStatus(active, page, sites.length);
  return {
    saved: { enabled, id } satisfies SheltersSaved,
    active,
    sites,
    select,
    selected,
    status,
    reload,
    error: page === null,
    toggle: () => {
      select(null);
      setEnabled(!active);
    },
    detail: selected && page ? describe(selected, page) : null,
  };
}
export type Shelters = ReturnType<typeof useShelters>;

function shelterStatus(active: boolean, page: MobilityPage | null | undefined, count: number) {
  return !active
    ? null
    : page === null
      ? '졸음쉼터 정보 다시 불러오기'
      : !page
        ? '졸음쉼터 불러오는 중…'
        : page.has_more
          ? '일부 졸음쉼터만 표시합니다'
          : !count
            ? '화면 안에 졸음쉼터가 없습니다'
            : null;
}
export function featureCategory(card: FeatureDetailCard | null | undefined) {
  return (card?.kind === 'place' && facility(card)) || card?.category_label;
}

import { transportApi } from '@pinvi/api-client';
import {
  matchParkingLot,
  type FeatureDetailCard,
  type Parking,
  type Shelter,
  type EvStation,
  type MobilityDataset,
  type MobilityPage,
} from '@pinvi/schemas';
import { useState, useEffect } from 'react';
import { apiClient } from './api';

export type Place = Extract<FeatureDetailCard, { kind: 'place' }>;
export const searches = {
  parking: '주차장',
  'parking-live': '주차 여유',
  ev: '전기차 충전소',
} as const;
export type Search = keyof typeof searches;

export function useMobility(dataset: MobilityDataset | null, q = '', offset = 0, limit = 20) {
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify([dataset, q, offset, retry, limit]);
  const [result, setResult] = useState<{ key: string; page: MobilityPage | null }>();
  useEffect(() => {
    if (!dataset) return;
    const controller = new AbortController();
    let pending = false;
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
          if (!controller.signal.aborted) setResult({ key, page });
        })
        .catch(() => {
          if (!controller.signal.aborted) setResult({ key, page: null });
        })
        .finally(() => {
          pending = false;
        });
    };
    load();
    const timer =
      dataset === 'shelters' || dataset === 'parking' ? undefined : setInterval(load, 60000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [dataset, q, offset, key, limit]);
  return {
    page: result?.key === key ? result.page : undefined,
    reload: () => setRetry((n) => n + 1),
  };
}

export function useParking(place: Place) {
  const name = place.name?.trim() ?? '';
  const enabled =
    place.facility_type !== 'rest_area' &&
    !!place.parking_lot &&
    !!place.address_line?.trim() &&
    name.length > 0 &&
    name.length <= 100;
  const { page } = useMobility(enabled ? 'parking-live' : null, name, 0, 100);
  return page?.dataset === 'parking-live' ? matchParkingLot(page, place, 0) : null;
}
export function useSearch() {
  const [dataset, select] = useState<Search>('parking');
  const [draft, edit] = useState('');
  const [q, submit] = useState('');
  const [offset, move] = useState(0);
  const { page, reload } = useMobility(dataset, q, offset);
  const search = () => {
    submit(draft.trim());
    move(0);
    if (q === draft.trim() && !offset) reload();
  };
  return {
    dataset,
    draft,
    edit,
    offset,
    move,
    page,
    reload,
    search,
    change: (d: Search) => {
      select(d);
      move(0);
      submit(draft.trim());
    },
  };
}
export function resultRows(page: MobilityPage) {
  return rows(page).flatMap((row) =>
    'facility_type' in row
      ? []
      : [
          {
            id: page.dataset + ':' + row.provider_id,
            name: row.name,
            address: row.address,
            facts: 'chargers' in row ? stationFacts(row) : parkingFacts(row),
          },
        ],
  );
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
  const free = p?.available_spaces;
  return [
    join(
      base?.classification,
      capacity != null && '총 ' + capacity + '면',
      base?.fee && '요금 ' + base.fee,
      p?.free_minutes != null && p.free_minutes > 0 && p.free_minutes + '분 무료',
    ),
    p &&
      join(
        free == null ? '여유 정보 없음' : free === 0 ? '만차' : '여유 ' + free + '면',
        p.availability_collected_at && '수집 ' + stamp(p.availability_collected_at),
      ),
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
    ...new Map<string, Parking | EvStation | Shelter>(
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
export function useShelters(visible: boolean, bbox: string | null) {
  const [enabled, setEnabled] = useState(false);
  const [id, select] = useState<string | null>(null);
  const active = enabled && visible;
  const { page, reload } = useMobility(active ? 'shelters' : null);
  const sites = inBounds(page, bbox);
  const selected = sites.find((site) => 'shelters:' + site.provider_id === id);
  const status = !active
    ? null
    : page === null
      ? '졸음쉼터 정보 다시 불러오기'
      : !page
        ? '졸음쉼터 불러오는 중…'
        : page.has_more
          ? '일부 졸음쉼터만 표시합니다'
          : !sites.length
            ? '화면 안에 졸음쉼터가 없습니다'
            : null;
  return {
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
    details: selected
      ? [
          selected.road_address || selected.lot_address,
          ...shelterFacts(selected),
          page && '수집 ' + stamp(page.collected_at),
        ].filter(Boolean)
      : [],
  };
}
export type Shelters = ReturnType<typeof useShelters>;

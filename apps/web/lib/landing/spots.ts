import type { PublicFestivalView } from '@pinvi/schemas';

/** 첫 화면의 지도 점과 목록 한 줄. 축제와 추천여행지가 같은 모양을 쓴다. */
export interface LandingSpot {
  id: string;
  name: string;
  /** '서울 종로구' */
  city: string;
  region: LandingRegion;
  /** 축제는 '지금 열려요', 추천여행지는 '추천여행지'. */
  status: string;
  /** 축제는 기간, 추천여행지는 한 줄 소개. */
  detail: string;
  place: string;
  url: string | null;
  photo: LandingPhoto | null;
  lon: number | null;
  lat: number | null;
}
export type LandingPhoto = 'light' | 'palace';

export const LANDING_REGIONS = [
  '서울·경기·인천',
  '강원',
  '충청·대전·세종',
  '전라·광주·제주',
  '경상·부산·대구·울산',
] as const;
export type LandingRegion = (typeof LANDING_REGIONS)[number];

const [CAPITAL, GANGWON, CHUNGCHEONG, JEOLLA, GYEONGSANG] = LANDING_REGIONS;
/** 시도 코드 → [짧은 이름, 권역]. 옛 코드도 남아 있는 자료가 있어 함께 둔다. */
const SIDO: Record<string, [string, LandingRegion]> = {
  '11': ['서울', CAPITAL],
  '28': ['인천', CAPITAL],
  '41': ['경기', CAPITAL],
  '42': ['강원', GANGWON],
  '51': ['강원', GANGWON],
  '30': ['대전', CHUNGCHEONG],
  '36': ['세종', CHUNGCHEONG],
  '43': ['충북', CHUNGCHEONG],
  '44': ['충남', CHUNGCHEONG],
  '12': ['전남광주', JEOLLA],
  '29': ['광주', JEOLLA],
  '45': ['전북', JEOLLA],
  '46': ['전남', JEOLLA],
  '50': ['제주', JEOLLA],
  '52': ['전북', JEOLLA],
  '26': ['부산', GYEONGSANG],
  '27': ['대구', GYEONGSANG],
  '31': ['울산', GYEONGSANG],
  '47': ['경북', GYEONGSANG],
  '48': ['경남', GYEONGSANG],
};

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;
export const koreanDate = (date: string) =>
  `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`;

function safeUrl(value: string | null | undefined): string | null {
  return value && /^https?:\/\//i.test(value) ? value : null;
}

/** 상설 공연이 축제 자리를 채우지 않게 이보다 긴 행사는 뺀다. */
const MAX_FESTIVAL_DAYS = 95;
const FESTIVAL_NAME = /축제|마켓|예술제|해맞이|일출제/;

/** 끝난 것과 상설 행사를 빼고, 첫 화면에 먼저 올릴 순서로 돌려준다. */
export function festivalSpots(events: readonly PublicFestivalView[], today: string): LandingSpot[] {
  const rows = events.flatMap((event) => {
    const sido = SIDO[event.sido_code ?? ''];
    const start = event.event_start_date ?? event.event_end_date;
    const end = event.event_end_date ?? event.event_start_date;
    if (!sido || !start || !end || end < today || event.event_status === 'ended') return [];
    const days = daysBetween(start, end);
    if (days < 0 || days > MAX_FESTIVAL_DAYS) return [];
    const sigungu = event.address['sigungu_name'];
    const city = [sido[0], typeof sigungu === 'string' ? sigungu.split(' ')[0] : '']
      .filter(Boolean)
      .join(' ');
    // 공개 축제 목록은 사진을 주지 않는다. 행사와 이용 조건을 확인한 사진만 붙인다.
    const photo: LandingPhoto | null = event.festival_name.includes('서울빛초롱축제')
      ? 'light'
      : null;
    const spot: LandingSpot = {
      id: event.feature_id,
      name: event.festival_name,
      city,
      region: sido[1],
      status:
        start === today
          ? '오늘 시작해요'
          : start < today
            ? '지금 열려요'
            : `${daysBetween(today, start)}일 뒤 시작해요`,
      detail: start === end ? koreanDate(start) : `${koreanDate(start)} – ${koreanDate(end)}`,
      place: event.road_address || event.jibun_address || event.venue_name || city,
      url: safeUrl(event.homepage_url),
      photo,
      lon: event.lon ?? null,
      lat: event.lat ?? null,
    };
    // 작을수록 먼저: 사진 → 곧 끝나지 않는 것 → 축제다운 이름 → 며칠 이어지는 것 → 시작이 이른 것.
    const order = [
      photo ? 0 : 1,
      daysBetween(today, end) < 5 ? 1 : 0,
      FESTIVAL_NAME.test(event.festival_name) ? 0 : 1,
      days >= 2 && days <= 60 ? 0 : 1,
    ].join('');
    return [{ spot, start, end, key: `${order}${start}${end}${event.feature_id}` }];
  });
  return rows.sort((a, b) => (a.key < b.key ? -1 : 1)).map((row) => row.spot);
}

/** 권역별 목록의 줄 수. 가운데 열은 권역 셋이 나눠 쓴다. */
const REGION_LIMIT: Record<LandingRegion, number> = {
  [CAPITAL]: 8,
  [GANGWON]: 2,
  [CHUNGCHEONG]: 2,
  [JEOLLA]: 2,
  [GYEONGSANG]: 8,
};
const REGION_COLUMNS: LandingRegion[][] = [[CAPITAL], [GANGWON, CHUNGCHEONG, JEOLLA], [GYEONGSANG]];
const PLACE_COLUMNS: LandingRegion[][] = [[CAPITAL, GANGWON], [CHUNGCHEONG, GYEONGSANG], [JEOLLA]];

export interface LandingColumn {
  region: LandingRegion;
  spots: LandingSpot[];
}

/** 권역별 목록을 세 열로 나눈다. 빈 권역과 빈 열은 뺀다. */
export function regionColumns(
  spots: readonly LandingSpot[],
  kind: 'festival' | 'place',
): LandingColumn[][] {
  return (kind === 'festival' ? REGION_COLUMNS : PLACE_COLUMNS)
    .map((column) =>
      column
        .map((region) => ({
          region,
          spots: spots
            .filter((spot) => spot.region === region)
            .slice(0, kind === 'festival' ? REGION_LIMIT[region] : undefined),
        }))
        .filter((group) => group.spots.length > 0),
    )
    .filter((column) => column.length > 0);
}

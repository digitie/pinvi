import type { PublicFestivalView } from '@pinvi/schemas';
import { festivalFeed, kstDate } from './feed';
import { placeSpots, visibleProvinces } from './mapLayout';
import { RECOMMENDED_SPOTS } from './places';
import { festivalSpots, koreanDate, regionColumns } from './spots';

/** 지도에 이만큼도 못 올리면 축제 대신 추천여행지를 보인다. */
const MIN_FESTIVALS_ON_MAP = 4;

/** 첫 화면에 그릴 것을 정한다. `today`는 한국 날짜(YYYY-MM-DD). */
export function landingView(events: readonly PublicFestivalView[] | null, today: string) {
  const festivals = festivalSpots(events ?? [], today);
  const onMap = placeSpots(festivals);
  const kind = onMap.length >= MIN_FESTIVALS_ON_MAP ? ('festival' as const) : ('place' as const);
  const spots = kind === 'festival' ? festivals : RECOMMENDED_SPOTS;
  const placed = kind === 'festival' ? onMap : placeSpots(RECOMMENDED_SPOTS);
  const [first, ...rest] = placed;
  const nextMonthEnd = new Date(
    Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) + 1, 0),
  )
    .toISOString()
    .slice(0, 10);
  return {
    kind,
    // 첫 곳 다음은 북쪽부터 — 이전·다음이 지도를 위에서 아래로 훑는다.
    placed: first ? [first, ...rest.sort((a, b) => a.y - b.y)] : [],
    provinces: visibleProvinces(placed),
    columns: regionColumns(spots, kind),
    range: `${koreanDate(today)}부터 ${koreanDate(nextMonthEnd)}까지`,
  };
}
export type LandingView = ReturnType<typeof landingView>;

/** 서버가 요청을 받은 때의 첫 화면. */
export function currentLandingView(): LandingView {
  const now = Date.now();
  return landingView(festivalFeed.read(now), kstDate(now));
}

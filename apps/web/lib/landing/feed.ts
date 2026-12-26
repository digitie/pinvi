import { ApiClient, publicApi } from '@pinvi/api-client';
import type { PublicFestivalView } from '@pinvi/schemas';
import { API_BASE_URL } from '@/lib/api';

/** 받은 목록을 새것으로 보는 시간. */
export const FEED_TTL_MS = 60 * 60 * 1000;
/** 실패한 뒤 다시 부르기까지의 시간. */
export const FEED_RETRY_MS = 60 * 1000;
const MAX_PAGES = 10;

/** 이번 달과 다음 달 축제를 끝 쪽까지 받는다. 한 쪽이라도 실패하면 전체를 실패로 본다. */
async function loadFestivals(now: number): Promise<PublicFestivalView[]> {
  // 같은 서버 안의 주소를 주면 공개 주소를 거치지 않는다. NEXT_PUBLIC_*와 달리 실행할 때 읽는다.
  const baseUrl = process.env.PINVI_API_INTERNAL_URL || API_BASE_URL;
  const api = publicApi(new ApiClient({ baseUrl, cookieSessionRefresh: false }));
  const [year = 0, month = 0] = kstDate(now).split('-').map(Number);
  const items = new Map<string, PublicFestivalView>();
  for (const offset of [0, 1]) {
    const target = new Date(Date.UTC(year, month - 1 + offset, 1));
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const result = await api.festivalsMonthly({
        year: target.getUTCFullYear(),
        month: target.getUTCMonth() + 1,
        page_size: 50,
        include_months: false,
        cursor,
      });
      for (const item of result.data.items) items.set(item.feature_id, item);
      if (!result.has_more || !result.cursor) break;
      cursor = result.cursor;
    }
  }
  return [...items.values()];
}

/** 한국 날짜(YYYY-MM-DD). */
export function kstDate(now: number): string {
  return new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
}

/**
 * 첫 화면 축제 목록의 서버 기억. 부르는 쪽은 기다리지 않는다 — 지금 가진 것을 바로 주고, 오래됐으면 뒤에서 새로 받는다.
 * 실패하면 가진 것을 그대로 두고 1분 뒤에 다시 부른다. 아직 받은 적이 없으면 null이고 화면은 추천여행지를 보인다.
 * 컨테이너 상태 확인이 `/`를 30초마다 열므로, 보통 방문자가 오기 전에 채워지고 갱신된다.
 */
export function createFestivalFeed(load = loadFestivals) {
  let saved: PublicFestivalView[] | null = null;
  let nextLoadAt = 0;
  let loading: Promise<void> | null = null;
  return {
    read(now: number): PublicFestivalView[] | null {
      if (!loading && now >= nextLoadAt) {
        loading = load(now)
          .then(
            (items) => {
              saved = items;
              nextLoadAt = now + FEED_TTL_MS;
            },
            (error: unknown) => {
              nextLoadAt = now + FEED_RETRY_MS;
              console.warn('첫 화면 축제 목록을 받지 못했습니다.', error);
            },
          )
          .finally(() => {
            loading = null;
          });
      }
      return saved;
    },
  };
}

export const festivalFeed = createFestivalFeed();

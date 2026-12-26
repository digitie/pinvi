import type { PublicFestivalView } from '@pinvi/schemas';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL } from '@/lib/api';
import { createFestivalFeed, FEED_RETRY_MS, FEED_TTL_MS, kstDate } from '@/lib/landing/feed';
import { landingView } from '@/lib/landing/view';

const NOW = Date.parse('2026-12-23T03:00:00Z');
const one = [{ feature_id: '1' }] as PublicFestivalView[];
const two = [{ feature_id: '2' }] as PublicFestivalView[];
const settle = () => new Promise((resolve) => setTimeout(resolve));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('createFestivalFeed', () => {
  it('기다리지 않고, 동시에 여러 명이 와도 한 번만 부른다', async () => {
    let finish: (items: PublicFestivalView[]) => void = () => {};
    const load = vi.fn(() => new Promise<PublicFestivalView[]>((resolve) => (finish = resolve)));
    const feed = createFestivalFeed(load);
    expect(feed.read(NOW)).toBeNull();
    expect(feed.read(NOW + 1)).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
    finish(one);
    await settle();
    expect(feed.read(NOW + FEED_TTL_MS - 1)).toBe(one);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('1시간이 지나면 가진 것을 주면서 뒤에서 새로 받는다', async () => {
    const load = vi.fn().mockResolvedValueOnce(one).mockResolvedValueOnce(two);
    const feed = createFestivalFeed(load);
    feed.read(NOW);
    await settle();
    expect(feed.read(NOW + FEED_TTL_MS)).toBe(one);
    await settle();
    expect(feed.read(NOW + FEED_TTL_MS + 1)).toBe(two);
  });

  it('실패하면 가진 것을 두고 1분 뒤에 다시 부른다', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const load = vi
      .fn()
      .mockResolvedValueOnce(one)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(two);
    const feed = createFestivalFeed(load);
    feed.read(NOW);
    await settle();
    const failedAt = NOW + FEED_TTL_MS;
    feed.read(failedAt);
    await settle();
    expect(feed.read(failedAt + FEED_RETRY_MS - 1)).toBe(one);
    expect(load).toHaveBeenCalledTimes(2);
    feed.read(failedAt + FEED_RETRY_MS);
    await settle();
    expect(feed.read(failedAt + FEED_RETRY_MS + 1)).toBe(two);
  });
});

it('서버 안 주소로 이번 달과 다음 달을 끝 쪽까지 받는다', async () => {
  vi.stubEnv('PINVI_API_INTERNAL_URL', 'http://127.0.0.1:12801');
  const urls: URL[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) => {
      const url = new URL(String(input));
      urls.push(url);
      const more = url.searchParams.get('month') === '12' && !url.searchParams.has('cursor');
      const id = `${url.searchParams.get('month')}-${url.searchParams.get('cursor') ?? ''}`;
      return Response.json({
        data: {
          months: [],
          items: [
            {
              feature_id: id,
              festival_name: id,
              event_status: 'scheduled',
              address: {},
              source_providers: [],
              updated_at: '2026-12-01T00:00:00Z',
            },
          ],
        },
        meta: { has_more: more, cursor: more ? 'next' : null },
      });
    }),
  );
  const feed = createFestivalFeed();
  feed.read(NOW);
  await vi.waitFor(() => expect(feed.read(NOW + 1)).toHaveLength(3));
  expect(
    urls.map(
      (url) => `${url.origin} ${url.searchParams.get('year')}-${url.searchParams.get('month')}`,
    ),
  ).toEqual([
    'http://127.0.0.1:12801 2026-12',
    'http://127.0.0.1:12801 2026-12',
    'http://127.0.0.1:12801 2027-1',
  ]);
});

it('날짜는 한국 시간으로 센다', () => {
  expect(kstDate(Date.parse('2026-12-31T15:30:00Z'))).toBe('2027-01-01');
});

it('서버 안 주소가 없으면 공개 주소로 부르고, 답이 오지 않아도 기다리지 않는다', async () => {
  vi.stubEnv('PINVI_API_INTERNAL_URL', '');
  const fetch = vi.fn<(url: string) => Promise<Response>>(() => new Promise(() => {}));
  vi.stubGlobal('fetch', fetch);
  const feed = createFestivalFeed();
  // read는 약속(Promise)이 아니라 값을 바로 준다. 화면은 null이면 추천여행지를 그린다.
  expect(feed.read(NOW)).toBeNull();
  expect(landingView(feed.read(NOW), kstDate(NOW)).kind).toBe('place');
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(String(fetch.mock.calls[0]?.[0])).toContain(`${API_BASE_URL}/public/festivals/monthly?`);
});

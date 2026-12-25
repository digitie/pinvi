import { describe, expect, it } from 'vitest';
import { ApiClient, featureApi, queryKeys } from '@pinvi/api-client';

// 탐색 지도 분류 칩(2차) — in-bounds 쿼리 모양. `category_groups`는 반복 파라미터이고 `kinds`와 섞여도 구분된다.
function recordingClient() {
  const urls: string[] = [];
  const fetcher = ((url: string) => {
    urls.push(url);
    return Promise.resolve(new Response(JSON.stringify({ data: {} }), { status: 200 }));
  }) as unknown as typeof fetch;
  return { client: new ApiClient({ baseUrl: 'http://test', fetcher }), urls };
}

async function ignoreSchema(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch {
    /* 응답 shape는 관심 밖 — 보낸 URL만 본다 */
  }
}

describe('featureApi.inBounds 쿼리', () => {
  it('kinds·category_groups를 반복 파라미터로 보낸다(kinds 먼저)', async () => {
    const { client, urls } = recordingClient();
    await ignoreSchema(() =>
      featureApi(client).inBounds({
        bbox: '126.9,37.4,127.1,37.6',
        zoom: 14,
        kinds: ['event'],
        categoryGroups: ['02010000', '02020000'],
      }),
    );
    const params = new URL(urls[0]!).searchParams;
    expect(params.getAll('kinds')).toEqual(['event']);
    expect(params.getAll('category_groups')).toEqual(['02010000', '02020000']);
    // 지도 범위는 네 값으로 보내고 옛 `bbox`와 섞지 않는다(섞으면 서버가 400으로 막는다).
    expect([...params.entries()].slice(0, 5)).toEqual([
      ['min_lon', '126.9'],
      ['min_lat', '37.4'],
      ['max_lon', '127.1'],
      ['max_lat', '37.6'],
      ['zoom', '14'],
    ]);
    expect([...params.keys()].slice(5)).toEqual([
      'kinds',
      'category_groups',
      'category_groups',
    ]);
    // 옛 단일 `category`는 보내지 않는다(서버가 422 PARAMETER_REMOVED로 막는다).
    expect(params.has('category')).toBe(false);
  });

  it('제외할 분류와 묶지 않을 분류를 따로 보낸다', async () => {
    const { client, urls } = recordingClient();
    await ignoreSchema(() =>
      featureApi(client).inBounds({
        bbox: '1,2,3,4',
        zoom: 10,
        excludeCategoryGroups: ['06030300', '06030200'],
        unclusteredCategoryGroups: ['06050000'],
      }),
    );
    const params = new URL(urls[0]!).searchParams;
    expect(params.getAll('exclude_category_groups')).toEqual(['06030300', '06030200']);
    expect(params.getAll('unclustered_category_groups')).toEqual(['06050000']);
    expect(params.has('category_groups')).toBe(false);
  });

  it('비어 있으면 둘 다 생략한다(= 서버 기본)', async () => {
    const { client, urls } = recordingClient();
    await ignoreSchema(() =>
      featureApi(client).inBounds({ bbox: '1,2,3,4', zoom: 12, kinds: [], categoryGroups: [] }),
    );
    const params = new URL(urls[0]!).searchParams;
    expect(params.has('kinds')).toBe(false);
    expect(params.has('category_groups')).toBe(false);
  });

  it('query key는 kinds와 분류를 구분한다', () => {
    const a = queryKeys.features.inBounds({
      bounds: 'b',
      zoom: 1,
      kinds: ['place'],
      categoryGroups: [],
    });
    const b = queryKeys.features.inBounds({
      bounds: 'b',
      zoom: 1,
      kinds: [],
      categoryGroups: ['02010000'],
    });
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });
});

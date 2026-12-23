import type { PublicFestivalView } from '@pinvi/schemas';
import { describe, expect, it } from 'vitest';
import { placeSpots } from '@/lib/landing/mapLayout';
import { RECOMMENDED_SPOTS } from '@/lib/landing/places';
import { festivalSpots, regionColumns } from '@/lib/landing/spots';
import { landingView } from '@/lib/landing/view';
import festivals from './fixtures/landing-festivals.json';

// 2026-12-23에 받은 공개 축제 API의 12월·1월 응답(소개 글과 전화번호는 뺐다).
const EVENTS = festivals as unknown as PublicFestivalView[];
const TODAY = '2026-12-23';

function event(over: Partial<PublicFestivalView>): PublicFestivalView {
  return {
    feature_id: 'f1',
    festival_name: '가을 축제',
    event_status: 'scheduled',
    address: { sigungu_name: '수원시 팔달구' },
    source_providers: [],
    updated_at: '2026-12-01T00:00:00Z',
    event_start_date: '2026-12-25',
    event_end_date: '2026-12-27',
    sido_code: '41',
    lon: 127,
    lat: 37.3,
    homepage_url: 'https://example.com/',
    ...over,
  };
}

describe('festivalSpots', () => {
  it('기간과 상태를 오늘 기준으로 적는다', () => {
    const of = (over: Partial<PublicFestivalView>) => festivalSpots([event(over)], TODAY)[0];
    expect(of({})).toMatchObject({
      city: '경기 수원시',
      region: '서울·경기·인천',
      status: '2일 뒤 시작해요',
      detail: '12월 25일 – 12월 27일',
    });
    expect(of({ event_start_date: TODAY })?.status).toBe('오늘 시작해요');
    expect(of({ event_start_date: '2026-12-01' })?.status).toBe('지금 열려요');
    expect(of({ event_end_date: '2026-12-25' })?.detail).toBe('12월 25일');
    expect(of({ event_end_date: null })?.detail).toBe('12월 25일');
  });

  it('끝난 것, 상설 행사, 날짜나 지역을 모르는 것을 뺀다', () => {
    const dropped = [
      { event_start_date: '2026-12-01', event_end_date: '2026-12-22' },
      { event_status: 'ended' as const },
      { event_start_date: '2026-01-01', event_end_date: '2026-12-31' },
      { event_start_date: null, event_end_date: null },
      { event_start_date: '2026-12-27', event_end_date: '2026-12-25' },
      { sido_code: null },
    ];
    for (const over of dropped) expect(festivalSpots([event(over)], TODAY)).toEqual([]);
  });

  it('http(s)가 아닌 홈페이지 주소는 링크로 쓰지 않는다', () => {
    expect(
      festivalSpots([event({ homepage_url: 'javascript:alert(1)' })], TODAY)[0]?.url,
    ).toBeNull();
  });
});

describe('landingView', () => {
  it('저장한 12월 자료로 지도와 다섯 권역을 채운다', () => {
    const view = landingView(EVENTS, TODAY);
    expect(view.kind).toBe('festival');
    expect(view.placed.length).toBeGreaterThanOrEqual(8);
    expect(view.placed[0]?.spot.photo).toBe('light');
    expect(view.columns.flat().map((group) => group.region)).toHaveLength(5);
    expect(view.range).toBe('12월 23일부터 1월 31일까지');
  });

  it('자료가 없거나 너무 적으면 추천여행지를 보인다', () => {
    for (const events of [null, [], [event({})]]) {
      const view = landingView(events, TODAY);
      expect(view.kind).toBe('place');
      expect(view.placed).toHaveLength(RECOMMENDED_SPOTS.length);
      expect(view.columns.flat().flatMap((group) => group.spots)).toHaveLength(
        RECOMMENDED_SPOTS.length,
      );
    }
  });
});

describe('placeSpots', () => {
  it('점은 좁은 화면에서도 누르는 영역 44px가 겹치지 않는다', () => {
    for (const spots of [festivalSpots(EVENTS, TODAY), RECOMMENDED_SPOTS]) {
      const placed = placeSpots(spots);
      for (const [i, a] of placed.entries())
        for (const b of placed.slice(i + 1))
          expect(Math.hypot(a.x - b.x, a.y - b.y) * 92).toBeGreaterThanOrEqual(44);
    }
  });

  it('카드가 가리는 자리와 좌표가 없는 것은 지도에 올리지 않는다', () => {
    const [spot] = RECOMMENDED_SPOTS;
    expect(placeSpots([{ ...spot!, lon: 130.87, lat: 37.48 }])).toEqual([]);
    expect(placeSpots([{ ...spot!, lon: null }])).toEqual([]);
  });

  it('동쪽 끝의 긴 이름표는 왼쪽에 둔다', () => {
    const [spot] = RECOMMENDED_SPOTS;
    const [placed] = placeSpots([
      { ...spot!, name: '울산 대왕암 해맞이 축제', lon: 129.4, lat: 35.5 },
    ]);
    expect(placed?.flip).toBe(true);
  });
});

it('빈 권역과 빈 열은 빼고 권역마다 정한 줄 수까지만 보인다', () => {
  const [spot] = RECOMMENDED_SPOTS;
  const many = Array.from({ length: 12 }, (_, i) => ({ ...spot!, id: String(i) }));
  const columns = regionColumns(many, 'festival');
  expect(columns).toHaveLength(1);
  expect(columns[0]?.[0]?.spots).toHaveLength(8);
});

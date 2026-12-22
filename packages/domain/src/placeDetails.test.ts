import { describe, expect, it } from 'vitest';
import { ApiError } from '@pinvi/api-client';
import type { PoiPlaceDetails } from '@pinvi/schemas';
import { buildMapLinks } from './mapLinks';
import {
  hasAnyPlaceDetail,
  placeDetailsRefreshErrorMessage,
  placeDetailsSourceLine,
  telHref,
  todayHoursLine,
} from './placeDetails';
import { canEditTrip } from './tripPermissions';

const details = (patch: Partial<PoiPlaceDetails> = {}): PoiPlaceDetails =>
  ({
    opening_hours: [],
    closed_days: null,
    phone: null,
    website: null,
    sources: {},
    fetched_at: null,
    ...patch,
  }) as PoiPlaceDetails;

describe('장소 정보 공용 문구', () => {
  it('오늘(KST) 영업시간 — 한 줄이면 그 줄, 요일별이면 오늘 요일 줄', () => {
    // 2026-11-17은 화요일(KST).
    const now = Date.parse('2026-11-17T03:00:00Z');
    expect(todayHoursLine([], now)).toBeNull();
    expect(todayHoursLine(['월요일 휴무'], now)).toBeNull();
    expect(todayHoursLine(['매일 09:00~18:00'], now)).toBe('매일 09:00~18:00');
    expect(todayHoursLine(['월요일 휴무', '화요일 10:00~20:00'], now)).toBe('화요일 10:00~20:00');
  });

  it('보일 정보가 있는가·출처 줄·전화 주소', () => {
    expect(hasAnyPlaceDetail(null)).toBe(false);
    expect(hasAnyPlaceDetail(details())).toBe(false);
    expect(hasAnyPlaceDetail(details({ phone: '033-1' }))).toBe(true);
    expect(
      placeDetailsSourceLine(
        details({ sources: { phone: 'kor_travel_map' }, fetched_at: '2026-11-16T20:00:00Z' }),
      ),
    ).toBe('출처: 공공데이터(한국 여행 지도) · 2026-11-17 확인');
    // Map visitor_info에서 온 이용시간·휴무는 그 원천을 출처로 적는다.
    expect(
      placeDetailsSourceLine(
        details({
          sources: { opening_hours: 'tourapi', closed_days: 'tourapi', phone: 'kor_travel_map' },
        }),
      ),
    ).toBe('출처: 한국관광공사, 공공데이터(한국 여행 지도)');
    // 2차 원천(ADR-085)도 원천 키가 아니라 출처 문구로 적는다.
    expect(
      placeDetailsSourceLine(
        details({ sources: { opening_hours: 'gocamping', closed_days: 'gocamping' } }),
      ),
    ).toBe('출처: 한국관광공사 고캠핑');
    expect(placeDetailsSourceLine(details({ sources: { closed_days: 'mof_beach' } }))).toBe(
      '출처: 해양수산부',
    );
  });

  it('telHref — 첫 번호만 걸고, 번호가 없으면 링크가 없다', () => {
    for (const [phone, href] of [
      ['033-640 (5000)', 'tel:0336405000'],
      ['02)123-4567', 'tel:021234567'],
      ['+82-2-123-4567', 'tel:+8221234567'],
      ['120', 'tel:120'],
      ['1588-1234', 'tel:15881234'],
      ['033-640-4531, 033-640-4532', 'tel:0336404531'],
      ['033-640-4531 033-640-4532', 'tel:0336404531'],
      ['033-640-4531~2', 'tel:0336404531'],
      ['02)123-4567 / 02)123-4568', 'tel:021234567'],
      ['매표소 054-853-0109 (내선 3)', 'tel:0548530109'],
      ['현장 문의', null],
      ['-', null],
    ] as const)
      expect(telHref(phone), phone).toBe(href);
  });

  it('다시 읽어오기 실패 문구 — 429 대기, 403 편집 권한', () => {
    expect(
      placeDetailsRefreshErrorMessage(new ApiError('RATE_LIMITED', 'x', 429, undefined, 30)),
    ).toBe('30초 뒤에 다시 읽어올 수 있습니다.');
    expect(placeDetailsRefreshErrorMessage(new ApiError('PERMISSION_DENIED', 'x', 403))).toContain(
      '편집할 수 있는 사람만',
    );
    expect(placeDetailsRefreshErrorMessage(new Error('x'))).toContain('다시 읽어오지 못했습니다');
  });
});

describe('지도 앱 링크(공용 규약)', () => {
  it('네이버 appname은 호출하는 앱이 정하고, 카카오 장소 id는 숫자만 쓴다', () => {
    const [naver, kakao, google] = buildMapLinks(
      { name: '경포대', lat: 37.8, lon: 128.9, kakaoPlaceId: '123' },
      { appName: 'org.example.app' },
    );
    expect(naver!.app).toBe(
      `nmap://place?lat=37.8&lng=128.9&name=${encodeURIComponent('경포대')}&appname=org.example.app`,
    );
    expect(kakao!.web).toBe('https://place.map.kakao.com/123');
    expect(google!.app).toBeNull();
    expect(
      buildMapLinks({ name: 'x', lat: 1, lon: 2, kakaoPlaceId: '1;2' }, { appName: 'a' })[1]!.app,
    ).toBe('kakaomap://look?p=1,2');
  });
});

describe('canEditTrip', () => {
  const view = {
    trip: { owner_user_id: 'owner' },
    companions: [
      { user_id: 'editor', role: 'editor' },
      { user_id: 'viewer', role: 'viewer' },
      { user_id: 'co', role: 'co_owner' },
    ],
  } as unknown as Parameters<typeof canEditTrip>[0];

  it('소유자·편집자·공동 소유자만, 보기 전용·모르는 사용자는 아니다', () => {
    expect(canEditTrip(view, 'owner')).toBe(true);
    expect(canEditTrip(view, 'editor')).toBe(true);
    expect(canEditTrip(view, 'co')).toBe(true);
    expect(canEditTrip(view, 'viewer')).toBe(false);
    expect(canEditTrip(view, 'stranger')).toBe(false);
    expect(canEditTrip(view, null)).toBe(false);
  });
});

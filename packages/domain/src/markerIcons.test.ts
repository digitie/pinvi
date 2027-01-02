import { describe, expect, it } from 'vitest';
import {
  MARKER_ICON_GLYPHS,
  MARKER_ICON_OPTIONS,
  makiIconName,
  makiIconUrl,
  markerGlyphName,
  restAreaMarkerIcon,
} from './markerIcons';
import { resolveMarkerStyle } from './marker';
import { WEATHER_GLYPH_NAMES, WEATHER_TONES, weatherGlyphName } from './weatherNow';

describe('마커 아이콘 그림 이름(웹·모바일 공용)', () => {
  it('아이콘 고르기 목록의 모든 이름이 묶인 그림을 갖는다(외부 요청 없이 그린다)', () => {
    expect(MARKER_ICON_OPTIONS.filter((option) => markerGlyphName(option.icon) == null)).toEqual(
      [],
    );
    // 묶인 그림 = 고르기 목록 + 목록 밖 카테고리 이름(지하철역 rail-metro, 화장실 toilet) + PinVi 전용 키(고속도로 휴게소 rest-area)뿐이다.
    expect(Object.keys(MARKER_ICON_GLYPHS).sort()).toEqual(
      [
        ...MARKER_ICON_OPTIONS.map((option) => option.icon),
        'rail-metro',
        'rest-area',
        'toilet',
      ].sort(),
    );
  });

  it('지하철역(rail-metro)은 기차역(rail)과 같은 그림이다 — 지도 칩 역이 둘을 한 칩으로 보인다', () => {
    expect(markerGlyphName('rail-metro')).toBe('TrainFront');
    expect(markerGlyphName('rail-metro')).toBe(markerGlyphName('rail'));
  });

  it('고속도로 휴게소는 전용 키 rest-area(Hamburger)이고, 패스트푸드 음식점의 maki fast-food는 묶지 않는다', () => {
    expect(markerGlyphName('rest-area')).toBe('Hamburger');
    // Map은 휴게소와 패스트푸드·분식 음식점(02010600·02010900)에 같은 maki fast-food를 준다 — 분류로 가른다.
    expect(markerGlyphName('fast-food')).toBeNull();
    expect(restAreaMarkerIcon('fast-food', '06040101')).toBe('rest-area');
    expect(restAreaMarkerIcon('fast-food', '02010600')).toBe('fast-food');
    expect(restAreaMarkerIcon('fast-food', null)).toBe('fast-food');
    expect(restAreaMarkerIcon('fuel', '06040101')).toBe('fuel');
  });

  it('resolveMarkerStyle: Map 휴게소 마커만 rest-area로, 패스트푸드 음식점과 사용자 지정 아이콘은 그대로', () => {
    const restArea = resolveMarkerStyle({
      upstreamCategory: '06040101',
      upstreamIcon: 'fast-food',
    });
    expect(restArea.icon).toBe('rest-area');
    const fastFood = resolveMarkerStyle({
      upstreamCategory: '02010600',
      upstreamIcon: 'fast-food',
    });
    expect(fastFood.icon).toBe('fast-food');
    const custom = resolveMarkerStyle({
      upstreamCategory: '06040101',
      upstreamIcon: 'fast-food',
      customIcon: 'star',
    });
    expect(custom.icon).toBe('star');
  });

  it('옛 별칭은 바꿔 찾고, 목록 밖 이름은 null — maki SVG 주소로 받는다', () => {
    expect(makiIconName('camera')).toBe('viewpoint');
    expect(markerGlyphName('camera')).toBe('Camera');
    expect(markerGlyphName('library')).toBeNull();
    expect(markerGlyphName('toString')).toBeNull();
    expect(makiIconUrl('library')).toBe('https://unpkg.com/@mapbox/maki@8.0.0/icons/library.svg');
  });
});

describe('날씨 그림 이름', () => {
  it('맑음·구름 조금만 밤 그림이 따로 있다', () => {
    expect(weatherGlyphName('clear')).toBe('Sun');
    expect(weatherGlyphName('clear', true)).toBe('Moon');
    expect(weatherGlyphName('partly', true)).toBe('CloudMoon');
    expect(weatherGlyphName('rain', true)).toBe('CloudRain');
    expect(weatherGlyphName('unknown')).toBe('Thermometer');
  });

  it('모든 상태가 그림·색 의미를 갖고, 그림 이름 목록은 중복이 없다', () => {
    for (const condition of Object.keys(WEATHER_TONES) as (keyof typeof WEATHER_TONES)[]) {
      expect(WEATHER_GLYPH_NAMES).toContain(weatherGlyphName(condition));
      expect(WEATHER_GLYPH_NAMES).toContain(weatherGlyphName(condition, true));
    }
    expect(new Set(WEATHER_GLYPH_NAMES).size).toBe(WEATHER_GLYPH_NAMES.length);
  });
});

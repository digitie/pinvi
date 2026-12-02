import { describe, expect, it } from 'vitest';
import {
  MARKER_ICON_GLYPHS,
  MARKER_ICON_OPTIONS,
  makiIconName,
  makiIconUrl,
  markerGlyphName,
} from './markerIcons';
import { WEATHER_GLYPH_NAMES, WEATHER_TONES, weatherGlyphName } from './weatherNow';

describe('마커 아이콘 그림 이름(웹·모바일 공용)', () => {
  it('아이콘 고르기 목록의 모든 이름이 묶인 그림을 갖는다(외부 요청 없이 그린다)', () => {
    expect(MARKER_ICON_OPTIONS.filter((option) => markerGlyphName(option.icon) == null)).toEqual(
      [],
    );
    // 묶인 그림 = 고르기 목록 + 고르기 목록 밖의 카테고리 이름(지하철역 rail-metro·고속도로 휴게소 fast-food)뿐이다.
    expect(Object.keys(MARKER_ICON_GLYPHS).sort()).toEqual(
      [...MARKER_ICON_OPTIONS.map((option) => option.icon), 'rail-metro', 'fast-food'].sort(),
    );
  });

  it('지하철역(rail-metro)은 기차역(rail)과 같은 그림이다 — 지도 칩 역이 둘을 한 칩으로 보인다', () => {
    expect(markerGlyphName('rail-metro')).toBe('TrainFront');
    expect(markerGlyphName('rail-metro')).toBe(markerGlyphName('rail'));
  });

  it('고속도로 휴게소(fast-food)는 묶인 Hamburger 그림이다 — 지도 칩 휴게소와 같은 그림', () => {
    expect(markerGlyphName('fast-food')).toBe('Hamburger');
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

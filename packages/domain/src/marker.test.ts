import { describe, expect, it } from 'vitest';
import {
  CATEGORY_MARKER,
  MARKER_PALETTE,
  markerStyleFor,
  paletteHex,
  paletteLabelColor,
  resolveDayMarkerColor,
  resolveMarkerStyle,
} from './marker';

describe('markerPalette', () => {
  it('16색이 모두 P-01~P-16 형식 + hex', () => {
    const keys = Object.keys(MARKER_PALETTE);
    expect(keys).toHaveLength(16);
    for (const key of keys) {
      expect(key).toMatch(/^P-\d{2}$/);
      expect(MARKER_PALETTE[key as keyof typeof MARKER_PALETTE].hex).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it('paletteHex: 유효 코드 → hex, 미상/누락 → 회색(P-13)', () => {
    expect(paletteHex('P-01')).toBe('#E53935');
    expect(paletteHex('P-16')).toBe('#039BE5');
    expect(paletteHex('P-99')).toBe('#757575');
    expect(paletteHex(null)).toBe('#757575');
    expect(paletteHex(undefined)).toBe('#757575');
  });

  it('resolveDayMarkerColor: override 우선, null이면 인덱스 기본색(16 순환) — 서버 미러', () => {
    expect(resolveDayMarkerColor(1, null)).toBe('P-01');
    expect(resolveDayMarkerColor(16, null)).toBe('P-16');
    expect(resolveDayMarkerColor(17, null)).toBe('P-01');
    expect(resolveDayMarkerColor(2, 'P-09')).toBe('P-09');
    expect(resolveDayMarkerColor(2, 'P-99')).toBe('P-02');
    expect(resolveDayMarkerColor(2, undefined)).toBe('P-02');
  });

  it('순번은 모든 팔레트 배경에서 일반 글자 대비 4.5 이상이다', () => {
    function luminance(hex: string) {
      const channel = (offset: number) => {
        const c = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
    }
    for (const code of Object.keys(MARKER_PALETTE)) {
      const bg = luminance(paletteHex(code));
      const fg = luminance(paletteLabelColor(code));
      expect((Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05), code).toBeGreaterThanOrEqual(
        4.5,
      );
    }
    expect(paletteLabelColor('constructor')).toBe(paletteLabelColor('P-13'));
    expect(paletteLabelColor('bogus')).toBe('#FFFFFF');
  });

  it('markerStyleFor: 카테고리 우선 → kind fallback → marker', () => {
    expect(markerStyleFor('음식점', 'place')).toEqual({ icon: 'restaurant', color: 'P-01' });
    expect(markerStyleFor('축제', 'place')).toEqual({ icon: 'star', color: 'P-11' });
    expect(markerStyleFor('공지', 'place')).toEqual({ icon: 'alert', color: 'P-14' });
    expect(markerStyleFor(null, 'event')).toEqual({ icon: 'star', color: 'P-11' });
    expect(markerStyleFor('미지의카테고리', 'notice')).toEqual({ icon: 'alert', color: 'P-14' });
    expect(markerStyleFor(null, null)).toEqual({ icon: 'marker', color: 'P-13' });
  });

  it('resolveMarkerStyle: custom → resolved → upstream → snapshot → category → kind 순서', () => {
    expect(
      resolveMarkerStyle({
        customColor: 'P-10',
        customIcon: 'lodging',
        resolvedColor: 'P-07',
        resolvedIcon: 'swimming',
        snapshot: { marker_color: 'P-03', marker_icon: 'monument', category: '국가유산' },
      }),
    ).toMatchObject({ color: 'P-10', icon: 'lodging', source: 'custom' });

    expect(
      resolveMarkerStyle({
        resolvedColor: 'P-07',
        resolvedIcon: 'swimming',
        snapshot: { marker_color: 'P-03', marker_icon: 'monument', category: '국가유산' },
      }),
    ).toMatchObject({ color: 'P-07', icon: 'swimming', source: 'resolved' });

    expect(
      resolveMarkerStyle({
        upstreamColor: 'P-02',
        upstreamIcon: 'fuel',
        upstreamCategory: '주유소',
        upstreamKind: 'price',
      }),
    ).toMatchObject({ color: 'P-02', icon: 'fuel', source: 'upstream' });

    expect(
      resolveMarkerStyle({
        snapshot: { marker_color: 'P-03', marker_icon: 'monument', category: '국가유산' },
      }),
    ).toMatchObject({ color: 'P-03', icon: 'monument', source: 'snapshot' });

    expect(resolveMarkerStyle({ upstreamCategory: '해수욕장' })).toMatchObject({
      color: 'P-07',
      icon: 'swimming',
      source: 'category',
    });
    expect(resolveMarkerStyle({ upstreamKind: 'notice' })).toMatchObject({
      color: 'P-14',
      icon: 'alert',
      source: 'kind',
    });
  });

  it('CATEGORY_MARKER 색상은 전부 팔레트에 존재', () => {
    for (const style of Object.values(CATEGORY_MARKER)) {
      expect(MARKER_PALETTE[style.color]).toBeDefined();
    }
  });
});

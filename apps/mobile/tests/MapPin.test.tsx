import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MapPin } from '../components/MapPin';

describe('MapPin — 원 안 아이콘·이름 옆 날씨', () => {
  it('아이콘 고르기 목록의 이름은 앱에 묶인 lucide 그림(웹과 같은 이름)을 흰색으로 그린다', () => {
    const { container } = render(<MapPin color="#E53935" label="카페" icon="cafe" />);
    const glyph = container.querySelector('[data-lucide]');
    expect(glyph?.getAttribute('data-lucide')).toBe('Coffee');
    expect(glyph?.getAttribute('data-color')).toBe('#ffffff');
    expect(container.querySelector('[data-svg-uri]')).toBeNull();
  });

  it('옛 별칭은 바꿔 그리고, 목록 밖 아이콘에는 외부 SVG 대신 기본 핀을 그린다', () => {
    const alias = render(<MapPin color="#000" label="전망" icon="camera" />);
    expect(alias.container.querySelector('[data-lucide]')?.getAttribute('data-lucide')).toBe(
      'Camera',
    );
    alias.unmount();
    const { container } = render(<MapPin color="#000" label="도서관" icon="library" />);
    expect(container.querySelector('[data-svg-uri]')).toBeNull();
    const glyph = container.querySelector('[data-lucide]');
    expect(glyph?.getAttribute('data-lucide')).toBe('MapPin');
    expect(glyph?.getAttribute('data-color')).toBe('#ffffff');
  });

  it('날씨를 알면 이름 옆에 상태 그림(색 의미 포함), 모르면 그리지 않는다', () => {
    const rain = render(
      <MapPin color="#000" label="경포대" weather={{ condition: 'rain', night: false }} />,
    );
    const glyph = rain.getByTestId('map-pin-weather').querySelector('[data-lucide]');
    expect(glyph?.getAttribute('data-lucide')).toBe('CloudRain');
    expect(glyph?.getAttribute('data-color')).toBe('#ff385c');
    rain.unmount();
    const night = render(
      <MapPin color="#000" label="경포대" weather={{ condition: 'clear', night: true }} />,
    );
    expect(
      night
        .getByTestId('map-pin-weather')
        .querySelector('[data-lucide]')
        ?.getAttribute('data-lucide'),
    ).toBe('Moon');
    night.unmount();
    const unknown = render(<MapPin color="#000" label="경포대" weather={null} />);
    expect(unknown.queryByTestId('map-pin-weather')).toBeNull();
  });
});

it('여행 순번에는 전달받은 팔레트 글자색을 적용한다', () => {
  const { getByText } = render(<MapPin color="#FDD835" ordinal={3} labelColor="#222222" />);
  expect(getComputedStyle(getByText('3')).color).toBe('rgb(34, 34, 34)');
});

it('바깥 마커에 이미 있는 순번과 이름은 따로 낭독하지 않는다', () => {
  const pin = render(<MapPin color="#000" ordinal={2} label="경포대" />);
  expect(pin.getByText('2').closest('[aria-hidden="true"]')).toBeTruthy();
  expect(pin.getByText('경포대').closest('[aria-hidden="true"]')).toBeTruthy();
});

it('상표와 가격이 없으면 일반 주유기만 표시한다', () => {
  const { container, queryByTestId } = render(
    <MapPin color="#0066ff" compact fuel={{ brand: null, priceLines: [] }} />,
  );
  expect(container.querySelector('[data-lucide="Fuel"]')).toBeTruthy();
  expect(queryByTestId('fuel-station-marker-price')).toBeNull();
});

it.each([undefined, '경포대'])(
  '보조 핀의 터치 영역은 이름(%s)과 무관하게 48dp 이상이다',
  (label) => {
    const { container } = render(<MapPin compact label={label} color="#000" />);
    const box = container.firstElementChild as HTMLElement;
    expect(box.style.minWidth).toBe('48px');
    expect(box.style.minHeight).toBe('48px');
  },
);
